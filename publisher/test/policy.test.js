import test from "node:test";
import assert from "node:assert/strict";
import {MAX_DRAFT_BYTES, parseDraft, SITE_ORIGIN} from "../src/policy.js";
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
