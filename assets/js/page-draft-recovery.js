(() => {
  "use strict";

  function read(store, key) {
    try { return JSON.parse(window[store].getItem(key)); }
    catch { return null; }
  }

  function show(panel, {path, legacyPaths = []}) {
    if (!panel || !path.startsWith("page-content/")) return;
    const paths = new Set([path, ...legacyPaths]);
    const about = path === "page-content/about-page.md";
    if (about) {
      for (const name of ["profile-name", "profile-affiliation", "profile-bio", "about", "research", "publications", "teaching", "participation", "about-notes"]) {
        paths.add("page-content/" + name + ".md");
      }
    }
    const entries = [];
    const stores = ["sessionStorage", "localStorage"];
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
    if (about || path === "page-content/cv.md") {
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
    let staged;
    try { staged = window.SiteSubmit?.read(); } catch { /* No readable submission in this tab. */ }
    if (staged && staged.stage !== "done" && staged.format !== "page-document-v1" && paths.has(staged.path)) {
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

  window.SiteDraftRecovery = {show};
})();
