/* Logic for the Vercel, Netlify and WordPress pages.
   Each uses the user's own token, app password or site URL. It stays in this browser only
   and is sent to our own function in a request header, never saved on our server. */
(function () {
  "use strict";

  var body = document.body;
  var KIND = body.getAttribute("data-kind") || "";
  var status = null;

  var BYOK = {
    vercel: {
      storageKey: "pp_vercel_token",
      header: "X-Vercel-Token",
      name: "Vercel API token",
      placeholder: "Vercel API token",
      noun: "token",
      word: "API token",
      hint: "Paste your own free Vercel API token. The token stays in this browser only and is sent to our server only to call Vercel for you.",
      help: "Create a token at vercel.com under Account Settings then Tokens."
    },
    netlify: {
      storageKey: "pp_netlify_token",
      header: "X-Netlify-Token",
      name: "Netlify personal access token",
      placeholder: "Netlify personal access token",
      noun: "token",
      word: "access token",
      hint: "Paste your own free Netlify personal access token. The token stays in this browser only and is sent to our server only to call Netlify for you.",
      help: "Create a token at app.netlify.com under User settings then Applications then Personal access tokens."
    }
  };
  var byok = BYOK[KIND] || null;

  var connectBox = document.getElementById("tkConnect");
  var bodyBox = document.getElementById("tkBody");

  function getKey() {
    if (!byok) return "";
    try { return localStorage.getItem(byok.storageKey) || ""; } catch (e) { return ""; }
  }

  function setPill(state, text) {
    var pill = document.getElementById("byokPill");
    if (!pill) return;
    pill.className = "tk-pill " + (state === "ok" ? "ok" : "na");
    pill.innerHTML = '<span class="tk-pill-dot"></span>' + esc(text);
  }

  function setMsg(text) {
    var m = document.getElementById("byokMsg");
    if (m) m.textContent = text || "";
  }

  function apiFetch(path, headers) {
    return fetch(path, { headers: headers || {} })
      .then(function (res) {
        return res.json().then(function (d) {
          if (!res.ok) throw new Error((d && d.error) || "Request failed.");
          return d;
        }, function () { throw new Error("The server returned an unexpected response. Try again."); });
      })
      .catch(function (e) {
        var msg = e && e.message ? e.message : "";
        if (!msg || /failed to fetch|networkerror|load failed/i.test(msg)) msg = "Could not reach the server. Check your connection and try again.";
        throw new Error(msg);
      });
  }

  function byokFetch(path, key) {
    var headers = {};
    headers[byok.header] = key;
    return apiFetch(path, headers);
  }

  function checkKey(key) {
    if (KIND === "vercel") return byokFetch("/api/vercel-projects", key);
    return byokFetch("/api/netlify-sites", key);
  }

  function renderConnect() {
    if (!connectBox) return;
    var hasKey = !!getKey();
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (hasKey ? "ok" : "na") + '" id="byokPill"><span class="tk-pill-dot"></span>' + (hasKey ? "Connected" : "Not connected") + '</span>' +
        '<div class="tk-status-actions">' +
          (hasKey ? '<button type="button" class="btn-secondary" data-action="check">Check again</button><button type="button" class="btn-secondary" data-action="forget">Remove ' + esc(byok.noun) + '</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tk-picker" style="margin-top:12px;">' +
        '<input id="byokKey" type="password" autocomplete="off" placeholder="' + esc(byok.placeholder) + '" aria-label="' + esc(byok.name) + '" />' +
        '<button type="button" class="btn" data-action="save">' + (hasKey ? "Replace " + byok.noun : "Connect") + '</button>' +
      '</div>' +
      '<p class="tk-hint">' + esc(byok.hint) + ' ' + esc(byok.help) + '</p>' +
      '<p class="tk-hint" id="byokMsg" role="status"></p>';

    connectBox.querySelectorAll("[data-action='save']").forEach(function (b) {
      b.addEventListener("click", function () {
        var input = document.getElementById("byokKey");
        var key = input ? input.value.trim() : "";
        if (!key) { setMsg("Enter your " + byok.noun + " first."); setPill("na", "Not connected"); return; }
        b.disabled = true;
        b.textContent = "Checking…";
        setPill("na", "Connecting…");
        setMsg("");
        checkKey(key)
          .then(function () {
            try { localStorage.setItem(byok.storageKey, key); } catch (e) {}
            status = { connected: true };
            renderConnect();
            renderBody();
            showToast("Connected");
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not connect.");
            b.disabled = false;
            b.textContent = byok && getKey() ? "Replace " + byok.noun : "Connect";
          });
      });
    });
    connectBox.querySelectorAll("[data-action='check']").forEach(function (b) {
      b.addEventListener("click", function () {
        var key = getKey();
        if (!key) { renderConnect(); return; }
        b.disabled = true;
        setPill("na", "Connecting…");
        setMsg("");
        checkKey(key)
          .then(function () {
            setPill("ok", "Connected");
            setMsg("");
            renderBody();
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not connect.");
          })
          .then(function () { b.disabled = false; });
      });
    });
    connectBox.querySelectorAll("[data-action='forget']").forEach(function (b) {
      b.addEventListener("click", function () {
        try { localStorage.removeItem(byok.storageKey); } catch (e) {}
        status = { connected: false };
        renderConnect();
        renderBody();
        showToast("Removed");
      });
    });
  }

  function statCard(label, value) {
    return '<div class="tk-stat"><div class="tk-stat-value">' + esc(value) + '</div><div class="tk-stat-label">' + esc(label) + '</div></div>';
  }

  function renderBody() {
    if (!bodyBox) return;
    if (!getKey()) {
      bodyBox.innerHTML = '<div class="tk-locked"><p>Connect <strong>' + esc(body.getAttribute("data-name") || "") + '</strong> above with your own ' + esc(byok.word) + ' to load real data.</p></div>';
      return;
    }
    if (KIND === "vercel") loadVercel(); else loadNetlify();
  }

  /* ---------- Checked site match ---------- */
  function checkedHost() {
    try {
      var raw = sessionStorage.getItem("pp_last_check");
      if (!raw) return "";
      var ctx = JSON.parse(raw);
      if (!ctx || !ctx.siteUrl) return "";
      return new URL(ctx.siteUrl).hostname.toLowerCase().replace(/^www\./, "");
    } catch (e) { return ""; }
  }

  function bareHost(v) {
    return String(v || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  }

  /* ---------- Vercel ---------- */
  function loadVercel() {
    var key = getKey();
    bodyBox.innerHTML = '<p class="panel-sub">Loading your Vercel projects…</p>';
    byokFetch("/api/vercel-projects", key)
      .then(function (d) {
        var projects = d.projects || [];
        if (!projects.length) { bodyBox.innerHTML = '<div class="tk-locked"><p>No projects found for this Vercel token.</p></div>'; return; }
        var host = checkedHost();
        var match = null;
        if (host) {
          projects.forEach(function (p) {
            if (match) return;
            var domains = p.domains || [];
            for (var i = 0; i < domains.length; i++) {
              if (bareHost(domains[i]) === host) { match = p; return; }
            }
            if (String(p.name || "").toLowerCase() === host.split(".")[0]) match = p;
          });
        }
        bodyBox.innerHTML =
          '<div class="tk-picker"><select id="tkPick" aria-label="Vercel project">' +
          projects.map(function (p) {
            return '<option value="' + esc(p.id) + '"' + (p === match ? ' selected' : '') + '>' + esc(p.name) + (p.framework ? ' (' + esc(p.framework) + ')' : '') + '</option>';
          }).join("") +
          '</select><button type="button" class="btn" id="tkLoad">Load project</button></div>' +
          (host
            ? (match
              ? '<p class="tk-hint">Project <strong>' + esc(match.name) + '</strong> matches the checked site (' + esc(host) + ').</p>'
              : '<p class="tk-hint">No project matches the checked site (' + esc(host) + '). Pick a project below.</p>')
            : '<p class="tk-hint">Run a site check first to match a project to your site. You can still pick a project below.</p>') +
          '<div id="tkResult"></div>';
        function loadProject(id) {
          var out = document.getElementById("tkResult");
          out.innerHTML = '<p class="panel-sub">Loading…</p>';
          byokFetch("/api/vercel-project?id=" + encodeURIComponent(id), key)
            .then(function (r) {
              var p = r.project || {};
              out.innerHTML =
                '<div class="tk-stats">' +
                  statCard("Framework", p.framework || "Not detected") +
                  statCard("Latest deploy state", p.latestDeployState || "No deploys yet") +
                '</div>' +
                '<p class="tk-meta">Domain ' + esc(p.domain || "none") + '</p>' +
                (p.latestDeployUrl ? '<p class="tk-meta">Latest deploy URL ' + esc(p.latestDeployUrl) + '</p>' : '') +
                '<p class="tk-range">Real Vercel project data.</p>';
            })
            .catch(function (e) { out.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
        }
        document.getElementById("tkLoad").addEventListener("click", function () {
          loadProject(document.getElementById("tkPick").value);
        });
        if (match) loadProject(match.id);
      })
      .catch(function (e) { bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
  }

  /* ---------- Netlify ---------- */
  function loadNetlify() {
    var key = getKey();
    bodyBox.innerHTML = '<p class="panel-sub">Loading your Netlify sites…</p>';
    byokFetch("/api/netlify-sites", key)
      .then(function (d) {
        var sites = d.sites || [];
        if (!sites.length) { bodyBox.innerHTML = '<div class="tk-locked"><p>No sites found for this Netlify token.</p></div>'; return; }
        var host = checkedHost();
        var match = null;
        if (host) {
          sites.forEach(function (s) {
            if (match) return;
            if (bareHost(s.customDomain) === host || bareHost(s.url) === host) { match = s; return; }
            if (String(s.name || "").toLowerCase() === host.split(".")[0]) match = s;
          });
        }
        bodyBox.innerHTML =
          '<div class="tk-picker"><select id="tkPick" aria-label="Netlify site">' +
          sites.map(function (s) {
            return '<option value="' + esc(s.id) + '"' + (s === match ? ' selected' : '') + '>' + esc(s.customDomain || s.name) + (s.state ? ' (' + esc(s.state) + ')' : '') + '</option>';
          }).join("") +
          '</select></div>' +
          (host
            ? (match
              ? '<p class="tk-hint">Site <strong>' + esc(match.customDomain || match.name) + '</strong> matches the checked site (' + esc(host) + ').</p>'
              : '<p class="tk-hint">No site matches the checked site (' + esc(host) + '). Pick a site below.</p>')
            : '<p class="tk-hint">Run a site check first to match a site to your site. You can still pick a site below.</p>') +
          '<div id="tkResult"></div>';
        function showSite(id) {
          var out = document.getElementById("tkResult");
          var s = null;
          sites.forEach(function (x) { if (x.id === id) s = x; });
          if (!s) { out.innerHTML = ''; return; }
          var b = s.build || {};
          var pub = s.publishedAt ? new Date(s.publishedAt).toLocaleString() : "not available";
          out.innerHTML =
            '<div class="tk-stats">' +
              statCard("State", s.state || "—") +
              statCard("Last publish", s.publishedAt ? new Date(s.publishedAt).toLocaleDateString() : "—") +
            '</div>' +
            '<p class="tk-meta">Last published deploy ' + esc(pub) + '</p>' +
            '<p class="tk-meta">Build command ' + esc(b.command || "not set") + '</p>' +
            '<p class="tk-meta">Publish directory ' + esc(b.publishDir || "not set") + '</p>' +
            '<p class="tk-meta">Branch ' + esc(b.branch || "not set") + '</p>' +
            '<p class="tk-meta">Repository ' + esc(b.repoUrl || "not linked") + '</p>' +
            '<p class="tk-meta">Site URL ' + esc(s.customDomain || s.url || "—") + '</p>' +
            '<p class="tk-range">Real Netlify site data.</p>';
        }
        var pick = document.getElementById("tkPick");
        pick.addEventListener("change", function () { showSite(pick.value); });
        showSite(match ? match.id : pick.value);
      })
      .catch(function (e) { bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
  }

  if (!byok) return;
  status = { connected: !!getKey() };
  renderConnect();
  renderBody();
})();
