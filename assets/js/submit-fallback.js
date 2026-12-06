(() => {
  "use strict";
  if (self !== top || window.opener || !window.isSecureContext) return;
  let draft;
  try {
    draft = window.SiteSubmit.read();
  } catch {
    return;
  }
  if (draft.stage === "done" || document.body.dataset.submitState === "moved") return;

  const root = "https://github.com/linmuidanya/linmuidanya.github.io";
  const parts = draft.path.split("/").map(encodeURIComponent);
  const path = parts.join("/");
  const editorLink = document.getElementById("web-edit-link");
  if (draft.baseSha === null) {
    const filename = parts.pop();
    editorLink.href = root + "/new/main/" + parts.join("/") + "?filename=" + filename;
  } else {
    editorLink.href = root + "/edit/main/" + path;
  }
  document.getElementById("web-file-history").href = root + "/commits/main/" + path;
  if (!document.body.dataset.submitState) document.body.dataset.submitState = draft.stage;
  document.getElementById("web-editor").hidden = false;

  const feedback = document.getElementById("web-copy-status");
  const manual = document.getElementById("web-manual-copy");
  document.getElementById("web-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(draft.content);
      manual.hidden = true;
      feedback.textContent = "Markdown copied.";
    } catch {
      const source = manual.querySelector("textarea");
      source.value = draft.content;
      manual.hidden = false;
      source.focus();
      source.select();
      feedback.textContent = "Use your browser’s Copy command on the selected text.";
    }
  });
})();
