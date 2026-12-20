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
  assert.equal(doc.metadata.time, "2025-09-01");
  assert.equal(doc.metadata.event_time, undefined);
  assert.equal(doc.metadata.modified_time, undefined);
  assert.match(WriterLegacy.previousDates(draft), /2025-12-01 13:00/);
});


test("canonical time takes priority and uses the same exact timestamp syntax", () => {
  const doc = MarkdownDocument.parse("---\ntime: 2026-07-19T23:59:58.123456789-07:00\nevent_time: invalid\n---\n");
  assert.equal(doc.metadata.time, "2026-07-19T23:59:58.123456789-07:00");
  assert.equal(MarkdownDocument.metadataProblem(doc.metadata), "");
  assert.match(MarkdownDocument.metadataProblem({time: "invalid", event_time: "2025-09-01"}), /for time/);
  assert.equal(PostTimes.eventLabel({time: "2026-07-19/2026-07-20", event_time: "2025-09-01"}), "Jul 19–20, 2026");
  assert.equal(PostTimes.eventLabel({time: "", event_time: "2025-09-01"}, "Git date"), "Git date");
});

test("legacy drafts use canonical names without changing untouched old source", () => {
  const legacy = {title: "Talk", event_time: "2025-09-01", venue: "Shenzhen"};
  const newSource = MarkdownDocument.parse(WriterLegacy.source(legacy)).metadata;
  assert.equal(newSource.time, "2025-09-01");
  assert.equal(newSource.place, "Shenzhen");
  assert.equal(newSource.event_time, undefined);
  assert.equal(newSource.venue, undefined);
  const path = "resources/posts/a.md";
  const originalSource = "---\ntitle: Talk\nevent_time: 2025-09-01\nvenue: Shenzhen\npermalink: /notes/stable/\n---\n\nBody.\n";
  assert.equal(WriterLegacy.source({...legacy, path}, {path, originalSource}), originalSource);
  const edited = MarkdownDocument.parse(WriterLegacy.source({...legacy, path, venue: "", event_time: "2025-10-02"}, {path, originalSource})).metadata;
  assert.equal(edited.time, "2025-10-02");
  assert.equal(edited.place, "");
  assert.equal(edited.permalink, "/notes/stable/");
  assert.match(WriterLegacy.previousDates({pendingTimes: {event_time: ["2025-10-02", "13:00"]}}), /2025-10-02 13:00/);
});
