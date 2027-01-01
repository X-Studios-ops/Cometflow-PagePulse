/* Logic for the WordPress page.
   The site URL and optional username and application password stay in this browser only
   and are sent to our own function in request headers, never saved on our server. */
(function () {
  "use strict";

  var body = document.body;
  var KIND = body.getAttribute("data-kind") || "";

  var connectBox = document.getElementById("tkConnect");
  var bodyBox = document.getElementById("tkBody");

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

  function statCard(label, value) {
    return '<div class="tk-stat"><div class="tk-stat-value">' + esc(value) + '</div><div class="tk-stat-label">' + esc(label) + '</div></div>';
  }

  /* ---------- WordPress ---------- */
  var WP_KEYS = { site: "pp_wp_site", user: "pp_wp_user", pass: "pp_wp_password" };

  function wpGet() {
    var o = { site: "", user: "", pass: "" };
    try {
      o.site = localStorage.getItem(WP_KEYS.site) || "";
      o.user = localStorage.getItem(WP_KEYS.user) || "";
      o.pass = localStorage.getItem(WP_KEYS.pass) || "";
    } catch (e) {}
    return o;
  }

  function wpSave(o) {
    try {
      if (o.site) localStorage.setItem(WP_KEYS.site, o.site); else localStorage.removeItem(WP_KEYS.site);
      if (o.user && o.pass) { localStorage.setItem(WP_KEYS.user, o.user); localStorage.setItem(WP_KEYS.pass, o.pass); }
      else { localStorage.removeItem(WP_KEYS.user); localStorage.removeItem(WP_KEYS.pass); }
    } catch (e) {}
  }

  function wpFetch(o) {
    var headers = {};
    if (o.user && o.pass) { headers["X-WP-User"] = o.user; headers["X-WP-App-Password"] = o.pass; }
    return apiFetch("/api/wp-info?site=" + encodeURIComponent(o.site), headers);
  }

  function renderWpConnect() {
    if (!connectBox) return;
    var cur = wpGet();
    var has = !!cur.site;
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (has ? "ok" : "na") + '" id="byokPill"><span class="tk-pill-dot"></span>' + (has ? "Connected" : "Not connected") + '</span>' +
        '<div class="tk-status-actions">' +
          (has ? '<button type="button" class="btn-secondary" data-action="check">Check again</button><button type="button" class="btn-secondary" data-action="forget">Remove site</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tk-picker" style="margin-top:12px;">' +
        '<input id="wpSite" type="url" autocomplete="off" placeholder="WordPress site URL (https://example.com)" aria-label="WordPress site URL" value="' + esc(cur.site) + '" />' +
      '</div>' +
      '<div class="tk-picker">' +
        '<input id="wpUser" type="text" autocomplete="off" placeholder="WordPress username (optional)" aria-label="WordPress username" value="' + esc(cur.user) + '" />' +
        '<input id="wpPass" type="password" autocomplete="off" placeholder="Application password (optional)" aria-label="WordPress application password" />' +
        '<button type="button" class="btn" data-action="save">' + (has ? "Update" : "Connect") + '</button>' +
      '</div>' +
      '<p class="tk-hint">Enter your own WordPress site URL. Add your WordPress username and an application password to sign in. Without a password, only public REST API data is used. These details stay in this browser only and are sent to our server only to call your site.</p>' +
      '<p class="tk-hint">Create an application password in WordPress under Users then Profile, then Application Passwords.</p>' +
      '<p class="tk-hint" id="byokMsg" role="status"></p>';

    connectBox.querySelectorAll("[data-action='save']").forEach(function (b) {
      b.addEventListener("click", function () {
        var site = (document.getElementById("wpSite").value || "").trim();
        var user = (document.getElementById("wpUser").value || "").trim();
        var pass = (document.getElementById("wpPass").value || "").trim();
        if (!site) { setMsg("Enter your site URL first."); setPill("na", "Not connected"); return; }
        if (pass && !user) { setMsg("Enter your WordPress username too. Application passwords need a username."); setPill("na", "Not connected"); return; }
        if (user && !pass) { setMsg("Enter the application password too, or leave the username empty for public data only."); setPill("na", "Not connected"); return; }
        b.disabled = true;
        b.textContent = "Checking…";
        setPill("na", "Connecting…");
        setMsg("");
        var o = { site: site, user: pass ? user : "", pass: pass ? pass : "" };
        wpFetch(o)
          .then(function () {
            wpSave(o);
            renderWpConnect();
            renderWpBody();
            showToast(o.pass ? "Connected" : "Connected (public data only)");
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not connect.");
            b.disabled = false;
            b.textContent = wpGet().site ? "Update" : "Connect";
          });
      });
    });
    connectBox.querySelectorAll("[data-action='check']").forEach(function (b) {
      b.addEventListener("click", function () {
        var o = wpGet();
        if (!o.site) { renderWpConnect(); return; }
        b.disabled = true;
        setPill("na", "Connecting…");
        setMsg("");
        wpFetch(o)
          .then(function () {
            setPill("ok", "Connected");
            setMsg("");
            renderWpBody();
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
        wpSave({ site: "", user: "", pass: "" });
        renderWpConnect();
        renderWpBody();
        showToast("Removed");
      });
    });
  }

  function renderWpBody() {
    if (!bodyBox) return;
    var o = wpGet();
    if (!o.site) {
      bodyBox.innerHTML = '<div class="tk-locked"><p>Connect <strong>WordPress</strong> above with your own site URL to load real data.</p></div>';
      return;
    }
    bodyBox.innerHTML = '<p class="panel-sub">Loading your WordPress site data…</p>';
    wpFetch(o)
      .then(function (r) {
        var mode = r.authenticated
          ? '<p class="tk-meta">Signed in as ' + esc(r.userName || o.user) + ' with an application password.</p>'
          : '<p class="tk-meta">No password given. Public REST API data only.</p>';
        var note = r.postCount === null
          ? '<p class="tk-hint">' + (r.postCountRestricted ? 'The public REST API does not show the post count. Add an application password to see it.' : 'The post count is not available for this site.') + '</p>'
          : '';
        bodyBox.innerHTML =
          '<h5>' + esc(r.name || "") + '</h5>' +
          '<p class="tk-meta">' + esc(r.site || o.site) + '</p>' +
          '<div class="tk-stats">' +
            statCard("Posts", r.postCount === null ? "—" : r.postCount) +
            statCard("REST API", "Answers") +
          '</div>' +
          mode + note +
          '<p class="tk-range">Real WordPress REST API data.</p>';
      })
      .catch(function (e) {
        bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>';
      });
  }


  if (KIND !== "wp") return;
  renderWpConnect();
  renderWpBody();
})();
