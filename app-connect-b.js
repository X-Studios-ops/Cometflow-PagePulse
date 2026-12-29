/* ============================================================
   Traffic and referring sites (GA4)
   ============================================================ */
async function loadGaProperties() {
  const uid = getComposioUserId();
  const res = await fetch("/api/ga-properties?user_id=" + encodeURIComponent(uid));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load properties");
  return data.properties || [];
}

async function loadGaReport(property) {
  const uid = getComposioUserId();
  const res = await fetch("/api/ga-report?user_id=" + encodeURIComponent(uid) + "&property=" + encodeURIComponent(property));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load report");
  return data;
}

function renderGaCard() {
  if (!gaCardEl) return;
  const s = connectStatus["GOOGLE_ANALYTICS"] || {};
  if (!s.connected) {
    gaCardEl.innerHTML = `<p class="panel-sub">Connect Google Analytics in the card above to see real traffic data.</p>`;
    return;
  }
  gaCardEl.innerHTML = `<p class="panel-sub">Loading properties…</p>`;
  loadGaProperties().then((props) => {
    if (!props.length) {
      gaCardEl.innerHTML = `<p class="panel-sub">No GA4 properties found in your account.</p>`;
      return;
    }
    const opts = props.map((p) => `<option value="${esc(p.name)}">${esc(p.displayName)}</option>`).join("");
    gaCardEl.innerHTML = `
      <div class="row">
        <select id="gaProperty">${opts}</select>
        <button class="btn" id="gaLoadBtn">Load 28-day data</button>
      </div>
      <div id="gaResult" style="margin-top:12px;"></div>
    `;
    $("#gaLoadBtn").addEventListener("click", async () => {
      const property = $("#gaProperty").value;
      const out = $("#gaResult");
      out.innerHTML = `<p class="panel-sub">Loading…</p>`;
      try {
        const d = await loadGaReport(property);
        const refRows = (d.topReferrers || []).map((r) => `<tr><td>${esc(r.source)}</td><td>${esc(r.medium)}</td><td>${esc(r.sessions)}</td></tr>`).join("");
        const pRows = (d.topPages || []).map((p) => `<tr><td>${esc(p.page)}</td><td>${esc(p.views)}</td></tr>`).join("");
        out.innerHTML = `
          <div class="pages-count-row">
            <div class="pages-count-num">${esc(String(d.activeUsers || 0))}</div>
            <div class="pages-count-sub">active users · ${esc(String(d.sessions || 0))} sessions · ${esc(String(d.views || 0))} views</div>
          </div>
          <p class="panel-sub">Real GA4 data, ${esc(d.range.start)} to ${esc(d.range.end)}.</p>
          <h4 style="margin-top:10px;">Top referring sites</h4>
          <table class="mini-table"><thead><tr><th>Source</th><th>Medium</th><th>Sessions</th></tr></thead><tbody>${refRows || "<tr><td colspan=3>None</td></tr>"}</tbody></table>
          <h4 style="margin-top:10px;">Top pages</h4>
          <table class="mini-table"><thead><tr><th>Page</th><th>Views</th></tr></thead><tbody>${pRows || "<tr><td colspan=2>None</td></tr>"}</tbody></table>
        `;
      } catch (e) {
        out.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
      }
    });
  }).catch((e) => {
    gaCardEl.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
  });
}

/* ============================================================
   GitHub via Composio (in addition to manual token)
   ============================================================ */
const composioGithubEl = null; // reuse githubCard? We'll inject a subsection
function renderComposioGithub() {
  // Add a subsection inside the github card area is complex; instead append to githubCard if connected.
  const githubEl2 = $("#githubCard");
  if (!githubEl2) return;
  const s = connectStatus["GITHUB"] || {};
  if (!s.connected) return;
  // avoid duplicate
  if (githubEl2.querySelector(".composio-gh")) return;
  const block = document.createElement("div");
  block.className = "composio-gh";
  block.style.marginTop = "14px";
  block.innerHTML = `
    <hr style="border:none;border-top:1px solid var(--line);margin:12px 0;" />
    <p class="panel-sub"><strong>Composio GitHub connected.</strong> Load repos from your connected account.</p>
    <button type="button" class="btn" id="cghLoadRepos">Load repos via Composio</button>
    <div id="cghRepoList" class="repo-list" style="margin-top:8px;"></div>
    <div id="cghInspection"></div>
  `;
  githubEl2.appendChild(block);
  $("#cghLoadRepos").addEventListener("click", async () => {
    const listEl = $("#cghRepoList");
    listEl.innerHTML = `<p class="panel-sub">Loading…</p>`;
    try {
      const uid = getComposioUserId();
      const res = await fetch("/api/gh-repos?user_id=" + encodeURIComponent(uid));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      const repos = data.repos || [];
      if (!repos.length) { listEl.innerHTML = `<p class="panel-sub">No repositories found.</p>`; return; }
      listEl.innerHTML = repos.map((r) => `<div class="repo-item" data-full="${esc(r.full_name)}"><span class="name">${esc(r.full_name)}</span><span class="vis">${r.private ? "private" : "public"}</span></div>`).join("");
      listEl.querySelectorAll(".repo-item").forEach((el) => {
        el.addEventListener("click", () => inspectComposioRepo(el.getAttribute("data-full")));
      });
    } catch (e) {
      listEl.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
    }
  });
}

