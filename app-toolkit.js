/* Logic for each integration page: Search Console, Analytics, GitHub. */
(function () {
  "use strict";

  var body = document.body;
  var KIND = body.getAttribute("data-kind") || "";
  var SLUG = body.getAttribute("data-slug") || "";
  var USER_KEY = "pp_composio_user_id";
  var GH_TOKEN_KEY = "pp_github_token";
  var status = null;

  function uid() {
    try {
      var id = localStorage.getItem(USER_KEY);
      if (!id) {
        id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("u_" + Math.random().toString(36).slice(2) + Date.now());
        localStorage.setItem(USER_KEY, id);
      }
      return id;
    } catch (e) {
      return "u_" + Math.random().toString(36).slice(2);
    }
  }

  var connectBox = document.getElementById("tkConnect");
  var bodyBox = document.getElementById("tkBody");

  function renderConnect() {
    if (!connectBox) return;
    var s = status || { connected: false };
    var connected = !!s.connected;
    var name = s.account_name ? esc(s.account_name) : "";
    var text = connected ? ("Connected" + (name ? " as " + name : "")) : (s.status === "ERROR" ? ("Error: " + esc(s.error || "")) : "Not connected");
    var actions = connected
      ? '<button type="button" class="btn-secondary" data-action="refresh">Refresh status</button>' +
        '<button type="button" class="btn-secondary" data-action="disconnect" data-acct="' + esc(s.connected_account_id || "") + '">Disconnect</button>'
      : '<button type="button" class="btn" data-action="connect">Connect</button>' +
        '<button type="button" class="btn-secondary" data-action="refresh">Refresh status</button>';
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (connected ? "ok" : "na") + '"><span class="tk-pill-dot"></span>' + text + '</span>' +
        '<div class="tk-status-actions">' + actions + '</div>' +
      '</div>' +
      (connected ? '' : '<p class="tk-hint">Click Connect, approve access in the new tab, then click Refresh status.</p>');
    connectBox.querySelectorAll("[data-action='connect']").forEach(function (b) {
      b.addEventListener("click", function () {
        b.disabled = true;
        b.textContent = "Opening…";
        fetch("/api/connect?toolkit=" + encodeURIComponent(SLUG) + "&user_id=" + encodeURIComponent(uid()))
          .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Connect failed"); return d; }); })
          .then(function (d) {
            if (d.redirect_url) window.open(d.redirect_url, "_blank", "noopener");
            showToast("Approve access in the new tab, then refresh status.");
          })
          .catch(function (e) { showToast(e.message || "Connect failed"); })
          .then(function () { b.disabled = false; b.textContent = "Connect"; });
      });
    });
    connectBox.querySelectorAll("[data-action='refresh']").forEach(function (b) {
      b.addEventListener("click", function () {
        b.disabled = true;
        loadStatus().then(function () { renderConnect(); renderBody(); }).then(function () { b.disabled = false; });
      });
    });
    connectBox.querySelectorAll("[data-action='disconnect']").forEach(function (b) {
      b.addEventListener("click", function () {
        var acct = b.getAttribute("data-acct");
        if (!acct) return;
        b.disabled = true;
        fetch("/api/disconnect?connected_account_id=" + encodeURIComponent(acct))
          .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Disconnect failed"); return d; }); })
          .then(function () { return loadStatus(); })
          .then(function () { renderConnect(); renderBody(); showToast("Disconnected"); })
          .catch(function (e) { showToast(e.message || "Disconnect failed"); })
          .then(function () { b.disabled = false; });
      });
    });
  }

  function loadStatus() {
    return fetch("/api/connect-status?toolkit=" + encodeURIComponent(SLUG) + "&user_id=" + encodeURIComponent(uid()))
      .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Status failed"); return d; }); })
      .then(function (d) { status = d; })
      .catch(function (e) { status = { connected: false, status: "ERROR", error: e.message }; });
  }

  function statCard(label, value, sub) {
    return '<div class="tk-stat"><div class="tk-stat-value">' + esc(value) + '</div><div class="tk-stat-label">' + esc(label) + '</div>' + (sub ? '<div class="tk-stat-sub">' + esc(sub) + '</div>' : '') + '</div>';
  }

  function table(headers, rows) {
    var head = headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join("");
    var bodyRows = rows.length
      ? rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join("") + '</tr>'; }).join("")
      : '<tr><td colspan="' + headers.length + '" class="tk-empty">None yet</td></tr>';
    return '<div class="tk-table-wrap"><table class="tk-table"><thead><tr>' + head + '</tr></thead><tbody>' + bodyRows + '</tbody></table></div>';
  }

  function renderBody() {
    if (!bodyBox) return;
    if (KIND === "gh" || KIND === "github") { renderGithub(); return; }
    var s = status || {};
    if (!s.connected) {
      bodyBox.innerHTML = '<div class="tk-locked"><p>Connect <strong>' + esc(body.getAttribute("data-name") || "") + '</strong> above to load real data for the last 28 days.</p></div>';
      return;
    }
    if (KIND === "gsc") loadGsc();
    else if (KIND === "ga") loadGa();
  }

  /* ---------- Google Search Console ---------- */
  function loadGsc() {
    bodyBox.innerHTML = '<p class="panel-sub">Loading verified sites…</p>';
    fetch("/api/sc-sites?user_id=" + encodeURIComponent(uid()))
      .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Could not load sites"); return d; }); })
      .then(function (d) {
        var sites = d.sites || [];
        if (!sites.length) { bodyBox.innerHTML = '<div class="tk-locked"><p>No verified sites found in your Search Console account.</p></div>'; return; }
        bodyBox.innerHTML =
          '<div class="tk-picker"><select id="tkPick" aria-label="Verified site">' +
          sites.map(function (s) { return '<option value="' + esc(s.siteUrl) + '">' + esc(s.siteUrl) + (s.permissionLevel ? ' (' + esc(s.permissionLevel) + ')' : '') + '</option>'; }).join("") +
          '</select><button type="button" class="btn" id="tkLoad">Load 28-day data</button></div>' +
          '<div id="tkResult"></div>';
        document.getElementById("tkLoad").addEventListener("click", function () {
          var out = document.getElementById("tkResult");
          out.innerHTML = '<p class="panel-sub">Loading…</p>';
          fetch("/api/sc-analytics?user_id=" + encodeURIComponent(uid()) + "&site=" + encodeURIComponent(document.getElementById("tkPick").value))
            .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Could not load analytics"); return d; }); })
            .then(function (r) {
              var t = r.totals || {};
              var qRows = (r.topQueries || []).map(function (q) { return [q.query, q.clicks, q.impressions, Number(q.position).toFixed(1)]; });
              var pRows = (r.topPages || []).map(function (p) { return [p.page, p.clicks, p.impressions, Number(p.position).toFixed(1)]; });
              out.innerHTML =
                '<div class="tk-stats">' +
                  statCard("Clicks", t.clicks || 0) +
                  statCard("Impressions", t.impressions || 0) +
                  statCard("Avg position", Number(t.position || 0).toFixed(1)) +
                  statCard("Pages with impressions", r.pagesWithImpressions || 0) +
                '</div>' +
                '<p class="tk-range">Real Search Console data, ' + esc(r.range.start) + ' to ' + esc(r.range.end) + '.</p>' +
                '<h4>Top queries</h4>' + table(["Query", "Clicks", "Impressions", "Position"], qRows) +
                '<h4>Top pages</h4>' + table(["Page", "Clicks", "Impressions", "Position"], pRows);
            })
            .catch(function (e) { out.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
        });
      })
      .catch(function (e) { bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
  }

  /* ---------- Google Analytics ---------- */
  function loadGa() {
    bodyBox.innerHTML = '<p class="panel-sub">Loading properties…</p>';
    fetch("/api/ga-properties?user_id=" + encodeURIComponent(uid()))
      .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Could not load properties"); return d; }); })
      .then(function (d) {
        var props = d.properties || [];
        if (!props.length) { bodyBox.innerHTML = '<div class="tk-locked"><p>No GA4 properties found in your account.</p></div>'; return; }
        bodyBox.innerHTML =
          '<div class="tk-picker"><select id="tkPick" aria-label="GA4 property">' +
          props.map(function (p) { return '<option value="' + esc(p.name) + '">' + esc(p.displayName) + '</option>'; }).join("") +
          '</select><button type="button" class="btn" id="tkLoad">Load 28-day data</button></div>' +
          '<div id="tkResult"></div>';
        document.getElementById("tkLoad").addEventListener("click", function () {
          var out = document.getElementById("tkResult");
          out.innerHTML = '<p class="panel-sub">Loading…</p>';
          fetch("/api/ga-report?user_id=" + encodeURIComponent(uid()) + "&property=" + encodeURIComponent(document.getElementById("tkPick").value))
            .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Could not load report"); return d; }); })
            .then(function (r) {
              var refRows = (r.topReferrers || []).map(function (x) { return [x.source, x.medium, x.sessions]; });
              var pRows = (r.topPages || []).map(function (x) { return [x.page, x.views]; });
              out.innerHTML =
                '<div class="tk-stats">' +
                  statCard("Active users", r.activeUsers || 0) +
                  statCard("Sessions", r.sessions || 0) +
                  statCard("Views", r.views || 0) +
                '</div>' +
                '<p class="tk-range">Real GA4 data, ' + esc(r.range.start) + ' to ' + esc(r.range.end) + '.</p>' +
                '<h4>Top referring sites</h4>' + table(["Source", "Medium", "Sessions"], refRows) +
                '<h4>Top pages</h4>' + table(["Page", "Views"], pRows);
            })
            .catch(function (e) { out.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
        });
      })
      .catch(function (e) { bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
  }

  /* ---------- GitHub ---------- */
  function renderGithub() {
    var connected = !!(status && status.connected);
    var token = "";
    try { token = localStorage.getItem(GH_TOKEN_KEY) || ""; } catch (e) {}
    bodyBox.innerHTML =
      '<div class="tk-block">' +
        '<h4 class="tk-block-title">' + (connected ? "Connected via Composio" : "Connect via Composio") + '</h4>' +
        (connected
          ? '<p class="panel-sub">Load repositories from your connected GitHub account.</p>' +
            '<button type="button" class="btn" id="ghLoad">Load repositories</button>' +
            '<div id="ghList" class="tk-repo-list"></div><div id="ghInspect"></div>'
          : '<p class="panel-sub">Use the Connect button above to link GitHub with Composio. Or paste a read-only token below.</p>') +
      '</div>' +
      '<div class="tk-block">' +
        '<h4 class="tk-block-title">Personal access token</h4>' +
        '<p class="panel-sub">The token stays in this browser only. Use a read-only token from github.com/settings/tokens.</p>' +
        '<div class="tk-picker">' +
          '<input id="ghToken" type="password" placeholder="ghp_... or fine-grained token" value="' + esc(token) + '" aria-label="GitHub token" />' +
          '<button type="button" class="btn" id="ghSave">Save token</button>' +
          '<button type="button" class="btn-secondary" id="ghRemove">Remove</button>' +
        '</div>' +
        '<div class="tk-hint" id="ghStatus"></div>' +
        '<div id="ghAccount"></div>' +
        '<div class="tk-picker" style="margin-top:12px;"><input id="ghSearch" type="text" placeholder="Search repositories" aria-label="Search repositories" /></div>' +
        '<div id="ghRepoList" class="tk-repo-list"></div>' +
        '<div id="ghInspect"></div>' +
      '</div>';

    if (connected) {
      document.getElementById("ghLoad").addEventListener("click", function () {
        var list = document.getElementById("ghList");
        list.innerHTML = '<p class="panel-sub">Loading…</p>';
        fetch("/api/gh-repos?user_id=" + encodeURIComponent(uid()))
          .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Failed"); return d; }); })
          .then(function (d) {
            var repos = d.repos || [];
            if (!repos.length) { list.innerHTML = '<p class="panel-sub">No repositories found.</p>'; return; }
            list.innerHTML = repos.map(function (r) {
              return '<div class="tk-repo-item" data-full="' + esc(r.full_name) + '"><span class="name">' + esc(r.full_name) + '</span><span class="vis">' + (r.private ? "private" : "public") + '</span></div>';
            }).join("");
            list.querySelectorAll(".tk-repo-item").forEach(function (el) {
              el.addEventListener("click", function () { inspectComposio(el.getAttribute("data-full")); });
            });
          })
          .catch(function (e) { list.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
      });
    }

    var ghStatus = document.getElementById("ghStatus");
    var ghAccount = document.getElementById("ghAccount");
    var ghRepoList = document.getElementById("ghRepoList");
    var ghInspect = document.getElementById("ghInspect");
    var ghSearch = document.getElementById("ghSearch");
    var allRepos = [];

    document.getElementById("ghSave").addEventListener("click", function () {
      var t = document.getElementById("ghToken").value.trim();
      if (!t) { ghStatus.textContent = "Enter a token first."; return; }
      try { localStorage.setItem(GH_TOKEN_KEY, t); } catch (e) {}
      ghStatus.textContent = "Token saved on this device.";
      loadAccount(t);
    });
    document.getElementById("ghRemove").addEventListener("click", function () {
      try { localStorage.removeItem(GH_TOKEN_KEY); } catch (e) {}
      document.getElementById("ghToken").value = "";
      ghStatus.textContent = "Token removed.";
      ghAccount.innerHTML = ""; ghRepoList.innerHTML = ""; ghInspect.innerHTML = "";
    });
    ghSearch.addEventListener("input", function () {
      var q = ghSearch.value.toLowerCase();
      renderRepos(allRepos.filter(function (r) { return r.full_name.toLowerCase().indexOf(q) !== -1; }), ghRepoList, function (t) { inspectManual(t, ghInspect); });
    });

    function loadAccount(t) {
      ghFetch("/user", t)
        .then(function (r) {
          if (r.status === 401) throw new Error("The token was rejected. Check that the token is valid and read-only.");
          if (!r.ok) throw new Error("Could not load your GitHub account.");
          return r.json();
        })
        .then(function (user) {
          ghAccount.innerHTML = '<p class="tk-account"><strong>' + esc(user.login) + '</strong>' + (user.name ? ' · ' + esc(user.name) : '') + '</p>';
          ghStatus.textContent = "Connected.";
          return ghFetch("/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=updated", t);
        })
        .then(function (res) {
          if (!res.ok) throw new Error("Could not load repositories from GitHub.");
          return res.json();
        })
        .then(function (repos) {
          allRepos = Array.isArray(repos) ? repos : [];
          renderRepos(allRepos, ghRepoList, function (t) { inspectManual(t, ghInspect); });
        })
        .catch(function (e) {
          var msg = (e && e.message) ? e.message : "";
          if (!msg || /failed to fetch|networkerror|load failed/i.test(msg)) msg = "Could not reach GitHub. Check your connection and try again.";
          ghStatus.textContent = msg;
        });
    }

    if (token) loadAccount(token);
  }

  function ghFetch(path, token) {
    return fetch("https://api.github.com" + path, {
      headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" },
    });
  }

  function renderRepos(repos, listEl, onPick) {
    if (!repos.length) { listEl.innerHTML = '<p class="panel-sub">No repositories found.</p>'; return; }
    listEl.innerHTML = repos.map(function (r) {
      return '<div class="tk-repo-item" data-full="' + esc(r.full_name) + '"><span class="name">' + esc(r.full_name) + '</span><span class="vis">' + (r.private ? "private" : "public") + '</span></div>';
    }).join("");
    listEl.querySelectorAll(".tk-repo-item").forEach(function (el) {
      el.addEventListener("click", function () { onPick(el.getAttribute("data-full")); });
    });
  }

  function healthRows(health) {
    return (health || []).map(function (h) {
      return '<div class="tk-health-row"><span>' + esc(h.label) + '</span><span class="badge badge-' + esc(h.status) + '">' + esc(h.status) + '</span></div>';
    }).join("");
  }

  function inspectComposio(fullName) {
    var insp = document.getElementById("ghInspect");
    insp.innerHTML = '<p class="panel-sub">Inspecting ' + esc(fullName) + '…</p>';
    fetch("/api/gh-inspect?user_id=" + encodeURIComponent(uid()) + "&repo=" + encodeURIComponent(fullName))
      .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || "Failed"); return d; }); })
      .then(function (d) {
        var i = d.inspection || {};
        var lc = i.lastCommitDate ? new Date(i.lastCommitDate).toLocaleDateString() : "not available";
        insp.innerHTML =
          '<h5>' + esc(d.repo) + '</h5>' +
          '<p class="tk-meta">Branch ' + esc(i.defaultBranch || "—") + ' · Last commit ' + esc(lc) + (i.lastCommitAuthor ? " by " + esc(i.lastCommitAuthor) : "") + ' · Open issues ' + esc(i.openIssues || 0) + ' · Open PRs ' + esc(i.openPrs || 0) + '</p>' +
          '<p class="tk-meta">Release ' + esc(i.latestRelease || "none") + ' · Languages ' + esc((i.languages || []).join(", ") || "none") + ' · License ' + esc(i.license || "none") + '</p>' +
          '<div class="tk-health">' + healthRows(d.health) + '</div>';
      })
      .catch(function (e) { insp.innerHTML = '<p class="panel-sub">Inspection failed: ' + esc(e.message) + '</p>'; });
  }

  function inspectManual(fullName, insp) {
    var token = "";
    try { token = localStorage.getItem(GH_TOKEN_KEY) || ""; } catch (e) {}
    if (!token) return;
    insp.innerHTML = '<p class="panel-sub">Inspecting ' + esc(fullName) + '…</p>';
    Promise.all([
      ghFetch("/repos/" + fullName, token).then(function (r) { return r.json(); }),
      ghFetch("/repos/" + fullName + "/commits?per_page=1", token).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
      ghFetch("/repos/" + fullName + "/languages", token).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
    ]).then(function (arr) {
      var repo = arr[0], commits = arr[1], langs = arr[2];
      if (repo.message) throw new Error(repo.message);
      var last = Array.isArray(commits) && commits[0] ? commits[0] : null;
      var lastDate = last && last.commit && last.commit.committer ? new Date(last.commit.committer.date).toLocaleDateString() : "not available";
      var health = [
        { label: "License", status: repo.license ? "pass" : "fail" },
        { label: "Description set", status: repo.description ? "pass" : "warn" },
        { label: "Topics set", status: (repo.topics && repo.topics.length) ? "pass" : "warn" },
        { label: "Open issues", status: !repo.open_issues_count ? "pass" : (repo.open_issues_count < 10 ? "warn" : "fail") },
      ];
      insp.innerHTML =
        '<h5>' + esc(repo.full_name) + '</h5>' +
        '<p class="tk-meta">Branch ' + esc(repo.default_branch || "—") + ' · Last commit ' + esc(lastDate) + ' · Open issues ' + esc(repo.open_issues_count || 0) + '</p>' +
        '<p class="tk-meta">Languages ' + esc(Object.keys(langs || {}).join(", ") || "none") + ' · License ' + esc(repo.license ? repo.license.spdx_id : "none") + ' · Stars ' + esc(repo.stargazers_count || 0) + '</p>' +
        '<div class="tk-health">' + healthRows(health) + '</div>';
    }).catch(function (e) { insp.innerHTML = '<p class="panel-sub">Inspection failed: ' + esc(e.message) + '</p>'; });
  }

  loadStatus().then(function () {
    renderConnect();
    renderBody();
  });
})();
