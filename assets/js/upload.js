(() => {
  "use strict";
  const form = document.querySelector("[data-upload]");
  if (!form) return;
  const find = name => form.querySelector("[data-" + name + "]");
  const folder = find("upload-folder"), input = find("upload-files"), drop = find("upload-drop");
  const controls = find("upload-controls"), list = find("upload-list"), errors = find("upload-errors");
  const review = find("review-upload"), status = find("upload-status");
  const policy = window.SiteBatch;
  if (!policy?.UPLOAD_EXTENSIONS || !window.SiteSubmit?.open || !/^[0-9a-f]{40}$/i.test(form.dataset.revision)) {
    status.textContent = "The uploader could not load its publishing settings. Reload the page and try again.";
    return;
  }

  const categories = ["documents", "images", "markdown", "source"];
  const labels = { documents: "Documents", images: "Images", markdown: "Standalone Markdown", source: "Source code" };
  const pathKey = path => path.normalize("NFC").toLowerCase();
  const published = new Set(JSON.parse(form.dataset.sourcePaths).map(pathKey));
  for (const url of JSON.parse(form.dataset.fileUrls)) published.add(pathKey(decodeURIComponent(url.replace(/^\//, ""))));
  const files = new Map();
  let notices = [], busy = false, revision = form.dataset.revision;
  const size = bytes => bytes < 1024 ? bytes + " B" : bytes < 1048576
    ? (bytes / 1024).toFixed(1) + " KiB" : (bytes / 1048576).toFixed(1).replace(/\.0$/, "") + " MiB";
  const totalBytes = () => [...files.values()].reduce((sum, item) => sum + item.size, 0);
  const suffix = name => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  const isDetails = path => !path.startsWith("resources/markdown/") && path.endsWith(".md");

  const formats = find("upload-formats");
  for (const key of categories) {
    const term = document.createElement("dt"), value = document.createElement("dd");
    term.textContent = labels[key];
    value.textContent = policy.UPLOAD_EXTENSIONS[key].map(ext => "." + ext).join(", ");
    formats.append(term, value);
  }
  function updatePicker() {
    const folders = folder.value === "auto" ? categories : [folder.value];
    const extensions = new Set(folders.flatMap(key => policy.UPLOAD_EXTENSIONS[key]));
    extensions.add("md");
    input.accept = [...extensions].map(ext => "." + ext).join(",");
    find("upload-types").textContent = `Up to ${policy.MAX_UPLOAD_FILES} files, ${size(policy.MAX_BYTES)} total.`;
  }
  function destination(file) {
    const ext = suffix(file.name);
    if (ext === "md" && !file.name.endsWith(".md")) throw new Error("Rename the extension to lowercase .md so the Library can index this file.");
    const key = folder.value === "auto" ? categories.find(category => policy.UPLOAD_EXTENSIONS[category].includes(ext)) : folder.value;
    if (!key) throw new Error("This file type is unsupported. Check the list of supported formats.");
    const path = "resources/" + key + "/" + file.name;
    if (file.name.includes("/")) throw new Error("Choose an individual file with a filename and no folders.");
    policy.validateUploadPath(path);
    return path;
  }
  function render() {
    const rows = document.createDocumentFragment(), problems = [];
    for (const [path, item] of files) {
      const row = document.createElement("li"), info = document.createElement("div");
      const name = document.createElement("code"), detail = document.createElement("small"), remove = document.createElement("button");
      name.textContent = path;
      detail.textContent = size(item.size);
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + path);
      remove.addEventListener("click", () => {
        const index = [...files.keys()].indexOf(path);
        files.delete(path);
        if (!files.size) revision = form.dataset.revision;
        notices = [];
        render();
        (list.querySelectorAll("button")[Math.min(index, files.size - 1)] || input).focus();
      });
      if (isDetails(path) && !files.has(path.slice(0, -3))) {
        problems.push(`Add ${path.slice(0, -3)} in this upload to publish its details, or remove ${path}.`);
      }
      if (published.has(pathKey(path))) problems.push(`A file already exists at ${path}. Remove it from this selection.`);
      info.append(name, detail);
      row.append(info, remove);
      rows.append(row);
    }
    list.replaceChildren(rows);
    find("upload-summary").textContent = files.size ? `${files.size} file${files.size === 1 ? "" : "s"} selected · ${size(totalBytes())}` : "No files selected";
    const messages = [...notices, ...problems];
    errors.replaceChildren();
    if (messages.length) {
      const ul = document.createElement("ul");
      const displayed = messages.slice(0, 10);
      if (messages.length > displayed.length) displayed.push(`${messages.length - displayed.length} additional files need attention.`);
      for (const message of displayed) {
        const li = document.createElement("li");
        li.textContent = message;
        ul.append(li);
      }
      errors.append(ul);
    }
    review.disabled = busy || !files.size || Boolean(problems.length);
  }
  function add(selected) {
    if (busy) return;
    notices = [];
    status.textContent = "";
    let bytes = totalBytes();
    for (const file of selected) {
      try {
        const path = destination(file);
        const key = pathKey(path);
        if (published.has(key)) throw new Error("A file already exists at " + path + ". Rename the new file to upload it.");
        if ([...files.keys()].some(selectedPath => pathKey(selectedPath) === key)) throw new Error("Already selected for " + path + ".");
        if (files.size >= policy.MAX_UPLOAD_FILES) throw new Error(`Select up to ${policy.MAX_UPLOAD_FILES} files in one upload.`);
        if (bytes + file.size > policy.MAX_BYTES) throw new Error("This would exceed " + size(policy.MAX_BYTES) + " in total. Remove a file or use a smaller file.");
        files.set(path, {file, size: file.size});
        bytes += file.size;
      } catch (error) { notices.push(file.name + " — " + error.message); }
    }
    render();
  }
  folder.addEventListener("change", updatePicker);
  input.addEventListener("change", () => { add(input.files); input.value = ""; });
  for (const event of ["dragover", "drop"]) drop.addEventListener(event, e => {
    e.preventDefault();
    if (busy || controls.disabled) return;
    if (event === "dragover") { drop.classList.add("is-over"); return; }
    drop.classList.remove("is-over");
    if ([...e.dataTransfer.items].some(item => item.webkitGetAsEntry?.()?.isDirectory)) {
      notices = ["Choose individual files instead of dropping a folder."]; render(); return;
    }
    if (!e.dataTransfer.files.length) {
      notices = ["Drop files from your device or use the file chooser."]; render(); return;
    }
    add(e.dataTransfer.files);
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));

  function readBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
      reader.onerror = reader.onabort = () => reject(new Error("Could not read " + file.name + ". Remove it and select the file again."));
      reader.readAsDataURL(file.slice(0, file.size, "application/octet-stream"));
    });
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || review.disabled) return;
    busy = true;
    controls.disabled = true;
    notices = [];
    render();
    try {
      const payload = [];
      for (const [path, item] of files) {
        status.textContent = `Preparing file ${payload.length + 1} of ${files.size}…`;
        payload.push({path, content: item.content ?? await readBase64(item.file)});
      }
      const back = new URL(location.href);
      back.searchParams.set("resume", "1");
      await window.SiteSubmit.open({kind: "upload", baseRevision: revision, files: payload, returnUrl: back.href});
    } catch (error) {
      busy = false;
      controls.disabled = false;
      notices = [error.message || "Could not prepare the upload. Try again."];
      status.textContent = "";
      render();
      review.focus();
    }
  });
  // Keep selections usable when Back restores this document from the browser's cache.
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    busy = false;
    controls.disabled = false;
    status.textContent = "";
    render();
  });

  async function start() {
    const query = new URLSearchParams(location.search);
    if (categories.includes(query.get("folder"))) folder.value = query.get("folder");
    updatePicker();
    status.textContent = "";
    if (query.get("resume") === "1") {
      try {
        const staged = await window.SiteSubmit.readBatch();
        const back = staged && new URL(staged.returnUrl, location.href);
        if (staged?.kind === "upload" && staged.stage === "ready" && back.origin === location.origin && back.pathname === location.pathname) {
          revision = staged.baseRevision;
          for (const {path, content} of staged.files) {
            const padding = content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0;
            files.set(path, {content, size: content.length / 4 * 3 - padding});
          }
          status.textContent = "Your selection is ready to edit.";
        }
      } catch { status.textContent = "The saved selection is unavailable. Select the files again."; }
    }
    render();
    controls.disabled = false;
  }
  start();
})();
