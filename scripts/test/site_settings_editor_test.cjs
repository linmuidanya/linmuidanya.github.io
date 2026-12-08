const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");

global.window = global;
window.jsyaml = require("../../assets/lib/js-yaml/js-yaml.min.js");
require("../../assets/js/site-settings-yaml.js");
require("../../assets/js/site-settings-patch.js");
const blogPath = "_data/blog.yml", menuPath = "_data/navigation.yml";
const blog = 'title: "Notes #1" # heading\r\ndescription: Research\r\ncustom: [1, "two"] # keep';
const navigation = "# Main menu\r\n- label: About\r\n  url: /\r\n  extra: {nested: [1, 2]}\r\n# Writing\r\n- label_key: notes\r\n  url: /notes/ # archive\r\n  sections: [notes]\r\n# Footer";
const fields = {title: "Notes #1", description: "Research", manage_label: "Manage site", github_label: "GitHub", show_menu_label: "Show menu", hide_menu_label: "Hide menu"};
const rows = [{origin: 0, label: "About", url: "/"}, {origin: 1, label: "Blog", url: "/notes/"}];

function fixture() {
  return {blog: {...fields}, labels: {notes: "Blog"}, navigation: jsyaml.load(navigation),
    sources: {[blogPath]: {text: blog}, [menuPath]: {text: navigation}}};
}

test("changing site labels preserves unrelated YAML, unknown keys and original bytes", () => {
  const base = fixture();
  assert.deepEqual(SiteSettingsYaml.changes(base, fields, rows), []);
  const [change] = SiteSettingsYaml.changes(base, {...fields, title: "数学", github_label: "My GitHub"}, rows);
  assert.equal(change.path, blogPath);
  assert.equal(change.before, blog);
  assert.equal(change.after, 'github_label: "My GitHub"\r\ntitle: "数学" # heading\r\ndescription: Research\r\ncustom: [1, "two"] # keep');
});

test("homepage selector writes one setting, keeps the remaining settings and restores older drafts", () => {
  const base = fixture();
  const [selected] = SiteSettingsYaml.changes(base, {...fields, homepage: "cv"}, rows);
  assert.equal(selected.path, blogPath);
  assert.equal(selected.after, 'homepage: "cv"\r\n' + blog);
  const updated = {...base, blog: {...base.blog, homepage: "cv"},
    sources: {...base.sources, [blogPath]: {text: selected.after}}};
  const [reversed] = SiteSettingsYaml.changes(updated, {...fields, homepage: "about"}, rows);
  assert.equal(reversed.after, selected.after.replace('homepage: "cv"', 'homepage: "about"'));
  assert.throws(() => SiteSettingsYaml.changes(base, {...fields, homepage: "elsewhere"}, rows));
  assert.deepEqual(SiteSettingsYaml.changes(base, fields, rows), []);
  assert.deepEqual(SiteSettingsYaml.changes(updated, fields, rows), []);
});

test("order and label changes preserve legacy menu keys, comments and nested settings", () => {
  const base = fixture();
  const menu = [{...rows[1], label: "讲义"}, rows[0], {origin: null, label: "Library", url: "/resources/"}];
  const [change] = SiteSettingsYaml.changes(base, fields, menu);
  assert.equal(change.path, menuPath);
  assert.match(change.after, /^# Main menu\r\n# Writing\r\n- label: "讲义"\r\n  label_key: notes/);
  assert.match(change.after, /  url: \/notes\/ # archive\r\n  sections: \[notes\]/);
  assert.ok(change.after.includes("  extra: {nested: [1, 2]}"));
  assert.ok(change.after.endsWith("# Footer"));
  const [urlOnly] = SiteSettingsYaml.changes(base, fields, [rows[0], {...rows[1], url: "https://example.org/"}]);
  assert.equal(urlOnly.after, navigation.replace("url: /notes/", 'url: "https://example.org/"'));
});

test("ambiguous structures and mismatched originals cannot be silently rewritten", () => {
  const base = fixture();
  assert.throws(() => SiteSettingsYaml.changes(base, fields, [rows[1], rows[1]]));
  assert.throws(() => SiteSettingsYaml.changes(base, fields, [{...rows[0], url: "//example.org"}]));
  for (const url of ["https:////example.org", "https://@example.org"]) {
    assert.throws(() => SiteSettingsYaml.changes(base, fields, [{...rows[0], url}]));
  }
  base.sources[menuPath].text = navigation.replace("extra: {nested: [1, 2]}", "extra: updated");
  assert.throws(() => SiteSettingsYaml.changes(base, fields, rows.slice().reverse()));
  assert.throws(() => SiteSettingsPatch.generate([{path: "_config.yml", before: "", after: "X"}]));
});

test("one Git patch applies both exact UTF-8 files and detects an intervening local edit", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "math-settings-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  fs.mkdirSync(path.join(dir, "_data"));
  const files = [{path: blogPath, before: "\ufefftitle: 数\r\ndescription: old", after: "\ufefftitle: π\r\ndescription: new\r\n"},
    {path: menuPath, before: "- label: first\n  url: /\n", after: "- label: 名\n  url: /second/"}];
  const patch = SiteSettingsPatch.generate(files);
  const apply = (...flags) => spawnSync("git", ["apply", ...flags, "-"], {cwd: dir, input: patch, encoding: "utf8"});
  for (const file of files) fs.writeFileSync(path.join(dir, file.path), file.before);
  assert.equal(apply("--check").status, 0);
  fs.appendFileSync(path.join(dir, menuPath), "# changed locally\n");
  assert.notEqual(apply().status, 0);
  assert.equal(fs.readFileSync(path.join(dir, blogPath), "utf8"), files[0].before);
  fs.writeFileSync(path.join(dir, menuPath), files[1].before);
  assert.equal(apply().status, 0);
  for (const file of files) assert.deepEqual(fs.readFileSync(path.join(dir, file.path)), Buffer.from(file.after));
});
