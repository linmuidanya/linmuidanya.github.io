import { MAX_BODY_BYTES, MAX_BATCH_BODY_BYTES, SITE_ORIGIN, parseBatchForm, parseDraft } from "./policy.js";
import { errorPage, reviewPage } from "./ui.js";
import { authorizeURL, confirmRepository, exchange, publishBatch, putDraft, secret } from "./github.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const CHUNK = 128 * 1024; // ASCII base64 characters per SQLite row
const STAGED_UPLOAD_LIMIT = 32 * 1024 * 1024;
const ACTIVE_UPLOAD_LIMIT = 64 * 1024 * 1024;
const COOKIE = "__Host-publisher";
const HANDOFF = "__Host-publisher-handoff";
const ID = /^[A-Za-z0-9_-]{43}$/;
const routes = new Map(Object.entries({
  "/": "GET", "/draft": "POST", "/review": "GET", "/login": "POST",
  "/callback": "GET", "/publish": "POST", "/logout": "POST"
}));

class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function response(body, status, location, cookies = []) {
  const headers = new Headers({
    "Content-Type": "text/html; charset=UTF-8", "Cache-Control": "no-store", "Referrer-Policy": "strict-origin",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "X-Robots-Tag": "noindex",
    "Content-Security-Policy": "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self' https://github.com"
  });
  if (location) headers.set("Location", location);
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(body, {status, headers});
}

function redirect(location = "/review", cookies) { return response(null, 303, location, cookies); }

function cookie(name, value, seconds) {
  return name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + Math.max(0, Math.floor(seconds));
}

function cookieID(request, name) {
  const prefix = name + "=";
  const values = (request.headers.get("Cookie") || "").split(";").map(s => s.trim()).filter(s => s.startsWith(prefix));
  if (values.length !== 1) return "";
  const value = values[0].slice(prefix.length);
  return ID.test(value) ? value : "";
}

