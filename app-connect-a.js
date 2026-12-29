/* ============================================================
   Composio connect (Pass 6)
   ============================================================ */
const COMPOSIO_USER_KEY = "pp_composio_user_id";
function getComposioUserId() {
  try {
    let id = localStorage.getItem(COMPOSIO_USER_KEY);
    if (!id) {
      id = (crypto && crypto.randomUUID) ? crypto.randomUUID() : ("u_" + Math.random().toString(36).slice(2) + Date.now());
      localStorage.setItem(COMPOSIO_USER_KEY, id);
    }
    return id;
  } catch (e) {
    return "u_" + Math.random().toString(36).slice(2);
  }
}

const connectCardEl = $("#connectCard");
const gscCardEl = $("#gscCard");
const gaCardEl = $("#gaCard");

const COMPOSIO_TOOLKITS = [
  { key: "gsc", slug: "GOOGLE_SEARCH_CONSOLE", name: "Google Search Console", scopes: "Search Analytics read only" },
  { key: "ga", slug: "GOOGLE_ANALYTICS", name: "Google Analytics (GA4)", scopes: "GA4 read only" },
  { key: "github", slug: "GITHUB", name: "GitHub", scopes: "Repo read" },
];

let connectStatus = {}; // slug -> status object

async function fetchConnectStatus(slug) {
  const uid = getComposioUserId();
  const res = await fetch("/api/connect-status?toolkit=" + encodeURIComponent(slug) + "&user_id=" + encodeURIComponent(uid));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Status check failed");
  return data;
}

function accountStorageKey(slug) { return "pp_composio_account_" + slug; }

async function refreshConnectStatus(slug) {
  try {
    const s = await fetchConnectStatus(slug);
    connectStatus[slug] = s;
    if (s.connected_account_id) {
      try { localStorage.setItem(accountStorageKey(slug), s.connected_account_id); } catch (e) {}
    } else {
      try { localStorage.removeItem(accountStorageKey(slug)); } catch (e) {}
    }
  } catch (e) {
    connectStatus[slug] = { connected: false, status: "ERROR", error: e.message };
  }
}

function renderConnectCard() {
  if (!connectCardEl) return;
  const rows = COMPOSIO_TOOLKITS.map((t) => {
    const s = connectStatus[t.slug] || {};
    const connected = !!s.connected;
    const name = s.account_name ? esc(s.account_name) : "";
    const statusText = connected ? ("Connected" + (name ? " as " + name : "")) : (s.status === "ERROR" ? ("Error: " + esc(s.error || "")) : "Not connected");
    const btn = connected
      ? `<button type="button" class="btn-secondary" data-action="disconnect" data-slug="${esc(t.slug)}" data-acct="${esc(s.connected_account_id || "")}">Disconnect</button>`
      : `<button type="button" class="btn" data-action="connect" data-slug="${esc(t.slug)}">Connect</button>`;
    const refresh = `<button type="button" class="btn-secondary" data-action="refresh" data-slug="${esc(t.slug)}">Refresh status</button>`;
    return `
      <div class="connect-row" data-slug="${esc(t.slug)}">
        <div class="connect-info">
          <div class="connect-name">${esc(t.name)}</div>
          <div class="connect-scopes">${esc(t.scopes)}</div>
          <div class="connect-status ${connected ? "ok" : "na"}">${statusText}</div>
        </div>
        <div class="connect-actions">${btn} ${refresh}</div>
      </div>
    `;
  }).join("");
  connectCardEl.innerHTML = `<div class="connect-list">${rows}</div><p class="panel-sub" style="margin-top:10px;">Your browser id: <code>${esc(getComposioUserId())}</code>. Connections are tied to this browser. No polling; click Refresh status after approving.</p>`;

  connectCardEl.querySelectorAll("[data-action='connect']").forEach((b) => {
    b.addEventListener("click", async () => {
      const slug = b.getAttribute("data-slug");
      b.disabled = true;
      b.textContent = "Opening…";
      try {
        const uid = getComposioUserId();
        const res = await fetch("/api/connect?toolkit=" + encodeURIComponent(slug) + "&user_id=" + encodeURIComponent(uid));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Connect failed");
        window.open(data.redirect_url, "_blank", "noopener");
        const row = connectCardEl.querySelector(`.connect-row[data-slug="${slug}"] .connect-status`);
        if (row) row.textContent = "Waiting for approval in the new tab. Approve, then click Refresh status.";
      } catch (e) {
        alert(e.message || "Connect failed");
      } finally {
        b.disabled = false;
        b.textContent = "Connect";
      }
    });
  });
  connectCardEl.querySelectorAll("[data-action='disconnect']").forEach((b) => {
    b.addEventListener("click", async () => {
      const acct = b.getAttribute("data-acct");
      if (!acct) return;
      b.disabled = true;
      try {
        const res = await fetch("/api/disconnect?connected_account_id=" + encodeURIComponent(acct));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Disconnect failed");
        await refreshConnectStatus(b.getAttribute("data-slug"));
        renderConnectCard();
        renderGscCard();
        renderGaCard();
      } catch (e) {
        alert(e.message || "Disconnect failed");
      } finally {
        b.disabled = false;
      }
    });
  });
  connectCardEl.querySelectorAll("[data-action='refresh']").forEach((b) => {
    b.addEventListener("click", async () => {
      const slug = b.getAttribute("data-slug");
      b.disabled = true;
      try {
        await refreshConnectStatus(slug);
        renderConnectCard();
        if (slug === "GOOGLE_SEARCH_CONSOLE") renderGscCard();
        if (slug === "GOOGLE_ANALYTICS") renderGaCard();
        if (slug === "GITHUB") renderComposioGithub();
      } catch (e) {}
      finally { b.disabled = false; }
    });
  });
}

