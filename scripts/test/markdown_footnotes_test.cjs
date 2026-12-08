const test = require("node:test");
const assert = require("node:assert/strict");
global.window = global;
const {Marked} = require("../../assets/lib/marked/marked.umd.js");
require("../../assets/js/markdown-footnotes.js");

function renderer() {
  return MarkdownFootnotes.install(new Marked({gfm: true}));
}

test("a footnote and ordinary reference link resolve on opposite sides of a widget", () => {
  const parse = renderer();
  const source = [
    "Use [the CV][cv]. A note.[^proof]",
    '<div class="page-slot-0"></div>',
    "[cv]: /cv/",
    "[^proof]: A [linked proof][cv] with *emphasis*.",
    "    Second paragraph."
  ].join("\n\n");
  const html = parse(source);
  assert.match(html, /href="\/cv\/">the CV<\/a>/);
  assert.match(html, /id="fnref:proof"[^>]*><a href="#fn:proof"/);
  assert.match(html, /page-slot-0[\s\S]*id="fn:proof"/);
  assert.match(html, /href="\/cv\/">linked proof<\/a> with <em>emphasis<\/em>/);
  assert.match(html, /<p>Second paragraph\.&nbsp;<a href="#fnref:proof"/);
  const preview = parse(source, "preview-1-");
  assert.match(preview, /id="preview-1-fn:proof"/);
  assert.match(preview, /href="#preview-1-fnref:proof"/);
  assert.doesNotMatch(preview, /(?:id|href)="(?:#)?fn(?:ref)?:proof"/);
  assert.equal(parse(source), html);
});

test("first reference orders notes, repeated references get distinct return links, unused notes stay hidden", () => {
  const html = renderer()("First[^b], again[^b], then[^a].\n\n[^a]: One.\n\n[^b]: Replaced.\n\n[^b]: Two.\n\n[^unused]: Omit.");
  assert.match(html, /href="#fn:b"[^>]*>1<\/a>/);
  assert.match(html, /href="#fn:a"[^>]*>2<\/a>/);
  assert.match(html, /id="fnref:b:1"/);
  assert.match(html, /id="fn:b"[\s\S]*href="#fnref:b:1"[\s\S]*id="fn:a"/);
  assert.doesNotMatch(html, /Replaced|Omit|id="fn:unused"/);
});

test("code, escaped and unknown marks stay literal; rendered links contain no nested anchors", () => {
  const html = renderer()("Literal `[^x]`, escaped \\[^x], missing [^other], [link [^x]](/), actual[^x].\n\n```\n[^code]: example\n```\n\n[^x]: Body.");
  assert.match(html, /<code>\[\^x\]<\/code>, escaped \[\^x\], missing \[\^other\]/);
  assert.match(html, /<a href="\/">link \[\^x\]<\/a>/);
  assert.match(html, /<code>\[\^code\]: example/);
  assert.equal(html.match(/role="doc-noteref"/g).length, 1);
  assert.doesNotMatch(html, /fn:code/);
});

test("nested notes share document references and collect later backlinks", () => {
  const html = renderer()("Read[^a].\n\n[^a]: Next[^b].\n\n[^b]: Back[^a].");
  assert.match(html, /href="#fnref:a:1"/);
  assert.match(html, /id="fn:b"[^>]*><p>Back<sup id="fnref:a:1"/);
});

test("math tokens remain intact in footnotes and TeX does not create a Markdown reference", async () => {
  // Inspect the live tokenizer's HTML before DOM sanitization or MathJax.
  window.marked = require("../../assets/lib/marked/marked.umd.js");
  window.document = {querySelectorAll() { return []; }, addEventListener() {}};
  window.DOMPurify = {sanitize(html) { return html; }};
  require("../../assets/js/math-markdown.js");
  let html;
  const container = {
    classList: {add() {}}, replaceChildren(output) { html = output; }, querySelector() { return null; }
  };
  await SiteMarkdown.render(container, "Read[^proof] and $x_{[^proof]}$.\n\n[^proof]: Here $z_1$ is positive.");
  assert.match(html, /<span class="site-tex">\\\(x_\{\[\^proof\]\}\\\)<\/span>/);
  assert.match(html, /id="preview-1-fn:proof"[\s\S]*<span class="site-tex">\\\(z_1\\\)<\/span>/);
  assert.equal(html.match(/role="doc-noteref"/g).length, 1);
});
