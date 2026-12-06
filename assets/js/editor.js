(() => {
  const editor = document.querySelector("[data-editor]");
  if (!editor) return;

  const form = editor.querySelector("[data-editor-form]");
  const preview = editor.querySelector("[data-editor-preview]");
  const outline = editor.querySelector("[data-editor-outline]");
  const pathLabel = editor.querySelector("[data-preview-path]");
  const saveStatus = editor.querySelector("[data-save-status]");
  const message = editor.querySelector("[data-editor-message]");
  const publishButton = editor.querySelector("[data-editor-publish]");
  const downloadButton = editor.querySelector("[data-editor-download]");
  const resetButton = editor.querySelector("[data-editor-reset]");
  const templatePicker = form.querySelector("[data-template-picker]");
  const fields = Object.fromEntries(
    ["destination", "filename", "title", "description", "type", "tags", "category", "series", "series_order", "comments", "body"].map((name) => [
      name,
      form.elements.namedItem(name),
    ])
  );
  const repository = editor.dataset.repository;
  const params = new URLSearchParams(window.location.search);
  const requestedPath = params.get("path") || "";
  templatePicker.value = requestedPath ? "" : params.get("template") || "";
  const templateId = templatePicker.value;
  const template = templateId ? JSON.parse(templatePicker.selectedOptions[0].dataset.template) : null;
  const destinations = [...fields.destination.options].map((option) => option.value);
  const kind = params.get("kind");
  const requestedDestination = template?.destination || (kind === "post" ? "resources/posts" : `resources/${kind}`);
  const destination = destinations.includes(requestedDestination) ? requestedDestination : "resources/markdown";
  const newDraft = templateId ? `template/${templateId}` : `new/${destination}`;
  const draftKey = `site-editor-draft:${requestedPath || newDraft}`;
  const importKey = `site-editor-import:${requestedPath}`;
  let original = null;
  let renderTimer;
  let extraFrontMatter = [];
  let legacyToRemove = null;
  let localSaveFailed = false;

  const readStorage = (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  };

  const writeStorage = (key, value) => {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  };

  const removeStorage = (key) => {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {
      // Storage can be unavailable in privacy-restricted browser contexts.
    }
  };

  const decodeBase64 = (encoded) => {
    const bytes = Uint8Array.from(window.atob(encoded), (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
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

  const parseMarkdown = (source) => {
    const match = source.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)([\s\S]*)$/);
    if (!match) return { body: source };

    const metadata = {};
    const passthrough = [];
    let preserveLine = false;
    match[1].split("\n").forEach((line) => {
      const field = line.match(/^([a-zA-Z_][\w-]*):\s*(.*)$/);
      if (field) {
        preserveLine = !Object.hasOwn(fields, field[1]);
        if (!preserveLine) metadata[field[1]] = unquote(field[2]);
      }
      if (preserveLine) passthrough.push(line);
    });
    if (metadata.tags) {
      metadata.tags = metadata.tags
        .replace(/^\[|\]$/g, "")
        .split(",")
        .map((tag) => unquote(tag))
        .filter(Boolean)
        .join(", ");
    }
    return { ...metadata, extraFrontMatter: passthrough, body: match[2].replace(/^\n+/, "") };
  };

  const slugify = (value) =>
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "untitled";

  const fileName = () => requestedPath
    ? requestedPath.split("/").pop()
    : `${slugify(fields.filename.value.replace(/\.md$/i, ""))}.md`;
  const destinationPath = () => `${fields.destination.value}/${fileName()}`;
  const quoteYaml = (value) => JSON.stringify(value.trim());

  const completeMarkdown = () => {
    const tags = fields.tags.value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean)
      .map(quoteYaml)
      .join(", ");
    const metadata = [
      "---",
      `title: ${quoteYaml(fields.title.value)}`,
      `description: ${quoteYaml(fields.description.value)}`,
      `type: ${quoteYaml(fields.type.value)}`,
      `tags: [${tags}]`,
      ...(fields.destination.value === "resources/posts" && fields.category.value
        ? [`category: ${quoteYaml(fields.category.value)}`] : []),
      ...(fields.destination.value === "resources/posts" && fields.series.value.trim()
        ? [`series: ${quoteYaml(fields.series.value)}`,
          ...(/^[1-9][0-9]*$/.test(fields.series_order.value)
            ? [`series_order: ${fields.series_order.value}`] : [])]
        : []),
      ...(fields.destination.value === "resources/posts" && fields.comments.value === "false"
        ? ["comments: false"] : []),
      ...extraFrontMatter,
      "---",
      "",
    ];
    return `${metadata.join("\n")}\n${fields.body.value.trimEnd()}\n`;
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
    pathLabel.textContent = requestedPath || destinationPath();
    if (!window.marked || !window.DOMPurify) {
      preview.textContent = "The preview could not load. You can still edit and download your Markdown.";
      return;
    }
    window.MathJax?.typesetClear?.([preview]);
    preview.replaceChildren();

    const header = document.createElement("header");
    header.className = "editor-preview-meta";
    const type = document.createElement("p");
    type.className = "eyebrow";
    type.textContent = fields.type.value || "Markdown";
    const title = document.createElement("h1");
    title.textContent = fields.title.value || "Untitled document";
    const description = document.createElement("p");
    description.textContent = fields.description.value;
    header.append(type, title);
    if (description.textContent) header.append(description);

    const content = document.createElement("div");
    content.className = "editor-preview-body";
    const rendered = window.marked.parse(fields.body.value, { gfm: true });
    content.innerHTML = window.DOMPurify.sanitize(rendered);
    preview.append(header, content);
    updateOutline(content);

    if (window.MathJax?.typesetPromise) {
      try {
        await window.MathJax.typesetPromise([content]);
      } catch (_) {
        // Keep the Markdown preview usable when the optional math renderer fails.
      }
    }
  };

  const draftData = () => ({
    path: requestedPath,
    extraFrontMatter,
    destination: fields.destination.value,
    filename: fields.filename.value,
    title: fields.title.value,
    description: fields.description.value,
    type: fields.type.value,
    tags: fields.tags.value,
    category: fields.category.value,
    series: fields.series.value,
    series_order: fields.series_order.value,
    comments: fields.comments.value,
    body: fields.body.value,
  });

  const applyData = (data) => {
    if (data.category === "lectures") data = { ...data, category: "talks" };
    extraFrontMatter = Array.isArray(data.extraFrontMatter) ? data.extraFrontMatter.filter((line) => typeof line === "string") : [];
    if (data.category && ![...fields.category.options].some((option) => option.value === data.category)) {
      fields.category.add(new Option(data.category, data.category));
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
    if (saved) clearMatchingLegacy();
    saveStatus.textContent = saved ? "Draft saved locally" : "Local saving unavailable";
    window.clearTimeout(renderTimer);
    renderTimer = window.setTimeout(render, 180);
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
        applyData(draft);
        if (key !== draftKey) {
          legacyToRemove = stored;
          if (writeStorage(draftKey, stored)) clearMatchingLegacy();
        }
        return true;
      } catch (_) {
        // Leave an unreadable legacy draft in storage for recovery.
      }
    }
    return false;
  };

  const applyDefaults = () => {
    templatePicker.value = templateId;
    fields.destination.value = destination;
    if (template) applyData({ ...template, tags: template.tags.join(", ") });
    else if (destination === "resources/posts") fields.type.value = "Note";
  };

  const initialize = async () => {
    form.querySelector("[data-template-field]").hidden = Boolean(requestedPath);
    applyDefaults();
    const restored = restoreDraft();
    saveStatus.textContent = restored ? "Draft restored" : "New draft";
    if (!requestedPath) {
      form.inert = false;
      render();
      return;
    }

    const supported = /^resources\/(posts|markdown|images|documents|source)\/[^/]+\.md$/u.test(requestedPath);
    const canEditDraft = supported && restored;
    publishButton.disabled = downloadButton.disabled = !canEditDraft;
    resetButton.disabled = true;
    fields.filename.disabled = fields.destination.disabled = true;
    form.inert = !canEditDraft;
    if (restored) render();
    try {
      if (!supported) throw new Error("Unsupported document path.");
      const imported = params.get("source") === "github" ? null : readStorage(importKey);
      let source;
      if (imported) {
        source = decodeBase64(imported);
      } else {
        const path = requestedPath.split("/").map(encodeURIComponent).join("/");
        const response = await fetch(`https://raw.githubusercontent.com/${repository}/main/${path}`);
        if (!response.ok) throw new Error("Source unavailable.");
        source = await response.text();
      }
      const parts = requestedPath.split("/");
      const filename = parts.pop().replace(/\.md$/i, "");
      const folder = parts.join("/");
      original = {
        title: filename, type: folder === "resources/posts" ? "Note" : "Markdown",
        description: "", tags: "", series: "", category: "", series_order: "", comments: "",
        ...parseMarkdown(source), filename, destination: folder,
      };
      if (!restored) {
        applyData(original);
        saveStatus.textContent = "Published version";
      }
      publishButton.disabled = downloadButton.disabled = resetButton.disabled = false;
      form.inert = false;
      render();
    } catch (_) {
      message.textContent = canEditDraft
        ? "Local draft restored. Reopen the post to reload the published version for Reset."
        : "The source could not be loaded. Reopen the file from its post or resource preview.";
      saveStatus.textContent = canEditDraft ? "Local draft restored" : "Source unavailable";
      form.inert = false;
      if (!canEditDraft) {
        for (const field of Object.values(fields)) field.disabled = true;
      }
    }
  };

  const copyText = async (value) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
    const temporary = document.createElement("textarea");
    temporary.value = value;
    temporary.style.position = "fixed";
    temporary.style.opacity = "0";
    document.body.append(temporary);
    temporary.select();
    const copied = document.execCommand("copy");
    temporary.remove();
    if (!copied) throw new Error("Clipboard unavailable");
  };

  initialize();

  form.addEventListener("input", (event) => {
    if (event.target !== fields.destination && event.target !== templatePicker) scheduleUpdate();
  });
  form.addEventListener("change", (event) => {
    if (event.target !== fields.destination && event.target !== templatePicker) {
      scheduleUpdate();
      return;
    }
    const url = new URL(window.location.href);
    const nextTemplate = event.target === templatePicker ? templatePicker.value : "";
    if (nextTemplate) {
      url.searchParams.set("template", nextTemplate);
      url.searchParams.delete("kind");
    } else {
      const folder = fields.destination.value.split("/").pop();
      url.searchParams.set("kind", folder === "posts" ? "post" : folder);
      url.searchParams.delete("template");
    }
    // Keep the draft associated with its original route when retrying an interrupted save.
    templatePicker.value = templateId;
    fields.destination.value = destination;
    if (localSaveFailed && !writeStorage(draftKey, JSON.stringify(draftData()))) {
      message.textContent = "Local saving is unavailable. Download your Markdown or reset this draft before switching.";
      return;
    }
    window.location.assign(url);
  });

  publishButton.addEventListener("click", async () => {
    if (!form.reportValidity()) return;
    const targetPath = requestedPath.split("/").map(encodeURIComponent).join("/");
    const url = requestedPath
      ? `https://github.com/${repository}/edit/main/${targetPath}`
      : `https://github.com/${repository}/new/main/${fields.destination.value}?filename=${encodeURIComponent(fileName())}`;
    window.open(url, "_blank", "noopener,noreferrer");
    try {
      await copyText(completeMarkdown());
      message.textContent = "Markdown copied. Paste it into the GitHub editor, then commit the file.";
    } catch (_) {
      message.textContent = "The browser could not copy the Markdown. Download the file instead.";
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
    window.clearTimeout(renderTimer);
    extraFrontMatter = [];
    form.reset();
    if (original) applyData(original);
    else applyDefaults();
    saveStatus.textContent = "Draft reset";
    message.textContent = "Local draft reset.";
    render();
  });
})();