async function inspectComposioRepo(fullName) {
  const insp = $("#cghInspection");
  insp.innerHTML = `<p class="panel-sub">Inspecting ${esc(fullName)}…</p>`;
  try {
    const uid = getComposioUserId();
    const res = await fetch("/api/gh-inspect?user_id=" + encodeURIComponent(uid) + "&repo=" + encodeURIComponent(fullName));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed");
    const insp2 = data.inspection || {};
    const health = data.health || [];
    const lc = insp2.lastCommitDate ? new Date(insp2.lastCommitDate).toLocaleDateString() : "not available";
    insp.innerHTML = `
      <h4 style="margin-top:12px;">${esc(data.repo)}</h4>
      <p class="panel-sub">Default branch: ${esc(insp2.defaultBranch || "—")} · Last commit: ${esc(lc)}${insp2.lastCommitAuthor ? " by " + esc(insp2.lastCommitAuthor) : ""} · Open issues: ${esc(String(insp2.openIssues || 0))} · Open PRs: ${esc(String(insp2.openPrs || 0))}</p>
      <p class="panel-sub">Latest release: ${esc(insp2.latestRelease || "none")} · Languages: ${esc((insp2.languages || []).join(", ") || "none")} · License: ${esc(insp2.license || "none")} · Root files: ${esc(String(insp2.rootFileCount || 0))}</p>
      <p class="panel-sub">README: ${esc(insp2.readmeTitle || "present")} ${insp2.readmeFirstLines ? "· first lines: " + esc(insp2.readmeFirstLines) : ""}</p>
      <div class="health">
        ${health.map((h) => `<div class="health-row"><span>${esc(h.label)}</span><span class="badge badge-${h.status}">${esc(h.status)}</span></div>`).join("")}
      </div>
      `;
  } catch (e) {
    insp.innerHTML = `<p class="panel-sub">Inspection failed: ${esc(e.message)}</p>`;
  }
}

// Hook into existing render flow: call initConnectCard and render cards after a check.
// We'll call init lazily.
initConnectCard().then(() => {
  renderGscCard();
  renderGaCard();
  renderComposioGithub();
}).catch(() => {});

// Also re-render connect-dependent cards when a check finishes
const _origSubmit = form.onsubmit;

/* ============================================================
   Pass 7 polish: toast, example chips, sidebar actions
   ============================================================ */
function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove("show"), 2200);
}

// Example site chips fill the URL input.
document.querySelectorAll(".example-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    const u = btn.getAttribute("data-url");
    if (urlInput) { urlInput.value = u; urlInput.focus(); }
  });
});

// Sidebar duplicate action buttons mirror the main ones.
const pdf2 = document.getElementById("savePdfBtn2");
const copy2 = document.getElementById("copyReportBtn2");
if (pdf2) pdf2.addEventListener("click", () => document.getElementById("savePdfBtn")?.click());
if (copy2) copy2.addEventListener("click", () => document.getElementById("copyReportBtn")?.click());

// Upgrade copy handlers to also show a toast.
const _origCopyReport = document.getElementById("copyReportBtn");
if (_origCopyReport) {
  _origCopyReport.addEventListener("click", () => { setTimeout(() => showToast("Report copied"), 50); }, true);
}
const _origShare = document.getElementById("shareBtn");
if (_origShare) {
  _origShare.addEventListener("click", () => { setTimeout(() => showToast("Shared"), 50); }, true);
}
