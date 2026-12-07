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
  const upstream = {user: OWNER_ID, grant: "write", writes: [], write: () => json({commit: {sha: COMMIT}}, 201)};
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
    assert.equal(u.origin, "https://api.github.com");
    assert.equal(options.headers.Authorization, "Bearer " + TEST_TOKEN);
    if (u.pathname === "/user") return json({id: upstream.user, login: "linmuidanya"});
    if (u.pathname === "/user/installations") return json({installations: [{id: 42, account: {id: OWNER_ID}, permissions: {contents: upstream.grant}}]});
    if (u.pathname === "/user/installations/42/repositories") return json({repositories: [repository]});
    if (u.pathname === "/repos/" + REPO) return json(repository);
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
      method: form ? "POST" : "GET", headers, body: form ? new URLSearchParams(form) : undefined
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
  return {cookies, db, upstream, request, stage, authorize};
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
