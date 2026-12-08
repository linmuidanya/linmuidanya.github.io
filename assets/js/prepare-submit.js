(() => {
  "use strict";
  const key = "mathematical-notes:submission";
  const folders = new Set(["page-content", "resources/posts", "resources/markdown", "resources/documents", "resources/images", "resources/source"]);
  const stages = new Set(["ready", "attempted", "conflict", "done"]);
  const isSha = value => typeof value === "string" && /^[0-9a-f]{40}$/i.test(value);
  const isBatch = value => ["upload", "delete", "settings"].includes(value?.kind);

  const retiredProfile = path => path === "page-content/cv.md" || path === "page-content/about-page.md";

  function backLink(value) {
    if (typeof value !== "string" || !value) throw new Error("The editor return link is missing.");
    const back = new URL(value, location.href);
    if (back.origin !== location.origin || back.username || back.password || !/^https?:$/.test(back.protocol)) {
      throw new Error("Return to an editor on this website.");
    }
    return back.href;
  }

  function validate({path, content, baseSha, returnUrl, format}) {
    const slash = typeof path === "string" ? path.lastIndexOf("/") : -1;
    const name = slash < 0 ? "" : path.slice(slash + 1);
    if (path !== "resources/README.md" && (!name.endsWith(".md") || !folders.has(path?.slice(0, slash)) ||
        /^[._]/.test(name) || /[\\\p{Cc}\p{Bidi_Control}]/u.test(name) || /%(?:2f|5c|2e)/i.test(name))) {
      throw new Error("Choose a published Markdown file or a new Markdown filename in the editor.");
    }
    if (typeof content !== "string" || (baseSha !== null && !isSha(baseSha))) {
      throw new Error("Reopen the file in the editor to load its original revision before submitting.");
    }
    const payload = {path, content, baseSha, returnUrl: backLink(returnUrl)};
    if (path.startsWith("page-content/") && format === "page-document-v1") payload.format = format;
    return payload;
  }

  // sessionStorage holds the per-tab receipt. IndexedDB can hold ordinary research PDFs.
  function batches(mode, action) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("mathematical-notes-batches", 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore("batches", {keyPath: "id"}).createIndex("expires", "expires");
      };
      open.onblocked = open.onerror = () => reject(new Error("The browser could not open local batch storage."));
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("batches", mode);
        const store = tx.objectStore("batches");
        const request = action(store);
        tx.oncomplete = () => { db.close(); resolve(request.result); };
        tx.onabort = tx.onerror = () => { db.close(); reject(new Error("The browser could not save or load this batch. Check available browser storage.")); };
      };
    });
  }
  const forget = id => batches("readwrite", store => store.delete(id)).catch(() => {});

  async function stageBatch(payload) {
    const {returnUrl, ...input} = payload;
    const batch = globalThis.SiteBatch.validate(input);
    const back = backLink(returnUrl);
    const id = crypto.randomUUID();
    const now = Date.now();
    let previous;
    try { previous = JSON.parse(sessionStorage.getItem(key)); } catch { /* store() reports a blocked tab. */ }
    await batches("readwrite", store => {
      const stale = store.index("expires").openKeyCursor(IDBKeyRange.upperBound(now));
      stale.onsuccess = () => { if (stale.result) { store.delete(stale.result.primaryKey); stale.result.continue(); } };
      return store.put({id, batch, expires: now + 24 * 60 * 60 * 1000});
    });
    try {
      store({kind: batch.kind, baseRevision: batch.baseRevision, batchId: id, returnUrl: back, stage: "ready"});
    } catch (error) { await forget(id); throw error; }
    if (previous?.batchId) await forget(previous.batchId);
    location.assign("/submit/");
  }

  // Old section and retired profile reviews can be the only copy of their text.
  // Archive them by their original path before replacing the per-tab receipt.
  function retainSection() {
    let previous;
    try { previous = read(); } catch { return; }
    if (previous.stage === "done" || !previous.path?.startsWith("page-content/") ||
        (previous.format && !retiredProfile(previous.path))) return;
    const archiveKey = "page-markdown-recovery:" + previous.path;
    for (const storeName of ["localStorage", "sessionStorage"]) {
      try {
        const area = window[storeName];
        const archive = JSON.parse(area.getItem(archiveKey) || "[]");
        if (!Array.isArray(archive)) continue;
        if (!archive.some(item => item?.file === previous.path && item.text === previous.content)) {
          archive.push({file: previous.path, text: previous.content});
          area.setItem(archiveKey, JSON.stringify(archive));
        }
        return;
      } catch { /* Try the other browser store. */ }
    }
    throw new Error("This browser could not preserve an earlier section draft. Open the current submission review and save its text before continuing.");
  }

  function store(record) {
    if (record.stage === "ready") retainSection();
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
    let payload;
    if (isBatch(record)) {
      if (typeof record.batchId !== "string" || !/^[\da-f-]{36}$/i.test(record.batchId) || !isSha(record.baseRevision)) {
        throw new Error("Reopen your selection to review this batch.");
      }
      payload = {kind: record.kind, baseRevision: record.baseRevision, batchId: record.batchId, returnUrl: backLink(record.returnUrl)};
    } else payload = validate(record);
    if (!stages.has(record.stage) || (record.stage === "done" && !isSha(record.commit))) {
      throw new Error("Prepare the submission again in the editor.");
    }
    return {...payload, stage: record.stage, commit: record.commit};
  }

  window.SiteSubmit = Object.freeze({
    retiredProfile,
    open(payload) {
      if (retiredProfile(payload.path)) throw new Error("The profile has moved. Open About to recover and review this draft.");
      if (window.top !== window.self) throw new Error("Open the editor in its own tab before submitting.");
      if (isBatch(payload)) return stageBatch(payload);
      store({...validate(payload), stage: "ready"});
      location.assign("/submit/");
    },
    read,
    async readBatch() {
      let current;
      try { current = read(); } catch { return null; }
      if (!current.batchId || current.stage === "done") return null;
      const saved = await batches("readonly", store => store.get(current.batchId));
      if (!saved || saved.expires < Date.now()) {
        if (saved) await forget(current.batchId);
        throw new Error("This local batch expired. Return to the selection page and review the files again.");
      }
      const batch = globalThis.SiteBatch.validate(saved.batch);
      if (batch.kind !== current.kind || batch.baseRevision !== current.baseRevision || read().batchId !== current.batchId) {
        throw new Error("The selected batch changed. Reload the review.");
      }
      return {...batch, returnUrl: current.returnUrl, stage: current.stage};
    },
    forgetBatch: forget,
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
