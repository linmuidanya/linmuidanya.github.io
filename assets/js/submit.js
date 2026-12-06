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
    find("authorization").replaceChildren();
    if (stage === "done") {
      status.textContent = "GitHub committed this file. The site will update after the Pages build.";
      const link = find("commit");
      link.href = `https://github.com/${repo}/commit/${commit}`;
      link.hidden = false;
    } else {
      status.textContent = stage === "conflict"
        ? "GitHub rejected this revision or filename. Check the latest file, then reopen the editor to reconcile your draft or choose a new filename."
        : "The result of the submission is unconfirmed. Check the file history on GitHub before preparing another submission. Your draft is available in the editor.";
      history.hidden = false;
    }
  }

  // A restored document must consult the persisted attempt before it can accept credentials again.
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  if (draft.stage !== "ready") {
    showOutcome(draft.stage, draft.commit);
    return;
  }
  const authorization = find("authorization");
  authorization.append(find("credentials").content.cloneNode(true));
  const form = authorization.querySelector("form");
  const token = find("token");
  const button = form.querySelector("button");
  window.addEventListener("pagehide", () => { token.value = ""; });

  function encodeContent(content) {
    const bytes = new TextEncoder().encode(content);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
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
    status.textContent = "Submitting to GitHub…";
    try {
      const request = fetch(api, {
        method: "PUT", credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
        headers: {
          "Accept": "application/vnd.github+json", "Content-Type": "application/json",
          "Authorization": `Bearer ${token.value.trim()}`, "X-GitHub-Api-Version": "2022-11-28"
        },
        body: JSON.stringify(body)
      });
      token.value = "";
      const response = await request;
      if ([401, 403, 429].includes(response.status)) {
        draft = window.SiteSubmit.setStage(draft, "ready");
        token.disabled = false;
        button.disabled = false;
        status.textContent = response.status === 429
          ? "GitHub rate-limited the request. Wait before trying again."
          : "GitHub denied the request. Check token expiration, repository access, Contents write permission, and main branch rules.";
        token.focus();
        return;
      }
      if ([404, 409, 422].includes(response.status)) {
        draft = window.SiteSubmit.setStage(draft, "conflict");
        showOutcome("conflict");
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
      token.value = "";
    }
    showOutcome("attempted");
  });
})();
