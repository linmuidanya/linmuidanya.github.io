(() => {
  "use strict";
  const root = document.querySelector("[data-settings]");
  if (!root) return;
  const find = name => root.querySelector(`[data-${name}]`);
  const form = find("settings-form"), controls = find("settings-controls");
  const status = find("settings-status"), notice = find("draft-notice"), conflict = find("conflict-notice");
  const rows = find("nav-rows"), patchButton = find("download-patch");
  const reviewButton = find("review-settings"), saveButton = find("save-checkout");
  const fields = [...root.querySelectorAll("[data-setting]")];
  const keys = fields.map(input => input.dataset.setting);
  const paths = ["_data/blog.yml", "_data/navigation.yml"];
  const draftKey = "mathematical-notes:site-settings-draft:v1";
  const endpoint = "/assets/site-settings.json";
  const isSha = value => typeof value === "string" && /^[0-9a-f]{40}$/i.test(value);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
  let latest, base, model, token, busy = false, pending = false;
  let stored = null, storageBlocked = false, otherTab = false, stale = false;

  function validateBase(data) {
    const blog = data?.blog;
    if (!data || !isSha(data.revision) || !Array.isArray(data.navigation) || !data.labels ||
        !blog || !keys.every(key => typeof blog[key] === "string") ||
        !paths.every(path => typeof data.sources?.[path]?.text === "string" && isSha(data.sources[path].sha))) {
      throw new Error("The published settings file is incomplete. Reload after the site build finishes.");
    }
    // The checkout server token only lives in memory on the loopback origin.
    return {revision: data.revision, blog, navigation: data.navigation, labels: data.labels, sources: data.sources};
  }
  function rowLabel(row, snapshot) {
    return typeof row.label === "string" && row.label.trim() ? row.label : snapshot.labels[row.label_key] || "";
  }
  function initial(snapshot) {
    return {
      fields: Object.fromEntries(keys.map(key => [key, snapshot.blog[key]])),
      menu: snapshot.navigation.map((row, origin) => ({origin, label: rowLabel(row, snapshot), url: row.url})),
    };
  }
  function equalSources(left, right) {
    if (!paths.every(path => left.sources[path].sha === right.sources[path].sha)) return false;
    // A legacy caption is published in homepage.yml, outside the two editable files.
    return left.navigation.every((row, i) => rowLabel(row, left) === rowLabel(right.navigation[i], right));
  }
  function dirty() { return JSON.stringify(model) !== JSON.stringify(initial(base)); }
  function validDraft(raw) {
    const draft = JSON.parse(raw);
    draft.base = validateBase(draft?.base);
    const origins = new Set();
    if (draft.version !== 1 || !keys.every(key => typeof draft.model?.fields?.[key] === "string") ||
        !Array.isArray(draft.model?.menu) || !draft.model.menu.every(row => {
          if (!row || typeof row.label !== "string" || typeof row.url !== "string") return false;
          if (row.origin === null) return true;
          if (!Number.isInteger(row.origin) || row.origin < 0 || row.origin >= draft.base.navigation.length || origins.has(row.origin)) return false;
          origins.add(row.origin);
          return true;
        })) throw new Error("This saved draft cannot be read.");
    const hadHomepageChoice = Object.hasOwn(draft.model.fields, "homepage");
    draft.model.fields = Object.fromEntries(keys.map(key => [key, draft.model.fields[key]]));
    // Carry independent label edits across the About/CV menu consolidation.
    // An edited old menu or a conflicting upstream label stays available for recovery.
    if (hadHomepageChoice && !equalSources(draft.base, latest)) {
      const original = initial(draft.base), current = initial(latest);
      const changed = keys.filter(key => draft.model.fields[key] !== original.fields[key]);
      const sameMenu = draft.model.menu.length === original.menu.length && original.menu.every((row, index) => {
        const saved = draft.model.menu[index];
        return saved.origin === row.origin && saved.label === row.label && saved.url === row.url;
      });
      if (sameMenu && changed.every(key => current.fields[key] === original.fields[key] || current.fields[key] === draft.model.fields[key])) {
        for (const key of changed) current.fields[key] = draft.model.fields[key];
        draft.model = current;
        draft.base = latest;
      }
    }
    return draft;
  }
  async function readLatest() {
    const response = await fetch(endpoint, {cache: "no-store", credentials: "same-origin", redirect: "error"});
    if (!response.ok) throw new Error("Could not load the site settings. Check your connection and try again.");
    const data = await response.json();
    const snapshot = validateBase(data);
    if (loopback && typeof data.localSaveToken === "string" && data.localSaveToken) token = data.localSaveToken;
    return snapshot;
  }
  function storageChanged() {
    try {
      if (localStorage.getItem(draftKey) !== stored) otherTab = true;
    } catch { storageBlocked = true; }
    return otherTab || storageBlocked;
  }
  function announce(message) { if (status.textContent !== message) status.textContent = message; }
  function keepDraft() {
    if (!storageChanged()) {
      try {
        const next = JSON.stringify({version: 1, base, model});
        localStorage.setItem(draftKey, next);
        stored = next;
      } catch { storageBlocked = true; }
    }
    if (otherTab) announce("Another tab changed the saved draft. Your edits are still open here. Download a patch to keep this copy.");
    else if (storageBlocked) announce("Browser storage is unavailable. Download a Git patch to keep these changes.");
    else announce("Draft saved in this browser.");
  }
  function clearOwnDraft() {
    if (storageChanged()) return;
    try { localStorage.removeItem(draftKey); stored = null; }
    catch { storageBlocked = true; }
  }
  function buttons() {
    const changed = dirty();
    controls.disabled = busy || pending;
    reviewButton.hidden = Boolean(token);
    saveButton.hidden = !token;
    find("local-help").hidden = !token;
    for (const action of [reviewButton, saveButton]) action.disabled = busy || pending || stale || !changed;
    patchButton.disabled = busy || pending || !changed;
    find("discard-draft").disabled = busy || pending || (!changed && !stored && !stale);
  }
  function preview() {
    const f = model.fields;
    find("preview-title").textContent = f.title;
    find("preview-description").textContent = f.description;
    find("preview-toggle").textContent = find("preview-menu").open ? f.hide_menu_label : f.show_menu_label;
    find("preview-manage").textContent = f.manage_label;
    find("preview-github").textContent = f.github_label;
    const nodes = model.menu.map(row => {
      const li = document.createElement("li");
      li.textContent = row.label;
      return li;
    });
    find("preview-links").replaceChildren(...nodes);
  }
  function changed() { keepDraft(); preview(); buttons(); }
  function safeDestination(value) {
    if (!value || /[\\\s\p{Cc}\p{Bidi_Control}]/u.test(value) || /^\/\//.test(value)) return false;
    if (value.startsWith("/")) return true;
    const authority = value.match(/^https:\/\/([^/?#]+)/i)?.[1];
    if (!authority || authority.includes("@")) return false;
    try {
      const url = new URL(value);
      return Boolean(url.hostname) && !url.username && !url.password;
    } catch { return false; }
  }
  function fieldInput(caption, dataAttr, value) {
    const label = document.createElement("label"), input = document.createElement("input");
    input.type = "text"; input.required = true; input.value = value;
    input.setAttribute("data-" + dataAttr, "");
    label.append(document.createTextNode(caption), input);
    return [label, input];
  }
  function drawRows() {
    const result = document.createDocumentFragment();
    model.menu.forEach((row, index) => {
      const li = document.createElement("li");
      li.dataset.navRow = "";
      const inputs = document.createElement("div");
      inputs.className = "settings-row-fields";
      const [label, labelInput] = fieldInput("Label", "nav-label", row.label);
      const [url, urlInput] = fieldInput("Destination", "nav-url", row.url);
      for (const [input, key] of [[labelInput, "label"], [urlInput, "url"]]) {
        input.addEventListener("input", () => { row[key] = input.value; input.setCustomValidity(""); changed(); });
      }
      inputs.append(label, url);
      const actions = document.createElement("div");
      actions.className = "settings-row-actions";
      for (const [name, attr, offset] of [["Move up", "move-up", -1], ["Move down", "move-down", 1], ["Remove", "remove", 0]]) {
        const button = document.createElement("button");
        button.type = "button"; button.textContent = name; button.setAttribute("data-" + attr, "");
        button.setAttribute("aria-label", name + " menu button " + (index + 1));
        button.disabled = index + offset < 0 || index + offset >= model.menu.length;
        button.addEventListener("click", () => {
          model.menu.splice(index, 1);
          if (offset) model.menu.splice(index + offset, 0, row);
          drawRows(); changed();
          const target = rows.children[Math.min(index + offset, model.menu.length - 1)];
          const moved = target?.querySelector(`[data-${attr}]:not(:disabled)`);
          (moved || target?.querySelector("[data-nav-label]") || find("add-nav")).focus();
        });
        actions.append(button);
      }
      li.append(inputs, actions); result.append(li);
    });
    rows.replaceChildren(result);
  }
  function display() {
    for (const input of fields) {
      input.value = model.fields[input.dataset.setting];
      input.setCustomValidity("");
    }
    drawRows(); preview(); buttons(); form.hidden = false;
  }
  function setConflict() {
    stale = !equalSources(base, latest);
    conflict.hidden = !stale;
    conflict.textContent = stale ? "The site settings changed since this draft began. Download its patch to compare or merge locally. Discard these changes to start from the latest settings." : "";
  }
  function validate() {
    for (const input of fields) {
      if (input.required && !input.value.trim()) input.setCustomValidity("Enter a label or title.");
    }
    [...rows.children].forEach((li, i) => {
      const row = model.menu[i];
      li.querySelector("[data-nav-label]").setCustomValidity(row.label.trim() ? "" : "Enter a menu label.");
      li.querySelector("[data-nav-url]").setCustomValidity(safeDestination(row.url) ? "" : "Use a site path beginning with / or an HTTPS address without sign-in details.");
    });
    return form.reportValidity();
  }
  function preparedFiles() {
    if (!window.SiteSettingsYaml) throw new Error("The settings editor could not load. Reload and restore your draft.");
    return window.SiteSettingsYaml.changes(base, model.fields, model.menu);
  }
  for (const input of fields) {
    input.addEventListener("input", () => {
      model.fields[input.dataset.setting] = input.value;
      input.setCustomValidity(""); changed();
    });
  }
  find("add-nav").addEventListener("click", () => {
    model.menu.push({origin: null, label: "", url: ""});
    drawRows(); changed();
    rows.lastElementChild.querySelector("[data-nav-label]").focus();
  });
  find("preview-menu").addEventListener("toggle", () => { if (model) preview(); });
  function alreadyPublished() {
    if (!stored || token || !window.SiteSettingsYaml) return false;
    try {
      const draft = validDraft(stored);
      const files = window.SiteSettingsYaml.changes(draft.base, draft.model.fields, draft.model.menu);
      if (!files.length || !files.every(file => latest.sources[file.path].text === file.after)) return false;
      clearOwnDraft();
      return stored === null;
    } catch { return false; }
  }
  function showSaved() {
    pending = true; notice.hidden = false;
    try {
      const draft = validDraft(stored);
      find("restore-draft").disabled = false;
      find("draft-message").textContent = equalSources(draft.base, latest) ?
        "A settings draft is saved in this browser. Restore it to continue editing, or discard it to start fresh." :
        "A saved draft uses an earlier version of the settings. Restore it to inspect or download its changes, or discard it to use the current version.";
    } catch {
      find("restore-draft").disabled = true;
      find("draft-message").textContent = "The saved draft could not be read. Discard it to start with the current settings.";
    }
    buttons();
  }
  find("restore-draft").addEventListener("click", () => {
    try {
      const draft = validDraft(stored);
      base = equalSources(draft.base, latest) ? latest : draft.base;
      model = draft.model; pending = false; notice.hidden = true;
      setConflict(); display(); announce("Local settings draft restored.");
    } catch (error) { announce(error.message); }
  });
  function discard() {
    if (!window.confirm("Discard this settings draft and start with the latest loaded settings?")) return;
    clearOwnDraft();
    base = latest; model = initial(base); pending = false; stale = false;
    notice.hidden = true; conflict.hidden = true;
    if (otherTab) {
      try { stored = localStorage.getItem(draftKey); otherTab = false; } catch { storageBlocked = true; }
    }
    display(); if (stored && !storageBlocked) showSaved();
    announce("Current settings loaded.");
  }
  find("discard-saved").addEventListener("click", discard);
  find("discard-draft").addEventListener("click", discard);
  patchButton.addEventListener("click", () => {
    if (pending || busy || !validate()) return;
    try { window.SiteSettingsPatch.download(preparedFiles()); announce("Downloaded site-settings.patch."); }
    catch (error) { announce(error.message); }
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (pending || busy || stale || !dirty() || !validate()) return;
    const returnFocus = token ? saveButton : reviewButton;
    try {
      const changes = preparedFiles();
      if (!changes.length) { announce("There are no settings changes to review."); return; }
      busy = true; buttons();
      announce("Checking the latest settings…");
      latest = await readLatest();
      setConflict();
      if (stale) { announce("Review the newer settings before publishing."); return; }
      const files = changes.map(file => ({path: file.path, baseSha: base.sources[file.path].sha, content: file.after}));
      if (token) {
        const response = await fetch("/manage/settings/save", {
          method: "POST", credentials: "same-origin", redirect: "error",
          headers: {"Content-Type": "application/json", "X-Settings-Token": token},
          body: JSON.stringify({files}),
        });
        const data = await response.json();
        if (!response.ok) {
          if (response.status === 409) { latest = await readLatest(); setConflict(); }
          throw new Error(typeof data.error === "string" ? data.error : "The checkout could not save the settings.");
        }
        latest = validateBase(data);
        if (data.localSaveToken) token = data.localSaveToken;
        clearOwnDraft(); base = latest; model = initial(base);
        setConflict(); display(); announce("Saved to your checkout. Review the changes with git diff.");
      } else {
        if (!window.SiteSubmit || !window.SiteBatch) throw new Error("The submission reviewer could not load. Download a patch or reload to try again.");
        announce("Opening the publication review…");
        await window.SiteSubmit.open({kind: "settings", baseRevision: latest.revision, files, returnUrl: location.pathname});
      }
    } catch (error) { announce(error.message || "Could not complete the request. Your changes are still open."); }
    finally { busy = false; buttons(); if (document.activeElement === document.body && !returnFocus.disabled) returnFocus.focus(); }
  });
  window.addEventListener("storage", event => {
    if (event.key !== draftKey && event.key !== null) return;
    if (pending || (base && !dirty())) {
      try { stored = localStorage.getItem(draftKey); } catch { storageBlocked = true; return; }
      if (stored) showSaved();
      else { pending = false; notice.hidden = true; buttons(); }
    } else if (base) {
      otherTab = true; announce("Another tab changed the saved draft. Your edits are still open here. Download a patch to keep this copy.");
    }
  });
  async function start() {
    try {
      latest = await readLatest(); base = latest; model = initial(base);
      try { stored = localStorage.getItem(draftKey); } catch { storageBlocked = true; }
      const published = alreadyPublished();
      display();
      if (stored) showSaved();
      announce(published ? "Your saved changes are now published." :
        storageBlocked ? "Browser storage is unavailable. Download a patch to keep your changes." : "");
    } catch (error) { announce(error.message || "Could not load settings. Reload the page to try again."); }
  }
  start();
})();
