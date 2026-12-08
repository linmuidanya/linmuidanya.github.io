const test = require("node:test");
const assert = require("node:assert/strict");

global.window = global;
window.jsyaml = require("../../assets/lib/js-yaml/js-yaml.min.js");
require("../../assets/js/post-times.js");
require("../../assets/js/post-source-fields.js");
require("../../assets/js/markdown-document.js");
require("../../assets/js/writer-legacy.js");

test("the shared document parser keeps the Markdown body and original date precision", () => {
  const body = "\nA formula $x_1$.\r\n";
  const source = "\uFEFF---\r\ntitle: TeX\r\nevent_time: 2026-07-19T23:59:58.123456789-07:00\r\n---\r\n" + body;
  const doc = MarkdownDocument.parse(source);
  assert.equal(doc.body, body);
  assert.equal(doc.metadata.event_time, "2026-07-19T23:59:58.123456789-07:00");
  assert.equal(MarkdownDocument.metadataProblem(doc.metadata), "");
  assert.match(MarkdownDocument.parse("---\ntitle: Foo\n").error, /three dashes/);
  assert.match(MarkdownDocument.parse("---\ntitle: bad\nitems: [\n---\n").error, /YAML error on line/);
  assert.equal(MarkdownDocument.parse(body).hasHeader, false);
});

test("typing in a browser preserves untouched mixed line endings and YAML comments", () => {
  const source = "\uFEFF---\r\ntitle: A # heading\ncustom: [x, y]\r\n---\n\nBody.\r\n";
  const displayed = source.replace(/\r\n/g, "\n");
  assert.equal(MarkdownDocument.editedSource(source, displayed), source);
  assert.equal(MarkdownDocument.editedSource(source, displayed.replace("Body.", "Edited.")), source.replace("Body.", "Edited."));
});

test("a legacy draft applies its unsent text to its verified original without reformatting", () => {
  const path = "resources/posts/a.md";
  const originalSource = "\uFEFF---\r\ntitle: 'A' # heading\r\ncustom: [x, y]\r\n---\r\n\r\nBody.\r\n";
  const draft = {path, title: "B", body: "Unsent $x$.\n"};
  const source = WriterLegacy.source(draft, {path, originalSource});
  assert.equal(MarkdownDocument.parse(source).metadata.title, "B");
  assert.ok(source.startsWith("\uFEFF---\r\n"));
  assert.ok(source.includes("# heading\r\ncustom: [x, y]\r\n"));
  assert.ok(source.endsWith("\r\nUnsent $x$.\r\n"));
});

test("a new draft recovers its teaching record and keeps unfinished old dates for the author", () => {
  const draft = {destination: "resources/posts", title: "MAT3280", tags: "teaching, probability", term: "2025 Fall",
    event_date: "2025-09-01", body: "TA notes.", pendingTimes: {modified_time: ["2025-12-01", "13:00"]}};
  const doc = MarkdownDocument.parse(WriterLegacy.source(draft));
  assert.deepEqual(doc.metadata.tags, ["teaching", "probability"]);
  assert.equal(doc.metadata.event_time, "2025-09-01");
  assert.equal(doc.metadata.modified_time, undefined);
  assert.match(WriterLegacy.previousDates(draft), /2025-12-01 13:00/);
});
