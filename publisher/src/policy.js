import "../../assets/js/site-batch.js";

export const SITE_ORIGIN = "https://linmuidanya.github.io";
export const REPO = "linmuidanya/linmuidanya.github.io";
export const OWNER_ID = 252322358;
export const REPO_ID = 1309682559;
export const MAX_DRAFT_BYTES = 64 * 1024;
export const MAX_BODY_BYTES = 384 * 1024;
// 8 MiB of binary data becomes ~10.67 MiB of base64. Leave room for paths and form headers.
export const MAX_BATCH_BODY_BYTES = 12 * 1024 * 1024;

const destinations = new Set([
  "page-content", "resources/posts", "resources/markdown", "resources/documents", "resources/images", "resources/source"
]);
const required = ["path", "content", "baseSha", "returnUrl"];

function returnAddress(value) {
  const url = new URL(value);
  if (url.origin !== SITE_ORIGIN || url.username || url.password || url.href.length > 2048) {
    throw new Error("Return to an editor on this website.");
  }
  return url.href;
}

export function parseBatchForm(fields) {
  const keys = Array.from(fields.keys());
  if (keys.length !== 2 || fields.getAll("batch").length !== 1 || fields.getAll("returnUrl").length !== 1 ||
      typeof fields.get("batch") !== "string" || typeof fields.get("returnUrl") !== "string") {
    throw new Error("Send one complete batch and its return address.");
  }
  const batch = globalThis.SiteBatch.validate(JSON.parse(fields.get("batch")));
  return {...batch, returnUrl: returnAddress(fields.get("returnUrl"))};
}

export function parseDraft(fields) {
  if (fields.size !== required.length || required.some(key => fields.getAll(key).length !== 1)) {
    throw new Error("Send one complete draft from the website editor.");
  }
  const path = fields.get("path");
  const slash = path.lastIndexOf("/");
  const filename = path.slice(slash + 1);
  if (path !== "resources/README.md" && (!destinations.has(path.slice(0, slash)) ||
      !filename.endsWith(".md") || /^[._]/.test(filename) || /[\\\p{Cc}\p{Bidi_Control}]/u.test(filename) ||
      /%(?:2e|2f|5c)/i.test(filename) || new TextEncoder().encode(filename).length > 255)) {
    throw new Error("Choose an editable Markdown file on this site.");
  }
  const baseSha = fields.get("baseSha") || null;
  if (baseSha && !/^[a-f0-9]{40}$/i.test(baseSha)) throw new Error("The original file revision is invalid.");
  const returnUrl = returnAddress(fields.get("returnUrl"));

  // A native HTML form normalizes line endings. The Pages handoff encodes the exact UTF-8 bytes first.
  const encoded = fields.get("content");
  if (encoded.length > 4 * Math.ceil(MAX_DRAFT_BYTES / 3)) throw new Error("Drafts can contain up to 64 KiB of UTF-8 text.");
  const binary = atob(encoded);
  if (binary.length > MAX_DRAFT_BYTES || btoa(binary) !== encoded) throw new Error("Invalid draft encoding or size.");
  const bytes = Uint8Array.from(binary, byte => byte.charCodeAt(0));
  const content = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes);
  return {path, content, baseSha, returnUrl};
}
