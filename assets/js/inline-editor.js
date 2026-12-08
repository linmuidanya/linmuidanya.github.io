(() => {
  "use strict";
  const editor = document.querySelector("[data-inline-editor]");
  const marker = document.querySelector("main [data-edit-source]");
  if (!editor || !marker || !window.MarkdownDocument) return;

  const {path, baseSha, source64, raw, mode} = marker.dataset;
  const original = source64 === undefined ? raw : new TextDecoder("utf-8", {ignoreBOM: true}).decode(
    Uint8Array.from(atob(source64), ch => ch.charCodeAt(0))
  );
  if (!path || typeof original !== "string") return;
  const isPage = mode === "page";
  // The Library guide previously stored its complete Markdown, including front matter.
  // Only sources that used the old page-section editor need a fresh draft namespace.
  const sectionMigration = isPage && path.startsWith("page-content/");
  const renamedAbout = isPage && path === "page-content/about.md";
  const isPost = path.startsWith("resources/posts/");
  const publishedSha = baseSha || null;
  const history = {createdDay: editor.dataset.createdDay, created: editor.dataset.created, modified: editor.dataset.modified};
  const storageKey = (sectionMigration ? "page-markdown-document:v1:" : "page-markdown-draft:") + path;
  const control = name => editor.querySelector(`[data-${name}]`);
  const openButton = control("open-edit");
  const panel = document.getElementById("page-edit-panel");
  const text = control("edit-text");
  const preview = control("preview-document");
  const metadataError = control("metadata-error");
  const status = control("edit-status");
  const submit = control("prepare-submit");
  const conflict = control("edit-conflict");
  const documentApi = window.MarkdownDocument;
  const originalPostMetadata = isPost ? documentApi.parse(original).metadata || {} : null;
  const widgets = new Map();
  const previewIdPrefix = "page-edit-" + crypto.getRandomValues(new Uint32Array(2)).join("-") + "-";
  for (const node of document.querySelectorAll("main [data-page-widget], main template[data-page-widget-template]")) {
    if (!editor.contains(node)) widgets.set(node.dataset.pageWidget || node.dataset.pageWidgetTemplate, node);
  }
  const resource = marker.closest(".resource-article");
  const originalLink = resource?.querySelector(".resource-actions a.button-primary");
  const image = resource?.querySelector(".resource-viewer-image img");
  let draft, busy = false, volatileDraft = false, timer;
  let renderRevision = 0;

  function loadDraft() {
    for (const store of ["sessionStorage", "localStorage"]) {
      try {
        const saved = JSON.parse(window[store].getItem(storageKey));
        if (renamedAbout && saved?.restoredPublished === true) return {content: original, baseSha: publishedSha};
        if (saved && typeof saved.content === "string" && (saved.baseSha === null || /^[0-9a-f]{40}$/.test(saved.baseSha))) return saved;
      } catch { /* The other storage may still be available. */ }
    }
    if (renamedAbout) {
      const previous = window.SiteDraftRecovery?.renamedDraft(publishedSha);
      if (previous) return previous;
    }
    return {content: original, baseSha: publishedSha};
  }

  function storeDraft() {
    const changed = draft.content !== original;
    let saved = false;
    for (const store of ["localStorage", "sessionStorage"]) {
      try {
        if (!saved && (changed || renamedAbout)) {
          // A deliberate reset must not import the earlier CV draft again on reload.
          window[store].setItem(storageKey, JSON.stringify(changed ? draft : {restoredPublished: true}));
        } else window[store].removeItem(storageKey);
        saved = true;
      } catch { /* Try a tab-local draft when persistent storage is unavailable. */ }
    }
    volatileDraft = changed && !saved;
    return saved;
  }

  window.addEventListener("beforeunload", event => {
    if (volatileDraft) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  function documentProblem(parsed) {
    if (parsed.error) return parsed.error;
    if ((isPage || isPost) && !parsed.hasHeader) return "Start the document with a YAML header between two lines of three dashes (---).";
    if (isPage || isPost) {
      const title = documentApi.titleProblem(parsed.metadata);
      if (title) return title;
    }
    if (!isPost) return "";
    return documentApi.metadataProblem(parsed.metadata) || documentApi.postAddressProblem(parsed.metadata, originalPostMetadata);
  }

  // Follow the same standalone markers and fenced-code rules as PageDocument.with_slots.
  // The Markdown remains a single document, so references and math can span widgets.
  function prepareWidgets(body) {
    const placements = new Map();
    const placed = new Set();
    const prefix = "page-slot-" + crypto.getRandomValues(new Uint32Array(3)).join("-") + "-";
    let fence = "";
    const source = body.split(/\r?\n/).map(line => {
      const boundary = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence) {
        if (boundary && boundary[1][0] === fence[0] && boundary[1].length >= fence.length && !boundary[2].trim()) fence = "";
        return line;
      }
      if (boundary) { fence = boundary[1]; return line; }
      const key = /^ {0,3}<!-- widget: ([a-z0-9-]+) -->[ \t]*$/.exec(line)?.[1];
      if (!key) return line;
      if (placed.has(key) || !widgets.has(key)) return "";
      placed.add(key);
      const slot = prefix + placements.size;
      placements.set(slot, key);
      return '\n<div class="' + slot + '"></div>\n';
    }).join("\n");
    return {source, placements};
  }

  function previewWidget(key) {
    const originalWidget = widgets.get(key);
    const block = document.createElement("div");
    block.dataset.previewWidget = key;
    block.className = "site-tex";
    const source = originalWidget.content || originalWidget;
    for (const child of source.childNodes) block.append(child.cloneNode(true));
    // MathJax has already typeset some reader widgets. Put their original TeX into
    // the preview's separate MathJax document so its SVG glyph IDs stay independent.
    if (block.querySelector("mjx-container")) {
      const mathItems = window.MathJax?.startup?.document?.getMathItemsWithin(originalWidget) || [];
      const byRoot = new Map(Array.from(mathItems, item => [item.typesetRoot, item]));
      const originals = [...source.querySelectorAll("mjx-container")];
      block.querySelectorAll("mjx-container").forEach((node, index) => {
        const item = byRoot.get(originals[index]);
        const tex = item?.math ?? node.querySelector('g[data-mml-node="math"]')?.getAttribute("data-latex");
        if (typeof tex !== "string") return;
        const display = item ? item.display : node.getAttribute("display") === "true";
        const enclosed = display ? "\\[" + tex + "\\]" : "\\(" + tex + "\\)";
        node.replaceWith(document.createTextNode(display && /^\\begin\{/.test(tex) ? tex : enclosed));
      });
    }
    // Only the published page should mount live tools, discussions, and editable inputs.
    for (const node of block.querySelectorAll("script,style,link,iframe,object,embed,form,input,button,textarea,select,dialog,template,noscript")) node.remove();
    for (const node of block.querySelectorAll("*")) {
      for (const {name} of [...node.attributes]) {
        if (/^(?:id$|name$|for$|data-|on|aria-(?:controls|labelledby|describedby)$|contenteditable$)/i.test(name)) node.removeAttribute(name);
      }
    }
    return block;
  }

  function scopeAnchors(article) {
    const ids = new Map();
    for (const node of article.querySelectorAll("[id], a[name]")) {
      for (const key of ["id", "name"]) {
        const id = node.getAttribute(key);
        if (!id) continue;
        const scoped = previewIdPrefix + id;
        ids.set(id, scoped);
        node.setAttribute(key, scoped);
      }
    }
    for (const link of article.querySelectorAll('a[href^="#"]')) {
      const target = link.getAttribute("href").slice(1);
      try {
        const scoped = ids.get(decodeURIComponent(target));
        if (scoped) link.setAttribute("href", "#" + encodeURIComponent(scoped));
      } catch { /* Keep the published link if the fragment is not URL-encoded text. */ }
    }
    for (const node of article.querySelectorAll("[aria-labelledby], [aria-describedby]")) {
      for (const key of ["aria-labelledby", "aria-describedby"]) {
        if (!node.hasAttribute(key)) continue;
        const refs = node.getAttribute(key).split(/\s+/).map(id => ids.get(id) || id);
        node.setAttribute(key, refs.join(" "));
      }
    }
  }

  function render(parsed, revision) {
    const metadata = parsed.metadata || {};
    const body = parsed.body;
    const prepared = isPage ? prepareWidgets(body) : null;
    const source = prepared?.source ?? body;
    const layout = fragment => {
      const output = document.createDocumentFragment();
      const header = documentApi.header(isPage ? {title: metadata.title} : metadata, history, {
        post: isPost, heading: "h2", className: "inline-preview-metadata",
        titleFallback: isPage ? "" : editor.dataset.title
      });
      header.dataset.previewMetadata = "";
      if (renamedAbout) {
        for (const field of ["name", "affiliation"]) {
          if (typeof metadata[field] !== "string" || !metadata[field].trim()) continue;
          const el = document.createElement("p");
          el.className = "academic-" + field;
          el.textContent = metadata[field];
          if (/[$\\]/.test(el.textContent)) el.classList.add("site-tex");
          header.append(el);
        }
      }
      if (originalLink && !resource.classList.contains("resource-kind-markdown")) {
        const link = originalLink.cloneNode(false);
        link.className = "text-link";
        link.textContent = "Open original";
        header.append(link);
      }
      const article = document.createElement("div");
      article.dataset.previewBody = "";
      if (image) {
        const thumbnail = image.cloneNode(false);
        thumbnail.className = "inline-preview-image";
        thumbnail.alt = typeof metadata.title === "string" ? metadata.title : image.alt;
        article.append(thumbnail);
      }
      article.append(fragment);
      scopeAnchors(article);
      if (prepared) {
        for (const [slot, key] of prepared.placements) article.querySelector("." + slot)?.replaceWith(previewWidget(key));
      }
      output.append(header, article);
      return output;
    };
    const plain = () => {
      if (revision === renderRevision) preview.replaceChildren(layout(document.createTextNode(parsed.body)));
    };
    if (window.SiteMarkdown) window.SiteMarkdown.render(preview, source, layout).catch(plain);
    else plain();
  }

  function refresh() {
    const parsed = documentApi.parse(draft.content);
    const problem = documentProblem(parsed);
    const stale = draft.content !== original && draft.baseSha !== publishedSha;
    conflict.hidden = !stale;
    control("current-source").textContent = stale ? original : "";
    metadataError.textContent = problem;
    metadataError.hidden = !problem;
    const help = control("metadata-help");
    help.textContent = !parsed.hasHeader && !isPage && !isPost
      ? "To set a title, start with a YAML header containing a title field between two lines of three dashes (---)."
      : "Change the title and other details between the two --- lines. Write the page text below them.";
    submit.disabled = busy || Boolean(problem) || stale || draft.content === original;
    control("restore-source").disabled = busy || draft.content === original;
    const revision = ++renderRevision;
    clearTimeout(timer);
    timer = setTimeout(() => render(parsed, revision), 100);
  }

  function open() {
    if (draft === undefined) draft = loadDraft();
    if (draft.content === original) draft.baseSha = publishedSha;
    text.value = draft.content;
    if (sectionMigration) {
      const legacyPaths = JSON.parse(marker.dataset.legacyPaths || "[]");
      window.SiteDraftRecovery?.show(control("draft-recovery"), {path, legacyPaths});
    }
    status.textContent = draft.content === original ? "" : "Local draft restored.";
    panel.hidden = false;
    openButton.setAttribute("aria-expanded", "true");
    editor.scrollIntoView({block: "start"});
    text.focus({preventScroll: true});
    refresh();
  }
  function close() {
    panel.hidden = true;
    openButton.setAttribute("aria-expanded", "false");
    openButton.focus();
  }
  openButton.addEventListener("click", () => panel.hidden ? open() : close());
  control("close-edit").addEventListener("click", close);
  text.addEventListener("input", () => {
    draft.content = documentApi.editedSource(draft.content, text.value);
    if (draft.content === original) draft.baseSha = publishedSha;
    status.textContent = storeDraft() ? "Draft saved in this browser." : "Draft held in this tab.";
    refresh();
  });
  control("accept-base").addEventListener("click", () => {
    draft.baseSha = publishedSha;
    storeDraft();
    status.textContent = "Current version accepted. Review your draft before submitting.";
    refresh();
  });
  control("restore-source").addEventListener("click", () => {
    if (!window.confirm("Replace this local draft with the published Markdown?")) return;
    draft = {content: original, baseSha: publishedSha};
    text.value = original;
    const saved = storeDraft();
    status.textContent = saved ? "Published text restored." : "Published text restored in this tab. Browser storage is unavailable.";
    refresh();
  });
  submit.addEventListener("click", async () => {
    if (submit.disabled || busy || draft.baseSha !== publishedSha) return;
    busy = true;
    submit.disabled = true;
    try {
      if (!storeDraft()) throw new Error("Browser storage is unavailable. Copy your Markdown or enable storage before opening review.");
      if (!window.SiteSubmit) throw new Error("Submission could not load. Your draft is still open.");
      const back = new URL(location.href);
      if (renamedAbout) back.pathname = "/about/";
      back.searchParams.delete("section");
      back.searchParams.set("edit", "1");
      status.textContent = "Opening submission review…";
      const payload = {path, content: draft.content, baseSha: draft.baseSha, returnUrl: back.href};
      if (sectionMigration) payload.format = "page-document-v1";
      await window.SiteSubmit.open(payload);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      refresh();
    }
  });
  const linked = () => ["#edit-markdown", "#edit-page"].includes(location.hash);
  window.addEventListener("hashchange", () => { if (linked()) open(); });
  document.addEventListener("click", event => {
    if (event.target.closest('a[href="#edit-markdown"],a[href="#edit-page"]')) {
      event.preventDefault();
      open();
    }
  });
  editor.hidden = false;
  if (linked() || new URLSearchParams(location.search).get("edit") === "1") open();
})();
