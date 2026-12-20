(() => {
  "use strict";
  const editor = document.querySelector("[data-editor]");
  if (!editor) return;

  const find = name => editor.querySelector("[data-" + name + "]");
  const form = find("editor-form");
  const input = find("editor-input");
  const filename = form.elements.namedItem("filename");
  const preview = find("editor-preview");
  const outline = find("editor-outline");
  const problem = find("source-problem");
  const message = find("editor-message");
  const status = find("save-status");
  const publish = find("editor-publish");
  const download = find("editor-download");
  const reset = find("editor-reset");
  const recovery = find("draft-recovery");
  const conflict = find("editor-conflict");
  const md = window.MarkdownDocument;

  const params = new URLSearchParams(location.search);
  const path = params.get("path") || "";
  const templates = JSON.parse(editor.dataset.templates);
  const templateId = !path && Object.hasOwn(templates, params.get("template")) ? params.get("template") : "";
  const template = templates[templateId];
  const destinations = ["resources/posts", "resources/markdown", "resources/documents", "resources/images", "resources/source"];
  const fromKind = "resources/" + params.get("kind");
  const destination = path ? path.slice(0, path.lastIndexOf("/")) : template?.destination ||
    (destinations.includes(fromKind) ? fromKind : "resources/posts");
  const post = destination === "resources/posts";
  const sidecar = ["resources/images", "resources/documents", "resources/source"].includes(destination);
  const safeName = name => typeof name === "string" && name.trim() && !/^[._]|[/\\\p{Cc}\p{Bidi_Control}]|%(?:2f|5c|2e)/iu.test(name);
  const supportedPath = value => destinations.includes(value.slice(0, value.lastIndexOf("/"))) && value.endsWith(".md") && safeName(value.slice(value.lastIndexOf("/") + 1));
  const usedPaths = new Set(JSON.parse(editor.dataset.usedPaths));
  const published = JSON.parse(editor.dataset.gitDates || "{}");
  const draftPrefix = "site-editor-draft:", recoveredPrefix = "site-editor-recovered:";
  const scope = path || (templateId ? "template/" + templateId : "new/" + destination);
  const key = (params.get("resume") === "legacy" ? recoveredPrefix : draftPrefix) + scope;
  const globalKey = "site-editor-draft";
  const validSha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);

  let source = "", baseSha = null, original = null, legacyDraft, sharedOriginal, previousDates = "";
  let saveFailed = false, blockedDraft = false, timer;

  function read(key) {
    for (const storage of ["sessionStorage", "localStorage"]) {
      try {
        const value = window[storage].getItem(key);
        if (value !== null) return value;
      } catch { /* Continue with other available storage. */ }
    }
    return null;
  }
  function remove(storage, key) {
    try { window[storage].removeItem(key); } catch { /* Storage can be unavailable. */ }
  }
  function forget(key) {
    remove("sessionStorage", key);
    remove("localStorage", key);
  }
  function write(data) {
    for (const storage of ["localStorage", "sessionStorage"]) {
      try {
        window[storage].setItem(key, JSON.stringify(data));
        if (storage === "localStorage") remove("sessionStorage", key);
        return storage;
      } catch { /* Fall back to this tab when persistent storage is full. */ }
    }
    return null;
  }

  function forgetMigratedShared() {
    if (sharedOriginal && read(globalKey) === sharedOriginal) forget(globalKey);
    sharedOriginal = null;
  }
  function save() {
    if (blockedDraft) return false;
    const storage = write({source, path, destination, baseSha, filename: filename.value, previousDates});
    if (storage === "localStorage") forgetMigratedShared();
    saveFailed = !storage;
    status.textContent = storage === "localStorage" ? "Draft saved locally" : storage ? "Draft saved in this tab" : "Local saving unavailable";
    return Boolean(storage);
  }

  function setSource(text) {
    source = text;
    input.value = text;
  }
  function starter() {
    return "---\ntitle: ''\ntype: " + (post ? "Note" : "Markdown") + "\ntags: []\n" + (post ? "time: ''\nplace: ''\n" : "") + "---\n\n";
  }
  function restore() {
    for (const candidate of template ? [key] : [key, globalKey]) {
      const serialized = read(candidate);
      if (serialized === null) continue;
      try {
        const draft = JSON.parse(serialized);
        if (!draft || (draft.path || "") !== path || (!path && draft.destination !== destination)) continue;
        const raw = typeof draft.source === "string";
        const text = raw ? draft.source : window.WriterLegacy.source(draft, {path, folder: destination, template});
        previousDates = raw ? draft.previousDates || "" : window.WriterLegacy.previousDates(draft);
        if (!raw && path) legacyDraft = draft;
        filename.value = typeof draft.filename === "string" ? draft.filename : "";
        baseSha = validSha(draft.baseSha) ? draft.baseSha : null;
        if (candidate === globalKey) sharedOriginal = serialized;
        setSource(text);
        return true;
      } catch {
        if (candidate === key) {
          blockedDraft = true;
          message.textContent = "This saved draft could not be read. Its contents remain in browser storage. Reset the draft to start over.";
          return false;
        }
        // An unrelated or unreadable shared draft stays available in its original slot.
      }
    }
    return false;
  }

  function showDrafts() {
    const keys = new Set();
    for (const storage of ["localStorage", "sessionStorage"]) {
      try { for (const id of Object.keys(window[storage])) keys.add(id); } catch { /* Optional storage. */ }
    }
    const list = recovery.querySelector("ul");
    list.replaceChildren();
    for (const id of [...keys].sort()) {
      const shared = id === globalKey, recovered = id.startsWith(recoveredPrefix);
      if (!shared && !recovered && !id.startsWith(draftPrefix)) continue;
      let draft;
      try { draft = JSON.parse(read(id)); } catch { continue; }
      if (!draft || !destinations.includes(draft.destination)) continue;
      const target = shared ? draft.path || "new/" + draft.destination : id.slice((recovered ? recoveredPrefix : draftPrefix).length);
      const separate = recovered || (shared && read(draftPrefix + target) !== null);
      if ((separate ? recoveredPrefix : draftPrefix) + target === key) continue;
      const query = new URLSearchParams();
      let label;
      if (target.startsWith("template/") && Object.hasOwn(templates, target.slice(9))) {
        query.set("template", target.slice(9)); label = templates[target.slice(9)].label;
      } else if (target === "new/" + draft.destination) {
        query.set("kind", draft.destination.slice(10)); label = draft.destination;
      } else if (target === draft.path && supportedPath(target)) {
        query.set("path", target); label = target;
      } else continue;
      if (separate) query.set("resume", "legacy");
      const link = document.createElement("a");
      link.href = "?" + query.toString();
      const title = typeof draft.source === "string" ? md.parse(draft.source).metadata?.title : draft.title;
      link.textContent = (typeof title === "string" && title || draft.filename || "Untitled") + " · " + label;
      const item = document.createElement("li");
      item.append(link);
      list.append(item);
    }
    recovery.hidden = !list.childElementCount;
  }

  async function loadOriginal(restored) {
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    let bytes;
    try {
      const response = await fetch("https://raw.githubusercontent.com/" + editor.dataset.repository + "/main/" + encoded, {cache: "no-store"});
      if (!response.ok) throw new Error("Source unavailable.");
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      const cached = !restored && params.get("source") !== "github" && read("site-editor-import:" + path);
      if (!cached) throw error;
      bytes = Uint8Array.from(atob(cached), char => char.charCodeAt(0));
    }
    const blob = new Blob(["blob " + bytes.length + "\0", bytes]);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", await blob.arrayBuffer()));
    const sha = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
    return {source: new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes), sha};
  }

  const slugify = value => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "untitled";
  function fileName(metadata = {}) {
    if (path) return path.split("/").pop();
    let stem = filename.value.trim() || (typeof metadata.title === "string" ? metadata.title : "");
    stem = stem.replace(/\.md$/i, "");
    const tags = Array.isArray(metadata.tags) ? metadata.tags : [metadata.tags];
    if (!filename.value.trim() && post && tags.some(tag => typeof tag === "string" && tag.trim().toLowerCase() === "teaching") && typeof metadata.term === "string") {
      stem += "-" + metadata.term;
    }
    return (sidecar ? stem || "untitled" : slugify(stem)) + ".md";
  }

  function issue(doc) {
    if (doc.error) return doc.error;
    if ((post || !path) && !doc.hasHeader) return "Start the document with a YAML header between two lines of three dashes (---).";
    const meta = doc.metadata ?? {};
    if (post || !path) {
      const title = md.titleProblem(meta);
      if (title) return title;
    }
    const details = md.metadataProblem(meta);
    if (details) return details;
    if (!path && (sidecar || filename.value.trim()) && !safeName(filename.value.trim())) return "Enter a visible filename without a directory.";
    if (!path && post && Object.hasOwn(published, destination + "/" + fileName(meta))) return "This filename already belongs to a published post. Choose another filename.";
    if (!post) return "";
    if (path && original) return md.postAddressProblem(meta, original.metadata);
    if (!path && meta.permalink != null && meta.permalink !== "") {
      if (typeof meta.permalink !== "string" || !/^\/(?:[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]*\/)+$/u.test(meta.permalink)) return "Use a site permalink such as /talks/example/.";
      if (usedPaths.has(meta.permalink) || /^\/(?:assets|resources|page-content|publisher)(?:\/|$)/i.test(meta.permalink)) return "That permalink is already in use or reserved. Choose another address.";
    }
    return "";
  }

  function updateOutline() {
    const headings = preview.querySelectorAll(".editor-preview-body h2,.editor-preview-body h3");
    outline.replaceChildren();
    outline.hidden = !headings.length;
    if (outline.hidden) return;
    const label = document.createElement("p");
    label.className = "outline-label";
    label.textContent = "On this page";
    const list = document.createElement("ol"), counts = new Map();
    for (const heading of headings) {
      const root = slugify(heading.textContent);
      const count = counts.get(root) || 0;
      counts.set(root, count + 1);
      heading.id = root + (count ? "-" + (count + 1) : "");
      const li = document.createElement("li");
      if (heading.tagName === "H3") li.className = "outline-subitem";
      const link = document.createElement("a");
      link.href = "#" + heading.id;
      link.textContent = heading.textContent;
      li.append(link); list.append(li);
    }
    outline.append(label, list);
  }

  async function render() {
    const doc = md.parse(source);
    const meta = doc.metadata ?? {};
    const error = !path && source === starter() ? "" : issue(doc);
    problem.textContent = error;
    input.setAttribute("aria-invalid", String(Boolean(error)));
    find("preview-path").textContent = path || destination + "/" + fileName(meta);
    const history = published[path]?.sha === (original?.sha || baseSha) ? published[path] : {};
    const header = md.header(meta, history, {post});
    function layout(body) {
      const fragment = document.createDocumentFragment();
      const section = document.createElement("div");
      section.className = "editor-preview-body";
      section.append(body);
      fragment.append(header, section);
      return fragment;
    }
    try {
      await window.SiteMarkdown.render(preview, doc.body, layout);
    } catch {
      preview.replaceChildren(layout(document.createTextNode("Preview unavailable. You can still edit and download the source.")));
    }
    updateOutline();
  }

  function refreshRecovery() {
    const dates = find("previous-dates");
    dates.hidden = !previousDates;
    dates.querySelector("pre").textContent = previousDates;
  }

  async function initialize() {
    setSource(starter());
    const restored = restore();
    if (template && !restored && !blockedDraft) { location.replace(location.pathname); return; }
    showDrafts();
    refreshRecovery();
    const context = document.querySelector("[data-editor-context]");
    if (path || sidecar || destination !== "resources/posts") {
      context.hidden = false;
      context.textContent = path || destination;
    }
    if (path || sidecar) {
      const title = path ? (sidecar ? "Edit file details" : "Edit item") : "Add file details";
      const heading = context.parentElement.querySelector("h1");
      if (heading) heading.textContent = title;
      document.title = document.title.replace("Create new item", title);
    }
    find("file-options").hidden = Boolean(path);
    if (!path && sidecar) {
      find("file-options").open = true;
      find("filename-help").textContent = "Enter the matching attachment name. The writer adds .md.";
    }
    status.textContent = restored ? "Draft restored" : "New draft";
    render();
    if (blockedDraft) {
      form.inert = false;
      input.readOnly = filename.disabled = publish.disabled = download.disabled = true;
      return;
    }
    if (!path) { form.inert = false; return; }
    publish.disabled = reset.disabled = true;
    download.disabled = !restored;
    // A matching local draft is already visible. A legacy record may need the original
    // header for a lossless conversion; finish that step before accepting more edits.
    input.readOnly = !restored || Boolean(legacyDraft);
    filename.disabled = true;
    form.inert = false;
    try {
      if (!supportedPath(path)) throw new Error("Unsupported path.");
      original = await loadOriginal(restored);
      original.metadata = md.parse(original.source).metadata ?? {};
      if (!restored) {
        setSource(original.source);
        baseSha = original.sha;
        status.textContent = "Published version";
      } else if (baseSha === original.sha && legacyDraft) {
        setSource(window.WriterLegacy.source(legacyDraft, {path, folder: destination, originalSource: original.source}));
      } else if (!baseSha && source === original.source) {
        baseSha = original.sha;
      } else if (baseSha !== original.sha) {
        find("current-source").value = original.source;
        conflict.hidden = false;
        message.textContent = "Compare this draft with the current file before continuing.";
      }
      input.readOnly = download.disabled = reset.disabled = false;
      publish.disabled = !conflict.hidden;
      render();
    } catch {
      message.textContent = restored ? "Draft restored. Download it or reload when the source is available." :
        "The source could not be loaded. Reopen the file from its published page.";
      input.readOnly = !restored;
      status.textContent = restored ? "Local draft restored" : "Source unavailable";
      // If conversion with verified bytes failed, the original record must remain intact.
      if (original && legacyDraft) {
        input.readOnly = blockedDraft = true;
        reset.disabled = false;
        message.textContent = "The earlier draft could not be combined safely with the published file. Download the recovered Markdown or reset the draft.";
      }
    }
  }

  if (!md) {
    status.textContent = "The Markdown editor could not load. Reload this page.";
    return;
  }
  input.addEventListener("input", () => {
    source = md.editedSource(source, input.value);
    save();
    clearTimeout(timer);
    timer = setTimeout(render, 130);
  });
  filename.addEventListener("input", () => { save(); render(); });
  form.addEventListener("submit", event => event.preventDefault());
  recovery.addEventListener("click", event => {
    if (event.target.closest("a") && saveFailed && !save()) {
      event.preventDefault();
      message.textContent = "Download your Markdown before switching drafts. Local saving is unavailable.";
    }
  });
  find("use-current-base").addEventListener("click", () => {
    if (!original) return;
    baseSha = original.sha;
    conflict.hidden = true;
    publish.disabled = false;
    save();
    render();
    message.textContent = "Draft kept against the current version.";
  });
  publish.addEventListener("click", async () => {
    if (publish.disabled || blockedDraft || (path && (!original || baseSha !== original.sha))) return;
    const doc = md.parse(source);
    const error = issue(doc);
    if (error) {
      problem.textContent = message.textContent = error;
      input.setAttribute("aria-invalid", "true");
      if (sidecar && !filename.value.trim()) filename.focus(); else input.focus();
      return;
    }
    if (!save()) {
      message.textContent = "This browser could not save the draft. Download your Markdown before leaving.";
      return;
    }
    publish.disabled = true;
    message.textContent = "Opening submission review…";
    try {
      await window.SiteSubmit.open({path: path || destination + "/" + fileName(doc.metadata), content: source,
        baseSha: path ? baseSha : null, returnUrl: location.pathname + location.search});
    } catch (error) {
      message.textContent = error.message || "The review could not open. Your draft is still here.";
      publish.disabled = false;
    }
  });
  download.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([source], {type: "text/markdown;charset=utf-8"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName(md.parse(source).metadata);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    message.textContent = link.download + " downloaded.";
  });
  reset.addEventListener("click", () => {
    if (!window.confirm("Reset this local draft?")) return;
    forget(key);
    forgetMigratedShared();
    if (template || (path && !original)) { location.replace(template ? location.pathname : location.href); return; }
    legacyDraft = null;
    previousDates = "";
    saveFailed = blockedDraft = false;
    input.readOnly = false;
    filename.value = "";
    filename.disabled = Boolean(path);
    setSource(original?.source ?? starter());
    baseSha = original?.sha ?? null;
    status.textContent = "Draft reset";
    message.textContent = "Local draft reset.";
    download.disabled = publish.disabled = false;
    conflict.hidden = true;
    refreshRecovery();
    showDrafts();
    render();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted && !blockedDraft && conflict.hidden && (!path || original)) publish.disabled = false;
  });
  initialize();
})();
