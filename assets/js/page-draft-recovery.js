(() => {
  "use strict";

  function read(store, key) {
    try { return JSON.parse(window[store].getItem(key)); }
    catch { return null; }
  }

  const formerCv = "page-content/cv.md";
  const formerAbout = "page-content/about-page.md";
  const stores = ["sessionStorage", "localStorage"];
  const fullDraft = file => "page-markdown-document:v1:" + file;

  function pending() {
    try { return window.SiteSubmit?.read(); }
    catch { return null; }
  }

  function renamedDraft(currentSha) {
    let previous;
    for (const store of stores) {
      const saved = read(store, fullDraft(formerCv));
      if (typeof saved?.content === "string" && (saved.baseSha === null || /^[0-9a-f]{40}$/.test(saved.baseSha))) {
        previous = saved;
        break;
      }
    }
    if (!previous) {
      const staged = pending();
      if (staged?.stage !== "ready" || staged.path !== formerCv || staged.format !== "page-document-v1") return null;
      previous = staged;
    }
    const {baseSha, content} = previous;
    // The only change to these two Git blobs was the title. Never rebase a
    // draft automatically if either side has changed since that rename.
    if (baseSha === "97365477d2421a8f4586086feb6861275a3aa00e" && currentSha === "93d77a163ec8189716a8b06888f72616625093c3") {
      try {
        const parsed = window.MarkdownDocument.parse(content);
        if (parsed.error || !parsed.hasHeader) return {baseSha, content};
        const renamed = parsed.metadata.title === "Curriculum vitae"
          ? window.PostSourceFields.update(content, "title", "About") : content;
        return {baseSha: currentSha, content: renamed};
      } catch { /* Keep the original bytes available for manual reconciliation. */ }
    }
    return {baseSha, content};
  }

  function show(panel, {path, legacyPaths = []}) {
    if (!panel || !path.startsWith("page-content/")) return;
    const paths = new Set([path, ...legacyPaths]);
    const about = path === "page-content/about.md";
    if (about) {
      paths.add(formerCv);
      paths.add(formerAbout);
      for (const name of ["profile-name", "profile-affiliation", "profile-bio", "about", "research", "publications", "teaching", "participation", "about-notes"]) {
        paths.add("page-content/" + name + ".md");
      }
    }
    const entries = [];
    function add(file, text, from) {
      if (typeof text !== "string" || entries.some(e => e.file === file && e.text === text)) return;
      entries.push({file, text, from});
    }
    for (const file of paths) {
      for (const store of stores) {
        const previous = read(store, "page-markdown-draft:" + file);
        add(file, previous?.content, store === "sessionStorage" ? "this tab" : "this browser");
      }
    }
    if (about) {
      for (const file of [formerAbout, formerCv]) {
        for (const store of stores) {
          const saved = read(store, fullDraft(file));
          const label = file === formerAbout ? "former About page" : "former CV page";
          add(file, saved?.content, label + (store === "sessionStorage" ? " · this tab" : " · this browser"));
        }
      }
      for (const store of stores) {
        const previous = read(store, "homepage-editor-draft");
        if (!previous || typeof previous !== "object") continue;
        for (const name of ["title", "eyebrow", "introduction", "resources_label", "resources_title", "recent_label", "recent_title"]) {
          if (previous[name]) add(name, previous[name], "earlier homepage editor");
        }
      }
    }
    for (const file of paths) {
      for (const store of stores) {
        const archive = read(store, "page-markdown-recovery:" + file);
        if (Array.isArray(archive)) for (const item of archive) {
          if (item?.file === file) add(file, item.text, "earlier submission");
        }
      }
    }
    const staged = pending();
    if (staged && staged.stage !== "done" && paths.has(staged.path) &&
        (staged.format !== "page-document-v1" || (about && [formerAbout, formerCv].includes(staged.path)))) {
      add(staged.path, staged.content, "submission review");
    }

    const list = panel.querySelector("[data-recovered-drafts]");
    list.replaceChildren();
    for (const entry of entries) {
      const item = document.createElement("details");
      const label = document.createElement("summary");
      label.textContent = entry.file + " · " + entry.from;
      const source = document.createElement("pre");
      source.tabIndex = 0;
      source.textContent = entry.text;
      item.append(label, source);
      list.append(item);
    }
    panel.hidden = entries.length === 0;
  }

  window.SiteDraftRecovery = {show, renamedDraft};
})();