function matches(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !ID.test(a) || !ID.test(b)) return false;
  let diff = 0;
  for (let i = 0; i < 43; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readForm(request, limit, multipart = false) {
  const header = request.headers.get("Content-Type") || "";
  const type = header.split(";")[0].trim().toLowerCase();
  if (type !== (multipart ? "multipart/form-data" : "application/x-www-form-urlencoded")) {
    throw new Problem(415, "Open this form from the website.");
  }
  const length = Number(request.headers.get("Content-Length"));
  if (!request.body || length > limit) throw new Problem(413, "The submission is missing or too large.");
  // Stream the actual bytes. Content-Length is optional and is not the limit.
  let size = 0;
  const deadline = multipart ? AbortSignal.timeout(120_000) : undefined;
  const bounded = request.body.pipeThrough(new TransformStream({
    transform(chunk, stream) {
      size += chunk.byteLength;
      if (size > limit) throw new Problem(413, "The submission is too large.");
      stream.enqueue(chunk);
    }
  }), {signal: deadline});
  const data = new Response(bounded, {headers: {"Content-Type": header}});
  try {
    return multipart ? await data.formData() : new URLSearchParams(await data.text());
  } catch {
    if (size > limit) throw new Problem(413, "The submission is too large.");
    if (deadline?.aborted) throw new Problem(408, "Receiving the batch timed out. Reopen it from the website.");
    throw new Problem(400, "The submission form was incomplete.");
  }
}

async function uploadReceipt(draft) {
  const files = [];
  for (const file of draft.files) {
    const binary = atob(file.content);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    files.push({path: file.path, bytes: bytes.length, digest: Array.from(digest, n => n.toString(16).padStart(2, "0")).join("")});
  }
  return {kind: "upload", baseRevision: draft.baseRevision, returnUrl: draft.returnUrl, uploadId: secret(), files};
}

function configured(env, origin) {
  return origin.startsWith("https://") && origin !== SITE_ORIGIN && origin === env.PUBLISHER_ORIGIN &&
    Boolean(env.GH_APP_CLIENT_ID && env.GH_APP_CLIENT_SECRET && env.SESSIONS);
}

export default {
  async fetch(request, env) {
    const {origin, pathname, search, searchParams} = new URL(request.url);
    if (!configured(env, origin)) return response(errorPage("This publisher has not been configured on this host."), 503);
    if (!routes.has(pathname)) return response(errorPage("Page not found."), 404);
    if (request.method !== routes.get(pathname)) return response(errorPage("This action uses a different HTTP method."), 405);
    const incoming = pathname === "/review" && searchParams.size === 1 && ID.test(searchParams.get("incoming") || "");
    if (pathname !== "/callback" && search && !incoming) return response(errorPage("Open the publisher without URL parameters."), 400);
    if (request.method === "POST" && request.headers.get("Origin") !== (pathname === "/draft" ? SITE_ORIGIN : origin)) {
      return response(errorPage("Open this action from the website editor or the publisher."), 403);
    }
    try {
      const id = env.SESSIONS.idFromName("mathematical-notes-v1");
      return await env.SESSIONS.get(id).fetch(request);
    } catch {
      return response(errorPage("The publisher is unavailable. Check the review or file history before resubmitting."), 503);
    }
  }
};

export class PublisherState {
  constructor(ctx, env) {
    this.env = env;
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, expires INTEGER NOT NULL, csrf TEXT NOT NULL,
      login TEXT, token TEXT, oauthState TEXT, verifier TEXT, oauthUntil INTEGER, exchangeAttempt TEXT,
      draft TEXT, draftUntil INTEGER, incoming TEXT, nonce TEXT, stage TEXT NOT NULL DEFAULT 'ready',
      busyUntil INTEGER, commitSha TEXT, message TEXT NOT NULL DEFAULT ''
    )`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS handoffs (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, draft TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, bytes INTEGER NOT NULL, claimed INTEGER NOT NULL)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS upload_chunks (upload TEXT NOT NULL, file INTEGER NOT NULL,
      part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(upload, file, part))`);
  }

  one(query, ...args) { return this.sql.exec(query, ...args).toArray()[0]; }

  cleanup() {
    const now = Date.now();
    this.sql.exec("DELETE FROM handoffs WHERE expires <= ?", now);
    this.sql.exec("DELETE FROM sessions WHERE expires <= ?", now);
    this.sql.exec("UPDATE sessions SET oauthState=NULL, verifier=NULL, oauthUntil=NULL, exchangeAttempt=NULL WHERE oauthUntil <= ?", now);
    this.sql.exec(`UPDATE sessions SET draft=NULL, draftUntil=NULL, incoming=NULL, nonce=NULL, stage='ready', busyUntil=NULL,
      commitSha=NULL, message='The publisher draft expired. Reopen it from the website editor.' WHERE draftUntil <= ?`, now);
    this.pruneUploads();
  }

  pruneUploads() {
    // Opaque payloads are reachable only from an unexpired handoff or an active review.
    this.sql.exec(`DELETE FROM uploads WHERE id NOT IN (
      SELECT json_extract(draft,'$.uploadId') FROM handoffs WHERE json_type(draft,'$.uploadId')='text'
      UNION ALL SELECT json_extract(draft,'$.uploadId') FROM sessions
        WHERE stage NOT IN ('done','conflict') AND json_type(draft,'$.uploadId')='text')`);
    this.sql.exec("DELETE FROM upload_chunks WHERE upload NOT IN (SELECT id FROM uploads)");
  }

  stageUpload(draft, receipt) {
    const size = receipt.files.reduce((total, file) => total + file.bytes, 0);
    const staged = this.one("SELECT coalesce(sum(bytes),0) AS n FROM uploads WHERE claimed=0").n;
    if (staged + size > STAGED_UPLOAD_LIMIT) throw new Problem(429, "Upload staging is full. Try again after the pending reviews expire.");
    this.sql.exec("INSERT INTO uploads VALUES (?,?,0)", receipt.uploadId, size);
    draft.files.forEach(({content}, file) => {
      for (let pos = 0; pos < content.length; pos += CHUNK) {
        this.sql.exec("INSERT INTO upload_chunks VALUES (?,?,?,?)", receipt.uploadId, file, pos / CHUNK, content.slice(pos, pos + CHUNK));
      }
    });
  }

  batchForPublish(draft) {
    if (draft.kind === "delete") return globalThis.SiteBatch.validate({kind: draft.kind, baseRevision: draft.baseRevision, items: draft.items});
    if (draft.kind === "settings") return globalThis.SiteBatch.validate({kind: draft.kind, baseRevision: draft.baseRevision, files: draft.files});
    if (!this.one("SELECT 1 AS found FROM uploads WHERE id=? AND claimed=1", draft.uploadId)) throw new Error("Upload expired.");
    const files = draft.files.map(({path, bytes}, index) => {
      const parts = this.sql.exec("SELECT data FROM upload_chunks WHERE upload=? AND file=? ORDER BY part", draft.uploadId, index);
      const content = parts.toArray().map(part => part.data).join("");
      if (content.length !== 4 * Math.ceil(bytes / 3)) throw new Error("Upload incomplete.");
      return {path, content};
    });
    return globalThis.SiteBatch.validate({kind: "upload", baseRevision: draft.baseRevision, files});
  }

  async handoff(request) {
    const multipart = /^multipart\/form-data(?:;|$)/i.test(request.headers.get("Content-Type") || "");
    if (multipart && this.batchBusy) throw new Problem(429, "Another batch is in progress. Try again shortly.");
    if (multipart) this.batchBusy = true;
    try {
      const fields = await readForm(request, multipart ? MAX_BATCH_BODY_BYTES : MAX_BODY_BYTES, multipart);
      let draft;
      try { draft = multipart ? parseBatchForm(fields) : parseDraft(fields); }
      catch { throw new Problem(400, "The submission contains an invalid path, revision, return address, or file. Reopen it in the website editor."); }
      const receipt = draft.kind === "upload" ? await uploadReceipt(draft) : draft;
      const handoff = secret();
      const incoming = secret(); // A separate HttpOnly cookie authorizes consumption of this public correlation label.
      this.storage.transactionSync(() => {
        if (this.one("SELECT count(*) AS n FROM handoffs").n >= 64) throw new Problem(429, "The publisher is busy. Try again in five minutes.");
        if (draft.kind === "upload") this.stageUpload(draft, receipt);
        this.sql.exec("INSERT INTO handoffs VALUES (?, ?, ?)", handoff + "." + incoming, Date.now() + 5 * MINUTE, JSON.stringify(receipt));
      });
      // Bind to the owner's first-party session only after the cross-site POST.
      return redirect("/review?incoming=" + incoming, [cookie(HANDOFF, handoff, 300)]);
    } finally {
      if (multipart) this.batchBusy = false;
    }
  }

  async alarm() {
    this.cleanup();
    if (this.one("SELECT 1 FROM sessions LIMIT 1") || this.one("SELECT 1 FROM handoffs LIMIT 1")) {
      await this.storage.setAlarm(Date.now() + 5 * MINUTE);
    }
  }

  async fetch(request) {
    try {
      // Arm cleanup before storing anything. Expiry is also enforced on every request.
      if (await this.storage.getAlarm() === null) await this.storage.setAlarm(Date.now() + 5 * MINUTE);
      this.cleanup();
      const url = new URL(request.url);
      const path = url.pathname;
      if (path === "/") return redirect();
      if (path === "/draft") return await this.handoff(request);
      const sessionID = cookieID(request, COOKIE);
      if (path === "/review") return this.review(sessionID, cookieID(request, HANDOFF), url.searchParams.get("incoming"));
      if (path === "/callback") return await this.callback(sessionID, url.searchParams);

      const fields = await readForm(request, 1024);
      const session = this.one("SELECT * FROM sessions WHERE id=? AND expires>?", sessionID, Date.now());
      if (!session || fields.size !== (path === "/publish" ? 2 : 1) ||
          fields.getAll("csrf").length !== 1 || !matches(session.csrf, fields.get("csrf"))) {
        throw new Problem(403, "This form expired. Open the review again with first-party cookies enabled.");
      }
      if (path === "/logout") {
        this.sql.exec("DELETE FROM sessions WHERE id=?", sessionID);
        this.pruneUploads();
        return redirect("/review", [cookie(COOKIE, "", 0), cookie(HANDOFF, "", 0)]);
      }
      if (path === "/login") {
        if (session.login) return redirect();
        const state = secret();
        const verifier = secret();
        this.sql.exec("UPDATE sessions SET oauthState=?,verifier=?,oauthUntil=?,exchangeAttempt=NULL WHERE id=?",
          state, verifier, Date.now() + 10 * MINUTE, sessionID);
        return redirect(await authorizeURL(this.env, state, verifier));
      }
      if (path === "/publish") return await this.publish(session, fields.get("nonce"));
      throw new Problem(404, "Page not found.");
    } catch (error) {
      if (error instanceof Problem) return response(errorPage(error.message), error.status);
      return response(errorPage("The publisher could not complete this request. Check the review or file history before resubmitting."), 503);
    }
  }

  review(sessionID, handoffID, incoming) {
    const now = Date.now();
    const cookies = [];
    const session = this.storage.transactionSync(() => {
      let row = this.one("SELECT * FROM sessions WHERE id=? AND expires>?", sessionID, now);
      if (!incoming || matches(row?.incoming, incoming)) return row;
      const key = handoffID + "." + incoming;
      const handoff = handoffID && this.one("SELECT * FROM handoffs WHERE id=? AND expires>?", key, now);
      if (!handoff) throw new Problem(409, "This draft handoff expired or another tab opened a different draft. Reopen the intended draft from its editor.");
      cookies.push(cookie(HANDOFF, "", 0));
      if (row?.busyUntil > now) throw new Problem(409, "A submission is still in progress. Return to review in a moment.");
      const uploadId = JSON.parse(handoff.draft).uploadId;
      if (uploadId) {
        const upload = this.one("SELECT bytes FROM uploads WHERE id=? AND claimed=0", uploadId);
        if (!upload) throw new Problem(409, "This upload expired. Reopen it from the website.");
        const active = this.one("SELECT coalesce(sum(bytes),0) AS n FROM uploads WHERE claimed=1").n;
        const priorId = row?.draft && JSON.parse(row.draft).uploadId;
        const prior = priorId ? this.one("SELECT bytes FROM uploads WHERE id=?", priorId)?.bytes || 0 : 0;
        if (active + upload.bytes - prior > ACTIVE_UPLOAD_LIMIT) throw new Problem(429, "The publisher is at its upload storage limit. Try again later.");
        this.sql.exec("UPDATE uploads SET claimed=1 WHERE id=?", uploadId);
      }
      if (!row) {
        if (this.one("SELECT count(*) AS n FROM sessions").n >= 64) throw new Problem(429, "The publisher has reached its session limit. Try again later.");
        sessionID = secret();
        this.sql.exec("INSERT INTO sessions (id,expires,csrf) VALUES (?,?,?)", sessionID, now + HOUR, secret());
        cookies.push(cookie(COOKIE, sessionID, HOUR / 1000));
      }
      this.sql.exec(`UPDATE sessions SET draft=?,draftUntil=?,incoming=?,nonce=?,stage='ready',
        busyUntil=NULL,commitSha=NULL,message='' WHERE id=?`, handoff.draft, now + HOUR, incoming, secret(), sessionID);
      this.sql.exec("DELETE FROM handoffs WHERE id=?", key);
      this.pruneUploads();
      return this.one("SELECT * FROM sessions WHERE id=?", sessionID);
    });
    return response(reviewPage({
      draft: session?.draft ? JSON.parse(session.draft) : null, login: session?.login, csrf: session?.csrf,
      nonce: session?.nonce, stage: session?.stage, message: session?.message, commit: session?.commitSha
    }), 200, null, cookies);
  }

  async callback(sessionID, params) {
    const row = this.one("SELECT * FROM sessions WHERE id=? AND expires>?", sessionID, Date.now());
    if (!row || params.getAll("state").length !== 1 || !matches(row.oauthState, params.get("state")) || row.oauthUntil <= Date.now()) {
      throw new Problem(403, "The GitHub sign-in request expired or did not match this browser.");
    }
    // Consume state before network I/O; previous callbacks and callbacks completing
    // after sign-out or a newer authorization cannot install credentials.
    const attempt = secret();
    this.sql.exec("UPDATE sessions SET oauthState=NULL,verifier=NULL,exchangeAttempt=? WHERE id=?", attempt, sessionID);
    let message = "GitHub sign-in was canceled. Your draft is available in review.";
    if (!params.has("error") && params.getAll("code").length === 1 && /^[A-Za-z0-9_-]{1,256}$/.test(params.get("code"))) {
      try {
        const auth = await exchange(this.env, params.get("code"), row.verifier);
        const live = this.one("SELECT id FROM sessions WHERE id=? AND exchangeAttempt=? AND oauthUntil>? AND expires>?",
          sessionID, attempt, Date.now(), Date.now());
        if (!live || auth.expires <= Date.now()) throw new Error("Expired");
        // Rotate both the opaque session handle and CSRF secret at the privilege change.
        const next = secret();
        this.sql.exec(`UPDATE sessions SET id=?,csrf=?,expires=?,login=?,token=?,oauthUntil=NULL,
          exchangeAttempt=NULL,message='' WHERE id=?`, next, secret(), auth.expires, auth.login, auth.token, sessionID);
        return redirect("/review", [cookie(COOKIE, next, (auth.expires - Date.now()) / 1000)]);
      } catch {
        message = "Sign-in could not be verified. Use the repository owner's account and check that the GitHub App is installed for this repository with Contents write access.";
      }
    }
    this.sql.exec(`UPDATE sessions SET login=NULL,token=NULL,oauthUntil=NULL,exchangeAttempt=NULL,message=?
      WHERE id=? AND exchangeAttempt=?`, message, sessionID, attempt);
    return redirect();
  }

  async publish(session, nonce) {
    const now = Date.now();
    if (!session.login || !session.token) throw new Problem(403, "Sign in with GitHub before publishing.");
    if (!session.draft || session.draftUntil <= now || session.stage !== "ready" || !matches(session.nonce, nonce)) {
      throw new Problem(409, "This review changed or was already submitted. Open the current review.");
    }
    const draft = JSON.parse(session.draft);
    const unknown = draft.kind ? "The batch result is unconfirmed. Check the main branch history on GitHub before preparing another submission." :
      "The result is unconfirmed. Check the file history on GitHub before preparing another submission.";
    // Claim the nonce durably before any upstream write. A crash, reload, or
    // duplicate submit leaves the review locked until the owner checks history.
    this.sql.exec("UPDATE sessions SET stage='attempted', busyUntil=?, message=? WHERE id=?", now + MINUTE, unknown, session.id);
    const update = (stage, message, commit, clearAuth = false) => {
      this.sql.exec(`UPDATE sessions SET stage=?,message=?,commitSha=?,busyUntil=NULL,nonce=?,
        token=CASE WHEN ? THEN NULL ELSE token END, login=CASE WHEN ? THEN NULL ELSE login END
        WHERE id=? AND nonce=? AND stage='attempted'`,
        stage, message, commit, secret(), +clearAuth, +clearAuth, session.id, nonce);
    };
    try {
      if (!await confirmRepository(session.token)) throw new Error("Repository mismatch");
    } catch {
      update("ready", "The repository could not be verified. Sign in again before publishing.", null, true);
      return redirect();
    }
    const checkSession = () => {
      const now = Date.now();
      const live = this.one(`SELECT id FROM sessions WHERE id=? AND expires>? AND draftUntil>? AND nonce=?
        AND stage='attempted' AND token IS NOT NULL`, session.id, now, now, nonce);
      if (!live) throw new Problem(409, "The session expired or changed. Open the review again.");
      this.sql.exec("UPDATE sessions SET busyUntil=? WHERE id=?", now + MINUTE, session.id);
    };
    checkSession();
    if (draft.kind) {
      const upload = draft.kind === "upload";
      if (upload && this.batchBusy) {
        update("ready", "Another batch is in progress. Review the files again in a moment.", null);
        return redirect();
      }
      if (upload) this.batchBusy = true;
      try {
        const batch = this.batchForPublish(draft);
        const commit = await publishBatch(session.token, batch, checkSession);
        if (!/^[a-f0-9]{40}$/.test(commit || "")) throw new Error("Unconfirmed commit.");
        update("done", "GitHub committed the batch. The website updates after its Pages build.", commit);
      } catch (error) {
        if (error.stage === "conflict") {
          update("conflict", "The branch, files or published selection changed. Reopen the website and review a fresh selection.", null);
        } else if (error.stage === "ready") {
          const auth = error.status === 401 || error.status === 403;
          update("ready", auth ? "Sign in again and check the app's repository access and branch rules." :
            "GitHub did not apply this batch. Check the repository and review the files before trying again.", null, auth);
        } else {
          update("attempted", unknown, null);
        }
      } finally { if (upload) this.batchBusy = false; }
      this.pruneUploads();
      return redirect();
    }
    try {
      const result = await putDraft(session.token, draft);
      if (result.status === 200 || result.status === 201) {
        const value = await result.json();
        if (typeof value.commit?.sha === "string" && /^[a-f0-9]{40}$/i.test(value.commit.sha)) {
          update("done", "GitHub committed the file. The website updates after its Pages build.", value.commit.sha);
          return redirect();
        }
      } else if ([400, 401, 403, 404, 409, 422, 429].includes(result.status)) {
        const auth = result.status === 401 || result.status === 403;
        const conflict = result.status === 409 || result.status === 422;
        let message = "Review the file path, repository access and GitHub's current status before trying again.";
        if (auth) message = "Sign in again and check the app's Contents write access and branch rules.";
        if (conflict) message = "Check the latest file and reconcile the draft before submitting again.";
        update(conflict ? "conflict" : "ready", "GitHub rejected this write (HTTP " + result.status + "). " + message, null, auth);
        return redirect();
      }
    } catch { /* A transport error can arrive after a successful commit. */ }
    update("attempted", unknown, null);
    return redirect();
  }
}
