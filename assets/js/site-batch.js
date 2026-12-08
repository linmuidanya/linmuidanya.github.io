(() => {
  "use strict";
  const MAX_BYTES = 8 * 1024 * 1024;
  const MAX_UPLOAD_FILES = 20;
  const MAX_DELETE_FILES = 100;
  const settingsPaths = new Set(["_data/blog.yml", "_data/navigation.yml"]);
  const UPLOAD_EXTENSIONS = Object.freeze({
    documents: ["pdf", "doc", "docx", "ppt", "pptx", "txt"],
    images: ["png", "jpg", "jpeg", "gif", "webp", "avif"],
    markdown: ["md"],
    source: ["c", "cc", "cpp", "csv", "h", "hpp", "java", "json", "lean", "lua", "m", "hs", "lhs", "py", "r", "rb", "rs", "scala", "sh", "sql", "swift", "tex", "toml", "txt", "yaml", "yml"],
  });
  const oid = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
  function requireValue(test, message) { if (!test) throw new Error(message); }
  function shape(obj, keys) {
    return obj && typeof obj === "object" && !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
  }
  function parts(path) {
    requireValue(typeof path === "string", "Choose a file in a published content folder.");
    const [resources, folder, name, ...more] = path.split("/");
    requireValue(resources === "resources" && !more.length && name && !/^[._]/.test(name) &&
      !/[\\\p{Cc}\p{Bidi_Control}]/u.test(name) && new TextEncoder().encode(name).length <= 255,
      "Choose a visible file directly inside a published content folder.");
    return {folder, name};
  }
  function validateUploadPath(path) {
    const {folder, name} = parts(path);
    const extensions = Object.hasOwn(UPLOAD_EXTENSIONS, folder) && UPLOAD_EXTENSIONS[folder];
    const sidecar = folder !== "markdown" && name.endsWith(".md");
    const attachment = sidecar ? name.slice(0, -3) : name;
    const dot = attachment.lastIndexOf(".");
    requireValue(extensions && dot > 0 && extensions.includes(attachment.slice(dot + 1).toLowerCase()) &&
      (folder !== "markdown" || name.endsWith(".md")), "This file type is not supported in the selected folder.");
    requireValue(name.trim() === name && !/%[\da-f]{2}/i.test(name) && !/[.\s]$/.test(attachment), "Rename this file to remove leading or trailing spaces, trailing dots, or percent-encoded sequences such as %2F.");
    return path;
  }
  function checkSignature(path, data) {
    const ext = path.split(".").pop().toLowerCase();
    const office = "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1";
    let matches = true;
    switch (ext) {
      case "pdf": matches = data.slice(0, 1024).includes("%PDF-"); break;
      case "png": matches = data.startsWith("\x89PNG\r\n\x1a\n"); break;
      case "jpg": case "jpeg": matches = data.startsWith("\xff\xd8\xff"); break;
      case "gif": matches = /^GIF8[79]a/.test(data); break;
      case "webp": matches = data.startsWith("RIFF") && data.slice(8, 12) === "WEBP"; break;
      case "avif": matches = data.slice(4, 8) === "ftyp" && /avi[fs]/.test(data.slice(8, 128)); break;
      case "docx": case "pptx": matches = data.startsWith("PK\x03\x04"); break;
      case "doc": matches = data.startsWith(office) || data.startsWith("{\\rtf"); break;
      case "ppt": matches = data.startsWith(office); break;
    }
    requireValue(matches, "The contents of " + path + " do not match the ." + ext + " format. Choose the original file or correct its extension.");
  }
  function validateUploads(files) {
    requireValue(Array.isArray(files) && files.length && files.length <= MAX_UPLOAD_FILES, "Choose between 1 and 20 upload files.");
    let bytes = 0;
    const paths = new Set(), names = new Set();
    const validated = files.map(file => {
      requireValue(shape(file, ["path", "content"]), "An upload entry is incomplete.");
      const path = validateUploadPath(file.path);
      const key = path.normalize("NFC").toLowerCase();
      requireValue(!names.has(key), "Each uploaded filename must be unique in its folder.");
      paths.add(path); names.add(key);
      const content = file.content;
      requireValue(typeof content === "string" && content.length <= 4 * Math.ceil((MAX_BYTES - bytes) / 3), "The entire upload must fit within 8 MiB.");
      let binary;
      try { binary = atob(content); } catch { throw new Error("The upload contains invalid base64 file data."); }
      requireValue(btoa(binary) === content, "The upload contains invalid base64 file data.");
      bytes += binary.length;
      requireValue(bytes <= MAX_BYTES, "The entire upload must fit within 8 MiB.");
      checkSignature(path, binary);
      if (path.endsWith(".md") || path.startsWith("resources/source/") || /\.txt$/i.test(path)) {
        const textBytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) textBytes[i] = binary.charCodeAt(i);
        try { new TextDecoder("utf-8", {fatal: true}).decode(textBytes); }
        catch { throw new Error("Markdown and source files must contain valid UTF-8 text."); }
      }
      // Jekyll treats any extension as a page if the bytes start with YAML front matter.
      if (!path.endsWith(".md")) requireValue(!/^(?:\xEF\xBB\xBF)?---[ \t]*(?:\r?\n|$)/.test(binary), "Use a standalone Markdown note or metadata companion for YAML front matter.");
      return {path, content};
    });
    for (const path of paths) if (path.endsWith(".md") && !path.startsWith("resources/markdown/")) {
      requireValue(paths.has(path.slice(0, -3)), "Upload a metadata file together with its matching attachment.");
    }
    return validated;
  }
  function validateItems(items) {
    requireValue(Array.isArray(items) && items.length && items.length <= MAX_DELETE_FILES, "Select between 1 and 100 published items.");
    const unique = new Map(), groups = new Set();
    const validated = items.map(item => {
      requireValue(shape(item, ["title", "files"]) && typeof item.title === "string" && item.title.length <= 4096 &&
        Array.isArray(item.files) && item.files.length && item.files.length <= 2, "Choose complete items from the published catalogue.");
      const files = item.files.map(file => {
        requireValue(shape(file, ["path", "baseSha", "role"]) && oid(file.baseSha), "The selected file is missing its published revision.");
        const {folder, name} = parts(file.path);
        const role = file.role;
        const valid = folder === "posts" ? role === "post" && name.endsWith(".md") :
          folder === "markdown" ? role === "markdown" && name.endsWith(".md") :
          ["documents", "images", "source"].includes(folder) && (role === "metadata" ? name.endsWith(".md") : role === "attachment");
        requireValue(valid, "The selection contains an invalid file or role.");
        requireValue(!unique.has(file.path) || unique.get(file.path) === file.baseSha, "The selection contains inconsistent file revisions.");
        unique.set(file.path, file.baseSha);
        return {path: file.path, baseSha: file.baseSha, role};
      });
      const group = JSON.stringify(files.map(file => file.path).sort());
      requireValue(!groups.has(group) && (files.length === 1 ? files[0].role !== "metadata" :
        files.some(file => file.role === "attachment") && files.some(file => file.role === "metadata") && files[0].path !== files[1].path),
        "Select each attachment and its matching metadata as one item.");
      groups.add(group);
      return {title: item.title, files};
    });
    requireValue(unique.size <= MAX_DELETE_FILES, "Select at most 100 source files per deletion.");
    return validated;
  }
  function validateSettings(files) {
    requireValue(Array.isArray(files) && files.length >= 1 && files.length <= settingsPaths.size,
      "Choose the changed navigation or site label files.");
    const seen = new Set();
    const encoder = new TextEncoder();
    let bytes = 0;
    return files.map(file => {
      requireValue(shape(file, ["path", "baseSha", "content"]) && settingsPaths.has(file.path) && !seen.has(file.path),
        "Only the navigation and site label files can be updated here, once each.");
      seen.add(file.path);
      requireValue(oid(file.baseSha), "Reload site settings to get the original file revision.");
      const {content} = file;
      requireValue(typeof content === "string" && content.trim() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u.test(content),
        "Each settings file must contain valid text.");
      bytes += encoder.encode(content).length;
      requireValue(bytes <= 65536, "Site settings must fit within 64 KiB in total.");
      return {path: file.path, baseSha: file.baseSha, content};
    });
  }
  function validate(input) {
    requireValue(oid(input?.baseRevision), "Reload the published website to get its current revision.");
    if (input.kind === "upload" && shape(input, ["kind", "baseRevision", "files"])) {
      return {kind: "upload", baseRevision: input.baseRevision, files: validateUploads(input.files)};
    }
    if (input.kind === "delete" && shape(input, ["kind", "baseRevision", "items"])) {
      return {kind: "delete", baseRevision: input.baseRevision, items: validateItems(input.items)};
    }
    if (input.kind === "settings" && shape(input, ["kind", "baseRevision", "files"])) {
      return {kind: "settings", baseRevision: input.baseRevision, files: validateSettings(input.files)};
    }
    throw new Error("Choose an upload, deletion, or site settings change.");
  }
  globalThis.SiteBatch = Object.freeze({validate, validateUploadPath, UPLOAD_EXTENSIONS, MAX_BYTES, MAX_UPLOAD_FILES, MAX_DELETE_FILES});
})();
