/* Logic for the BrightLocal and Local Falcon local SEO pages. */
(function () {
  "use strict";
  var body = document.body;
  var KIND = body.getAttribute("data-kind") || "";
  if (KIND !== "brightlocal" && KIND !== "localfalcon") return;
  var connectBox = document.getElementById("tkConnect");
  var bodyBox = document.getElementById("tkBody");
  function setPill(state, text) {
    var pill = document.getElementById("byokPill");
    if (!pill) return;
    pill.className = "tk-pill " + (state === "ok" ? "ok" : "na");
    pill.innerHTML = '<span class="tk-pill-dot"></span>' + esc(text);
  }
  function setMsg(text, isError) {
    var m = document.getElementById("byokMsg");
    if (!m) return;
    m.textContent = text || "";
    m.style.color = isError ? "var(--red, #e5484d)" : "";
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
  var BL_KEY = "pp_brightlocal_key";
  function blGet() { try { return localStorage.getItem(BL_KEY) || ""; } catch (e) { return ""; } }
  function blSet(v) { try { localStorage.setItem(BL_KEY, v); } catch (e) {} }
  function blRemove() { try { localStorage.removeItem(BL_KEY); } catch (e) {} }
  function blFetch(key) {
    return apiFetch("/api/brightlocal-locations", { "X-Brightlocal-Api-Key": key });
  }
  function renderBlConnect() {
    if (!connectBox) return;
    var has = !!blGet();
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (has ? "ok" : "na") + '" id="byokPill"><span class="tk-pill-dot"></span>' + (has ? "Connected" : "Not connected") + '</span>' +
        '<div class="tk-status-actions">' +
          (has ? '<button type="button" class="btn-secondary" data-action="check">Check again</button><button type="button" class="btn-secondary" data-action="forget">Remove key</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tk-picker" style="margin-top:12px;">' +
        '<input id="blKey" type="password" autocomplete="off" placeholder="BrightLocal API key" aria-label="BrightLocal API key" />' +
        '<button type="button" class="btn" data-action="save">' + (has ? "Replace key" : "Connect") + '</button>' +
      '</div>' +
      '<p class="tk-hint">Paste your own BrightLocal API key. BrightLocal is a paid tool, so you need your own BrightLocal account and an active plan. The key stays in this browser only and is sent to our server only to call BrightLocal for you.</p>' +
      '<p class="tk-hint">Create an API key in BrightLocal under your account settings, then API.</p>' +
      '<p class="tk-hint" id="byokMsg" role="status"></p>';
    connectBox.querySelectorAll("[data-action='save']").forEach(function (b) {
      b.addEventListener("click", function () {
        var input = document.getElementById("blKey");
        var key = input ? input.value.trim() : "";
        if (!key) { setMsg("Enter your API key first.", true); setPill("na", "Not connected"); return; }
        b.disabled = true;
        b.textContent = "Checking…";
        setPill("na", "Connecting…");
        setMsg("");
        blFetch(key)
          .then(function () {
            blSet(key);
            renderBlConnect();
            renderBlBody();
            showToast("Connected");
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not connect.", true);
            b.disabled = false;
            b.textContent = blGet() ? "Replace key" : "Connect";
          });
      });
    });
    connectBox.querySelectorAll("[data-action='check']").forEach(function (b) {
      b.addEventListener("click", function () {
        var key = blGet();
        if (!key) { renderBlConnect(); return; }
        b.disabled = true;
        setPill("na", "Connecting…");
        setMsg("");
        blFetch(key)
          .then(function () {
            setPill("ok", "Connected");
            setMsg("");
            renderBlBody();
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not connect.", true);
          })
          .then(function () { b.disabled = false; });
      });
    });
    connectBox.querySelectorAll("[data-action='forget']").forEach(function (b) {
      b.addEventListener("click", function () {
        blRemove();
        renderBlConnect();
        renderBlBody();
        showToast("Key removed");
      });
    });
  }
  function renderBlBody() {
    if (!bodyBox) return;
    var key = blGet();
    if (!key) {
      bodyBox.innerHTML = '<div class="tk-locked"><p>Connect <strong>BrightLocal</strong> above with your own API key to load your locations.</p></div>';
      return;
    }
    bodyBox.innerHTML = '<p class="panel-sub">Loading your BrightLocal locations…</p>';
    blFetch(key)
      .then(function (r) {
        var locs = r.locations || [];
        if (!locs.length) {
          bodyBox.innerHTML = '<div class="tk-locked"><p>No locations found in your BrightLocal account.</p></div>';
          return;
        }
        bodyBox.innerHTML =
          '<p class="tk-meta">Total locations: ' + esc(r.total != null ? r.total : locs.length) + '</p>' +
          '<div class="tk-table-wrap"><table class="tk-table"><thead><tr><th>Name</th><th>City</th><th>Country</th></tr></thead><tbody>' +
          locs.map(function (l) {
            return '<tr><td>' + esc(l.name || "—") + '</td><td>' + esc(l.city || "—") + '</td><td>' + esc(l.country || "—") + '</td></tr>';
          }).join("") +
          '</tbody></table></div>' +
          '<p class="tk-range">Real BrightLocal location data.</p>';
      })
      .catch(function (e) {
        bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>';
      });
  }
  var LF_KEY = "pp_localfalcon_key";
  function lfGet() { try { return localStorage.getItem(LF_KEY) || ""; } catch (e) { return ""; } }
  function lfSet(v) { try { localStorage.setItem(LF_KEY, v); } catch (e) {} }
  function lfRemove() { try { localStorage.removeItem(LF_KEY); } catch (e) {} }
  function lfFetch(key) {
    return apiFetch("/api/localfalcon-account", { "X-Localfalcon-Api-Key": key });
  }
  function renderLfConnect() {
    if (!connectBox) return;
    var has = !!lfGet();
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (has ? "ok" : "na") + '" id="byokPill"><span class="tk-pill-dot"></span>' + (has ? "Connected" : "Not connected") + '</span>' +
        '<div class="tk-status-actions">' +
          (has ? '<button type="button" class="btn-secondary" data-action="check">Check again</button><button type="button" class="btn-secondary" data-action="forget">Remove key</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tk-picker" style="margin-top:12px;">' +
        '<input id="lfKey" type="password" autocomplete="off" placeholder="Local Falcon API key" aria-label="Local Falcon API key" />' +
        '<button type="button" class="btn" data-action="save">' + (has ? "Replace key" : "Connect") + '</button>' +
      '</div>' +
      '<p class="tk-hint">Paste your own Local Falcon API key. Local Falcon is a paid tool, so you need your own Local Falcon account and an eligible plan. The key stays in this browser only and is sent to our server only to call Local Falcon for you.</p>' +
      '<p class="tk-hint">Create an API key in Local Falcon under Settings, then API.</p>' +
      '<p class="tk-hint" id="byokMsg" role="status"></p>';
    connectBox.querySelectorAll("[data-action='save']").forEach(function (b) {
      b.addEventListener("click", function () {
        var input = document.getElementById("lfKey");
        var key = input ? input.value.trim() : "";
        if (!key) { setMsg("Enter your API key first.", true); setPill("na", "Not connected"); return; }
        b.disabled = true;
        b.textContent = "Checking…";
        setPill("na", "Connecting…");
        setMsg("");
        lfFetch(key)
          .then(function () {
            lfSet(key);
            renderLfConnect();
            renderLfBody();
            showToast("Connected");
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not connect.", true);
            b.disabled = false;
            b.textContent = lfGet() ? "Replace key" : "Connect";
          });
      });
    });
    connectBox.querySelectorAll("[data-action='check']").forEach(function (b) {
      b.addEventListener("click", function () {
        var key = lfGet();
        if (!key) { renderLfConnect(); return; }
        b.disabled = true;
        setPill("na", "Connecting…");
        setMsg("");
        lfFetch(key)
          .then(function () {
            setPill("ok", "Connected");
            setMsg("");
            renderLfBody();
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not connect.", true);
          })
          .then(function () { b.disabled = false; });
      });
    });
    connectBox.querySelectorAll("[data-action='forget']").forEach(function (b) {
      b.addEventListener("click", function () {
        lfRemove();
        renderLfConnect();
        renderLfBody();
        showToast("Key removed");
      });
    });
  }
  function renderLfBody() {
    if (!bodyBox) return;
    var key = lfGet();
    if (!key) {
      bodyBox.innerHTML = '<div class="tk-locked"><p>Connect <strong>Local Falcon</strong> above with your own API key to load your account info.</p></div>';
      return;
    }
    bodyBox.innerHTML = '<p class="panel-sub">Loading your Local Falcon account…</p>';
    lfFetch(key)
      .then(function (r) {
        var stats = [];
        if (r.name) stats.push(statCard("Name", r.name));
        if (r.email) stats.push(statCard("Email", r.email));
        if (r.plan) stats.push(statCard("Plan", r.plan));
        if (r.credits != null) stats.push(statCard("Credits", r.credits));
        if (!stats.length) stats.push(statCard("Status", "Connected"));
        bodyBox.innerHTML =
          '<div class="tk-stats">' + stats.join("") + '</div>' +
          '<p class="tk-range">Real Local Falcon account data.</p>';
      })
      .catch(function (e) {
        bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message) + '</p>';
      });
  }
  if (KIND === "brightlocal") {
    renderBlConnect();
    renderBlBody();
  } else if (KIND === "localfalcon") {
    renderLfConnect();
    renderLfBody();
  }
})();
