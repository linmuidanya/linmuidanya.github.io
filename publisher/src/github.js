import { OWNER_ID, REPO, REPO_ID, SITE_ORIGIN } from "./policy.js";
import "../../assets/js/batch-commit.js";

const API = "https://api.github.com";
const API_HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "Mathematical-Notes-Publisher",
  "X-GitHub-Api-Version": "2022-11-28"
};

export function base64(bytes) {
  let ascii = "";
  for (let i = 0; i < bytes.length; i += 0x4000) {
    ascii += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  }
  return btoa(ascii);
}

export function url64(bytes) {
  return base64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function secret() {
  return url64(crypto.getRandomValues(new Uint8Array(32)));
}

export async function authorizeURL(env, state, verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: env.GH_APP_CLIENT_ID, redirect_uri: env.PUBLISHER_ORIGIN + "/callback",
    state, code_challenge: url64(new Uint8Array(digest)), code_challenge_method: "S256",
    allow_signup: "false"
  });
  return url.href;
}

function github(path, token, options = {}) {
  return fetch(API + path, {
    redirect: "manual", signal: AbortSignal.timeout(10000), ...options,
    headers: { ...API_HEADERS, Authorization: "Bearer " + token, ...options.headers }
  });
}

async function json(response) {
  if (!response.ok) throw new Error("GitHub could not verify authorization.");
  return response.json();
}

// A public repository lookup succeeds without an installation. Check the actual
// installation grant and selected repository before creating an owner session.
async function findInPages(path, field, matches, token) {
  for (let page = 1; page <= 10; page++) {
    const data = await json(await github(path + "?per_page=100&page=" + page, token));
    const items = data[field];
    if (!Array.isArray(items)) break;
    const match = items.find(matches);
    if (match) return match;
    if (items.length < 100) break;
  }
  return null;
}

function sameRepository(repository) {
  return repository?.id === REPO_ID && repository.owner?.id === OWNER_ID &&
    typeof repository.full_name === "string" && repository.full_name.toLowerCase() === REPO.toLowerCase();
}

export async function exchange(env, code, verifier) {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GH_APP_CLIENT_ID, client_secret: env.GH_APP_CLIENT_SECRET, code,
      code_verifier: verifier, redirect_uri: env.PUBLISHER_ORIGIN + "/callback", repository_id: String(REPO_ID)
    })
  });
  const result = await json(response);
  if (result.token_type?.toLowerCase() !== "bearer" || typeof result.access_token !== "string" ||
      !/^ghu_[A-Za-z0-9_]{8,255}$/.test(result.access_token)) throw new Error("GitHub did not issue a user token.");
  // Discard refresh tokens. The local session never outlives the access token or eight hours.
  const lifetime = result.expires_in === undefined ? 28800 : Number(result.expires_in);
  if (!Number.isFinite(lifetime) || lifetime <= 0) throw new Error("GitHub authorization expired.");
  const expires = Date.now() + Math.min(lifetime, 28800) * 1000;
  const token = result.access_token;
  const user = await json(await github("/user", token));
  if (user.id !== OWNER_ID || typeof user.login !== "string" || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(user.login)) {
    throw new Error("Sign in as the repository owner.");
  }
  const installation = await findInPages("/user/installations", "installations", item =>
    Number.isSafeInteger(item?.id) && item.account?.id === OWNER_ID && !item.suspended_at && item.permissions?.contents === "write", token);
  if (!installation) throw new Error("The app installation needs Contents write access.");
  const repository = await findInPages("/user/installations/" + installation.id + "/repositories", "repositories",
    item => sameRepository(item) && item.permissions?.push !== false, token);
  if (!repository) throw new Error("Select this repository in the app installation.");
  return { login: user.login, token, expires };
}

export async function confirmRepository(token) {
  return sameRepository(await json(await github("/repos/" + REPO, token)));
}

export async function putDraft(token, draft) {
  const file = draft.path.split("/").map(encodeURIComponent).join("/");
  const action = draft.baseSha === null ? "Create" : "Update";
  const body = {
    branch: "main", message: action + " " + draft.path,
    content: base64(new TextEncoder().encode(draft.content))
  };
  if (draft.baseSha !== null) body.sha = draft.baseSha;
  return github("/repos/" + REPO + "/contents/" + file, token, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
}

export async function publishBatch(token, batch, checkSession) {
  const root = "/repos/" + REPO + "/git/";
  let prepared = false;
  let mutationSent = false;
  const options = {
    async manifest() {
      const result = await fetch(SITE_ORIGIN + "/assets/published-files.json", {
        cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10000)
      });
      return json(result);
    },
    async beforeWrite() {
      checkSession();
      prepared = true;
    },
    async request(path, {method = "GET", body} = {}) {
      if (method === "GET" && (path === root + "ref/heads/main" ||
          (path.startsWith(root) && /^trees\/[a-f0-9]{40}\?recursive=1$/i.test(path.slice(root.length))))) {
        return github(path, token);
      }
      if (method === "POST" && path === "/graphql" && prepared && !mutationSent) {
        checkSession();
        mutationSent = true;
        return github(path, token, {method, body, headers: {"Content-Type": "application/json"}});
      }
      throw new Error("This request is outside the reviewed GitHub operation.");
    }
  };
  return globalThis.SiteBatchCommit.publish(batch, options);
}
