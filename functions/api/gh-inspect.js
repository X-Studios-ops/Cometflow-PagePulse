// Cloudflare Pages Function: GET /api/gh-inspect?user_id=<id>&repo=<owner/name>

import { getApiKey, noKeyResponse, json, listConnectedAccounts, activeAccount, proxyExecute, classifyError } from "./_composio.js";

function b64decode(s) {
  try { return atob(String(s || "").replace(/\n/g, "")); } catch (e) { return ""; }
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const userId = (url.searchParams.get("user_id") || "").trim();
  const repo = (url.searchParams.get("repo") || "").trim();
  if (!userId) return json({ error: "Missing user_id." }, 400);
  if (!repo) return json({ error: "Missing repo." }, 400);
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return json({ error: "Invalid repo." }, 400);
  if (!getApiKey(env)) return noKeyResponse();

  const hdrs = [{ name: "Accept", value: "application/vnd.github+json", type: "header" }];

  try {
    const accounts = await listConnectedAccounts(env, userId, "github");
    const acc = activeAccount(accounts);
    if (!acc) return json({ error: "GitHub is not connected via Composio. Connect it first." }, 400);

    const repoRes = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo, method: "GET", parameters: hdrs });
    const r = (repoRes && (repoRes.data || repoRes)) || {};

    let languages = {};
    try { const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/languages", method: "GET", parameters: hdrs }); languages = (x && (x.data || x)) || {}; } catch (e) {}

    let readmePresent = false, readmeSize = 0, readmeTitle = null, readmeFirst = "";
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/readme", method: "GET", parameters: hdrs });
      const rm = x && (x.data || x);
      if (rm) {
        readmePresent = true;
        readmeSize = rm.size || 0;
        if (rm.content) {
          const text = b64decode(rm.content);
          const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || "";
          readmeTitle = firstLine.replace(/^#+\s*/, "").trim() || null;
          readmeFirst = text.split(/\r?\n/).slice(0, 5).join(" ").slice(0, 240);
        }
      }
    } catch (e) { readmePresent = false; }

    let lastCommitDate = null, lastCommitAuthor = null;
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/commits?per_page=1", method: "GET", parameters: hdrs });
      const commits = x && (x.data || x);
      if (Array.isArray(commits) && commits.length) {
        lastCommitDate = commits[0].commit && commits[0].commit.committer && commits[0].commit.committer.date;
        lastCommitAuthor = commits[0].commit && commits[0].commit.author && commits[0].commit.author.name;
      }
    } catch (e) {}

    let openIssues = 0, issueTitles = [];
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/issues?state=open&per_page=10", method: "GET", parameters: hdrs });
      const issues = x && (x.data || x);
      if (Array.isArray(issues)) {
        const realIssues = issues.filter((i) => !i.pull_request);
        openIssues = r.open_issues_count || 0;
        issueTitles = realIssues.slice(0, 5).map((i) => i.title);
      }
    } catch (e) {}

    let openPrs = 0, prTitles = [];
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/pulls?state=open&per_page=10", method: "GET", parameters: hdrs });
      const prsData = x && (x.data || x);
      if (Array.isArray(prsData)) { openPrs = prsData.length; prTitles = prsData.slice(0, 5).map((p) => p.title); }
    } catch (e) {}

    let latestRelease = null;
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/releases/latest", method: "GET", parameters: hdrs });
      const rel = x && (x.data || x);
      latestRelease = rel && rel.tag_name ? rel.tag_name : null;
    } catch (e) { latestRelease = null; }

    let rootFileCount = 0, hasWorkflows = false, hasTestsFolder = false, hasLockfile = false, hasTestScript = false;
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/contents/", method: "GET", parameters: hdrs });
      const contents = x && (x.data || x);
      if (Array.isArray(contents)) {
        rootFileCount = contents.length;
        for (const c of contents) {
          const n = (c.name || "").toLowerCase();
          if (n === "package-lock.json" || n === "yarn.lock" || n === "pnpm-lock.yaml" || n === "gemfile.lock" || n === "poetry.lock" || n === "cargo.lock" || n === "go.sum") hasLockfile = true;
          if (n === "tests" || n === "test" || n === "__tests__" || n === "spec") hasTestsFolder = true;
        }
      }
    } catch (e) {}
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/contents/.github/workflows", method: "GET", parameters: hdrs });
      const wf = x && (x.data || x);
      if (Array.isArray(wf) && wf.length > 0) hasWorkflows = true;
    } catch (e) { hasWorkflows = false; }
    try {
      const x = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "/repos/" + repo + "/contents/package.json", method: "GET", parameters: hdrs });
      const pkg = x && (x.data || x);
      if (pkg && pkg.content) {
        const txt = b64decode(pkg.content);
        const j = JSON.parse(txt);
        if (j.scripts && j.scripts.test) hasTestScript = true;
      }
    } catch (e) {}

    const inspection = {
      defaultBranch: r.default_branch,
      lastCommitDate: lastCommitDate,
      lastCommitAuthor: lastCommitAuthor,
      openIssues: openIssues,
      openPrs: openPrs,
      prTitles: prTitles,
      latestRelease: latestRelease,
      languages: Object.keys(languages),
      license: r.license ? r.license.spdx_id : null,
      description: r.description,
      topics: r.topics || [],
      rootFileCount: rootFileCount,
      readmeTitle: readmeTitle,
      readmeFirstLines: readmeFirst,
    };

    const now = Date.now();
    const commitAgeDays = lastCommitDate ? Math.floor((now - new Date(lastCommitDate).getTime()) / 86400000) : null;
    const health = [];
    health.push({ label: "README present with enough content", status: readmePresent && readmeSize > 200 ? "pass" : (readmePresent ? "warn" : "fail") });
    health.push({ label: "License present", status: r.license ? "pass" : "fail" });
    health.push({ label: "Description set", status: r.description ? "pass" : "warn" });
    health.push({ label: "Topics set", status: (r.topics && r.topics.length) ? "pass" : "warn" });
    health.push({ label: "Workflow file exists (.github/workflows)", status: hasWorkflows ? "pass" : "warn" });
    health.push({ label: "Tests folder or test script", status: (hasTestsFolder || hasTestScript) ? "pass" : "warn" });
    health.push({ label: "Dependency lockfile present", status: hasLockfile ? "pass" : "warn" });
    health.push({ label: "Last commit age", status: commitAgeDays === null ? "warn" : (commitAgeDays <= 90 ? "pass" : (commitAgeDays <= 365 ? "warn" : "fail")) });
    health.push({ label: "Open issues without recent activity", status: openIssues === 0 ? "pass" : (openIssues < 10 ? "warn" : "fail") });

    return json({
      repo: r.full_name || repo,
      inspection,
      health,
      issueTitles,
    }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}