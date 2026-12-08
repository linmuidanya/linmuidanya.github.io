import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import service, {PublisherState} from "../src/worker.js";
import {OWNER_ID, REPO, REPO_ID, SITE_ORIGIN} from "../src/policy.js";

const HOST = "https://publisher.example.test";
const TEST_TOKEN = "ghu_" + "a".repeat(40);
const COMMIT = "4".repeat(40);
const SHA = "3".repeat(40);
const TEXT = "Résultats\r\n\n数学 $x$\n";
const json = (body, status = 200) => Response.json(body, {status});

function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let alarm = null;
  const storage = {
    sql: {exec(query, ...args) {
      const statement = db.prepare(query);
      if (statement.columns().length) return {toArray: () => statement.all(...args)};
      statement.run(...args);
    }},
    transactionSync(fn) {
      db.exec("BEGIN");
      try { const result = fn(); db.exec("COMMIT"); return result; }
      catch (error) { db.exec("ROLLBACK"); throw error; }
    },
    getAlarm: async () => alarm, setAlarm: async date => { alarm = date; }
  };
  const env = {PUBLISHER_ORIGIN: HOST, GH_APP_CLIENT_ID: "fixture-app", GH_APP_CLIENT_SECRET: "fixture-secret"};
  const object = new PublisherState({storage}, env);
  env.SESSIONS = {idFromName: name => name, get: () => object};
  const upstream = {user: OWNER_ID, grant: "write", writes: [], write: () => json({commit: {sha: COMMIT}}, 201),
    mutations: [], head: SHA, tree: () => json({truncated: false, tree: []}),
    manifest: {revision: SHA, items: []}, mutate: () => json({data: {createCommitOnBranch: {commit: {oid: COMMIT}}}})};
  const repository = {id: REPO_ID, full_name: REPO, owner: {id: OWNER_ID}, permissions: {push: true}};

  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.redirect, "manual");
    if (String(url) === "https://github.com/login/oauth/access_token") {
      assert.equal(options.body.get("code"), "fixture-code");
      assert.equal(options.body.get("client_secret"), env.GH_APP_CLIENT_SECRET);
      assert.equal(options.body.get("repository_id"), String(REPO_ID));
      assert.equal(createHash("sha256").update(options.body.get("code_verifier")).digest("base64url"), upstream.challenge);
      return json({access_token: TEST_TOKEN, token_type: "bearer", expires_in: 28800});
    }
    const u = new URL(url);
    if (u.origin === SITE_ORIGIN) {
      assert.equal(u.pathname, "/assets/published-files.json");
      assert.equal(options.headers?.Authorization, undefined);
      return json(upstream.manifest);
    }
    assert.equal(u.origin, "https://api.github.com");
    assert.equal(options.headers.Authorization, "Bearer " + TEST_TOKEN);
    if (u.pathname === "/user") return json({id: upstream.user, login: "linmuidanya"});
    if (u.pathname === "/user/installations") return json({installations: [{id: 42, account: {id: OWNER_ID}, permissions: {contents: upstream.grant}}]});
    if (u.pathname === "/user/installations/42/repositories") return json({repositories: [repository]});
    if (u.pathname === "/repos/" + REPO) return json(repository);
    if (u.pathname === "/repos/" + REPO + "/git/ref/heads/main") return json({ref: "refs/heads/main", object: {type: "commit", sha: upstream.head}});
    if (u.pathname === "/repos/" + REPO + "/git/trees/" + SHA) {
      assert.equal(u.search, "?recursive=1");
      return upstream.tree();
    }
    if (u.pathname === "/graphql") {
      assert.equal(options.method, "POST");
      upstream.mutations.push(JSON.parse(options.body).variables.input);
      return upstream.mutate();
    }
    assert.equal(options.method, "PUT");
    assert.ok(u.pathname.startsWith("/repos/" + REPO + "/contents/"));
    upstream.writes.push({url: u.pathname, ...JSON.parse(options.body)});
    return upstream.write();
  });
  const cookies = new Map();
  async function request(path, {form, origin = HOST, sendCookies = true} = {}) {
    const headers = {};
    if (sendCookies) headers.Cookie = [...cookies].map(([k, v]) => k + "=" + v).join("; ");
    if (form) headers.Origin = origin;
    const result = await service.fetch(new Request(new URL(path, HOST), {
      method: form ? "POST" : "GET", headers, body: form instanceof FormData ? form : form ? new URLSearchParams(form) : undefined
    }), env);
    for (const header of result.headers.getSetCookie()) {
      assert.match(header, /Secure; HttpOnly; SameSite=Lax/);
      const [name, value] = header.split(";")[0].split("=");
      if (value) cookies.set(name, value); else cookies.delete(name);
    }
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    return result;
  }
  async function stage(path = "page-content/about-page.md", baseSha = SHA) {
    const form = {path, baseSha, content: Buffer.from(TEXT).toString("base64"), returnUrl: SITE_ORIGIN + "/?edit=1"};
    return handoff(form);
  }
  async function stageBatch(batch) {
    const form = new FormData();
    form.append("batch", JSON.stringify(batch));
    form.append("returnUrl", SITE_ORIGIN + "/manage/");
    return handoff(form);
  }
  async function handoff(form) {
    const result = await request("/draft", {form, origin: SITE_ORIGIN, sendCookies: false});
    assert.equal(result.status, 303);
    assert.ok(result.headers.getSetCookie().every(value => !value.startsWith("__Host-publisher=")));
    return (await request(result.headers.get("Location"))).text();
  }
  async function authorize(html) {
    const login = await request("/login", {form: {csrf: field(html, "csrf")}});
    assert.equal(login.status, 303);
    const url = new URL(login.headers.get("Location"));
    assert.equal(url.origin, "https://github.com");
    assert.equal(url.searchParams.get("redirect_uri"), HOST + "/callback");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    upstream.challenge = url.searchParams.get("code_challenge");
    const callback = "/callback?code=fixture-code&state=" + url.searchParams.get("state");
    assert.equal((await request("/callback?code=fixture-code&state=wrong")).status, 403);
    assert.equal((await request(callback)).status, 303);
    assert.equal((await request(callback)).status, 403);
    return (await request("/review")).text();
  }
  return {cookies, db, upstream, request, stage, stageBatch, authorize};
}

