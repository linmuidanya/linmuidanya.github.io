import test from "node:test";
import assert from "node:assert/strict";
import "../../assets/js/site-batch.js";
import "../../assets/js/batch-commit.js";

const HEAD = "1".repeat(40), FILE = "2".repeat(40), NEW = "3".repeat(40);
const base = "/repos/linmuidanya/linmuidanya.github.io/git";
const file = (name, role = "attachment", dir = "documents") => ({path: "resources/" + dir + "/" + name, role, baseSha: FILE});
const blob = (path, options) => ({path, sha: FILE, type: "blob", mode: "100644", ...options});
const directory = path => ({path, sha: FILE, type: "tree", mode: "040000"});
const deleteBatch = items => ({kind: "delete", baseRevision: HEAD, items});
const upload = (...files) => ({
  kind: "upload", baseRevision: HEAD,
  files: files.map(([path, bytes = ""]) => ({path: "resources/" + path, content: Buffer.from(bytes).toString("base64")}))
});
const failed = stage => error => error.stage === stage;

const settingsFiles = [
  {path: "_data/navigation.yml", baseSha: FILE, content: "- label: 数学 📚\r\n  url: /notes/\r\n"},
  {path: "_data/blog.yml", baseSha: NEW, content: '# Keep comment\ntitle: "Mathematical Notes"\n'}
];
const settings = (files = settingsFiles) => ({kind: "settings", baseRevision: HEAD, files});

function setup(batch, options = {}) {
  const calls = [], checkpoints = [];
  const branches = options.head || {ref: "refs/heads/main", object: {type: "commit", sha: HEAD}};
  const tree = options.tree || [directory("resources"), directory("resources/documents"), directory("resources/markdown")];
  const catalog = options.catalog || {revision: HEAD, items: batch.items};
  const success = {data: {createCommitOnBranch: {commit: {oid: NEW}}}};
  const request = async (path, init) => {
    calls.push({path, init});
    if (path === base + "/ref/heads/main") return Response.json(branches);
    if (path === base + "/trees/" + HEAD + "?recursive=1") return Response.json({tree, truncated: !!options.truncated});
    assert.equal(path, "/graphql");
    assert.equal(init.method, "POST");
    checkpoints.push("submit");
    if (options.network) throw new Error("Connection closed");
    return Response.json(options.reply || success, {status: options.status || 200});
  };
  const manifest = async () => { checkpoints.push("catalog"); return catalog; };
  const beforeWrite = async () => {
    checkpoints.push("confirm");
    if (options.cancel) throw new Error("Authorization expired.");
  };
  return {calls, checkpoints, send: () => SiteBatchCommit.publish(batch, {request, manifest, beforeWrite})};
}

test("upload creates one exact-byte commit conditional on the reviewed revision, including its companion", async () => {
  const bytes = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0, 255, 0x0a);
  const batch = upload(["documents/Notes.pdf", bytes], ["documents/Notes.pdf.md", "# Numbers\r\n"]);
  const run = setup(batch);
  assert.equal(await run.send(), NEW);
  assert.deepEqual(run.checkpoints, ["confirm", "submit"]);
  assert.deepEqual(run.calls.map(call => call.init.method), ["GET", "GET", "POST"]);
  const {query, variables: {input}} = JSON.parse(run.calls[2].init.body);
  assert.match(query, /createCommitOnBranch/);
  assert.deepEqual(input.branch, {repositoryNameWithOwner: "linmuidanya/linmuidanya.github.io", branchName: "main"});
  assert.equal(input.expectedHeadOid, HEAD);
  assert.deepEqual(input.fileChanges, {additions: batch.files.map(file => ({path: file.path, contents: file.content}))});
});

test("settings allow one or two exact UTF-8 updates in a single guarded commit", async () => {
  const tree = [directory("_data"), ...settingsFiles.map(f => blob(f.path, {sha: f.baseSha}))];
  for (const files of [[settingsFiles[0]], settingsFiles]) {
    const run = setup(settings(files), {tree});
    assert.equal(await run.send(), NEW);
    assert.deepEqual(run.checkpoints, ["confirm", "submit"]);
    const input = JSON.parse(run.calls.at(-1).init.body).variables.input;
    assert.equal(input.expectedHeadOid, HEAD);
    assert.equal(input.message.headline, "Update site settings");
    assert.deepEqual(input.fileChanges, {additions: files.map(f => ({path: f.path, contents: Buffer.from(f.content).toString("base64")}))});
  }
});

test("settings require valid bounded text, a regular original for every path and an unchanged revision", async () => {
  const [first, second] = settingsFiles;
  for (const content of ["", "  \n", "title: \u0000", "\ud800", "数".repeat(22000)]) {
    const run = setup(settings([{...first, content}]));
    await assert.rejects(run.send(), failed("ready"));
    assert.equal(run.calls.length, 0);
  }
  const over = setup(settings([{...first, content: "x".repeat(32768)}, {...second, content: "y".repeat(32769)}]));
  await assert.rejects(over.send(), failed("ready"));
  assert.equal(over.calls.length, 0);
  const entry = blob(first.path);
  for (const options of [
    {head: {ref: "refs/heads/main", object: {type: "commit", sha: NEW}}},
    {tree: [entry]}, {tree: [entry, blob(second.path)]},
    {tree: [entry, blob(second.path, {sha: NEW, mode: "120000"})]},
    {tree: [entry, directory(second.path)]}, {tree: [entry, blob(second.path, {sha: NEW}), blob("_data", {mode: "120000"})]}
  ]) {
    const run = setup(settings(), options);
    await assert.rejects(run.send(), failed("conflict"));
    assert.equal(run.calls.filter(call => call.init.method === "POST").length, 0);
  }
});