async function initConnectCard() {
  for (const t of COMPOSIO_TOOLKITS) await refreshConnectStatus(t.slug);
  renderConnectCard();
}

/* ============================================================
   Google visibility (Search Console)
   ============================================================ */
async function loadScSites() {
  const uid = getComposioUserId();
  const res = await fetch("/api/sc-sites?user_id=" + encodeURIComponent(uid));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load sites");
  return data.sites || [];
}

async function loadScAnalytics(site) {
  const uid = getComposioUserId();
  const res = await fetch("/api/sc-analytics?user_id=" + encodeURIComponent(uid) + "&site=" + encodeURIComponent(site));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load analytics");
  return data;
}

function renderGscCard() {
  if (!gscCardEl) return;
  const s = connectStatus["GOOGLE_SEARCH_CONSOLE"] || {};
  if (!s.connected) {
    gscCardEl.innerHTML = `<p class="panel-sub">Connect Google Search Console in the card above to see real search data.</p>`;
    return;
  }
  gscCardEl.innerHTML = `<p class="panel-sub">Loading verified sites…</p>`;
  loadScSites().then((sites) => {
    if (!sites.length) {
      gscCardEl.innerHTML = `<p class="panel-sub">No verified sites found in your Search Console account.</p>`;
      return;
    }
    const opts = sites.map((s) => `<option value="${esc(s.siteUrl)}">${esc(s.siteUrl)} (${esc(s.permissionLevel || "")})</option>`).join("");
    gscCardEl.innerHTML = `
      <div class="row">
        <select id="gscSite">${opts}</select>
        <button class="btn" id="gscLoadBtn">Load 28-day data</button>
      </div>
      <div id="gscResult" style="margin-top:12px;"></div>
    `;
    $("#gscLoadBtn").addEventListener("click", async () => {
      const site = $("#gscSite").value;
      const out = $("#gscResult");
      out.innerHTML = `<p class="panel-sub">Loading…</p>`;
      try {
        const d = await loadScAnalytics(site);
        const t = d.totals || {};
        const qRows = (d.topQueries || []).map((q) => `<tr><td>${esc(q.query)}</td><td>${esc(q.clicks)}</td><td>${esc(q.impressions)}</td><td>${esc(Number(q.position).toFixed(1))}</td></tr>`).join("");
        const pRows = (d.topPages || []).map((p) => `<tr><td>${esc(p.page)}</td><td>${esc(p.clicks)}</td><td>${esc(p.impressions)}</td><td>${esc(Number(p.position).toFixed(1))}</td></tr>`).join("");
        out.innerHTML = `
          <div class="pages-count-row">
            <div class="pages-count-num">${esc(String(t.clicks || 0))}</div>
            <div class="pages-count-sub">clicks · ${esc(String(t.impressions || 0))} impressions · avg position ${esc(Number(t.position || 0).toFixed(1))} · ${esc(String(d.pagesWithImpressions || 0))} pages with impressions</div>
          </div>
          <p class="panel-sub">Real Search Console data, ${esc(d.range.start)} to ${esc(d.range.end)}.</p>
          <h4 style="margin-top:10px;">Top queries</h4>
          <table class="mini-table"><thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>Position</th></tr></thead><tbody>${qRows || "<tr><td colspan=4>None</td></tr>"}</tbody></table>
          <h4 style="margin-top:10px;">Top pages</h4>
          <table class="mini-table"><thead><tr><th>Page</th><th>Clicks</th><th>Impressions</th><th>Position</th></tr></thead><tbody>${pRows || "<tr><td colspan=4>None</td></tr>"}</tbody></table>
        `;
      } catch (e) {
        out.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
      }
    });
  }).catch((e) => {
    gscCardEl.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
  });
}