function field(html, name) {
  const match = html.match(new RegExp('name="' + name + '" value="([^"]+)"'));
  assert.ok(match, "Missing form field " + name);
  return match[1];
}
const publishForm = html => ({csrf: field(html, "csrf"), nonce: field(html, "nonce")});

test("owner session, two-tab and double-submit protection, returning cookie, and logout", async t => {
  const s = setup(t);
  const anonymous = await s.stage();
  const before = s.cookies.get("__Host-publisher");
  const authed = await s.authorize(anonymous);
  assert.notEqual(s.cookies.get("__Host-publisher"), before);
  assert.match(authed, /Signed in as/);
  assert.doesNotMatch(authed, /ghu_|fixture-secret/);
  const publish = publishForm(authed);
  assert.equal((await s.request("/publish", {form: publish, origin: SITE_ORIGIN})).status, 403);
  assert.equal((await s.request("/publish", {form: {...publish, csrf: "wrong"}})).status, 403);
  assert.equal((await s.request("/publish", {form: {...publish, nonce: "wrong"}})).status, 409);
  let release, entered;
  const pending = new Promise(resolve => { entered = resolve; });
  s.upstream.write = () => { entered(); return new Promise(resolve => { release = resolve; }); };
  const first = s.request("/publish", {form: publish});
  await pending;
  assert.equal((await s.request("/publish", {form: publish})).status, 409);
  release(json({commit: {sha: COMMIT}}));
  assert.equal((await first).status, 303);
  assert.match(await (await s.request("/review")).text(), new RegExp(COMMIT));
  assert.equal(s.upstream.writes.length, 1);
  assert.equal(s.upstream.writes[0].sha, SHA);
  assert.equal(s.upstream.writes[0].branch, "main");
  assert.equal(Buffer.from(s.upstream.writes[0].content, "base64").toString(), TEXT);
  const another = await s.stage("resources/posts/new.md", "");
  assert.match(another, /Signed in as/);
  assert.equal((await s.request("/publish", {form: publish})).status, 409);
  s.upstream.write = () => json({commit: {sha: COMMIT}}, 201);
  await s.request("/publish", {form: publishForm(another)});
  assert.equal("sha" in s.upstream.writes[1], false);
  await s.request("/logout", {form: {csrf: field(another, "csrf")}});
  assert.doesNotMatch(await (await s.request("/review")).text(), /Signed in as|action="\/publish"/);
});

