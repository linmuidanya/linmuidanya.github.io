(() => {
  "use strict";
  const key = "mathematical-notes:submission";
  const folders = new Set(["page-content", "resources/posts", "resources/markdown", "resources/documents", "resources/images", "resources/source"]);
  const stages = new Set(["ready", "attempted", "conflict", "done"]);
  const isSha = value => typeof value === "string" && /^[0-9a-f]{40}$/i.test(value);

  function validate({path, content, baseSha, returnUrl}) {
    const slash = typeof path === "string" ? path.lastIndexOf("/") : -1;
    const name = slash < 0 ? "" : path.slice(slash + 1);
    if (path !== "resources/README.md" && (!name.endsWith(".md") || !folders.has(path?.slice(0, slash)) ||
        /^[._]/.test(name) || /[\\\p{Cc}\p{Bidi_Control}]/u.test(name) || /%(?:2f|5c|2e)/i.test(name))) {
      throw new Error("Choose a published Markdown file or a new Markdown filename in the editor.");
    }
    if (typeof content !== "string" || (baseSha !== null && !isSha(baseSha))) {
      throw new Error("Reopen the file in the editor to load its original revision before submitting.");
    }
    if (typeof returnUrl !== "string" || !returnUrl) throw new Error("The editor return link is missing.");
    const back = new URL(returnUrl, location.href);
    if (back.origin !== location.origin || back.username || back.password || !/^https?:$/.test(back.protocol)) {
      throw new Error("Return to an editor on this website.");
    }
    return {path, content, baseSha, returnUrl: back.href};
  }

  function store(record) {
    try {
      sessionStorage.setItem(key, JSON.stringify(record));
    } catch {
      throw new Error("This tab could not save the submission. Enable session storage or download your draft.");
    }
  }

  function read() {
    let raw;
    try {
      raw = sessionStorage.getItem(key);
    } catch {
      throw new Error("Session storage is unavailable. Open the editor and keep your draft there.");
    }
    if (!raw) throw new Error("Open a draft in the editor and choose Submit to GitHub to review it here.");
    const record = JSON.parse(raw);
    const payload = validate(record);
    if (!stages.has(record.stage) || (record.stage === "done" && !isSha(record.commit))) {
      throw new Error("Prepare the submission again in the editor.");
    }
    return {...payload, stage: record.stage, commit: record.commit};
  }

  window.SiteSubmit = Object.freeze({
    open(payload) {
      if (window.top !== window.self) throw new Error("Open the editor in its own tab before submitting.");
      store({...validate(payload), stage: "ready"});
      location.assign("/submit/");
    },
    read,
    setStage(record, stage, commit) {
      const current = read();
      if (Object.keys(current).some(key => current[key] !== record[key])) {
        throw new Error("The pending submission changed. Reload this page to review it.");
      }
      const next = {...record, stage, commit};
      store(next);
      return next;
    }
  });
})();
