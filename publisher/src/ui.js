import {REPO, SITE_ORIGIN} from "./policy.js";

const entities = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
const escape = value => String(value ?? "").replace(/[&<>"']/g, character => entities[character]);

function document(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${escape(title)} · Mathematical Notes</title>
<style>body{max-width:46rem;margin:2.5rem auto;padding:0 1.2rem;color:#1a2431;background:#fff;font:1rem/1.5 system-ui,sans-serif}h1,h2{line-height:1.2}h2{font-size:1.15rem}a{color:#164bb6;text-underline-offset:.15em}dl{border-block:1px solid #d4dce6;padding:.8rem 0;display:grid;grid-template-columns:auto 1fr;gap:.3rem 1rem}dd{margin:0;overflow-wrap:anywhere}pre{background:#f4f6fa;padding:1rem;max-height:24rem;overflow:auto}button{border:0;border-radius:.3rem;padding:.65rem .95rem;color:white;background:#164bb6;font:650 1rem system-ui;cursor:pointer}form{display:inline-block;margin:.2rem .5rem .2rem 0}.secondary{background:#e7edf5;color:#263750}:focus-visible{outline:3px solid #2463d4;outline-offset:3px}</style></head>
<body><main>${body}</main></body></html>`;
}

function action(path, label, csrf, nonce, secondary = false) {
  return `<form method="post" action="${path}"><input type="hidden" name="csrf" value="${escape(csrf)}">
${nonce ? `<input type="hidden" name="nonce" value="${escape(nonce)}">` : ""}
<button${secondary ? ' class="secondary"' : ""}>${escape(label)}</button></form>`;
}

function batchReview(draft) {
  if (draft.kind === "settings") {
    return "<h2>Proposed site settings</h2>" + draft.files.map(file =>
      `<section><h3><code>${escape(file.path)}</code></h3><p>Original Git blob <code>${escape(file.baseSha)}</code></p>
<pre tabindex="0"><code>${escape(file.content)}</code></pre></section>`).join("");
  }
  if (draft.kind === "upload") {
    return `<h2>Upload ${draft.files.length} ${draft.files.length === 1 ? "file" : "files"}</h2>
<ul>${draft.files.map(file => `<li><code>${escape(file.path)}</code> · ${file.bytes} bytes
<details><summary>SHA-256 checksum</summary><code>${escape(file.digest)}</code></details></li>`).join("")}</ul>`;
  }
  const items = draft.items.map(item => {
    const files = item.files.map(file => {
      const path = file.path.split("/").map(encodeURIComponent).join("/");
      return `<li>${escape(file.role)} · <a href="https://github.com/${REPO}/blob/${escape(draft.baseRevision)}/${escape(path)}"><code>${escape(file.path)}</code></a>
<details><summary>Original Git blob</summary><code>${escape(file.baseSha)}</code></details></li>`;
    });
    return `<li>${escape(item.title)}<ul>${files.join("")}</ul></li>`;
  });
  return `<h2>Delete ${items.length} published ${items.length === 1 ? "item" : "items"}</h2><ul>${items.join("")}</ul>`;
}

export function reviewPage({draft, login, csrf, nonce, stage = "ready", message, commit}) {
  const back = draft?.returnUrl || `${SITE_ORIGIN}/manage/`;
  const parts = [`<a href="${escape(back)}">Back to website</a><h1>GitHub publisher</h1>`];
  if (login) parts.push(`<p>Signed in as <strong>@${escape(login)}</strong></p>`);
  if (message) parts.push(`<p role="status">${escape(message)}</p>`);
  if (draft) {
    parts.push(`<dl><dt>Repository</dt><dd><code>${REPO}</code></dd><dt>Branch</dt><dd><code>main</code></dd>`);
    if (draft.kind) {
      parts.push(`<dt>Reviewed revision</dt><dd><code>${escape(draft.baseRevision)}</code></dd></dl>`, batchReview(draft));
    } else {
      parts.push(`<dt>${draft.baseSha === null ? "Create" : "Update"}</dt><dd><code>${escape(draft.path)}</code></dd></dl>
<h2>File contents</h2><pre tabindex="0"><code>${escape(draft.content)}</code></pre>`);
    }
    if (stage === "ready") {
      const labels = {delete: "Delete selected files", upload: "Publish uploads", settings: "Publish settings"};
      const label = labels[draft.kind] || "Publish to GitHub";
      parts.push(login ? action("/publish", label, csrf, nonce)
        : action("/login", "Sign in with GitHub", csrf));
    } else if (stage === "done" && /^[a-f0-9]{40}$/i.test(commit || "")) {
      parts.push(`<p><a href="https://github.com/${REPO}/commit/${commit}">View commit on GitHub</a></p>`);
    } else if (draft.kind) {
      parts.push(`<p><a href="https://github.com/${REPO}/commits/main/">Check main branch history on GitHub</a></p>`);
    } else {
      const path = draft.path.split("/").map(encodeURIComponent).join("/");
      parts.push(`<p><a href="https://github.com/${REPO}/commits/main/${escape(path)}">Check file history on GitHub</a></p>`);
    }
  } else {
    parts.push(`<p>Open a draft in the website editor to review it here.</p>`);
  }
  if (login) parts.push(action("/logout", "Sign out", csrf, null, true));
  return document("GitHub publisher", parts.join("\n"));
}

export function errorPage(message) {
  return document("Publisher", `<h1>GitHub publisher</h1><p>${escape(message)}</p><p><a href="/review">Return to review</a> · <a href="${SITE_ORIGIN}/manage/">Back to website</a></p>`);
}