test("conflicting and uncertain writes lock the review; expiry removes authorization", async t => {
  const s = setup(t);
  await s.authorize(await s.stage());
  for (const status of [409, 503]) {
    const form = publishForm(await s.stage());
    s.upstream.write = () => json({message: "upstream diagnostic"}, status);
    assert.equal((await s.request("/publish", {form})).status, 303);
    const html = await (await s.request("/review")).text();
    assert.doesNotMatch(html, /action="\/publish"|upstream diagnostic/);
    assert.match(html, /file history/i);
    assert.equal((await s.request("/publish", {form})).status, 409);
  }
  s.db.prepare("UPDATE sessions SET expires=0").run();
  assert.doesNotMatch(await (await s.request("/review")).text(), /Signed in as/);
  assert.equal(s.upstream.writes.length, 2);
});

test("a different GitHub user or insufficient installation grant cannot publish", async t => {
  const s = setup(t);
  s.upstream.user = OWNER_ID + 1;
  let html = await s.authorize(await s.stage());
  assert.doesNotMatch(html, /action="\/publish"/);
  s.upstream.user = OWNER_ID;
  s.upstream.grant = "read";
  html = await s.authorize(html);
  assert.doesNotMatch(html, /action="\/publish"/);
  assert.equal(s.upstream.writes.length, 0);
});

const upload = (data = Buffer.from("%PDF-1.7\nfixture\n%%EOF")) => ({kind: "upload", baseRevision: SHA,
  files: [{path: "resources/documents/算法 + notes.pdf", content: data.toString("base64")}]});

test("owner confirms exact upload bytes once, while SQLite stores bounded chunks and a small receipt", async t => {
  const s = setup(t);
  const bytes = Buffer.alloc(300_000, 0x7f);
  bytes.write("%PDF-1.7\n");
  const batch = upload(bytes);
  const page = await s.stageBatch(batch);
  assert.match(page, /SHA-256 checksum/);
  assert.match(page, new RegExp(createHash("sha256").update(bytes).digest("hex")));
  assert.doesNotMatch(page, /action="\/publish"/);
  const info = s.db.prepare("SELECT count(*) AS n, max(length(data)) AS size FROM upload_chunks").get();
  assert.ok(info.n > 1 && info.size <= 128 * 1024);
  assert.ok(s.db.prepare("SELECT length(draft) AS size FROM sessions").get().size < 1024);
  const signed = await s.authorize(page);
  assert.match(signed, /Publish uploads/);
  const form = publishForm(signed);
  assert.equal((await s.request("/publish", {form, origin: SITE_ORIGIN})).status, 403);
  assert.equal((await s.request("/publish", {form})).status, 303);
  assert.equal((await s.request("/publish", {form})).status, 409);
  assert.equal(s.upstream.mutations.length, 1);
  const [input] = s.upstream.mutations;
  assert.deepEqual(input.branch, {repositoryNameWithOwner: REPO, branchName: "main"});
  assert.equal(input.expectedHeadOid, SHA);
  assert.deepEqual(input.fileChanges.additions, [{path: batch.files[0].path, contents: bytes.toString("base64")}]);
  assert.match(await (await s.request("/review")).text(), new RegExp(COMMIT));
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM upload_chunks").get().n, 0);
});

test("deletion requires the exact published group and a known original blob for every file", async t => {
  const s = setup(t);
  const files = [{path: "resources/images/Pi.png", role: "attachment", baseSha: COMMIT},
    {path: "resources/images/Pi.png.md", role: "metadata", baseSha: SHA}];
  const item = {title: "<Pi & friends>", files};
  const batch = {kind: "delete", baseRevision: SHA, items: [item]};
  s.upstream.manifest.items = [item];
  s.upstream.tree = () => json({truncated: false, tree: files.map(f => ({path: f.path, type: "blob", mode: "100644", sha: f.baseSha}))});
  const partial = {...batch, items: [{...item, files: files.slice(0, 1)}]};
  const signed = await s.authorize(await s.stageBatch(partial));
  assert.match(signed, /&lt;Pi &amp; friends&gt;/);
  const submit = publishForm(signed);
  await s.request("/publish", {form: submit});
  assert.equal(s.upstream.mutations.length, 0);
  assert.equal((await s.request("/publish", {form: submit})).status, 409);
  const review = await s.stageBatch(batch);
  assert.match(review, /Delete selected files/);
  for (const file of files) assert.ok(review.includes(file.baseSha));
  await s.request("/publish", {form: publishForm(review)});
  assert.equal(s.upstream.mutations.length, 1);
  assert.deepEqual(s.upstream.mutations[0].fileChanges.deletions, files.map(({path}) => ({path})));
});

