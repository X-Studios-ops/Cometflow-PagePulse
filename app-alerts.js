/* Logic for the Slack and Discord alert pages.
   Each uses the user's own webhook URL. The URL stays in this browser only
   and is sent to our own function for one real test send, never stored on our server. */
(function () {
  "use strict";

  var body = document.body;
  var KIND = body.getAttribute("data-kind") || "";
  if (KIND !== "slack" && KIND !== "discord") return;

  var ALERTS = {
    slack: {
      storageKey: "pp_slack_webhook",
      endpoint: "/api/slack-test",
      field: "webhookUrl",
      name: "Slack Incoming Webhook URL",
      placeholder: "https://hooks.slack.com/services/...",
      hint: "Paste your own Slack Incoming Webhook URL. It stays in this browser only and is sent to our server only for one real test send.",
      help: "Create a free Incoming Webhook in your Slack workspace under Apps then Incoming Webhooks.",
      notConnected: "Not connected",
      connected: "Connected"
    },
    discord: {
      storageKey: "pp_discord_webhook",
      endpoint: "/api/discord-test",
      field: "webhookUrl",
      name: "Discord Webhook URL",
      placeholder: "https://discord.com/api/webhooks/...",
      hint: "Paste your own Discord Webhook URL. It stays in this browser only and is sent to our server only for one real test send.",
      help: "In your Discord channel, open Edit Channel, Integrations, Webhooks, then New Webhook.",
      notConnected: "Not connected",
      connected: "Connected"
    }
  };

  var cfg = ALERTS[KIND];
  var connectBox = document.getElementById("tkConnect");
  var bodyBox = document.getElementById("tkBody");
  if (!cfg || !connectBox) return;

  function getKey() {
    try { return localStorage.getItem(cfg.storageKey) || ""; } catch (e) { return ""; }
  }

  function setKey(v) {
    try { localStorage.setItem(cfg.storageKey, v); } catch (e) {}
  }

  function removeKey() {
    try { localStorage.removeItem(cfg.storageKey); } catch (e) {}
  }

  function setPill(state, text) {
    var pill = document.getElementById("alertPill");
    if (!pill) return;
    pill.className = "tk-pill " + (state === "ok" ? "ok" : "na");
    pill.innerHTML = '<span class="tk-pill-dot"></span>' + esc(text);
  }

  function setMsg(text, isError) {
    var m = document.getElementById("alertMsg");
    if (!m) return;
    m.textContent = text || "";
    m.style.color = isError ? "var(--red, #e5484d)" : "";
  }

  function testWebhook(url) {
    return fetch(cfg.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ webhookUrl: url })
    }).then(function (res) {
      return res.json().then(function (d) {
        if (!res.ok) throw new Error((d && d.error) || "Request failed.");
        return d;
      }, function () { throw new Error("The server returned an unexpected response. Try again."); });
    }).catch(function (e) {
      var msg = e && e.message ? e.message : "";
      if (!msg || /failed to fetch|networkerror|load failed/i.test(msg)) msg = "Could not reach the server. Check your connection and try again.";
      throw new Error(msg);
    });
  }

  function renderConnect() {
    if (!connectBox) return;
    var hasKey = !!getKey();
    connectBox.innerHTML =
      '<div class="tk-status-wrap">' +
        '<span class="tk-pill ' + (hasKey ? "ok" : "na") + '" id="alertPill"><span class="tk-pill-dot"></span>' + (hasKey ? cfg.connected : cfg.notConnected) + '</span>' +
        '<div class="tk-status-actions">' +
          (hasKey ? '<button type="button" class="btn-secondary" data-action="test-saved">Send test alert</button><button type="button" class="btn-secondary" data-action="forget">Remove webhook</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tk-picker" style="margin-top:12px;">' +
        '<input id="alertUrl" type="password" autocomplete="off" placeholder="' + esc(cfg.placeholder) + '" aria-label="' + esc(cfg.name) + '" />' +
        '<button type="button" class="btn" data-action="send">' + (hasKey ? "Replace webhook" : "Send test alert") + '</button>' +
      '</div>' +
      '<p class="tk-hint">' + esc(cfg.hint) + ' ' + esc(cfg.help) + '</p>' +
      '<p class="tk-meta" id="alertMsg" role="status"></p>';

    function doSend(url) {
      if (!url) { setMsg("Enter your webhook URL first.", true); setPill("na", cfg.notConnected); return; }
      var btn = connectBox.querySelector("[data-action='send']");
      if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
      setPill("na", "Sending…");
      setMsg("");
      testWebhook(url)
        .then(function (d) {
          setKey(url);
          setPill("ok", cfg.connected);
          setMsg(d && d.message ? d.message : "Test alert sent.");
          if (btn) { btn.disabled = false; btn.textContent = "Replace webhook"; }
          renderBody();
          showToast("Connected");
        })
        .catch(function (e) {
          setPill("na", "Error");
          setMsg(e.message || "Could not send the test alert.", true);
          if (btn) { btn.disabled = false; btn.textContent = hasKeyNow() ? "Replace webhook" : "Send test alert"; }
        });
    }

    function hasKeyNow() { return !!getKey(); }

    connectBox.querySelectorAll("[data-action='send']").forEach(function (b) {
      b.addEventListener("click", function () {
        var input = document.getElementById("alertUrl");
        var url = input ? input.value.trim() : "";
        if (!url) {
          var saved = getKey();
          if (saved) url = saved;
        }
        doSend(url);
      });
    });

    connectBox.querySelectorAll("[data-action='test-saved']").forEach(function (b) {
      b.addEventListener("click", function () {
        var url = getKey();
        if (!url) { renderConnect(); return; }
        b.disabled = true;
        setPill("na", "Sending…");
        setMsg("");
        testWebhook(url)
          .then(function (d) {
            setPill("ok", cfg.connected);
            setMsg(d && d.message ? d.message : "Test alert sent.");
            renderBody();
          })
          .catch(function (e) {
            setPill("na", "Error");
            setMsg(e.message || "Could not send the test alert.", true);
          })
          .then(function () { b.disabled = false; });
      });
    });

    connectBox.querySelectorAll("[data-action='forget']").forEach(function (b) {
      b.addEventListener("click", function () {
        removeKey();
        setPill("na", cfg.notConnected);
        setMsg("Webhook removed from this browser.");
        renderConnect();
        renderBody();
        showToast("Removed");
      });
    });
  }

  function renderBody() {
    if (!bodyBox) return;
    var hasKey = !!getKey();
    if (hasKey) {
      bodyBox.innerHTML =
        '<div class="tk-block">' +
          '<h4 class="tk-block-title">Webhook connected</h4>' +
          '<p class="tk-meta">A test alert was sent successfully. Your webhook is saved in this browser only.</p>' +
          '<p class="tk-range">Real alert delivery. Webhook URL never stored on our server.</p>' +
        '</div>';
    } else {
      bodyBox.innerHTML =
        '<div class="tk-locked">' +
          '<p>Enter your webhook URL above and send a test alert to connect.</p>' +
        '</div>';
    }
  }

  if (!cfg) return;
  renderConnect();
  renderBody();
})();
