(() => {
  const editor = document.querySelector("[data-inline-editor]");
  if (!editor) return;
  const control = (name) => editor.querySelector(`[data-${name}]`);
  const openButton = control("open-edit");
  const panel = document.getElementById("page-edit-panel");
  const picker = control("edit-part");
  const text = control("edit-text");
  const previewDocument = control("preview-document");
  const previewBody = control("preview-body");
  const previewMetadata = control("preview-metadata");
  const metadataError = control("metadata-error");
  const status = control("edit-status");
  const submit = control("prepare-submit");
  const conflict = control("edit-conflict");
  const sources = new Map();
  const detailsGroup = control("post-details");
  const postDetails = detailsGroup && window.PostDetails && window.PostTimes && window.PostSourceFields
    ? window.PostDetails.bind(detailsGroup, editPostField) : null;

  for (const node of document.querySelectorAll("[data-edit-source]")) {
    const { path, label, baseSha, mode, source64, raw } = node.dataset;
    if (!path || sources.has(path)) continue;
    const source = source64 === undefined ? raw : new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      Uint8Array.from(atob(source64), (character) => character.charCodeAt(0))
    );
    if (typeof source !== "string") continue;
    sources.set(path, { path, label, sha: baseSha || null, source, hasMetadata: mode === "frontmatter" });
    picker.add(new Option(label, path));
  }
  if (!sources.size) return;
  editor.hidden = false;
  control("part-picker").hidden = sources.size < 2;
  if (sources.has("page-content/profile-bio.md")) picker.value = "page-content/profile-bio.md";
  const query = new URLSearchParams(location.search);
  if (sources.has(query.get("section"))) picker.value = query.get("section");
  let active, draft, timer;
  const unsaved = new Map();
  const storageKey = (path) => "page-markdown-draft:" + path;
  const pageParts = [];
  if (sources.size > 1) {
    const headings = new Set();
    for (const block of document.querySelectorAll("main .page-markdown[data-edit-source]")) {
      const section = block.closest("section,article");
      const heading = section?.querySelector(":scope > :is(h1,h2,h3,h4,h5,h6)");
      if (heading && !headings.has(heading) && (heading.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        const label = heading.textContent.trim().replace(/[\\`*_\[\]<>]/g, "\\$&");
        pageParts.push({ heading: "#".repeat(Number(heading.tagName.slice(1))) + " " + label });
        headings.add(heading);
      }
      if (sources.has(block.dataset.path)) pageParts.push({ path: block.dataset.path });
    }
  }

  function composedBody(body) {
    if (pageParts.length < 2 || !pageParts.some(part => part.path === active.path)) return body;
    return pageParts.map(part => part.heading ?? (part.path === active.path ? body : sources.get(part.path).source)).join("\n\n");
  }

  function previewParts(source) {
    if (!active.hasMetadata) return { body: source };
    const opening = /^\uFEFF?---[ \t]*(?:\r?\n|$)/.exec(source);
    if (!opening) return {
      body: source,
      error: active.path.startsWith("resources/posts/") ? "Start this post with a YAML header between two lines of three dashes (---)." : "",
    };
    const rest = source.slice(opening[0].length);
    const closing = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);
    if (!closing) return { body: "", error: "Finish the YAML header with a line containing three dashes (---)." };
    const body = rest.slice(closing.index + closing[0].length);
    if (!window.jsyaml) return { body, error: "The YAML reader could not load. Reload this page to check the metadata before submitting." };
    try {
      const yaml = rest.slice(0, closing.index);
      const metadata = (postDetails ? window.PostSourceFields.load(yaml) : window.jsyaml.load(yaml)) ?? {};
      if (Object.prototype.toString.call(metadata) !== "[object Object]") {
        return { body, error: "Write the YAML header as named fields, such as title: My note." };
      }
      return { body, metadata, yaml, headerStart: opening[0].length };
    } catch (error) {
      const where = error.mark ? ` on line ${error.mark.line + 2}, column ${error.mark.column + 1}` : "";
      return { body, error: `YAML error${where}: ${error.reason || "Check the header syntax."}` };
    }
  }

  function renderMetadata(metadata) {
    previewMetadata.replaceChildren();
    function add(parent, tag, value, className) {
      if (value == null || typeof value === "object" || value === "") return;
      const element = document.createElement(tag);
      if (className) element.className = className;
      element.textContent = value;
      parent.append(element);
    }
    if (metadata) {
      add(previewMetadata, "p", metadata.type, "eyebrow");
      add(previewMetadata, "h2", metadata.title);
      const authors = Array.isArray(metadata.authors) ? metadata.authors.filter(name => typeof name === "string").join(", ") : metadata.authors;
      add(previewMetadata, "p", authors, "math-blog-meta");
      if (postDetails) {
        const term = typeof metadata.term === "string" ? metadata.term.trim() : "";
        const knownTerm = /^(?:\d{4}[\s-]+(?:spring|summer|fall|autumn|winter)|(?:spring|summer|fall|autumn|winter)[\s-]+\d{4})$/i.test(term);
        const custom = typeof metadata.date_label === "string" ? metadata.date_label.trim() : "";
        const date = custom || window.PostTimes.format(metadata.event_time) || window.PostTimes.format(metadata.event_date);
        if (term && (date || !knownTerm)) add(previewMetadata, "p", term, "math-blog-meta");
        add(previewMetadata, "p", metadata.venue, "math-blog-meta");
        const event = date || (knownTerm ? term : detailsGroup.dataset.createdLabel);
        const modified = window.PostTimes.format(metadata.modified_time) || detailsGroup.dataset.modifiedLabel;
        if (event) add(previewMetadata, "p", "Event date " + event, "math-blog-meta");
        if (modified) add(previewMetadata, "p", "Last modified " + modified, "math-blog-meta");
        add(previewMetadata, "p", metadata.reading_time, "math-blog-meta");
        if (typeof metadata.series === "string" && metadata.series) {
          add(previewMetadata, "p", metadata.series + (metadata.series_order ? " · Part " + metadata.series_order : ""), "math-blog-meta");
        }
        const url = window.PostFields.safeLink(metadata.source_url);
        if (url) {
          const link = document.createElement("a");
          link.href = url;
          link.textContent = "Source";
          previewMetadata.append(link);
        }
      } else {
        add(previewMetadata, "p", metadata.term, "math-blog-meta");
        let date = metadata.event_date;
        if (date instanceof Date && Number.isFinite(date.getTime())) date = date.toISOString().slice(0, 10);
        const dateLabel = metadata.date_label || window.PostTimes?.format(date);
        const details = [metadata.venue, dateLabel].filter(value => typeof value === "string" && value.trim());
        if (details.length) add(previewMetadata, "p", details.join(" · "), "math-blog-meta");
      }
      add(previewMetadata, "p", metadata.description);
      const list = document.createElement("div");
      list.className = "tag-list";
      list.setAttribute("aria-label", "Tags");
      const tags = Array.isArray(metadata.tags) ? metadata.tags : [metadata.tags];
      for (const tag of tags) add(list, "span", tag, "tag");
      if (list.childElementCount) previewMetadata.append(list);
    }
    previewMetadata.hidden = !previewMetadata.childElementCount;
    // Metadata is plain text. Let MathJax process its TeX alongside the Markdown body.
    previewMetadata.classList.toggle("site-tex", /[$\\]/.test(previewMetadata.textContent));
  }

  function editedSource(previous, input) {
    // Textareas expose LF even when Git stores CRLF. Preserve the original bytes
    // outside the changed text, including a mixture of line endings.
    if (!previous.includes("\r")) return input;
    const normalized = previous.replace(/\r\n?/g, "\n");
    if (normalized === input) return previous;
    let start = 0;
    const limit = Math.min(normalized.length, input.length);
    while (start < limit && normalized[start] === input[start]) start++;
    let tail = 0;
    while (tail < limit - start && normalized[normalized.length - tail - 1] === input[input.length - tail - 1]) tail++;
    function originalOffset(offset) {
      let i = 0;
      for (let n = 0; n < offset; n++, i++) if (previous.startsWith("\r\n", i)) i++;
      return i;
    }
    const ending = previous.match(/\r\n|\r|\n/)[0];
    const newText = input.slice(start, input.length - tail).replace(/\n/g, ending);
    return previous.slice(0, originalOffset(start)) + newText + previous.slice(originalOffset(normalized.length - tail));
  }

  function showEarlierAboutDrafts() {
    if (!sources.has("page-content/about-page.md")) return;
    const earlierSections = new Map([
      ["page-content/profile-name.md", "Name"], ["page-content/profile-affiliation.md", "Affiliation"],
      ["page-content/profile-bio.md", "Bio"], ["page-content/about.md", "CV link"],
      ["page-content/research.md", "Research"], ["page-content/publications.md", "Papers and preprints"],
      ["page-content/teaching.md", "Teaching"], ["page-content/about-notes.md", "Notes"],
    ]);
    const drafts = [];
    function add(path, content, locationLabel) {
      if (!earlierSections.has(path) || typeof content !== "string" ||
          drafts.some(draft => draft.path === path && draft.content === content)) return;
      drafts.push({ path, content, label: earlierSections.get(path) + " · " + locationLabel });
    }
    for (const path of earlierSections.keys()) {
      for (const storage of ["sessionStorage", "localStorage"]) {
        try {
          const saved = JSON.parse(window[storage].getItem(storageKey(path)));
          add(path, saved?.content, storage === "sessionStorage" ? "this tab" : "this browser");
        } catch { /* Other sections and storage areas can still be available. */ }
      }
    }
    try {
      const staged = window.SiteSubmit?.read();
      if (staged && staged.stage !== "done") {
        const back = new URL(staged.returnUrl);
        if (back.origin === location.origin && ["/", "/about", "/about/", "/edit-home", "/edit-home/"].includes(back.pathname)) {
          add(staged.path, staged.content, "submission review");
        }
      }
    } catch { /* There may be no pending submission in this tab. */ }

    if (!drafts.length) return;
    const select = control("recovery-draft");
    const recoveredText = control("recovery-text");
    for (const draft of drafts) select.add(new Option(draft.label));
    recoveredText.value = drafts[0].content;
    select.addEventListener("change", () => { recoveredText.value = drafts[select.selectedIndex].content; });
    control("about-recovery").hidden = false;
  }
  showEarlierAboutDrafts();

  function loadDraft() {
    if (unsaved.has(active.path)) return unsaved.get(active.path);
    for (const storage of ["sessionStorage", "localStorage"]) {
      try {
        const saved = JSON.parse(window[storage].getItem(storageKey(active.path)));
        if (saved && typeof saved.content === "string" &&
            (saved.baseSha === null || /^[0-9a-f]{40}$/.test(saved.baseSha))) return saved;
      } catch { /* Continue with the other storage or the published source. */ }
    }
    return { content: active.source, baseSha: active.sha };
  }

  function storeDraft() {
    unsaved.set(active.path, draft);
    const key = storageKey(active.path);
    for (const storage of ["localStorage", "sessionStorage"]) {
      try {
        if (draft.content === active.source) window[storage].removeItem(key);
        else window[storage].setItem(key, JSON.stringify(draft));
        if (storage === "localStorage") {
          try { sessionStorage.removeItem(key); } catch { /* Session storage is optional. */ }
        }
        return true;
      } catch { /* Keep a tab-scoped copy if persistent storage is unavailable. */ }
    }
    return false;
  }

  function editPostField(key, value, input) {
    try {
      const content = window.PostSourceFields.update(draft.content, key, value);
      if (content === draft.content) return;
      draft = { content, baseSha: draft.baseSha };
      text.value = content;
      status.textContent = storeDraft() ? "Draft saved in this browser." : "Draft held in this tab.";
      refresh(input);
    } catch (error) {
      refresh(null, true);
      postDetails.error(error.message);
    }
  }

  function refresh(edited, force = false) {
    const stale = draft.baseSha !== active.sha && draft.content !== active.source;
    const { metadata, body, error: parseError } = previewParts(draft.content);
    const error = parseError || (metadata && postDetails && window.PostDetails.metadataProblem(metadata));
    if (postDetails) postDetails.set(metadata, parseError, edited, force);
    conflict.hidden = !stale;
    control("current-source").textContent = stale ? active.source : "";
    metadataError.textContent = error || "";
    metadataError.hidden = !error;
    submit.disabled = Boolean(error) || stale || draft.content === active.source;
    control("restore-source").disabled = draft.content === active.source;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const content = composedBody(body);
      const layout = fragment => {
        renderMetadata(metadata);
        previewBody.replaceChildren(fragment);
        const page = document.createDocumentFragment();
        page.append(previewMetadata, previewBody);
        return page;
      };
      const plain = () => previewDocument.replaceChildren(layout(document.createTextNode(content)));
      if (window.SiteMarkdown) window.SiteMarkdown.render(previewDocument, content, layout).catch(plain);
      else plain();
    }, 140);
  }

  function selectPart() {
    active = sources.get(picker.value);
    draft = loadDraft();
    if (draft.content === active.source) draft.baseSha = active.sha;
    control("metadata-help").hidden = !active.hasMetadata;
    control("edit-title").hidden = !active.hasMetadata;
    if (postDetails) detailsGroup.hidden = false;
    if (active.hasMetadata) text.setAttribute("aria-describedby", "inline-metadata-help");
    else text.removeAttribute("aria-describedby");
    text.value = draft.content;
    text.scrollTop = text.scrollLeft = 0;
    status.textContent = draft.content === active.source ? "" : "Local draft restored.";
    refresh(null, true);
  }

  function open() {
    selectPart();
    panel.hidden = false;
    openButton.setAttribute("aria-expanded", "true");
    editor.scrollIntoView({ block: "start" });
    text.focus({ preventScroll: true });
  }

  function close() {
    panel.hidden = true;
    openButton.setAttribute("aria-expanded", "false");
    openButton.focus();
  }

  openButton.addEventListener("click", () => panel.hidden ? open() : close());
  control("close-edit").addEventListener("click", close);
  picker.addEventListener("change", selectPart);
  control("edit-title").addEventListener("click", () => {
    const { yaml = "", metadata, headerStart = 0 } = previewParts(text.value);
    const line = /^(?:title|"title"|'title')[ \t]*:[ \t]*(.*)$/m.exec(yaml);
    let start = headerStart + (line?.index || 0);
    let end = start;
    if (line) {
      const raw = line[1];
      const quoted = /^"((?:\\.|[^"\\])*)"(?:[ \t]+#.*)?[ \t]*$/.exec(raw) ||
        /^'((?:''|[^'])*)'(?:[ \t]+#.*)?[ \t]*$/.exec(raw);
      const plain = raw.replace(/[ \t]+#.*$/, "").trimEnd();
      if (quoted || (typeof metadata?.title === "string" && metadata.title === plain)) {
        start += line[0].length - raw.length + (quoted ? 1 : 0);
        end = start + (quoted ? quoted[1] : plain).length;
      }
    }
    text.dispatchEvent(new CustomEvent("site-editor-write", { bubbles: true }));
    text.focus();
    text.setSelectionRange(start, end);
    status.textContent = end > start ? "Title selected in the Markdown." : "Edit the title in the YAML header.";
  });
  text.addEventListener("input", () => {
    draft = { content: editedSource(draft.content, text.value), baseSha: draft.baseSha };
    status.textContent = storeDraft() ? "Draft saved in this browser." : "Draft held in this tab.";
    refresh();
  });
  control("accept-base").addEventListener("click", () => {
    draft.baseSha = active.sha;
    storeDraft();
    refresh();
    status.textContent = "Current version accepted. Review your draft before submitting.";
  });
  control("restore-source").addEventListener("click", () => {
    if (!window.confirm("Replace this local draft with the published Markdown?")) return;
    draft = { content: active.source, baseSha: active.sha };
    storeDraft();
    text.value = draft.content;
    status.textContent = "Published text restored.";
    refresh(null, true);
  });
  submit.addEventListener("click", () => {
    if (submit.disabled || draft.baseSha !== active.sha || (postDetails && !postDetails.valid())) return;
    try {
      storeDraft();
      if (!window.SiteSubmit) throw new Error("Submission could not load. Your draft is still open.");
      const back = new URL(location.href);
      back.searchParams.set("edit", "1");
      back.searchParams.set("section", active.path);
      window.SiteSubmit.open({ path: active.path, content: draft.content, baseSha: draft.baseSha, returnUrl: back.href });
    } catch (error) { status.textContent = error.message; }
  });
  const linked = () => ["#edit-markdown", "#edit-page"].includes(location.hash);
  window.addEventListener("hashchange", () => { if (linked()) open(); });
  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href="#edit-markdown"],a[href="#edit-page"]');
    if (link) { event.preventDefault(); open(); }
  });
  if (linked() || query.get("edit") === "1") open();
})();
