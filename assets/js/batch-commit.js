(() => {
  "use strict";
  const repo = "linmuidanya/linmuidanya.github.io";
  const git = "/repos/" + repo + "/git";
  const oid = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
  const fold = path => path.normalize("NFC").toLowerCase();
  const query = `mutation PublishBatch($input: CreateCommitOnBranchInput!) {
    createCommitOnBranch(input: $input) { commit { oid } }
  }`;

  function failure(stage, message, status) {
    return Object.assign(new Error(message), {stage, status});
  }

  function conflict(message) {
    throw failure("conflict", message + " Refresh the website and review the selection again.");
  }

  async function read(request, path) {
    const response = await request(path, {method: "GET"});
    if (!response.ok) throw failure("ready", "GitHub could not read the repository revision (HTTP " + response.status + ").", response.status);
    return response.json();
  }

  function ancestry(path, entries, spellings) {
    let parent = "";
    for (const part of path.split("/").slice(0, -1)) {
      parent = parent ? parent + "/" + part : part;
      const entry = entries.get(parent);
      if (entry && (entry.type !== "tree" || entry.mode !== "040000")) conflict("The target folder is no longer a directory.");
      const aliases = spellings?.get(fold(parent));
      if (aliases && (aliases.size !== 1 || !aliases.has(parent))) conflict("The target folder has an ambiguous spelling.");
    }
  }

  function previewKey(folder, stem) {
    // The catalog hashes names without any letters or numbers; their literal stems stay distinct.
    // Match the builder on the original spelling: NFC is for filesystem aliases,
    // while slugify removes combining punctuation from the unnormalized stem.
    const lower = stem.toLowerCase();
    return folder + "/" + (lower.replace(/[^\p{Alphabetic}\p{Nd}]+/gu, "-").replace(/^-|-$/g, "") || ":" + stem);
  }

  function uploadChanges(files, entries) {
    const spellings = new Map(), taken = new Set(), sidecars = new Set();
    for (const path of entries.keys()) {
      const key = fold(path);
      if (!spellings.has(key)) spellings.set(key, new Set());
      spellings.get(key).add(path);
      const [root, folder, name, ...rest] = path.split("/");
      if (root !== "resources" || !name || rest.length || /^[._]/.test(name)) continue;
      const stem = name.replace(/\.[^.]+$/, "");
      taken.add(previewKey(folder, stem));
      if (folder !== "markdown" && /\.md$/i.test(name)) {
        // Legacy companions may match a dot-separated prefix, including a .pdf.md sidecar.
        sidecars.add(fold(folder + "/" + stem.replace(/\.pdf$/i, "")));
      }
    }
    const uploaded = new Set(files.map(file => file.path));
    for (const {path} of files) {
      ancestry(path, entries, spellings);
      if (spellings.has(fold(path))) conflict("A file or directory with this name already exists.");
      const [, folder, name] = path.split("/");
      if (folder !== "markdown" && name.endsWith(".md")) continue; // The validator requires the exact matching attachment.
      const stem = name.replace(/\.[^.]+$/, "");
      const parts = name.split(".");
      if (folder !== "markdown") for (let end = 1; end <= parts.length; end++) {
        if (sidecars.has(fold(folder + "/" + parts.slice(0, end).join(".")))) conflict("Existing file details could attach to this upload.");
      }
      const stems = uploaded.has(path + ".md") ? [stem, name] : [stem];
      for (const key of new Set(stems.map(value => previewKey(folder, value)))) {
        if (taken.has(key)) conflict("An item already uses a matching Library preview name.");
        taken.add(key);
      }
    }
    return {additions: files.map(file => ({path: file.path, contents: file.content}))};
  }

  function groupKey(item) {
    // Exact title, path, original blob, and role bind the visible review to the published catalog.
    return JSON.stringify([item.title, item.files.map(file => [file.path, file.baseSha, file.role]).sort((a, b) =>
      a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)]);
  }

  function settingsChanges(files, entries) {
    const additions = files.map(({path, baseSha, content}) => {
      ancestry(path, entries);
      const entry = entries.get(path);
      if (entry?.type !== "blob" || entry.mode !== "100644" || entry.sha !== baseSha) {
        conflict("A settings file changed or is no longer a regular file.");
      }
      const bytes = new TextEncoder().encode(content);
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return {path, contents: btoa(binary)};
    });
    return {additions};
  }

  function deleteChanges(batch, catalog, entries) {
    if (catalog?.revision !== batch.baseRevision || !Array.isArray(catalog.items)) conflict("The published content catalog changed.");
    const groups = new Set(batch.items.map(groupKey));
    const matches = new Set(), paths = new Map();
    for (const item of batch.items) for (const file of item.files) paths.set(file.path, file.baseSha);
    for (const item of catalog.items) {
      const key = groupKey(item);
      if (groups.has(key)) matches.add(key);
      else if (item.files.some(file => paths.has(file.path))) conflict("A selected file also belongs to another published item.");
    }
    if (groups.size !== matches.size) conflict("The selected items no longer match the published catalog.");
    for (const [path, sha] of paths) {
      ancestry(path, entries);
      const entry = entries.get(path);
      if (entry?.type !== "blob" || !["100644", "100755"].includes(entry.mode) || entry.sha !== sha) {
        conflict("A selected file changed or is no longer a regular file.");
      }
    }
    return {deletions: Array.from(paths.keys(), path => ({path}))};
  }

  const uncertain = "The commit result is unconfirmed. Check the main branch history before preparing another submission.";

  async function commit(input, request) {
    let response, result;
    try {
      response = await request("/graphql", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({query, variables: {input}})
      });
    } catch {
      throw failure("attempted", uncertain);
    }
    if ([400, 401, 403, 404, 409, 422, 429].includes(response.status)) {
      throw failure(response.status === 409 ? "conflict" : "ready", "GitHub rejected the commit (HTTP " + response.status + ").", response.status);
    }
    if (response.ok) {
      try { result = await response.json(); }
      catch { throw failure("attempted", uncertain); }
    }
    const sha = result?.data?.createCommitOnBranch?.commit?.oid;
    if (oid(sha) && sha !== input.expectedHeadOid) return sha;
    // Classify only errors at/before the mutation itself: errors reading the
    // resulting commit or an unexpected service response may follow a write.
    const errors = Array.isArray(result?.errors) ? result.errors : [];
    const topLevel = errors.length && errors.every(error => !error.path ||
      (error.path.length === 1 && error.path[0] === "createCommitOnBranch"));
    if (topLevel && errors.every(error => ["FORBIDDEN", "UNAUTHORIZED", "RATE_LIMITED"].includes(error.type || error.extensions?.code))) {
      throw failure("ready", "GitHub did not authorize the commit. Check the account, repository permission and branch rules.", 403);
    }
    if (topLevel && errors.some(error => (error.type || error.extensions?.code) === "STALE_DATA" ||
      /expected.{0,30}(?:head|oid)|expected branch to point|head.{0,30}(?:changed|match|expected)|not the current|not a fast.forward/i.test(error.message || ""))) {
      conflict("The main branch changed before GitHub could commit.");
    }
    throw failure("attempted", uncertain, response?.status);
  }

  async function publish(review, {request, manifest, beforeWrite}) {
    let batch, fileChanges;
    try {
      batch = globalThis.SiteBatch.validate(review);
      const head = await read(request, git + "/ref/heads/main");
      if (head?.ref !== "refs/heads/main" || head.object?.type !== "commit" || head.object.sha !== batch.baseRevision) {
        conflict("The main branch differs from the reviewed revision.");
      }
      const tree = await read(request, git + "/trees/" + batch.baseRevision + "?recursive=1");
      if (tree?.truncated !== false || !Array.isArray(tree.tree)) throw failure("ready", "GitHub could not supply a complete file tree.");
      const entries = new Map();
      for (const entry of tree.tree) {
        if (typeof entry?.path !== "string" || !oid(entry.sha) || entries.has(entry.path)) {
          throw failure("ready", "GitHub returned an incomplete or ambiguous file tree.");
        }
        entries.set(entry.path, entry);
      }
      if (batch.kind === "upload") fileChanges = uploadChanges(batch.files, entries);
      else if (batch.kind === "settings") fileChanges = settingsChanges(batch.files, entries);
      else fileChanges = deleteChanges(batch, await manifest(), entries);
      if (beforeWrite) await beforeWrite();
    } catch (error) {
      if (error.stage) throw error;
      throw failure("ready", error.message || "The reviewed selection could not be verified.");
    }
    const count = (fileChanges.additions || fileChanges.deletions).length;
    const verb = batch.kind === "upload" ? "Upload" : "Delete";
    const headline = batch.kind === "settings" ? "Update site settings" : verb + " " + count + (count === 1 ? " file" : " files");
    return commit({
      branch: {repositoryNameWithOwner: repo, branchName: "main"}, expectedHeadOid: batch.baseRevision,
      message: {headline}, fileChanges
    }, request);
  }

  globalThis.SiteBatchCommit = Object.freeze({publish});
})();