test("uncertain GraphQL response holds the review lock; sign-out during preflight stops the mutation", async t => {
  const s = setup(t);
  const signed = await s.authorize(await s.stageBatch(upload()));
  s.upstream.mutate = () => { throw new TypeError("simulated disconnect"); };
  const form = publishForm(signed);
  await s.request("/publish", {form});
  const locked = await (await s.request("/review")).text();
  assert.match(locked, /main branch history/);
  assert.doesNotMatch(locked, /action="\/publish"|simulated disconnect/);
  assert.equal((await s.request("/publish", {form})).status, 409);
  assert.equal(s.upstream.mutations.length, 1);
  const next = await s.stageBatch(upload());
  let started, resume;
  const entered = new Promise(resolve => { started = resolve; });
  s.upstream.tree = () => { started(); return new Promise(resolve => { resume = resolve; }); };
  const write = s.request("/publish", {form: publishForm(next)});
  await entered;
  await s.request("/logout", {form: {csrf: field(next, "csrf")}});
  resume(json({tree: [], truncated: false}));
  await write;
  assert.equal(s.upstream.mutations.length, 1);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM upload_chunks").get().n, 0);
});

test("abandoned upload chunks expire with their handoff, and staging limits leave existing reviews intact", async t => {
  const s = setup(t);
  const form = new FormData();
  form.set("batch", JSON.stringify(upload()));
  form.set("returnUrl", SITE_ORIGIN + "/upload/");
  const send = () => s.request("/draft", {form, origin: SITE_ORIGIN, sendCookies: false});
  assert.equal((await send()).status, 303);
  s.db.prepare("UPDATE uploads SET bytes=?").run(32 * 1024 * 1024); // Model a full aggregate without allocating 32 MiB in the fixture.
  assert.equal((await send()).status, 429);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM handoffs").get().n, 1);
  s.db.prepare("UPDATE handoffs SET expires=0").run();
  await s.request("/review");
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM upload_chunks").get().n, 0);
  const review = await s.authorize(await s.stageBatch(upload()));
  s.db.prepare("UPDATE sessions SET draftUntil=0").run();
  assert.equal((await s.request("/publish", {form: publishForm(review)})).status, 409);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM uploads").get().n, 0);
  assert.equal(s.upstream.mutations.length, 0);
});

test("the owner reviews exact settings text and commits both originals together", async t => {
  const s = setup(t);
  const files = [
    {path: "_data/blog.yml", baseSha: "1".repeat(40), content: 'title: "Notes π"\r\ndescription: "Read <notes> & papers."\r\n'},
    {path: "_data/navigation.yml", baseSha: "2".repeat(40), content: "- label: About\n  url: /\n  sections: [about]\n"}
  ];
  const batch = {kind: "settings", baseRevision: SHA, files};
  const entries = files.map(file => ({path: file.path, sha: file.baseSha, mode: "100644", type: "blob"}));
  s.upstream.tree = () => json({truncated: false, tree: entries});

  const signedOut = await s.stageBatch(batch);
  assert.doesNotMatch(signedOut, /action="\/publish"|<notes>/);
  assert.match(signedOut, /Read &lt;notes&gt; &amp; papers\./);
  for (const file of files) {
    assert.ok(signedOut.includes(file.path));
    assert.ok(signedOut.includes(file.baseSha));
  }
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM upload_chunks").get().n, 0);
  const signed = await s.authorize(signedOut);
  assert.match(signed, /Publish settings/);
  const form = publishForm(signed);
  assert.equal((await s.request("/publish", {form, origin: SITE_ORIGIN})).status, 403);
  assert.equal(s.upstream.mutations.length, 0);
  assert.equal((await s.request("/publish", {form})).status, 303);
  assert.equal((await s.request("/publish", {form})).status, 409);
  assert.equal(s.upstream.mutations.length, 1);
  const [input] = s.upstream.mutations;
  assert.equal(input.expectedHeadOid, SHA);
  assert.deepEqual(input.branch, {repositoryNameWithOwner: REPO, branchName: "main"});
  assert.deepEqual(input.fileChanges.additions, files.map(file => ({
    path: file.path, contents: Buffer.from(file.content, "utf8").toString("base64")
  })));
  assert.match(await (await s.request("/review")).text(), new RegExp(COMMIT));

  entries[1].sha = "5".repeat(40);
  const stale = publishForm(await s.stageBatch(batch));
  await s.request("/publish", {form: stale});
  const locked = await (await s.request("/review")).text();
  assert.doesNotMatch(locked, /action="\/publish"/);
  assert.match(locked, /main branch history/);
  assert.equal(s.upstream.mutations.length, 1);
});
