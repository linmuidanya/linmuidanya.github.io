(() => {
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
  const encodedPath = draft.path.split("/").map(encodeURIComponent).join("/");
  const api = `https://api.github.com/repos/${repo}/contents/${encodedPath}`;
  const history = find("history");
  history.href = `https://github.com/${repo}/commits/main/${encodedPath}`;
  find("back").href = draft.returnUrl;
  find("back").textContent = "Back to editor";
  find("path").textContent = draft.path;
  find("operation").textContent = draft.baseSha === null ? "Create file" : "Update file";
  find("content").textContent = draft.content;
  find("review").hidden = false;

  function showOutcome(stage, commit) {
    document.body.dataset.submitState = stage;
    find("authorization").replaceChildren();
    if (stage === "done") {
      status.textContent = "GitHub committed this file. The site will update after the Pages build.";
      const link = find("commit");
      link.href = `https://github.com/${repo}/commit/${commit}`;
      link.hidden = false;
    } else {
      find("web-editor").open = true;
      status.textContent = stage === "conflict"
        ? "GitHub rejected this revision or filename. Check the latest file, then reopen the editor to reconcile your draft or choose a new filename."
        : "The result of the submission is unconfirmed. Check the file history on GitHub before preparing another submission. Your draft is available in the editor.";
      history.hidden = false;
    }
  }

  // A restored document must consult the persisted attempt before it can accept credentials again.
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  // A draft left open on the old About editor still points at a shared CV/profile file.
  const returnPath = new URL(draft.returnUrl).pathname;
  const previousAbout = ["/", "/about", "/about/", "/edit-home", "/edit-home/"].includes(returnPath) &&
    draft.path.startsWith("page-content/") && draft.path !== "page-content/about-page.md";
  if (previousAbout && draft.stage !== "done") {
    document.body.dataset.submitState = "moved";
    status.textContent = "About now uses one Markdown file. Return to the About editor and copy your earlier section draft into the full page.";
    find("back").textContent = "Return to the About editor";
    find("back").href = "/?edit=1";
    if (draft.stage === "attempted") {
      status.textContent += " Check the file history first to see if your previous submission succeeded.";
      history.hidden = false;
    }
    return;
  }
  if (draft.stage !== "ready") {
    showOutcome(draft.stage, draft.commit);
    return;
  }
  const authorization = find("authorization");
  authorization.append(find("credentials").content.cloneNode(true));
  const form = authorization.querySelector("form");
  const token = find("token");
  const button = form.querySelector('button[type="submit"]');
  window.addEventListener("pagehide", () => { token.value = ""; });

  function encodeContent(content) {
    const bytes = new TextEncoder().encode(content);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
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
      message = "GitHub requires a different commit or branch workflow. Open the draft on GitHub to review its branch and pull request options.";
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
      message = "GitHub rejected the file submission. Check the filename and contents, or review the draft in GitHub’s editor.";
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
        return `GitHub authenticated @${login}. Check this token’s selected repository and Contents permission in the settings above.`;
      }
      if (login) return `GitHub authenticated @${login}. For this personal repository, create a token while signed in as @linmuidanya.`;
    } catch { /* Keep the original write refusal if the account check is unavailable. */ }
    return "The token account could not be checked. Verify the account and token settings above.";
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
    const body = {
      branch: "main",
      message: `${draft.baseSha === null ? "Create" : "Update"} ${draft.path}`,
      content: encodeContent(draft.content)
    };
    if (draft.baseSha !== null) body.sha = draft.baseSha;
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
    let timeout = window.setTimeout(abort, 30000);
    window.addEventListener("pagehide", abort, {once: true});
    try {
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
        } else {
          find("web-editor").open = true;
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
    } catch {
      // A transport error or unreadable success response can follow a completed write.
    } finally {
      window.clearTimeout(timeout);
      window.removeEventListener("pagehide", abort);
      delete headers.Authorization;
      token.value = "";
    }
    showOutcome("attempted");
  });
  window.SiteSubmitAccount?.(form, tokenLogin);
})();
