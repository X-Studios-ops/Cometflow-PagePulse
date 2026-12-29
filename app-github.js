/* ============================================================
   GitHub connect (Integrations page)
   ============================================================ */
var lastRepoPayload = null;
const githubEl = $("#githubCard");
function renderGithubCard() {
  if (!githubEl) return;
  const token = localStorage.getItem(GITHUB_TOKEN_STORAGE) || "";
  githubEl.innerHTML = `
    <div class="row">
      <input id="ghToken" type="password" placeholder="ghp_... or fine-grained token" value="${esc(token)}" />
      <button class="btn" id="ghSaveBtn">Save token</button>
      <button class="btn-secondary" id="ghRemoveBtn">Remove token</button>
    </div>
    <div class="hint">Token stays on this device only (localStorage). Use a read-only token. Get one at github.com/settings/tokens.</div>
    <div class="status" id="ghStatus"></div>
    <div id="ghAccount"></div>
    <div class="row" style="margin-top:10px;">
      <input id="ghSearch" type="text" placeholder="Search repos" />
    </div>
    <div id="ghRepoList" class="repo-list"></div>
    <div id="ghInspection"></div>
  `;
  $("#ghSaveBtn").addEventListener("click", () => {
    const t = $("#ghToken").value.trim();
    if (!t) { $("#ghStatus").textContent = "Enter a token first."; return; }
    localStorage.setItem(GITHUB_TOKEN_STORAGE, t);
    $("#ghStatus").textContent = "Token saved on this device.";
    loadGithubAccount();
  });
  $("#ghRemoveBtn").addEventListener("click", () => {
    localStorage.removeItem(GITHUB_TOKEN_STORAGE);
    $("#ghToken").value = "";
    $("#ghStatus").textContent = "Token removed.";
    $("#ghAccount").innerHTML = "";
    $("#ghRepoList").innerHTML = "";
    $("#ghInspection").innerHTML = "";
  });
  if (token) loadGithubAccount();
  const searchEl = $("#ghSearch");
  if (searchEl) searchEl.addEventListener("input", () => filterRepoList(searchEl.value));
}

let allRepos = [];
async function ghFetch(path, token) {
  const res = await fetch("https://api.github.com" + path, {
    headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && data.message) ? data.message : ("GitHub error " + res.status);
    throw new Error(msg);
  }
  return { data, headers: res.headers };
}

async function loadGithubAccount() {
  const token = localStorage.getItem(GITHUB_TOKEN_STORAGE);
  if (!token) return;
  const status = $("#ghStatus");
  const account = $("#ghAccount");
  try {
    const { data: user } = await ghFetch("/user", token);
    account.innerHTML = `<p style="margin-top:8px;"><strong>${esc(user.login)}</strong> ${user.name ? "— " + esc(user.name) : ""}</p>`;
    status.textContent = "Connected.";
    await loadRepos(token);
  } catch (e) {
    status.textContent = e.message || "Could not connect.";
  }
}

async function loadRepos(token) {
  const listEl = $("#ghRepoList");
  listEl.innerHTML = `<p class="panel-sub">Loading repositories…</p>`;
  allRepos = [];
  try {
    let page = 1;
    while (page <= 5) {
      const { data, headers } = await ghFetch("/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=updated&page=" + page, token);
      if (!Array.isArray(data) || data.length === 0) break;
      allRepos = allRepos.concat(data);
      const link = headers.get ? headers.get("link") : null;
      if (!link || !/rel="next"/.test(link)) break;
      page += 1;
    }
    renderRepoList(allRepos);
  } catch (e) {
    listEl.innerHTML = `<p class="panel-sub">Could not load repos: ${esc(e.message)}</p>`;
  }
}

function renderRepoList(repos) {
  const listEl = $("#ghRepoList");
  if (!repos.length) { listEl.innerHTML = `<p class="panel-sub">No repositories found.</p>`; return; }
  listEl.innerHTML = repos.map((r) => `
    <div class="repo-item" data-full="${esc(r.full_name)}">
      <span class="name">${esc(r.full_name)}</span>
      <span class="vis">${r.private ? "private" : "public"}</span>
    </div>
  `).join("");
  listEl.querySelectorAll(".repo-item").forEach((el) => {
    el.addEventListener("click", () => inspectRepo(el.getAttribute("data-full")));
  });
}

function filterRepoList(q) {
  const lower = (q || "").toLowerCase();
  const filtered = allRepos.filter((r) => r.full_name.toLowerCase().includes(lower));
  renderRepoList(filtered);
}

