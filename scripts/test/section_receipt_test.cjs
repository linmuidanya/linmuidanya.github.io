const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const script = readFileSync(join(__dirname, "../../assets/js/prepare-submit.js"), "utf8");
const key = "mathematical-notes:submission";
const original = {
  path: "page-content/cv.md",
  content: "---\ntitle: A section with its own YAML\n---\nEarlier draft",
  baseSha: "a".repeat(40),
  returnUrl: "https://example.com/cv/?edit=1",
  stage: "ready"
};
const updated = {
  ...original, path: "page-content/about.md", content: "---\ntitle: About\n---\nA complete page",
  format: "page-document-v1", returnUrl: "https://example.com/about/?edit=1"
};

function session({canArchive = true} = {}) {
  function storage() {
    const data = new Map();
    return {
      getItem: name => data.get(name) ?? null,
      setItem(name, value) {
        if (name.startsWith("page-markdown-recovery:") && !canArchive) throw Error("No capacity");
        data.set(name, value);
      }
    };
  }
  const localStorage = storage();
  const sessionStorage = storage();
  const location = new URL(original.returnUrl);
  location.assign = () => {};
  const window = {localStorage, sessionStorage};
  window.self = window.top = window;
  vm.runInNewContext(script, {window, location, URL, sessionStorage});
  return {api: window.SiteSubmit, localStorage, sessionStorage};
}

test("staging another page archives an older section byte for byte under its original path", () => {
  const {api, localStorage, sessionStorage} = session();
  sessionStorage.setItem(key, JSON.stringify(original));
  api.open(updated);
  assert.deepEqual(JSON.parse(localStorage.getItem("page-markdown-recovery:" + original.path)),
    [{file: original.path, text: original.content}]);
  assert.equal(api.read().format, updated.format);
  api.setStage(api.read(), "attempted");
  assert.equal(api.read().format, updated.format);
});

test("a failed archive leaves the original section receipt intact", () => {
  const {api, sessionStorage} = session({canArchive: false});
  sessionStorage.setItem(key, JSON.stringify(original));
  assert.throws(() => api.open(updated), /preserve an earlier section draft/);
  assert.equal(api.read().content, original.content);
  assert.equal(api.read().path, original.path);
});

for (const path of ["page-content/cv.md", "page-content/about-page.md"]) {
  test("retired whole-document reviews remain recoverable at " + path, () => {
    const {api, localStorage, sessionStorage} = session();
    const retired = {...original, path, format: "page-document-v1"};
    sessionStorage.setItem(key, JSON.stringify(retired));
    assert.throws(() => api.open(retired), /moved/);
    assert.equal(api.read().path, path);
    api.open(updated);
    assert.deepEqual(JSON.parse(localStorage.getItem("page-markdown-recovery:" + path)),
      [{file: path, text: original.content}]);
    assert.equal(api.read().path, updated.path);
  });
}
