(async () => {
  "use strict";
  const find = id => document.getElementById(id);
  const status = find("status");
  if (window.self !== window.top || window.opener || !window.isSecureContext) {
    status.textContent = "Open the editor directly in a secure browser tab to submit a draft.";
    return;
  }

  let draft;
  try {
    draft = window.SiteSubmit.read();
  } catch (error) {
    status.textContent = error.message;
    return;
  }

  const repo = "linmuidanya/linmuidanya.github.io";
  const encodedPath = draft.batchId ? "" : draft.path.split("/").map(encodeURIComponent).join("/");
  const api = `https://api.github.com/repos/${repo}/contents/${encodedPath}`;
  const history = find("history");
  history.href = `https://github.com/${repo}/commits/main/${encodedPath}`;
  const retiredProfile = window.SiteSubmit.retiredProfile(draft.path);
  const back = new URL(draft.returnUrl);
  if (retiredProfile || (draft.path === "page-content/about.md" && ["/", "/cv", "/cv/", "/edit-home", "/edit-home/"].includes(back.pathname))) {
    back.pathname = "/about/";
    back.search = "?edit=1";
    back.hash = "";
  }
  find("back").href = back.href;
  const batchAction = {settings: "Publish settings", delete: "Delete selected files", upload: "Publish uploads"}[draft.kind];
  find("back").textContent = draft.kind === "settings" ? "Back to site settings" : draft.batchId ? "Back to selection" : "Back to editor";
  find("path").textContent = draft.batchId ? draft.baseRevision : draft.path;
  find("operation").textContent = draft.batchId ? "Reviewed revision" : draft.baseSha === null ? "Create file" : "Update file";
  let batch;
  if (draft.batchId) {
    find("markdown-review").hidden = true;
    find("history").textContent = "Check main branch history on GitHub";
    if (draft.stage === "ready") {
      try {
        const saved = await window.SiteSubmit.readBatch();
        if (!saved) throw new Error("Open the selection again to review its files.");
        const {returnUrl, stage, ...payload} = saved;
        batch = payload;
        await renderBatch(batch);
      } catch (error) { status.textContent = error.message; return; }
    }
  } else find("content").textContent = draft.content;
  find("review").hidden = false;

  function showOutcome(stage, commit) {
    document.body.dataset.submitState = stage;
    find("authorization").replaceChildren();
    if (stage === "done") {
      status.textContent = draft.batchId ? "GitHub committed the selected files together. The site will update after the Pages build." :
        "GitHub committed this file. The site will update after the Pages build.";
      const link = find("commit");
      link.href = `https://github.com/${repo}/commit/${commit}`;
      link.hidden = false;
    } else {
      status.textContent = stage === "conflict"
        ? "GitHub rejected this revision or filename. Check the latest file, then reopen the editor to reconcile your draft or choose a new filename."
        : "The result of the submission is unconfirmed. Check the file history on GitHub before preparing another submission. Your draft is available in the editor.";
      if (draft.batchId) status.textContent = stage === "conflict" ? "The reviewed batch is stale. Refresh the site and review the selection again." :
        "The result is unconfirmed. Check the main branch history on GitHub before preparing another submission.";
      history.hidden = false;
    }
  }

  // A restored document must consult the persisted attempt before it can accept credentials again.
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  // Old section reviews can outlive the site build that created them.
  if (!draft.batchId && draft.stage !== "done" && draft.path.startsWith("page-content/")) {
    const paths = document.querySelector("main").dataset.pageFiles.split("|");
    if (retiredProfile || draft.format !== "page-document-v1" || !paths.includes(draft.path) || !/^\uFEFF?---[ \t]*\r?\n/.test(draft.content)) {
      document.body.dataset.submitState = "moved";
      status.textContent = retiredProfile ? "This page has moved. Open About to recover the draft and review it for the new page." :
        "This earlier draft contains a section of a page. Open the whole-page editor to recover its text.";
      if (["/", "/cv", "/cv/", "/edit-home", "/edit-home/"].includes(back.pathname)) back.pathname = "/about/";
      back.search = "?edit=1";
      find("back").href = back.href;
      find("back").textContent = "Open the whole-page editor";
      if (draft.stage === "attempted") {
        status.textContent += " Check the file history to see whether the earlier submission succeeded.";
        history.hidden = false;
      }
      return;
    }
  }
  if (draft.stage !== "ready") {
    showOutcome(draft.stage, draft.commit);
    return;
  }
  const handoff = find("publisher-handoff");
  if (handoff) {
    let origin;
    try {
      const configured = handoff.dataset.origin;
      const target = new URL(configured);
      if (target.protocol === "https:" && [target.origin, target.origin + "/"].includes(configured) &&
          target.origin !== location.origin) origin = target.origin;
    } catch { /* Keep one-time publishing available if the configured URL is invalid. */ }
    if (origin) {
      handoff.action = origin + "/draft";
      if (batch) handoff.enctype = "multipart/form-data";
      find("publisher-host").textContent = new URL(origin).host;
      handoff.hidden = false;
      handoff.addEventListener("submit", event => {
        if (!batch && new TextEncoder().encode(draft.content).length > 65536) {
          event.preventDefault();
          status.textContent = "The GitHub publisher accepts up to 64 KiB of Markdown. Your draft is available in the editor.";
          return;
        }
        if (handoff.querySelector("input")) { event.preventDefault(); return; }
        const fields = batch ? {batch: JSON.stringify(batch), returnUrl: draft.returnUrl} :
          {path: draft.path, baseSha: draft.baseSha || "", content: encodeContent(draft.content), returnUrl: draft.returnUrl};
        for (const [name, value] of Object.entries(fields)) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = name;
          input.value = value;
          handoff.append(input);
        }
        // The top-level POST carries only the draft. The publisher independently authenticates and confirms the commit.
      });
      return;
    }
    status.textContent = "The publisher URL is unavailable. You can publish with a one-time token below.";
  }
  const authorization = find("authorization");
  authorization.append(find("credentials").content.cloneNode(true));
  const form = authorization.querySelector("form");
  const token = find("token");
  const button = form.querySelector('button[type="submit"]');
  if (batch) button.textContent = batchAction;
  window.addEventListener("pagehide", () => { token.value = ""; });

  function encodeContent(content) {
    const bytes = new TextEncoder().encode(content);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  async function renderBatch(selection) {
    const list = find("batch-files");
    const deleting = selection.kind === "delete";
    const settings = selection.kind === "settings";
    find("batch-heading").textContent = settings ? "Proposed site settings" : deleting ? "Files to delete" : "Files to publish";
    for (const item of deleting ? selection.items : selection.files) {
      const row = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = deleting ? item.title : item.path;
      row.append(title);
      if (deleting) {
        for (const file of item.files) {
          const detail = document.createElement("p");
          detail.textContent = file.role + " · " + file.path + " · " + file.baseSha;
          row.append(detail);
        }
      } else if (settings) {
        const original = document.createElement("p");
        original.textContent = "Original revision · " + item.baseSha;
        const proposed = document.createElement("pre");
        proposed.tabIndex = 0;
        proposed.setAttribute("aria-label", "Proposed contents of " + item.path);
        proposed.textContent = item.content;
        row.append(original, proposed);
      } else {
        const binary = atob(item.content);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        const detail = document.createElement("p");
        detail.textContent = bytes.length.toLocaleString() + " bytes · SHA-256 " + Array.from(hash, n => n.toString(16).padStart(2, "0")).join("");
        row.append(detail);
      }
      list.append(row);
    }
    find("batch-review").hidden = false;
  }

  function reference(response) {
    const id = response.headers.get("X-GitHub-Request-Id");
    const request = /^[a-f\d:]{5,80}$/i.test(id || "") ? ` · Request ${id}` : "";
    return `(HTTP ${response.status}${request})`;
  }

  async function explainRejection(response) {
    // GitHub's message helps distinguish permissions, rules and rate limits. Never display its raw text.
    let reason = "";
    try {
      const error = await response.json();
      if (typeof error.message === "string") reason = error.message.toLowerCase();
    } catch { /* The status and response headers also work without a JSON body. */ }

    const code = response.status;
    let stage = "ready";
    let checkAccount = false;
    let message;
    if (code === 401) {
      message = "GitHub did not accept this token. Use a new, unexpired fine-grained token.";
    } else if (code === 429 || (code === 403 && (reason.includes("rate limit") ||
        response.headers.get("X-RateLimit-Remaining") === "0" || response.headers.has("Retry-After")))) {
      message = "GitHub rate-limited this request. Wait before trying again.";
    } else if (reason.includes("protected branch") || reason.includes("repository rule") ||
        reason.includes("pull request") || reason.includes("gh006") || reason.includes("gh013")) {
      message = "GitHub requires a different commit or branch workflow. Check the branch or pull request requirements before submitting again.";
    } else if (code === 403 && (/\bsaml\b|\bsso\b|single[- ]sign[- ]on/.test(reason) ||
        response.headers.get("X-GitHub-SSO")?.startsWith("required"))) {
      message = "GitHub requires single sign-on authorization for this request. Check the token’s authorization on GitHub.";
    } else if (code === 403) {
      checkAccount = true;
      message = reason.includes("resource not accessible by personal access token")
        ? "GitHub reports that this token lacks permission to write this file."
        : "GitHub refused this write without confirming a specific permission problem.";
    } else if (code === 404) {
      message = "GitHub could not access this repository or path. Check the selected repository on your token and the file path above.";
    } else if (code === 409 || (code === 422 && draft.baseSha === null && /sha|already exists/.test(reason))) {
      stage = "conflict";
      message = draft.baseSha === null
        ? "GitHub reported a conflict with this filename or branch. Check the file on GitHub before choosing a filename."
        : "The file or branch changed. Compare your draft with the current file on GitHub before submitting again.";
    } else {
      message = "GitHub rejected the file submission. Check the filename and contents in the editor.";
    }

    return {stage, checkAccount, message: `${message} ${reference(response)}`};
  }

  async function tokenLogin(headers, signal) {
    const response = await fetch("https://api.github.com/user", {
      method: "GET", credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
      headers, signal
    });
    if (!response.ok) return null;
    const {login} = await response.json();
    return typeof login === "string" && /^[a-z\d][a-z\d-]{0,38}$/i.test(login) ? login : null;
  }

  async function checkTokenAccount(headers, signal) {
    try {
      const login = await tokenLogin(headers, signal);
      if (login?.toLowerCase() === "linmuidanya") {
        return `GitHub authenticated @${login}. Check this token’s selected repository and Contents permission under Token setup.`;
      }
      if (login) return `GitHub authenticated @${login}. For this personal repository, create a token while signed in as @linmuidanya.`;
    } catch { /* Keep the original write refusal if the account check is unavailable. */ }
    return "The token account could not be checked. Verify the account and the settings under Token setup.";
  }

  function rememberRejection(stage) {
    try {
      draft = window.SiteSubmit.setStage(draft, stage);
      return true;
    } catch {
      return false;
    }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled || draft.stage !== "ready") return;
    if (!/^github_pat_[a-zA-Z0-9_]+$/.test(token.value.trim())) {
      token.value = "";
      status.textContent = "Enter a fine-grained personal access token created on GitHub.";
      token.focus();
      return;
    }
    try {
      // Write this before the request. A reload or lost response must not offer a blind retry.
      draft = window.SiteSubmit.setStage(draft, "attempted");
    } catch (error) {
      token.value = "";
      status.textContent = error.message;
      button.disabled = true;
      return;
    }
    button.disabled = true;
    token.disabled = true;
    document.body.dataset.submitState = "submitting";
    status.textContent = "Submitting to GitHub…";
    const headers = {
      "Accept": "application/vnd.github+json", "Authorization": `Bearer ${token.value.trim()}`,
      "X-GitHub-Api-Version": "2022-11-28"
    };
    token.value = "";
    const controller = new AbortController();
    const abort = () => controller.abort();
    let timeout = window.setTimeout(abort, batch ? 60000 : 30000);
    window.addEventListener("pagehide", abort, {once: true});
    try {
      if (batch) {
        const git = "/repos/" + repo + "/git/";
        const commit = await window.SiteBatchCommit.publish(batch, {
          request(path, options) {
            const read = options.method === "GET" && (path === git + "ref/heads/main" || path === git + "trees/" + batch.baseRevision + "?recursive=1");
            if (!read && !(options.method === "POST" && path === "/graphql")) throw new Error("Unexpected GitHub operation.");
            return fetch("https://api.github.com" + path, {...options, headers: {...headers, ...options.headers}, signal: controller.signal,
              credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer"});
          },
          async manifest() {
            const res = await fetch("/assets/published-files.json", {cache: "no-store", redirect: "error", credentials: "omit", signal: controller.signal});
            if (!res.ok) throw new Error("The published catalogue could not be checked.");
            return res.json();
          },
          beforeWrite() {
            const current = window.SiteSubmit.read();
            if (current.batchId !== draft.batchId || current.stage !== "attempted" || controller.signal.aborted) {
              throw new Error("The pending selection changed or the request expired. Review it again.");
            }
          }
        });
        showOutcome("done", commit);
        try { draft = window.SiteSubmit.setStage(draft, "done", commit); } catch { /* The confirmed commit remains visible. */ }
        await window.SiteSubmit.forgetBatch(draft.batchId);
        return;
      }
      const body = {branch: "main", message: `${draft.baseSha === null ? "Create" : "Update"} ${draft.path}`, content: encodeContent(draft.content)};
      if (draft.baseSha !== null) body.sha = draft.baseSha;
      const response = await fetch(api, {
        method: "PUT", credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
        headers: {...headers, "Content-Type": "application/json"}, signal: controller.signal, body: JSON.stringify(body)
      });
      if ([400, 401, 403, 404, 409, 422, 429].includes(response.status)) {
        // A definite 403 makes a fresh manual submission safe even if this tab reloads during diagnosis.
        const denied = response.status === 403;
        let saved;
        if (denied) {
          saved = rememberRejection("ready");
          status.textContent = `GitHub refused this write. ${reference(response)}`;
        }
        const rejection = await explainRejection(response);
        if (!denied) saved = rememberRejection(rejection.stage);
        if (rejection.stage === "conflict") {
          showOutcome("conflict");
        }
        let message = rejection.message;
        if (rejection.checkAccount) {
          status.textContent = `${message} Checking the token’s GitHub account…`;
          window.clearTimeout(timeout);
          timeout = window.setTimeout(abort, 5000);
          message += ` ${await checkTokenAccount(headers, controller.signal)}`;
        }
        if (rejection.stage === "ready") {
          document.body.dataset.submitState = "ready";
          if (saved) {
            token.disabled = false;
            button.disabled = false;
            token.focus();
          }
        }
        status.textContent = saved ? message : `${message} This tab could not save the result. Return to the editor before submitting again.`;
        return;
      }
      if (response.status === 200 || response.status === 201) {
        const {commit} = await response.json();
        if (typeof commit?.sha === "string" && /^[0-9a-f]{40}$/i.test(commit.sha)) {
          showOutcome("done", commit.sha);
          // Even if storage became unavailable, the returned commit already confirms success.
          try { draft = window.SiteSubmit.setStage(draft, "done", commit.sha); } catch { /* keep the commit link visible */ }
          return;
        }
      }
    } catch (error) {
      if (batch && (error.stage === "ready" || error.stage === "conflict")) {
        const saved = rememberRejection(error.stage);
        if (error.stage === "conflict") showOutcome("conflict");
        else {
          document.body.dataset.submitState = "ready";
          if (saved) { token.disabled = button.disabled = false; token.focus(); }
        }
        status.textContent = error.message + (saved ? "" : " Reopen the selection to restore this tab.");
        return;
      }
      // A transport error or unreadable success response can follow a completed write.
    } finally {
      window.clearTimeout(timeout);
      window.removeEventListener("pagehide", abort);
      delete headers.Authorization;
      token.value = "";
    }
    showOutcome("attempted");
  });
})();
