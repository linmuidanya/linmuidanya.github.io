(() => {
  const editor = document.querySelector("[data-editor]");
  if (!editor) return;

  const form = editor.querySelector("[data-editor-form]");
  const preview = editor.querySelector("[data-editor-preview]");
  const previewHeader = document.createElement("header");
  previewHeader.className = "editor-preview-meta";
  const previewContent = document.createElement("div");
  previewContent.className = "editor-preview-body";
  const outline = editor.querySelector("[data-editor-outline]");
  const pathLabel = editor.querySelector("[data-preview-path]");
  const saveStatus = editor.querySelector("[data-save-status]");
  const message = editor.querySelector("[data-editor-message]");
  const publishButton = editor.querySelector("[data-editor-publish]");
  const downloadButton = editor.querySelector("[data-editor-download]");
  const resetButton = editor.querySelector("[data-editor-reset]");
  const tagGroup = form.querySelector("[data-suggested-tags]");
  const recovery = form.querySelector("[data-draft-recovery]");
  const conflict = form.querySelector("[data-editor-conflict]");
  const fields = Object.fromEntries(
    ["destination", "filename", "title", "description", "type", "tags", "category", "term", "series", "series_order", "comments", "body"].map((name) => [
      name,
      form.elements.namedItem(name),
    ])
  );
  const repository = editor.dataset.repository;
  const params = new URLSearchParams(window.location.search);
  const requestedPath = params.get("path") || "";
  const templates = JSON.parse(editor.dataset.templates);
  const templateId = !requestedPath && Object.hasOwn(templates, params.get("template"))
    ? params.get("template") : "";
  const template = templates[templateId];
  const destinations = ["resources/posts", "resources/markdown", "resources/documents", "resources/images", "resources/source"];
  const isSupportedPath = (path) => /^resources\/(posts|markdown|images|documents|source)\/[^/]+\.md$/u.test(path);
  const kind = params.get("kind");
  const requestedDestination = template?.destination || (kind === "post" ? "resources/posts" : `resources/${kind}`);
  const destination = destinations.includes(requestedDestination) ? requestedDestination : "resources/posts";
  const folder = requestedPath ? requestedPath.split("/").slice(0, -1).join("/") : destination;
  const sidecar = ["resources/images", "resources/documents", "resources/source"].includes(folder);
  const newDraft = templateId ? `template/${templateId}` : `new/${destination}`;
  const draftPrefix = "site-editor-draft:";
  const recoveredPrefix = "site-editor-recovered:";
  const draftKey = (params.get("resume") === "legacy" ? recoveredPrefix : draftPrefix) + (requestedPath || newDraft);
  const importKey = `site-editor-import:${requestedPath}`;
  let original = null;
  let baseSha = null;
  let publishedSha = null;
  let renderTimer;
  let extraFrontMatter = [];
  let sourceFields = {};
  let lineEnding = "\n";
  let legacyToRemove = null;
  let localSaveFailed = false;

  const readFrom = (storage, key) => {
    try {
      return window[storage].getItem(key);
    } catch (_) {
      return null;
    }
  };
  const readStorage = (key) => readFrom("sessionStorage", key) ?? readFrom("localStorage", key);

  const removeFrom = (storage, key) => {
    try {
      window[storage].removeItem(key);
    } catch (_) { /* Storage may be unavailable in this browser. */ }
  };

  const writeStorage = (key, value) => {
    for (const storage of ["localStorage", "sessionStorage"]) {
      try {
        window[storage].setItem(key, value);
        if (storage === "localStorage") removeFrom("sessionStorage", key);
        return storage;
      } catch (_) { /* Try the tab if persistent storage is unavailable. */ }
    }
    return null;
  };
  const removeStorage = (key) => {
    removeFrom("localStorage", key);
    removeFrom("sessionStorage", key);
  };

  const loadSource = async (restored) => {
    const path = requestedPath.split("/").map(encodeURIComponent).join("/");
    let bytes;
    try {
      const response = await fetch(`https://raw.githubusercontent.com/${repository}/main/${path}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Source unavailable.");
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      const imported = !restored && params.get("source") !== "github" && readStorage(importKey);
      if (!imported) throw error;
      bytes = Uint8Array.from(window.atob(imported), (character) => character.charCodeAt(0));
    }
    const blob = new Blob([`blob ${bytes.length}\0`, bytes]);
    const digest = await crypto.subtle.digest("SHA-1", await blob.arrayBuffer());
    const sha = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    return { source: new TextDecoder().decode(bytes), sha };
  };

  const unquote = (value) => {
    const trimmed = value.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      try {
        return JSON.parse(trimmed);
      } catch (_) {
        return trimmed.slice(1, -1);
      }
    }
    if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1).replace(/''/g, "'");
    return trimmed;
  };

  const splitTags = (value) => (value.match(/(?:^|,)\s*("(?:\\.|[^"\\])*"|'(?:''|[^'])*'(?=\s*(?:,|$))|[^,]*)/gu) || [])
    .map((tag) => unquote(tag.replace(/^,/, ""))).filter(Boolean);
  const displayTags = (tags) => tags.map((tag) => /[,"']/.test(tag) ? JSON.stringify(tag) : tag).join(", ");
  const normalizeTag = (tag) => tag.trim().toLowerCase().normalize("NFC");
  const tagValues = (value) => [...new Set(splitTags(value).map(normalizeTag).filter(Boolean))];
  const syncTagButtons = () => {
    const active = new Set(tagValues(fields.tags.value));
    for (const button of tagGroup.querySelectorAll("[data-tag]")) {
      button.setAttribute("aria-pressed", String(active.has(normalizeTag(button.dataset.tag))));
    }
  };

  const metadataFields = ["title", "description", "type", "tags", "category", "term", "series", "series_order", "comments"];
  const yamlField = /^(["']?)([a-zA-Z_][\w-]*)\1[ \t]*:[ \t]*(.*)$/;
  const parseMarkdown = (source, editableFields = metadataFields) => {
    const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
    source = source.replace(/\r\n/g, "\n");
    const match = source.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)([\s\S]*)$/);
    if (!match) return { body: source, lineEnding };

    const metadata = {};
    const sourceFields = {};
    const passthrough = [];
    let block;
    match[1].split("\n").forEach((line) => {
      const field = line.match(yamlField);
      if (field) {
        const [, , name, rawValue] = field;
        const editable = editableFields.includes(name);
        block = editable ? (sourceFields[name] = { value: unquote(rawValue), lines: [] }) : null;
      } else if (/^\S/.test(line) && !/^(?:-|#)(?:\s|$)/.test(line)) {
        // A quoted or otherwise unfamiliar top-level key starts its own YAML field.
        block = null;
      }
      (block?.lines || passthrough).push(line);
    });
    if (sourceFields.tags) {
      const tags = sourceFields.tags;
      const sequence = tags.lines.slice(1).map((line) => /^\s*-\s+(.+)/.exec(line)?.[1]).filter(Boolean);
      tags.value = displayTags(sequence.length ? sequence.map(unquote) : splitTags(tags.value.replace(/^\[|\]$/g, "")));
    }
    for (const [name, field] of Object.entries(sourceFields)) metadata[name] = field.value;
    return { ...metadata, extraFrontMatter: passthrough, sourceFields, lineEnding, body: match[2].replace(/^\n+/, "") };
  };

  const slugify = (value) =>
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "") || "untitled";

  const fileName = () => {
    if (requestedPath) return requestedPath.split("/").pop();
    let stem = (fields.filename.value.trim() || fields.title.value).replace(/\.md$/i, "");
    if (folder === "resources/posts" && !fields.filename.value.trim() && fields.term.value.trim() && tagValues(fields.tags.value).includes("teaching")) {
      stem += `-${fields.term.value.trim()}`;
    }
    return `${sidecar ? stem : slugify(stem)}.md`;
  };
  const destinationPath = () => `${fields.destination.value}/${fileName()}`;
  const quoteYaml = (value) => JSON.stringify(value.trim());

  const completeMarkdown = () => {
    const tags = tagValues(fields.tags.value).map(quoteYaml).join(", ");
    const includeField = (name, output) => {
      const saved = sourceFields[name];
      return saved && saved.value === fields[name].value ? saved.lines : output;
    };
    const metadata = [
      "---",
      ...includeField("title", [`title: ${quoteYaml(fields.title.value)}`]),
      ...includeField("description", [`description: ${quoteYaml(fields.description.value)}`]),
      ...includeField("type", [`type: ${quoteYaml(fields.type.value)}`]),
      ...includeField("tags", [`tags: [${tags}]`]),
      ...includeField("category", fields.category.value ? [`category: ${quoteYaml(fields.category.value)}`] : []),
      ...includeField("term", fields.term.value.trim() ? [`term: ${quoteYaml(fields.term.value)}`] : []),
      ...includeField("series", fields.series.value.trim() ? [`series: ${quoteYaml(fields.series.value)}`] : []),
      ...includeField("series_order", fields.series.value && /^[1-9][0-9]*$/.test(fields.series_order.value)
        ? [`series_order: ${fields.series_order.value}`] : []),
      ...includeField("comments", ["true", "false"].includes(fields.comments.value) ? [`comments: ${fields.comments.value}`] : []),
      ...extraFrontMatter,
      "---",
      "",
    ];
    return `${metadata.join("\n")}\n${fields.body.value.trimEnd()}\n`.replace(/\n/g, lineEnding);
  };

  const makeHeadingId = (text, used) => {
    const root = slugify(text);
    const count = used.get(root) || 0;
    used.set(root, count + 1);
    return count ? `${root}-${count + 1}` : root;
  };

  const updateOutline = (content) => {
    const headings = [...content.querySelectorAll("h2, h3")];
    outline.replaceChildren();
    if (!headings.length) {
      outline.hidden = true;
      return;
    }

    const label = document.createElement("p");
    label.className = "outline-label";
    label.textContent = "On this page";
    const list = document.createElement("ol");
    const used = new Map();
    headings.forEach((heading) => {
      heading.id = makeHeadingId(heading.textContent, used);
      const item = document.createElement("li");
      if (heading.tagName === "H3") item.className = "outline-subitem";
      const link = document.createElement("a");
      link.href = `#${heading.id}`;
      link.textContent = heading.textContent;
      item.append(link);
      list.append(item);
    });
    outline.append(label, list);
    outline.hidden = false;
  };

  const render = async () => {
    editor.querySelectorAll("[data-post-field]").forEach((label) => {
      label.hidden = fields.destination.value !== "resources/posts";
    });
    syncTagButtons();
    pathLabel.textContent = requestedPath || destinationPath();
    if (!window.SiteMarkdown) {
      preview.textContent = "The preview could not load. You can still edit and download your Markdown.";
      return;
    }
    const type = document.createElement("p");
    type.className = "eyebrow";
    type.textContent = fields.type.value || "Markdown";
    const title = document.createElement("h1");
    title.textContent = fields.title.value || "Untitled document";
    const description = document.createElement("p");
    description.textContent = fields.description.value;
    const term = document.createElement("p");
    term.className = "math-blog-meta";
    term.textContent = fields.term.value.trim();
    const layout = (body) => {
      previewHeader.replaceChildren(type, title);
      if (term.textContent) previewHeader.append(term);
      if (description.textContent) previewHeader.append(description);
      previewHeader.classList.toggle("site-tex", /[$\\]/.test(previewHeader.textContent));
      previewContent.replaceChildren(body);
      const page = document.createDocumentFragment();
      page.append(previewHeader, previewContent);
      return page;
    };
    try {
      await window.SiteMarkdown.render(preview, fields.body.value, layout);
    } catch (_) {
      preview.replaceChildren(layout(document.createTextNode("Preview unavailable. Your Markdown is still in the editor.")));
    }
    updateOutline(previewContent);
  };

  const draftData = () => ({
    path: requestedPath,
    baseSha,
    lineEnding,
    extraFrontMatter,
    sourceFields,
    destination: fields.destination.value,
    filename: fields.filename.value,
    title: fields.title.value,
    description: fields.description.value,
    type: fields.type.value,
    tags: fields.tags.value,
    category: fields.category.value,
    term: fields.term.value,
    series: fields.series.value,
    series_order: fields.series_order.value,
    comments: fields.comments.value,
    body: fields.body.value,
  });

  const applyData = (data) => {
    lineEnding = data.lineEnding === "\r\n" ? "\r\n" : "\n";
    extraFrontMatter = Array.isArray(data.extraFrontMatter) ? data.extraFrontMatter.filter((line) => typeof line === "string") : [];
    sourceFields = data.sourceFields || {};
    if (data.term === undefined) {
      // The old parser kept a quoted term with the preceding field or with unknown YAML.
      const oldLines = Object.values(sourceFields).flatMap(field => field.lines || []).concat(extraFrontMatter);
      if (oldLines.some(line => yamlField.exec(line)?.[2] === "term")) {
        const header = ["---", ...oldLines, "---", ""].join("\n");
        const recovered = parseMarkdown(header, [...Object.keys(sourceFields), "term"]);
        fields.term.value = recovered.term;
        sourceFields = recovered.sourceFields;
        extraFrontMatter = recovered.extraFrontMatter;
      }
    }
    Object.entries(data).forEach(([name, value]) => {
      if (fields[name] && typeof value === "string") fields[name].value = value;
    });
  };

  const clearMatchingLegacy = () => {
    if (legacyToRemove && readStorage("site-editor-draft") === legacyToRemove) {
      removeStorage("site-editor-draft");
    }
    legacyToRemove = null;
  };

  const scheduleUpdate = () => {
    const saved = writeStorage(draftKey, JSON.stringify(draftData()));
    localSaveFailed = !saved;
    if (saved === "localStorage") clearMatchingLegacy();
    saveStatus.textContent = saved === "localStorage" ? "Draft saved locally" : saved ? "Draft saved in this tab" : "Local saving unavailable";
    window.clearTimeout(renderTimer);
    renderTimer = window.setTimeout(render, 180);
  };

  const showSavedDrafts = () => {
    const keys = new Set();
    for (const storage of ["localStorage", "sessionStorage"]) {
      try {
        for (const key of Object.keys(window[storage])) keys.add(key);
      } catch (_) { /* Check the other storage area. */ }
    }
    const links = recovery.querySelector("ul");
    links.replaceChildren();
    for (const key of [...keys].sort()) {
      const legacy = key === "site-editor-draft";
      const recovered = key.startsWith(recoveredPrefix);
      if (!legacy && !recovered && !key.startsWith(draftPrefix)) continue;
      let draft;
      try {
        draft = JSON.parse(readStorage(key));
      } catch (_) {
        continue;
      }
      if (!draft || !destinations.includes(draft.destination)) continue;
      const scope = legacy ? draft.path || `new/${draft.destination}` : key.slice((recovered ? recoveredPrefix : draftPrefix).length);
      if (typeof scope !== "string") continue;
      const conflict = legacy && readStorage(draftPrefix + scope) !== null;
      if ((recovered || conflict ? recoveredPrefix : draftPrefix) + scope === draftKey) continue;
      const query = new URLSearchParams();
      let label;
      const id = scope.startsWith("template/") && scope.slice(9);
      if (id && Object.hasOwn(templates, id)) {
        query.set("template", id);
        label = templates[id].label;
      } else if (scope === `new/${draft.destination}`) {
        const folder = draft.destination.split("/")[1];
        query.set("kind", folder === "posts" ? "post" : folder);
        label = draft.destination;
      } else if (scope === draft.path && isSupportedPath(scope)) {
        query.set("path", scope);
        label = scope;
      } else {
        continue;
      }
      if (recovered || conflict) query.set("resume", "legacy");
      const link = document.createElement("a");
      link.href = `?${query}`;
      link.textContent = `${draft.title || draft.filename || "Untitled"} · ${label}`;
      const item = document.createElement("li");
      item.append(link);
      links.append(item);
    }
    recovery.hidden = !links.childElementCount;
  };

  const restoreDraft = () => {
    const keys = template ? [draftKey] : [draftKey, "site-editor-draft"];
    for (const key of keys) {
      const stored = readStorage(key);
      if (!stored) continue;
      try {
        const draft = JSON.parse(stored);
        if ((draft.path || "") !== requestedPath) continue;
        if (!requestedPath && draft.destination !== destination) continue;
        baseSha = /^[a-f0-9]{40}$/.test(draft.baseSha || "") ? draft.baseSha : null;
        applyData(draft);
        if (key !== draftKey) {
          legacyToRemove = stored;
          if (writeStorage(draftKey, stored) === "localStorage") clearMatchingLegacy();
        }
        return true;
      } catch (_) {
        // Leave an unreadable legacy draft in storage for recovery.
      }
    }
    return false;
  };

  const applyDefaults = () => {
    fields.destination.value = destination;
    if (template) applyData({ ...template, tags: template.tags.join(", ") });
    else fields.type.value = destination === "resources/posts" ? "Note" : "Markdown";
  };

  const openUnifiedWriter = () => window.location.replace(window.location.pathname);

  const initialize = async () => {
    applyDefaults();
    const restored = restoreDraft();
    if (template && !restored && readStorage(draftKey) === null) {
      openUnifiedWriter();
      return;
    }
    showSavedDrafts();
    const context = document.querySelector("[data-editor-context]");
    let headingText;
    if (requestedPath) {
      headingText = sidecar ? "Edit file details" : "Edit item";
      context.textContent = requestedPath;
    } else if (sidecar) {
      headingText = "Add file details";
      context.textContent = `Use the uploaded file’s name without its extension. The details are saved in ${folder}.`;
      form.querySelector("[data-editor-options]").open = true;
      fields.filename.required = true;
      fields.filename.pattern = "[^\\/\\\\]+";
      fields.filename.title = "Enter the file name without a directory.";
    } else if (template || destination !== "resources/posts") {
      context.textContent = `${template?.label || "Library note"} · ${destination}`;
    } else {
      context.textContent = "New items appear in Blog & notes. Add the library tag to list the same item in the Library.";
    }
    context.hidden = !context.textContent;
    if (headingText) {
      const heading = context.parentElement.querySelector("h1") || document.createElement("h1");
      heading.textContent = headingText;
      if (!heading.isConnected) context.before(heading);
      document.title = document.title.replace("Create new item", headingText);
    }
    form.querySelectorAll("[data-existing-field]").forEach((label) => {
      label.hidden = !requestedPath && !(sidecar && label.contains(fields.type));
    });
    saveStatus.textContent = restored ? "Draft restored" : "New draft";
    if (!requestedPath) {
      form.inert = false;
      render();
      return;
    }

    const supported = isSupportedPath(requestedPath);
    const canEditDraft = supported && restored;
    publishButton.disabled = true;
    downloadButton.disabled = !canEditDraft;
    resetButton.disabled = true;
    fields.filename.disabled = fields.destination.disabled = true;
    form.inert = !canEditDraft;
    if (restored) render();
    try {
      if (!supported) throw new Error("Unsupported document path.");
      const { source, sha } = await loadSource(restored);
      publishedSha = sha;
      const parts = requestedPath.split("/");
      const filename = parts.pop().replace(/\.md$/i, "");
      const folder = parts.join("/");
      original = {
        title: filename, type: folder === "resources/posts" ? "Note" : "Markdown",
        description: "", tags: "", series: "", category: "", term: "", series_order: "", comments: "",
        ...parseMarkdown(source), filename, destination: folder,
      };
      if (!restored) {
        baseSha = sha;
        applyData(original);
        saveStatus.textContent = "Published version";
      } else if (baseSha !== sha && source === completeMarkdown()) {
        baseSha = sha;
        scheduleUpdate();
      } else if (baseSha !== sha) {
        form.querySelector("[data-current-source]").value = source;
        conflict.hidden = false;
        message.textContent = "Review the current source to keep editing this draft against the published version, or download your draft.";
      } else if (!Object.keys(sourceFields).length) {
        sourceFields = original.sourceFields || {};
      }
      publishButton.disabled = !conflict.hidden;
      downloadButton.disabled = resetButton.disabled = false;
      form.inert = false;
      render();
    } catch (_) {
      message.textContent = canEditDraft
        ? "Local draft restored. Download it or reload when the published Markdown is available to review."
        : "The source could not be loaded. Reopen the file from its post or resource preview.";
      saveStatus.textContent = canEditDraft ? "Local draft restored" : "Source unavailable";
      form.inert = false;
      if (!canEditDraft) {
        for (const field of Object.values(fields)) field.disabled = true;
        for (const button of tagGroup.querySelectorAll("button")) button.disabled = true;
      }
    }
  };

  initialize();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && conflict.hidden && (!requestedPath || publishedSha)) publishButton.disabled = false;
  });

  form.addEventListener("input", (event) => {
    if (event.target === fields.tags) syncTagButtons();
    scheduleUpdate();
  });
  form.addEventListener("change", scheduleUpdate);
  tagGroup.addEventListener("click", (event) => {
    const button = event.target.closest("[data-tag]");
    if (!button) return;
    const tags = tagValues(fields.tags.value);
    const name = normalizeTag(button.dataset.tag);
    const others = tags.filter((tag) => tag !== name);
    fields.tags.value = displayTags(others.length === tags.length ? [...tags, name] : others);
    syncTagButtons();
    scheduleUpdate();
  });
  recovery.addEventListener("click", (event) => {
    if (!event.target.closest("a") || !localSaveFailed) return;
    if (writeStorage(draftKey, JSON.stringify(draftData()))) return;
    event.preventDefault();
    message.textContent = "Local saving is unavailable. Download your Markdown or reset this draft before switching.";
  });

  form.querySelector("[data-use-current-base]").addEventListener("click", () => {
    if (!original || !publishedSha) return;
    baseSha = publishedSha;
    conflict.hidden = true;
    publishButton.disabled = false;
    scheduleUpdate();
    message.textContent = "Draft kept. Review changes to continue.";
  });

  publishButton.addEventListener("click", async () => {
    if (publishButton.disabled || !form.reportValidity()) return;
    const saved = writeStorage(draftKey, JSON.stringify(draftData()));
    if (!saved) {
      message.textContent = "This browser could not save the draft for your return from review. Download your Markdown before leaving.";
      return;
    }
    if (saved === "localStorage") clearMatchingLegacy();
    publishButton.disabled = true;
    message.textContent = "Opening submission review…";
    try {
      if (!window.SiteSubmit) throw new Error("The submission screen could not load. Download your Markdown or reload the page.");
      await window.SiteSubmit.open({
        path: requestedPath || destinationPath(), content: completeMarkdown(),
        baseSha: requestedPath ? baseSha : null, returnUrl: window.location.pathname + window.location.search,
      });
    } catch (error) {
      message.textContent = error.message || "The submission screen could not open. Your draft is still here.";
      publishButton.disabled = false;
    }
  });

  downloadButton.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([completeMarkdown()], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName();
    link.click();
    URL.revokeObjectURL(url);
    message.textContent = `${fileName()} downloaded.`;
  });

  resetButton.addEventListener("click", () => {
    if (!window.confirm("Reset this local draft?")) return;
    removeStorage(draftKey);
    localSaveFailed = false;
    clearMatchingLegacy();
    if (template) {
      openUnifiedWriter();
      return;
    }
    window.clearTimeout(renderTimer);
    extraFrontMatter = [];
    sourceFields = {};
    form.reset();
    if (original) {
      applyData(original);
      baseSha = publishedSha;
      conflict.hidden = true;
      publishButton.disabled = false;
    }
    else applyDefaults();
    saveStatus.textContent = "Draft reset";
    message.textContent = "Local draft reset.";
    showSavedDrafts();
    render();
  });
})();