async function inspectRepo(fullName) {
  const token = localStorage.getItem(GITHUB_TOKEN_STORAGE);
  if (!token) return;
  const insp = $("#ghInspection");
  insp.innerHTML = `<p class="panel-sub">Inspecting ${esc(fullName)}…</p>`;
  try {
    const { data: repo } = await ghFetch("/repos/" + fullName, token);
    let languages = {};
    try { const r = await ghFetch("/repos/" + fullName + "/languages", token); languages = r.data || {}; } catch (e) {}
    let readmeTitle = null, readmeFirst = "";
    let readmePresent = false, readmeSize = 0;
    try {
      const { data: rm } = await ghFetch("/repos/" + fullName + "/readme", token);
      readmePresent = true;
      readmeSize = rm.size || 0;
      if (rm.content) {
        const text = atob(rm.content.replace(/\n/g, ""));
        const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || "";
        readmeTitle = firstLine.replace(/^#+\s*/, "").trim() || null;
        readmeFirst = text.split(/\r?\n/).slice(0, 5).join(" ").slice(0, 240);
      }
    } catch (e) { readmePresent = false; }
    let lastCommitDate = null, lastCommitAuthor = null;
    try {
      const { data: commits } = await ghFetch("/repos/" + fullName + "/commits?per_page=1", token);
      if (Array.isArray(commits) && commits.length) {
        lastCommitDate = commits[0].commit && commits[0].commit.committer && commits[0].commit.committer.date;
        lastCommitAuthor = commits[0].commit && commits[0].commit.author && commits[0].commit.author.name;
      }
    } catch (e) {}
    let openIssues = 0, issueTitles = [];
    let openPrs = 0, prTitles = [];
    try {
      const { data: issues } = await ghFetch("/repos/" + fullName + "/issues?state=open&per_page=10", token);
      if (Array.isArray(issues)) {
        const realIssues = issues.filter((i) => !i.pull_request);
        openIssues = repo.open_issues_count || 0;
        issueTitles = realIssues.slice(0, 5).map((i) => i.title);
      }
    } catch (e) {}
    try {
      const { data: prsData } = await ghFetch("/repos/" + fullName + "/pulls?state=open&per_page=10", token);
      if (Array.isArray(prsData)) { openPrs = prsData.length; prTitles = prsData.slice(0, 5).map((p) => p.title); }
    } catch (e) {}
    let latestRelease = null;
    try {
      const { data: rel } = await ghFetch("/repos/" + fullName + "/releases/latest", token);
      latestRelease = rel && rel.tag_name ? rel.tag_name : null;
    } catch (e) { latestRelease = null; }
    let rootFileCount = 0, hasWorkflows = false, hasTestsFolder = false, hasLockfile = false, hasTestScript = false;
    try {
      const { data: contents } = await ghFetch("/repos/" + fullName + "/contents/", token);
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
      const { data: wf } = await ghFetch("/repos/" + fullName + "/contents/.github/workflows", token);
      if (Array.isArray(wf) && wf.length > 0) hasWorkflows = true;
    } catch (e) { hasWorkflows = false; }
    try {
      const { data: pkg } = await ghFetch("/repos/" + fullName + "/contents/package.json", token);
      if (pkg && pkg.content) {
        const txt = atob(pkg.content.replace(/\n/g, ""));
        const j = JSON.parse(txt);
        if (j.scripts && j.scripts.test) hasTestScript = true;
      }
    } catch (e) {}

    const inspection = {
      defaultBranch: repo.default_branch,
      lastCommitDate: lastCommitDate,
      lastCommitAuthor: lastCommitAuthor,
      openIssues: openIssues,
      openPrs: openPrs,
      prTitles: prTitles,
      latestRelease: latestRelease,
      languages: Object.keys(languages),
      license: repo.license ? repo.license.spdx_id : null,
      description: repo.description,
      topics: repo.topics || [],
      rootFileCount: rootFileCount,
      readmeTitle: readmeTitle,
      readmeFirstLines: readmeFirst,
    };

    const now = Date.now();
    const commitAgeDays = lastCommitDate ? Math.floor((now - new Date(lastCommitDate).getTime()) / 86400000) : null;
    const health = [];
    health.push({ label: "README present with enough content", status: readmePresent && readmeSize > 200 ? "pass" : (readmePresent ? "warn" : "fail") });
    health.push({ label: "License present", status: repo.license ? "pass" : "fail" });
    health.push({ label: "Description set", status: repo.description ? "pass" : "warn" });
    health.push({ label: "Topics set", status: (repo.topics && repo.topics.length) ? "pass" : "warn" });
    health.push({ label: "Workflow file exists (.github/workflows)", status: hasWorkflows ? "pass" : "warn" });
    health.push({ label: "Tests folder or test script", status: (hasTestsFolder || hasTestScript) ? "pass" : "warn" });
    health.push({ label: "Dependency lockfile present", status: hasLockfile ? "pass" : "warn" });
    health.push({ label: "Last commit age", status: commitAgeDays === null ? "warn" : (commitAgeDays <= 90 ? "pass" : (commitAgeDays <= 365 ? "warn" : "fail")) });
    health.push({ label: "Open issues without recent activity", status: openIssues === 0 ? "pass" : (openIssues < 10 ? "warn" : "fail") });

    lastRepoPayload = { repo: repo.full_name, inspection: inspection, health: health };

    insp.innerHTML = `
      <h4 style="margin-top:12px;">${esc(repo.full_name)}</h4>
      <p class="panel-sub">Default branch: ${esc(repo.default_branch || "—")} · Last commit: ${esc(lastCommitDate ? new Date(lastCommitDate).toLocaleDateString() + " by " + (lastCommitAuthor || "unknown") : "not available")} · Open issues: ${esc(String(openIssues))} · Open PRs: ${esc(String(openPrs))}</p>
      <p class="panel-sub">Latest release: ${esc(latestRelease || "none")} · Languages: ${esc((Object.keys(languages).join(", ") || "none"))} · License: ${esc(repo.license ? repo.license.spdx_id : "none")} · Root files: ${esc(String(rootFileCount))}</p>
      <p class="panel-sub">README: ${esc(readmeTitle || (readmePresent ? "present" : "missing"))} ${readmePresent ? "· first lines: " + esc(readmeFirst) : ""}</p>
      ${issueTitles.length ? `<p class="panel-sub">Recent open issues: ${issueTitles.map(esc).join("; ")}</p>` : ""}
      ${prTitles.length ? `<p class="panel-sub">Open PRs: ${prTitles.map(esc).join("; ")}</p>` : ""}
      <div class="health">
        ${health.map((h) => `<div class="health-row"><span>${esc(h.label)}</span><span class="badge badge-${h.status}">${esc(h.status)}</span></div>`).join("")}
      </div>
    `;
  } catch (e) {
    insp.innerHTML = `<p class="panel-sub">Inspection failed: ${esc(e.message)}</p>`;
  }
}

renderGithubCard();
