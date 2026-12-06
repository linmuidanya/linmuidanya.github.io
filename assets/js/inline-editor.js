(() => {
  const editor = document.querySelector("[data-inline-editor]");
  if (!editor) return;
  const control = (name) => editor.querySelector(`[data-${name}]`);
  const openButton = control("open-edit");
  const panel = document.getElementById("page-edit-panel");
  const picker = control("edit-part");
  const text = control("edit-text");
  const preview = control("edit-preview");
  const status = control("edit-status");
  const submit = control("prepare-submit");
  const full = control("full-source");
  const conflict = control("edit-conflict");
  const sources = new Map();

  for (const node of document.querySelectorAll("[data-edit-source]")) {
    const { path, label, baseSha, mode, source64, raw } = node.dataset;
    if (!path || sources.has(path)) continue;
    const source = source64 === undefined ? raw : new TextDecoder().decode(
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
  const header = (value) => value.match(/^---[ \t]*\r?\n(?:[^\n]*\n)*?---[ \t]*(?:\r?\n|$)/)?.[0] || "";
  const bodyOf = (value) => active.hasMetadata ? value.slice(header(value).length) : value;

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

  function refresh() {
    const stale = draft.baseSha !== active.sha && draft.content !== active.source;
    conflict.hidden = !stale;
    control("current-source").textContent = stale ? active.source : "";
    submit.disabled = stale || draft.content === active.source;
    control("restore-source").disabled = draft.content === active.source;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const content = bodyOf(draft.content);
      if (window.SiteMarkdown) window.SiteMarkdown.render(preview, content).catch(() => { preview.textContent = content; });
      else preview.textContent = content;
    }, 140);
  }

  function selectPart() {
    active = sources.get(picker.value);
    draft = loadDraft();
    if (draft.content === active.source) draft.baseSha = active.sha;
    full.checked = false;
    control("full-toggle").hidden = !active.hasMetadata;
    text.value = bodyOf(draft.content);
    status.textContent = draft.content === active.source ? "" : "Local draft restored.";
    refresh();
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
  full.addEventListener("change", () => { text.value = full.checked ? draft.content : bodyOf(draft.content); });
  text.addEventListener("input", () => {
    const prefix = active.hasMetadata && !full.checked ? header(draft.content) : "";
    draft = { content: prefix + text.value, baseSha: draft.baseSha };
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
    text.value = full.checked ? draft.content : bodyOf(draft.content);
    status.textContent = "Published text restored.";
    refresh();
  });
  submit.addEventListener("click", () => {
    if (submit.disabled || draft.baseSha !== active.sha) return;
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
