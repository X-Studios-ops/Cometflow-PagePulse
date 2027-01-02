/* Logic for the Telegram, Trello, Asana and ClickUp pages.
   Each uses the user's own credential. It stays in this browser only and is sent to our own
   function in a request header, only to call the provider for that user. Nothing is stored on our server. */
(function () {
  "use strict";

  var body = document.body;
  var KIND = body.getAttribute("data-kind") || "";
  var connectBox = document.getElementById("tkConnect");
  var bodyBox = document.getElementById("tkBody");

  var CONF = {
    telegram: {
      provider: "Telegram",
      endpoint: "/api/telegram-info",
      fields: [
        { key: "pp_telegram_token", id: "cmToken", type: "password", placeholder: "Bot token from BotFather", label: "Telegram bot token", missing: "Enter your Telegram bot token first." }
      ],
      hint: "Paste your own Telegram bot token. The token stays in this browser only and is sent to our server only to call Telegram for you.",
      help: "Open @BotFather in Telegram, send /newbot, then copy the token it gives you."
    },
    trello: {
      provider: "Trello",
      endpoint: "/api/trello-info",
      fields: [
        { key: "pp_trello_key", id: "cmKey", type: "password", placeholder: "Trello API key", label: "Trello API key", missing: "Enter your Trello API key first." },
        { key: "pp_trello_token", id: "cmToken", type: "password", placeholder: "Trello token", label: "Trello token", missing: "Enter your Trello token first." }
      ],
      hint: "Paste your own Trello API key and token. They stay in this browser only and are sent to our server only to call Trello for you.",
      help: "Get your key and token at trello.com/power-ups/admin, then create a token for your account."
    },
    asana: {
      provider: "Asana",
      endpoint: "/api/asana-info",
      fields: [
        { key: "pp_asana_token", id: "cmToken", type: "password", placeholder: "Asana personal access token", label: "Asana personal access token", missing: "Enter your Asana personal access token first." }
      ],
      hint: "Paste your own Asana personal access token. The token stays in this browser only and is sent to our server only to call Asana for you.",
      help: "Create a token at app.asana.com under Developers, then Personal access tokens."
    },
    clickup: {
      provider: "ClickUp",
      endpoint: "/api/clickup-info",
      fields: [
        { key: "pp_clickup_token", id: "cmToken", type: "password", placeholder: "ClickUp personal API token", label: "ClickUp personal API token", missing: "Enter your ClickUp personal API token first." }
      ],
      hint: "Paste your own ClickUp personal API token. The token stays in this browser only and is sent to our server only to call ClickUp for you.",
      help: "Find your token in ClickUp under Settings, then Apps."
    }
  };

  var conf = CONF[KIND] || null;
  if (!conf || !connectBox || !bodyBox) return;

  var pillState = { state: "na", text: "Not connected" };

  function storeGet(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function storeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function storeRemove(k) { try { localStorage.removeItem(k); } catch (e) {} }

  function savedValues() {
    var out = {};
    conf.fields.forEach(function (f) { out[f.key] = storeGet(f.key); });
    return out;
  }

  function hasSaved() {
    var v = savedValues();
    return conf.fields.every(function (f) { return !!v[f.key]; });
  }

  function readInputs() {
    var out = {};
    conf.fields.forEach(function (f) {
      var input = document.getElementById(f.id);
      out[f.key] = input ? input.value.trim() : "";
    });
    return out;
  }

  function missingField(v) {
    for (var i = 0; i < conf.fields.length; i++) {
      if (!v[conf.fields[i].key]) return conf.fields[i];
    }
    return null;
  }

  function headersFor(v) {
    var h = {};
    if (KIND === "telegram") h["X-Telegram-Token"] = v.pp_telegram_token;
    else if (KIND === "trello") { h["X-Trello-Key"] = v.pp_trello_key; h["X-Trello-Token"] = v.pp_trello_token; }
    else if (KIND === "asana") h["X-Asana-Token"] = v.pp_asana_token;
    else if (KIND === "clickup") h["X-Clickup-Token"] = v.pp_clickup_token;
    return h;
  }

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

  function setState(state, text) {
    pillState = { state: state, text: text };
    setPill(state, text);
  }

  function setBusy(on) {
    connectBox.querySelectorAll("[data-action]").forEach(function (b) { b.disabled = on; });
  }

  function apiFetch(path, opts) {
    return fetch(path, opts || {})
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

  function showLocked() {
    bodyBox.innerHTML = '<div class="tk-locked"><p>Connect <strong>' + esc(conf.provider) + '</strong> above with your own credentials to load your real account data.</p></div>';
  }

  function renderConnect() {
    var has = hasSaved();
    var saved = savedValues();
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (pillState.state === "ok" ? "ok" : "na") + '" id="byokPill"><span class="tk-pill-dot"></span>' + esc(pillState.text) + '</span>' +
        '<div class="tk-status-actions">' +
          '<button type="button" class="btn-secondary" data-action="test">Test</button>' +
          (has ? '<button type="button" class="btn-secondary" data-action="clear">Clear</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tk-picker" style="margin-top:12px;">' +
        conf.fields.map(function (f) {
          return '<input id="' + f.id + '" type="' + f.type + '" autocomplete="off" placeholder="' + esc(f.placeholder) + '" aria-label="' + esc(f.label) + '" value="' + esc(saved[f.key]) + '" />';
        }).join("") +
        '<button type="button" class="btn" data-action="save">Save</button>' +
      '</div>' +
      '<p class="tk-hint">' + esc(conf.hint) + ' ' + esc(conf.help) + '</p>' +
      '<p class="tk-hint" id="byokMsg" role="status"></p>';

    connectBox.querySelectorAll("[data-action='save']").forEach(function (b) {
      b.addEventListener("click", function () {
        var vals = readInputs();
        var miss = missingField(vals);
        if (miss) { setMsg(miss.missing, true); return; }
        conf.fields.forEach(function (f) { storeSet(f.key, vals[f.key]); });
        setMsg("");
        setState("na", "Checking…");
        renderConnect();
        renderBody();
        showToast("Saved in this browser");
      });
    });

    connectBox.querySelectorAll("[data-action='test']").forEach(function (b) {
      b.addEventListener("click", function () {
        var vals = readInputs();
        var miss = missingField(vals);
        if (miss) { setMsg(miss.missing, true); return; }
        setBusy(true);
        setState("na", "Checking…");
        setMsg("");
        apiFetch(conf.endpoint, { method: "GET", headers: headersFor(vals) })
          .then(function (d) {
            conf.fields.forEach(function (f) { storeSet(f.key, vals[f.key]); });
            setState("ok", "Connected");
            renderConnect();
            setMsg("");
            renderAccount(d);
            showToast("Connected");
          })
          .catch(function (e) {
            setBusy(false);
            setState("na", "Error");
            setMsg(e.message || "Could not connect.", true);
            bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message || "Could not connect.") + '</p>';
          });
      });
    });

    connectBox.querySelectorAll("[data-action='clear']").forEach(function (b) {
      b.addEventListener("click", function () {
        conf.fields.forEach(function (f) { storeRemove(f.key); });
        if (KIND === "telegram") storeRemove("pp_telegram_chat");
        pillState = { state: "na", text: "Not connected" };
        renderConnect();
        showLocked();
        showToast("Cleared");
      });
    });
  }

  function renderBody() {
    if (!hasSaved()) {
      pillState = { state: "na", text: "Not connected" };
      setPill("na", "Not connected");
      showLocked();
      return;
    }
    var vals = savedValues();
    bodyBox.innerHTML = '<p class="panel-sub">Loading your ' + esc(conf.provider) + ' account…</p>';
    apiFetch(conf.endpoint, { method: "GET", headers: headersFor(vals) })
      .then(function (d) {
        setState("ok", "Connected");
        renderAccount(d);
      })
      .catch(function (e) {
        setState("na", "Error");
        bodyBox.innerHTML = '<p class="panel-sub">Error: ' + esc(e.message || "Could not connect.") + '</p>';
      });
  }

  function renderAccount(d) {
    var name = (d && (d.name || d.fullName || d.username)) || "";
    var stats = [];
    if (KIND === "telegram") {
      if (d.name) stats.push(statCard("Name", d.name));
      if (d.username) stats.push(statCard("Username", "@" + d.username));
      if (d.id != null) stats.push(statCard("Bot ID", d.id));
    } else if (KIND === "trello") {
      if (d.fullName) stats.push(statCard("Name", d.fullName));
      if (d.username) stats.push(statCard("Username", d.username));
    } else if (KIND === "asana") {
      if (d.name) stats.push(statCard("Name", d.name));
      if (d.email) stats.push(statCard("Email", d.email));
      var ws = Array.isArray(d.workspaces) ? d.workspaces.filter(Boolean).join(", ") : "";
      if (ws) stats.push(statCard("Workspace", ws));
    } else if (KIND === "clickup") {
      if (d.name) stats.push(statCard("Name", d.name));
      if (d.email) stats.push(statCard("Email", d.email));
    }
    if (!stats.length) stats.push(statCard("Status", "Connected"));
    var html = "";
    if (name) html += '<p class="tk-account">Connected as <strong>' + esc(name) + '</strong></p>';
    html += '<div class="tk-stats">' + stats.join("") + '</div>' +
      '<p class="tk-range">Real ' + esc(conf.provider) + ' account data.</p>';
    bodyBox.innerHTML = html;
    if (KIND === "telegram") renderTelegramChat();
  }

  function renderTelegramChat() {
    var chat = storeGet("pp_telegram_chat");
    var wrap = document.createElement("div");
    wrap.innerHTML =
      '<div class="tk-picker" style="margin-top:6px;">' +
        '<input id="cmChat" type="text" autocomplete="off" placeholder="Chat ID (optional)" aria-label="Telegram chat ID" value="' + esc(chat) + '" />' +
        '<button type="button" class="btn" id="cmSend">Send test message</button>' +
      '</div>' +
      '<p class="tk-hint">Optional: enter a chat ID to send one test message. Start a chat with your bot first, or use your numeric chat ID.</p>' +
      '<p class="tk-hint" id="cmChatMsg" role="status"></p>';
    bodyBox.appendChild(wrap);

    var btn = document.getElementById("cmSend");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var chatInput = document.getElementById("cmChat");
      var chatId = chatInput ? chatInput.value.trim() : "";
      var msgEl = document.getElementById("cmChatMsg");
      function chatMsg(text, isError) {
        if (!msgEl) return;
        msgEl.textContent = text || "";
        msgEl.style.color = isError ? "var(--red, #e5484d)" : "";
      }
      if (!chatId) { chatMsg("Enter a chat ID first.", true); return; }
      var token = savedValues().pp_telegram_token;
      if (!token) { chatMsg("Save your bot token first.", true); return; }
      btn.disabled = true;
      btn.textContent = "Sending…";
      chatMsg("");
      apiFetch(conf.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Telegram-Token": token, "X-Telegram-Chat": chatId },
        body: JSON.stringify({ text: "Cometflow SiteSage test message: your Telegram bot is connected." })
      })
        .then(function (r) {
          storeSet("pp_telegram_chat", chatId);
          chatMsg((r && r.message) || "Test message sent to Telegram.", false);
          showToast("Test message sent");
          btn.disabled = false;
          btn.textContent = "Send test message";
        })
        .catch(function (e) {
          chatMsg(e.message || "Could not send the test message.", true);
          btn.disabled = false;
          btn.textContent = "Send test message";
        });
    });
  }

  if (hasSaved()) pillState = { state: "na", text: "Checking…" };
  renderConnect();
  renderBody();
})();
