import test from "node:test";
import assert from "node:assert/strict";
import {MAX_DRAFT_BYTES, parseBatchForm, parseDraft, SITE_ORIGIN} from "../src/policy.js";
import {reviewPage} from "../src/ui.js";

const encoded = text => Buffer.from(text, "utf8").toString("base64");
const fields = (changes = {}) => new URLSearchParams({
  path: "page-content/about-page.md", baseSha: "a".repeat(40), returnUrl: SITE_ORIGIN + "/?edit=1",
  content: encoded("\ufeff# Gröbner bases\r\n\n数学 $x^2$\n"), ...changes
});

test("the top-level form preserves exact Markdown, returns, and source revisions", () => {
  const draft = parseDraft(fields());
  assert.equal(draft.content, "\ufeff# Gröbner bases\r\n\n数学 $x^2$\n");
  assert.equal(draft.baseSha, "a".repeat(40));
  assert.equal(draft.returnUrl, SITE_ORIGIN + "/?edit=1");
  for (const path of ["resources/README.md", "resources/posts/高等 数学+.md", "resources/documents/Equation #2.pdf.md"]) {
    assert.equal(parseDraft(fields({path, baseSha: ""})).baseSha, null);
  }
});

test("server rejects disallowed paths, origins, revisions and ambiguous fields", () => {
  for (const path of ["", "resources/pdfs/a.md", "page-content/_template.md", "resources/posts/.hidden.md",
    ".github/workflows/pages.yml", "resources/posts/../../page-content/a.md", "resources/source/%2fattacker.md",
    "resources/source/a\\b.md", "page-content/\u202eevil.md", "page-content/very-long-" + "a".repeat(250) + ".md"]) {
    assert.throws(() => parseDraft(fields({path})), path);
  }
  for (const returnUrl of ["https://example.net/x", "javascript:alert(1)", "https://other@linmuidanya.github.io/"]) {
    assert.throws(() => parseDraft(fields({returnUrl})));
  }
  assert.throws(() => parseDraft(fields({baseSha: "main"})));
  const duplicate = fields();
  duplicate.append("path", "page-content/second.md");
  assert.throws(() => parseDraft(duplicate));
  assert.throws(() => parseDraft(fields({author: "another-person"})));
});

test("server enforces the UTF-8 size boundary and canonical Base64", () => {
  assert.equal(parseDraft(fields({content: encoded("a".repeat(MAX_DRAFT_BYTES))})).content.length, MAX_DRAFT_BYTES);
  for (const content of [encoded("a".repeat(MAX_DRAFT_BYTES + 1)), "//8=", "not base64!", "YQ", "YQ==\n"]) {
    assert.throws(() => parseDraft(fields({content})));
  }
});

test("review escapes draft text, requires a verified login to publish, and locks terminal states", () => {
  const model = {draft: parseDraft(fields({content: encoded("<script>alert(0)</script>")})), csrf: "csrf", nonce: "nonce"};
  const signedOut = reviewPage(model);
  assert.match(signedOut, /action="\/login"/);
  assert.doesNotMatch(signedOut, /action="\/publish"|<script>/);
  const signedIn = reviewPage({...model, login: "linmuidanya"});
  assert.match(signedIn, /action="\/publish"/);
  assert.match(signedIn, /action="\/logout"/);
  assert.match(signedIn, /name="nonce" value="nonce"/);
  assert.match(signedIn, /&lt;script&gt;/);
  for (const stage of ["attempted", "conflict", "done"]) {
    assert.doesNotMatch(reviewPage({...model, login: "linmuidanya", stage}), /action="\/publish"/);
  }
});

test("multipart handoffs validate batch data server-side and reject ambiguous fields and return origins", () => {
  const make = (path = "resources/documents/notes.pdf", content = encoded("%PDF-1.7\n"), url = SITE_ORIGIN + "/upload/") => {
    const form = new FormData();
    form.append("batch", JSON.stringify({kind: "upload", baseRevision: "f".repeat(40), files: [{path, content}]}));
    form.append("returnUrl", url);
    return form;
  };
  assert.equal(parseBatchForm(make()).files[0].path, "resources/documents/notes.pdf");
  for (const bad of [make("../x.pdf"), make("page-content/draft.md"), make("resources/documents/notes.pdf", encoded("not PDF")),
    make("resources/documents/notes.pdf", encoded("%PDF-1.7\n"), "https://elsewhere.example/")]) {
    assert.throws(() => parseBatchForm(bad));
  }
  const duplicate = make();
  duplicate.append("batch", duplicate.get("batch"));
  assert.throws(() => parseBatchForm(duplicate));
  const file = make();
  file.set("batch", new Blob(["{}"]), "upload.json");
  assert.throws(() => parseBatchForm(file));
});

test("settings handoffs only accept the two allowed paths and require an original blob", () => {
  const file = {path: "_data/blog.yml", baseSha: "a".repeat(40), content: 'title: "π"\ndescription: "Math notes"\n'};
  const form = new FormData();
  form.set("returnUrl", SITE_ORIGIN + "/manage/");
  const submit = files => {
    form.set("batch", JSON.stringify({kind: "settings", baseRevision: "c".repeat(40), files}));
    return parseBatchForm(form);
  };
  assert.deepEqual(submit([file]).files, [file]);
  assert.throws(() => submit([file, file]));
  for (const path of ["_config.yml", "_data/Blog.yml", "_data/private.yml", "_data/../_data/blog.yml"]) {
    assert.throws(() => submit([{...file, path}]));
  }
  assert.throws(() => submit([{...file, baseSha: null}]));
  assert.throws(() => parseDraft(fields({path: file.path})));
});
