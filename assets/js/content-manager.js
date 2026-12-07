(() => {
  "use strict";
  const manager = document.querySelector("[data-content-manager]");
  if (!manager) return;
  const rows = Array.from(manager.querySelectorAll("[data-select-item]"), checkbox => {
    const row = checkbox.closest(".manager-item");
    const details = row.querySelector(".manager-item-details").textContent;
    const record = JSON.parse(checkbox.dataset.deleteItem);
    const text = normalize([details, checkbox.dataset.file, checkbox.dataset.source].join(" "));
    return {checkbox, row, record, text};
  });
  if (!rows.length) return;

  const toolbar = manager.querySelector("[data-selection-toolbar]");
  const count = manager.querySelector("[data-selection-count]");
  const all = manager.querySelector("[data-select-all]");
  const review = manager.querySelector("[data-review]");
  const feedback = manager.querySelector("[data-selection-feedback]");
  const filter = manager.querySelector("[data-filter]");
  const results = manager.querySelector("[data-results]");
  const revision = manager.dataset.revision;
  const selectionKey = "mathematical-notes:manage-selection";
  const canDelete = /^[0-9a-f]{40}$/.test(revision);
  let visibleRows = rows;
  let staging = false;

  function normalize(text) {
    return text.normalize("NFKC").toLowerCase();
  }

  function updateSelection() {
    if (!canDelete) return;
    const total = rows.filter(({checkbox}) => checkbox.checked).length;
    const selectable = visibleRows.filter(({checkbox}) => !checkbox.disabled);
    const shown = selectable.filter(({checkbox}) => checkbox.checked).length;
    const hidden = total - shown;
    count.textContent = total + " selected" + (hidden ? " (" + hidden + " outside results)" : "");
    review.disabled = staging || total === 0;
    all.disabled = selectable.length === 0;
    all.checked = shown > 0 && shown === selectable.length;
    all.indeterminate = shown > 0 && shown < selectable.length;
  }

  function filterItems() {
    const terms = normalize(filter.value).match(/\S+/g) || [];
    visibleRows = rows.filter(({row, text}) => {
      row.hidden = !terms.every(term => text.includes(term));
      return !row.hidden;
    });
    results.textContent = visibleRows.length
      ? visibleRows.length + " of " + rows.length + " shown"
      : "No matching items.";
    updateSelection();
  }

  function rememberSelection(selected) {
    const sources = selected.map(({checkbox}) => checkbox.dataset.source);
    try {
      sessionStorage.setItem(selectionKey, JSON.stringify({revision, sources, search: filter.value}));
    } catch { /* Selection can still be reviewed when this optional storage is unavailable. */ }
  }

  function restoreSelection() {
    try {
      const raw = sessionStorage.getItem(selectionKey);
      if (!raw) return;
      sessionStorage.removeItem(selectionKey);
      const saved = JSON.parse(raw);
      if (saved.revision !== revision || !Array.isArray(saved.sources)) return;
      const receipt = window.SiteSubmit?.read?.();
      if (receipt?.kind === "delete" && receipt.baseRevision === revision && receipt.stage !== "ready") {
        rows.forEach(({checkbox}) => { checkbox.checked = false; });
        return;
      }
      const sources = new Set(saved.sources);
      filter.value = typeof saved.search === "string" ? saved.search : "";
      rows.forEach(({checkbox}) => { checkbox.checked = !checkbox.disabled && sources.has(checkbox.dataset.source); });
    } catch { /* The published rows remain usable with a fresh selection. */ }
  }

  for (const {checkbox, record} of rows) {
    checkbox.hidden = !canDelete;
    checkbox.disabled = !canDelete || !record.files.length;
  }
  manager.querySelector("[data-filter-controls]").hidden = false;
  toolbar.hidden = false;
  filter.addEventListener("input", filterItems);
  window.addEventListener("pageshow", event => {
    staging = false;
    if (event.persisted) {
      restoreSelection();
      feedback.textContent = "";
    }
    filterItems();
  });
  if (canDelete) restoreSelection();
  filterItems();
  if (!canDelete) {
    all.disabled = true;
    count.textContent = "Refresh after the next site build to select files.";
    return;
  }

  manager.addEventListener("change", event => {
    if (event.target === all) {
      visibleRows.forEach(({checkbox}) => { if (!checkbox.disabled) checkbox.checked = all.checked; });
    }
    feedback.textContent = "";
    updateSelection();
  });

  review.addEventListener("click", async () => {
    if (staging) return;
    const selected = rows.filter(({checkbox}) => checkbox.checked && !checkbox.disabled);
    if (!selected.length) return;
    const items = selected.map(({record}) => record);
    const paths = new Set(items.flatMap(item => item.files.map(file => file.path)));
    const shared = rows.find(({checkbox, record}) => !checkbox.checked && record.files.some(file => paths.has(file.path)));
    if (shared) {
      feedback.textContent = "Select “" + shared.record.title + "” as well. It uses a file in this selection.";
      return;
    }
    if (paths.size > 100) {
      feedback.textContent = "Choose up to 100 source files, including attachments and their metadata.";
      return;
    }
    staging = true;
    updateSelection();
    feedback.textContent = "Preparing the selected files for review…";
    try {
      if (!window.SiteSubmit) throw new Error("Reload Manage to load the submission review.");
      rememberSelection(selected);
      await window.SiteSubmit.open({kind: "delete", baseRevision: revision, items, returnUrl: location.pathname + "#delete-content"});
    } catch (error) {
      feedback.textContent = error.message || "The selection could not be prepared. Try again.";
      staging = false;
      updateSelection();
    }
  });
})();
