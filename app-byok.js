/* Logic for the Bing Webmaster Tools and Cloudflare pages.
   Both use the user's own API key. The key stays in this browser only
   and is sent to our own function in a request header, never saved on our server. */
(function () {
  "use strict";

  var body = document.body;
  var KIND = body.getAttribute("data-kind") || "";
  var SLUG = body.getAttribute("data-slug") || "";
  var USER_KEY = "pp_composio_user_id";
  var status = null;

  var BYOK = {
    bing: {
      storageKey: "pp_bing_api_key",
      header: "X-Bing-Api-Key",
      name: "Bing Webmaster API key",
      placeholder: "Bing Webmaster API key",
      hint: "Paste your own free Bing Webmaster API key. The key stays in this browser only and is sent to our server only to call Bing for you.",
      help: "Get a free key in Bing Webmaster Tools under Settings then API access."
    },
    cf: {
      storageKey: "pp_cloudflare_token",
      header: "X-CF-Token",
      name: "Cloudflare API token",
      placeholder: "Cloudflare API token",
      hint: "Paste your own Cloudflare API token with Zone:Read permission. The token stays in this browser only and is sent to our server only to call Cloudflare for you.",
      help: "Create a free token at dash.cloudflare.com under My Profile then API Tokens."
    }
  };
  var byok = BYOK[KIND] || null;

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

  function byokFetch(path, key) {
    var headers = {};
    headers[byok.header] = key;
    return fetch(path, { headers: headers })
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

  function checkKey(key) {
    if (KIND === "bing") return byokFetch("/api/bing-sites", key);
    return byokFetch("/api/cf-zones", key);
  }

  function renderConnect() {
    if (!connectBox) return;
    var hasKey = !!getKey();
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (hasKey ? "ok" : "na") + '" id="byokPill"><span class="tk-pill-dot"></span>' + (hasKey ? "Connected" : "Not connected") + '</span>' +
        '<div class="tk-status-actions">' +
          (hasKey ? '<button type="button" class="btn-secondary" data-action="check">Check again</button><button type="button" class="btn-secondary" data-action="forget">Remove key</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tk-picker" style="margin-top:12px;">' +
        '<input id="byokKey" type="password" autocomplete="off" placeholder="' + esc(byok.placeholder) + '" aria-label="' + esc(byok.name) + '" />' +
        '<button type="button" class="btn" data-action="save">' + (hasKey ? "Replace key" : "Connect") + '</button>' +
      '</div>' +
      '<p class="tk-hint">' + esc(byok.hint) + ' ' + esc(byok.help) + '</p>' +
      '<p class="tk-hint" id="byokMsg" role="status"></p>';

    connectBox.querySelectorAll("[data-action='save']").forEach(function (b) {
      b.addEventListener("click", function () {
        var input = document.getElementById("byokKey");
        var key = input ? input.value.trim() : "";
        if (!key) { setMsg("Enter your key first."); setPill("na", "Not connected"); return; }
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
            b.textContent = byok && getKey() ? "Replace key" : "Connect";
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
        showToast("Key removed");
      });
    });
  }

  function statCard(label, value) {
    return '<div class="tk-stat"><div class="tk-stat-value">' + esc(value) + '</div><div class="tk-stat-label">' + esc(label) + '</div></div>';
  }

  function renderBody() {
    if (!bodyBox) return;
    if (!getKey()) {
      bodyBox.innerHTML = '<div class="tk-locked"><p>Connect <strong>' + esc(body.getAttribute("data-name") || "") + '</strong> above with your own API key to load real data.</p></div>';
      return;
    }
    if (KIND === "bing") loadBing(); else loadCf();
  }

  /* ---------- Bing Webmaster Tools ---------- */
  function loadBing() {
    var key = getKey();
    bodyBox.innerHTML = '<p class="panel-sub">Loading your Bing Webmaster sites…</p>';
    byokFetch("/api/bing-sites", key)
      .then(function (d) {
        var sites = d.sites || [];
        if (!sites.length) { bodyBox.innerHTML = '<div class="tk-locked"><p>No sites found in your Bing Webmaster Tools account.</p></div>'; return; }
        bodyBox.innerHTML =
          '<div class="tk-picker"><select id="tkPick" aria-label="Bing Webmaster site">' +
          sites.map(function (s) { return '<option value="' + esc(s.url) + '">' + esc(s.url) + (s.verified ? '' : ' (not verified)') + '</option>'; }).join("") +
          '</select><button type="button" class="btn" id="tkLoad">Load index data</button></div>' +
          '<div id="tkResult"></div>';
        document.getElementById("tkLoad").addEventListener("click", function () {
          var out = document.getElementById("tkResult");
          out.innerHTML = '<p class="panel-sub">Loading…</p>';
          byokFetch("/api/bing-index?site=" + encodeURIComponent(document.getElementById("tkPick").value), key)
            .then(function (r) {
              if (!r.hasData) { out.innerHTML = '<div class="tk-locked"><p>Bing has no crawl or index data for this site yet.</p></div>'; return; }
              out.innerHTML =
                '<div class="tk-stats">' +
                  statCard("Pages in Bing index", r.inIndex === null ? "—" : r.inIndex) +
                  statCard("Pages crawled", r.crawledPages === null ? "—" : r.crawledPages) +
                  statCard("Crawl errors", r.crawlErrors === null ? "—" : r.crawlErrors) +
                '</div>' +
                '<p class="tk-range">Real Bing Webmaster data' + (r.date ? ', latest row ' + esc(r.date) : '') + '.</p>';
            })
            .catch(function (e) { out.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
        });
      })
      .catch(function (e) { bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
  }

  /* ---------- Cloudflare ---------- */
  function loadCf() {
    var key = getKey();
    bodyBox.innerHTML = '<p class="panel-sub">Loading your Cloudflare zones…</p>';
    byokFetch("/api/cf-zones", key)
      .then(function (d) {
        var zones = d.zones || [];
        if (!zones.length) { bodyBox.innerHTML = '<div class="tk-locked"><p>No zones found for this Cloudflare token.</p></div>'; return; }
        bodyBox.innerHTML =
          '<div class="tk-picker"><select id="tkPick" aria-label="Cloudflare zone">' +
          zones.map(function (z) { return '<option value="' + esc(z.id) + '">' + esc(z.name) + (z.status ? ' (' + esc(z.status) + ')' : '') + '</option>'; }).join("") +
          '</select><button type="button" class="btn" id="tkLoad">Load zone info</button></div>' +
          '<div id="tkResult"></div>';
        document.getElementById("tkLoad").addEventListener("click", function () {
          var out = document.getElementById("tkResult");
          out.innerHTML = '<p class="panel-sub">Loading…</p>';
          byokFetch("/api/cf-zone?zone_id=" + encodeURIComponent(document.getElementById("tkPick").value), key)
            .then(function (r) {
              var z = r.zone || {};
              var created = z.createdOn ? new Date(z.createdOn).toLocaleDateString() : "not available";
              out.innerHTML =
                '<h5>' + esc(z.name || "") + '</h5>' +
                '<p class="tk-meta">Status ' + esc(z.status || "—") + ' · Plan ' + esc(z.plan || "—") + ' · Paused ' + (z.paused ? "yes" : "no") + '</p>' +
                '<p class="tk-meta">Name servers ' + esc((z.nameServers || []).join(", ") || "none") + '</p>' +
                '<p class="tk-meta">Account ' + esc(z.accountName || "—") + ' · Created ' + esc(created) + '</p>' +
                '<p class="tk-range">Real Cloudflare zone data.</p>';
            })
            .catch(function (e) { out.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
        });
      })
      .catch(function (e) { bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>'; });
  }

  if (!byok) return;
  status = { connected: !!getKey() };
  renderConnect();
  renderBody();
})();