test("ref, whole tree, existing path, ancestor mode, spelling, preview and sidecar are checked before any write", async () => {
  const batch = upload(["documents/Résumé-print.v2.txt", "Notes"]);
  const regular = blob(batch.files[0].path);
  for (const options of [
    {head: {ref: "refs/heads/main", object: {type: "commit", sha: NEW}}},
    {tree: [regular]}, {tree: [blob(regular.path, {type: "tree", mode: "040000"})]},
    {tree: [blob(regular.path.toUpperCase().normalize("NFD"))]},
    {tree: [blob("resources/documents", {mode: "120000"})]},
    {tree: [blob("resources/documents", {type: "commit", mode: "160000"})]},
    {tree: [directory("resources/Documents")]},
    {tree: [blob("resources/documents/Résumé print.v2.pdf")]},
    {tree: [blob("resources/documents/Résumé-print.md")]},
    {tree: [blob("resources/documents/Résumé-print.v2.txt.md")]},
    {tree: [blob("resources/documents/Résumé-print.pdf.md")]}
  ]) {
    const run = setup(batch, options);
    await assert.rejects(run.send(), failed("conflict"));
    assert.equal(run.checkpoints.length, 0);
  }
  for (const options of [{truncated: true}, {tree: [regular, regular]}, {tree: [{path: regular.path}]}]) {
    const run = setup(batch, options);
    await assert.rejects(run.send(), failed("ready"));
    assert.equal(run.checkpoints.length, 0);
  }
  const similar = setup(upload(["documents/A B.txt", "one"], ["documents/A-B.txt", "two"]));
  await assert.rejects(similar.send(), failed("conflict"));
  assert.equal(similar.checkpoints.length, 0);
  const separate = setup(upload(["documents/Notes.txt", "one"], ["markdown/Notes.md", "two"]));
  assert.equal(await separate.send(), NEW);
});

const attachment = file("Paper.pdf");
const metadata = file("Paper.md", "metadata");
const second = file("Paper.pdf.md", "metadata");
const item = {title: "Paper", files: [attachment, metadata]};
const overlapping = {title: "Another catalog entry", files: [attachment, second]};
const completeTree = [attachment, metadata, second].map(f => blob(f.path));

test("delete verifies complete published groups and sends each physical file once", async () => {
  const batch = deleteBatch([item, overlapping]);
  const run = setup(batch, {tree: completeTree,
    catalog: {revision: HEAD, items: [{...item, files: [metadata, attachment]}, overlapping]}});
  assert.equal(await run.send(), NEW);
  assert.deepEqual(run.checkpoints, ["catalog", "confirm", "submit"]);
  const changes = JSON.parse(run.calls.at(-1).init.body).variables.input.fileChanges;
  assert.deepEqual(changes, {deletions: [attachment, metadata, second].map(f => ({path: f.path}))});
});

test("deletion fails closed for stale blobs, mismatched catalogs, unrelated selections and partial groups", async () => {
  const batch = deleteBatch([item]);
  for (const options of [
    {tree: []},
    {tree: [blob(attachment.path, {sha: NEW}), blob(metadata.path)]},
    {tree: [blob(attachment.path, {mode: "120000"}), blob(metadata.path)]},
    {tree: completeTree, catalog: {revision: NEW, items: [item]}},
    {tree: completeTree, catalog: {revision: HEAD, items: [{...item, title: "Different title"}]}},
    {tree: completeTree, catalog: {revision: HEAD, items: [{...item, files: [attachment]}]}},
    {tree: completeTree, catalog: {revision: HEAD, items: [item, overlapping]}},
    {tree: completeTree, catalog: {revision: HEAD, items: []}}
  ]) {
    const run = setup(batch, options);
    await assert.rejects(run.send(), failed("conflict"));
    assert.deepEqual(run.checkpoints, ["catalog"]);
  }
  const partial = setup(deleteBatch([{title: "Paper", files: [attachment]}]), {tree: completeTree, catalog: {revision: HEAD, items: [item]}});
  await assert.rejects(partial.send(), failed("conflict"));
  assert.deepEqual(partial.checkpoints, ["catalog"]);
});

test("logout before final write, concurrent commits, denied and ambiguous outcomes never retry the mutation", async () => {
  const batch = upload(["documents/Notes.txt", "one"]);
  for (const [options, stage, writes] of [
    [{cancel: true}, "ready", 0],
    [{reply: {errors: [{type: "STALE_DATA", path: ["createCommitOnBranch"]}]}}, "conflict", 1],
    [{status: 403}, "ready", 1],
    [{reply: {errors: [{type: "FORBIDDEN", path: ["createCommitOnBranch"]}]}}, "ready", 1],
    [{reply: {errors: [{type: "FORBIDDEN", path: ["createCommitOnBranch", "commit", "oid"]}]}}, "attempted", 1],
    [{reply: {data: {createCommitOnBranch: null}}}, "attempted", 1],
    [{network: true}, "attempted", 1], [{status: 503}, "attempted", 1]
  ]) {
    const run = setup(batch, options);
    await assert.rejects(run.send(), failed(stage));
    assert.equal(run.calls.filter(call => call.init.method === "POST").length, writes);
  }
});
