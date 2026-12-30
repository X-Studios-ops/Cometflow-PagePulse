/* ============================================================
   AI visibility section
   Uses the visitor's own API keys. Keys stay in this browser's
   localStorage only. Keys are never sent to our server, never
   logged, and never added to the report text or JSON.
   This section is not part of the score.
   ============================================================ */
(function () {
  "use strict";

  var KEY_PREFIX = "pp_aivis_key_";

  var PROVIDERS = [
    {
      id: "openai",
      label: "ChatGPT (OpenAI)",
      ask: function (key, prompt) {
        return fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + key,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            max_tokens: 220,
            messages: [{ role: "user", content: prompt }],
          }),
        }).then(readJson).then(function (data) {
          return (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "";
        });
      },
    },
    {
      id: "anthropic",
      label: "Claude (Anthropic)",
      ask: function (key, prompt) {
        return fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
          },
          body: JSON.stringify({
            model: "claude-3-5-haiku-latest",
            max_tokens: 220,
            messages: [{ role: "user", content: prompt }],
          }),
        }).then(readJson).then(function (data) {
          return (data && data.content && data.content[0] && data.content[0].text) || "";
        });
      },
    },
    {
      id: "gemini",
      label: "Gemini (Google)",
      ask: function (key, prompt) {
        return fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" + encodeURIComponent(key), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 220 },
          }),
        }).then(readJson).then(function (data) {
          return (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts.map(function (p) { return p.text || ""; }).join("")) || "";
        });
      },
    },
    {
      id: "moonshot",
      label: "Kimi (Moonshot)",
      ask: function (key, prompt) {
        return fetch("https://api.moonshot.cn/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + key,
          },
          body: JSON.stringify({
            model: "moonshot-v1-8k",
            max_tokens: 220,
            messages: [{ role: "user", content: prompt }],
          }),
        }).then(readJson).then(function (data) {
          return (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "";
        });
      },
    },
    {
      id: "meta",
      label: "Meta (Llama API)",
      ask: function (key, prompt) {
        return fetch("https://api.llama.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + key,
          },
          body: JSON.stringify({
            model: "Llama-4-Maverick-17B-128E-Instruct-FP8",
            max_tokens: 220,
            messages: [{ role: "user", content: prompt }],
          }),
        }).then(readJson).then(function (data) {
          if (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) {
            return data.choices[0].message.content;
          }
          if (data && data.completion_message && data.completion_message.content && data.completion_message.content.text) {
            return data.completion_message.content.text;
          }
          return "";
        });
      },
    },
  ];

  function readJson(res) {
    return res.text().then(function (text) {
      var data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
      if (!res.ok) {
        var msg = "";
        if (data && data.error) {
          msg = typeof data.error === "string" ? data.error : (data.error.message || "");
        }
        var err = new Error(msg ? String(msg).slice(0, 160) : "");
        err.httpStatus = res.status;
        throw err;
      }
      return data || {};
    });
  }

  function storageGet(name) {
    try { return localStorage.getItem(name) || ""; } catch (e) { return ""; }
  }
  function storageSet(name, value) {
    try { localStorage.setItem(name, value); return true; } catch (e) { return false; }
  }
  function storageRemove(name) {
    try { localStorage.removeItem(name); } catch (e) {}
  }

  function getKey(id) { return storageGet(KEY_PREFIX + id); }

  function escHtml(s) {
    if (s == null) return "";
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function initialResult(provider) {
    if (getKey(provider.id)) {
      return { id: provider.id, label: provider.label, status: "not_checked", statusLabel: "Not checked", answer: "", reason: "run a site check to ask this model." };
    }
    return { id: provider.id, label: provider.label, status: "not_checked", statusLabel: "Not checked", answer: "", reason: "no key added." };
  }

  var state = {};
  PROVIDERS.forEach(function (p) { state[p.id] = initialResult(p); });

  var root = document.getElementById("aiVisibility");
  var resultsEl = null;
  var panelEl = null;
  var toggleBtn = null;

  var STYLE_ID = "aiVisStyles";
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = [
      ".ai-vis-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px;}",
      ".ai-vis-privacy{margin:0;max-width:640px;}",
      ".ai-vis-keys{border-top:1px solid var(--border);margin-top:4px;padding-top:14px;display:flex;flex-direction:column;gap:14px;}",
      ".ai-vis-key-row{display:flex;flex-direction:column;gap:6px;}",
      ".ai-vis-key-label{font-weight:600;font-size:13.5px;color:var(--text);}",
      ".ai-vis-key-controls{display:flex;gap:8px;flex-wrap:wrap;}",
      ".ai-vis-key-input{flex:1 1 220px;min-width:0;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:var(--bg-soft);color:var(--text);font-family:var(--font-mono);font-size:12.5px;}",
      ".ai-vis-key-state{margin:0;font-size:12px;}",
      ".ai-vis-results{display:flex;flex-direction:column;margin-top:14px;border-top:1px solid var(--border);}",
      ".ai-vis-row{padding:14px 0;border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:6px;}",
      ".ai-vis-row:last-child{border-bottom:none;padding-bottom:0;}",
      ".ai-vis-row-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}",
      ".ai-vis-name{font-weight:600;font-size:14px;color:var(--text);}",
      ".ai-vis-status{font-size:12px;font-weight:600;padding:3px 10px;border-radius:999px;border:1px solid var(--border);background:var(--bg-soft);color:var(--muted);white-space:nowrap;}",
      ".ai-vis-status--knows{color:#1f9d55;border-color:rgba(31,157,85,0.4);background:rgba(31,157,85,0.10);}",
      ".ai-vis-status--unknown{color:#c98a00;border-color:rgba(201,138,0,0.45);background:rgba(201,138,0,0.10);}",
      ".ai-vis-status--na,.ai-vis-status--checking{color:var(--muted);}",
      ".ai-vis-answer{margin:0;font-size:13.5px;line-height:1.5;color:var(--text);overflow-wrap:anywhere;}",
      ".ai-vis-reason{margin:0;font-size:13px;line-height:1.5;color:var(--muted);overflow-wrap:anywhere;}",
      ".ai-vis-note{margin-top:12px;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function buildUi() {
    if (!root) return;
    injectStyle();
    var keyRows = PROVIDERS.map(function (p) {
      return '<div class="ai-vis-key-row">' +
        '<label class="ai-vis-key-label" for="aiVisKey_' + p.id + '">' + escHtml(p.label) + '</label>' +
        '<div class="ai-vis-key-controls">' +
          '<input id="aiVisKey_' + p.id + '" type="password" class="ai-vis-key-input" data-provider="' + p.id + '" placeholder="Paste key" autocomplete="off" autocapitalize="off" spellcheck="false" />' +
          '<button type="button" class="btn-secondary btn-sm ai-vis-key-save" data-provider="' + p.id + '">Save</button>' +
          '<button type="button" class="btn-secondary btn-sm ai-vis-key-clear" data-provider="' + p.id + '">Clear</button>' +
        '</div>' +
        '<span class="ai-vis-key-state panel-sub" id="aiVisKeyState_' + p.id + '"></span>' +
      '</div>';
    }).join("");

    root.innerHTML =
      '<div class="ai-vis-bar">' +
        '<p class="panel-sub ai-vis-privacy">Keys stay on this device. Your keys are saved only in this browser and are never sent to our server.</p>' +
        '<button type="button" class="btn-secondary btn-sm" id="aiVisKeysToggle" aria-expanded="false" aria-controls="aiVisKeysPanel">AI keys</button>' +
      '</div>' +
      '<div id="aiVisKeysPanel" class="ai-vis-keys hidden">' + keyRows + '</div>' +
      '<div id="aiVisResults" class="ai-vis-results" aria-live="polite"></div>' +
      '<p class="panel-sub ai-vis-note">Each model is asked directly from your browser with your own key. This section is not part of the score.</p>';

    resultsEl = document.getElementById("aiVisResults");
    panelEl = document.getElementById("aiVisKeysPanel");
    toggleBtn = document.getElementById("aiVisKeysToggle");

    if (toggleBtn && panelEl) {
      toggleBtn.addEventListener("click", function () {
        var open = panelEl.classList.toggle("hidden") === false;
        toggleBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    root.querySelectorAll(".ai-vis-key-save").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-provider");
        var input = document.getElementById("aiVisKey_" + id);
        if (!input) return;
        var value = (input.value || "").trim();
        if (value) {
          storageSet(KEY_PREFIX + id, value);
          input.value = "";
          state[id] = { id: id, label: providerLabel(id), status: "not_checked", statusLabel: "Not checked", answer: "", reason: "run a site check to ask this model." };
        } else {
          storageRemove(KEY_PREFIX + id);
          state[id] = { id: id, label: providerLabel(id), status: "not_checked", statusLabel: "Not checked", answer: "", reason: "no key added." };
        }
        updateKeyStateText(id);
        renderResults();
        updateLastResultVisibility();
      });
    });

    root.querySelectorAll(".ai-vis-key-clear").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-provider");
        var input = document.getElementById("aiVisKey_" + id);
        if (input) input.value = "";
        storageRemove(KEY_PREFIX + id);
        state[id] = { id: id, label: providerLabel(id), status: "not_checked", statusLabel: "Not checked", answer: "", reason: "no key added." };
        updateKeyStateText(id);
        renderResults();
        updateLastResultVisibility();
      });
    });

    PROVIDERS.forEach(function (p) { updateKeyStateText(p.id); });
    renderResults();
  }

  function providerLabel(id) {
    for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i].label;
    return id;
  }

  function updateKeyStateText(id) {
    var el = document.getElementById("aiVisKeyState_" + id);
    if (!el) return;
    el.textContent = getKey(id) ? "Key saved on this device." : "No key saved.";
  }

  function renderResults() {
    if (!resultsEl) return;
    var html = PROVIDERS.map(function (p) {
      var r = state[p.id] || initialResult(p);
      var cls = r.status === "knows" ? "knows" : r.status === "unknown" ? "unknown" : r.status === "checking" ? "checking" : "na";
      var body = "";
      if (r.status === "checking") {
        body = '<p class="ai-vis-reason">Asking ' + escHtml(p.label) + '…</p>';
      } else if (r.status === "knows" || r.status === "unknown") {
        if (r.answer) body += '<p class="ai-vis-answer">' + escHtml(r.answer) + '</p>';
        if (r.reason) body = '<p class="ai-vis-reason">' + escHtml(r.reason) + '</p>' + body;
      } else {
        body = '<p class="ai-vis-reason">Not checked: ' + escHtml(r.reason || "no key added.") + '</p>';
      }
      return '<div class="ai-vis-row" data-provider="' + p.id + '">' +
        '<div class="ai-vis-row-head">' +
          '<span class="ai-vis-name">' + escHtml(p.label) + '</span>' +
          '<span class="ai-vis-status ai-vis-status--' + cls + '">' + escHtml(r.statusLabel) + '</span>' +
        '</div>' +
        body +
      '</div>';
    }).join("");
    resultsEl.innerHTML = html;
  }

  function publicState() {
    return PROVIDERS.map(function (p) {
      var r = state[p.id] || initialResult(p);
      return {
        id: p.id,
        label: p.label,
        status: r.status === "knows" ? "knows" : r.status === "unknown" ? "unknown" : r.status === "checking" ? "checking" : "not_checked",
        statusLabel: r.statusLabel,
        answer: r.answer || "",
        reason: r.reason || "",
      };
    });
  }

  function updateLastResultVisibility() {
    if (typeof lastResult === "undefined" || !lastResult) return;
    lastResult.aiVisibility = {
      notPartOfScore: true,
      providers: publicState(),
    };
  }

  function buildPrompt(site) {
    var clip = function (s) { return String(s || "").replace(/\s+/g, " ").trim().slice(0, 300); };
    return [
      "You are helping check whether an AI model knows a website.",
      "Website name: " + clip(site.name),
      "URL: " + clip(site.url),
      "Page title: " + clip(site.title),
      "Meta description: " + clip(site.description),
      "",
      "Answer in this exact format:",
      "Line 1: KNOWS if you know this website or brand, or UNKNOWN if you do not know it (or are not sure).",
      "Line 2: A short, factual answer (1 to 2 sentences) about what you know about this website or brand. If you do not know it, say so briefly.",
      "Do not guess. Do not use web search.",
    ].join("\n");
  }

  function parseReply(raw) {
    var text = String(raw || "").trim();
    if (!text) {
      return { status: "not_checked", statusLabel: "Not checked", answer: "", reason: "the model returned an empty reply." };
    }
    var first = text.split(/\r?\n/)[0].trim();
    var rest = text.split(/\r?\n/).slice(1).join("\n").trim();
    var status = null;
    if (/^knows\b/i.test(first)) status = "knows";
    else if (/^unknown\b/i.test(first)) status = "unknown";
    var answer = rest;
    if (status) {
      var strippedFirst = first.replace(/^(knows|unknown)\b[\s:.\-–—]*/i, "").trim();
      if (strippedFirst) answer = (strippedFirst + (rest ? " " + rest : "")).trim();
    } else {
      if (/^(unknown|no)\b/i.test(first) || /\b(do not|don't|does not|doesn't) know\b|\bnot familiar\b|\bno (information|knowledge|record)\b|\bunfamiliar\b/i.test(text)) {
        status = "unknown";
      } else if (/^knows\b/i.test(first) || /\b(i know|i am familiar|is a well-known|is known for)\b/i.test(text)) {
        status = "knows";
      }
      answer = text;
    }
    if (!status) {
      return { status: "not_checked", statusLabel: "Not checked", answer: answer.slice(0, 400), reason: "the reply did not clearly say if the model knows this site." };
    }
    if (!answer) answer = status === "knows" ? first : "";
    return {
      status: status,
      statusLabel: status === "knows" ? "Knows it" : "Does not know it",
      answer: answer.replace(/\s+/g, " ").trim().slice(0, 400),
      reason: "",
    };
  }

  function errorReason(err) {
    var status = err && err.httpStatus;
    var detail = err && err.message ? String(err.message).replace(/\s+/g, " ").trim().slice(0, 140) : "";
    if (status === 429) return "quota or rate limit reached (HTTP 429)." + (detail ? " " + detail : "");
    if (status === 401 || status === 403) return "the key was rejected (HTTP " + status + ")." + (detail ? " " + detail : "");
    if (status) return "the request failed (HTTP " + status + ")." + (detail ? " " + detail : "");
    return "the browser blocked the call (CORS) or the network failed.";
  }

  var runToken = 0;

  function runProviders(site) {
    var token = ++runToken;
    var prompt = buildPrompt(site);
    PROVIDERS.forEach(function (p) {
      var key = getKey(p.id);
      if (!key) {
        state[p.id] = { id: p.id, label: p.label, status: "not_checked", statusLabel: "Not checked", answer: "", reason: "no key added." };
        return;
      }
      state[p.id] = { id: p.id, label: p.label, status: "checking", statusLabel: "Checking…", answer: "", reason: "" };
    });
    renderResults();
    updateLastResultVisibility();

    PROVIDERS.forEach(function (p) {
      var key = getKey(p.id);
      if (!key) return;
      p.ask(key, prompt)
        .then(function (reply) {
          if (token !== runToken) return;
          var parsed = parseReply(reply);
          state[p.id] = { id: p.id, label: p.label, status: parsed.status, statusLabel: parsed.statusLabel, answer: parsed.answer, reason: parsed.reason };
          renderResults();
          updateLastResultVisibility();
        })
        .catch(function (err) {
          if (token !== runToken) return;
          state[p.id] = { id: p.id, label: p.label, status: "not_checked", statusLabel: "Not checked", answer: "", reason: errorReason(err) };
          renderResults();
          updateLastResultVisibility();
        });
    });
  }

  function siteInfoFromResult(res) {
    var d = (res && res.siteData) || {};
    var seo = d.seo || {};
    var og = d.openGraph || {};
    var brandFromTitle = function (t) {
      var s = String(t || "").trim();
      if (!s) return "";
      return s.split(/\s+[|–—-]\s+/)[0].trim().slice(0, 80);
    };
    var host = "";
    try { host = new URL(res.url).hostname.replace(/^www\./i, ""); } catch (e) { host = ""; }
    return {
      name: og.siteName || brandFromTitle(seo.title) || host,
      url: res.url || "",
      title: seo.title || og.title || "",
      description: seo.description || og.description || "",
    };
  }

  var visToken = 0;
  document.addEventListener("submit", function (event) {
    if (typeof form === "undefined" || event.target !== form) return;
    if (typeof normalizeUrl !== "function" || typeof urlInput === "undefined") return;
    var url = normalizeUrl(urlInput.value);
    if (!url) return;
    var token = ++visToken;
    var prevResult = (typeof lastResult !== "undefined") ? lastResult : null;
    if (!root) return;
    PROVIDERS.forEach(function (p) {
      if (getKey(p.id)) {
        state[p.id] = { id: p.id, label: p.label, status: "checking", statusLabel: "Checking…", answer: "", reason: "" };
      }
    });
    renderResults();

    var started = Date.now();
    var timer = setInterval(function () {
      if (token !== visToken) { clearInterval(timer); return; }
      if (typeof lastResult !== "undefined" && lastResult && lastResult !== prevResult && lastResult.url === url) {
        clearInterval(timer);
        runProviders(siteInfoFromResult(lastResult));
        return;
      }
      if (Date.now() - started > 180000) clearInterval(timer);
    }, 100);
  });

  function aiVisibilityTextLines(av) {
    var lines = ["AI visibility (not part of score):"];
    var list = (av && Array.isArray(av.providers)) ? av.providers : publicState();
    list.forEach(function (p) {
      if (p.status === "knows" || p.status === "unknown") {
        lines.push(p.label + ": " + p.statusLabel + (p.answer ? " — " + p.answer : ""));
      } else {
        lines.push(p.label + ": Not checked — " + (p.reason || "no key added."));
      }
    });
    return lines;
  }

  function patchVisibilityReport() {
    if (typeof buildReportText === "function" && !buildReportText.__aivisPatched) {
      var origText = buildReportText;
      var patchedText = function () {
        var text = origText.apply(this, arguments);
        if (typeof text !== "string" || !text) return text;
        var av = (typeof lastResult !== "undefined" && lastResult && lastResult.aiVisibility) || null;
        var block = aiVisibilityTextLines(av).join("\n");
        var idx = text.lastIndexOf("\nTop fixes:");
        if (idx >= 0) {
          var before = text.slice(0, idx).replace(/\n+$/, "");
          return before + "\n\n" + block + "\n\n" + text.slice(idx + 1);
        }
        return text + "\n\n" + block;
      };
      patchedText.__aivisPatched = true;
      window.buildReportText = patchedText;
    }

    if (typeof buildReportPayload === "function" && !buildReportPayload.__aivisPatched) {
      var origPayload = buildReportPayload;
      var patchedPayload = function () {
        var out = origPayload.apply(this, arguments);
        if (out) {
          var av = (typeof lastResult !== "undefined" && lastResult && lastResult.aiVisibility) || null;
          var list = (av && Array.isArray(av.providers)) ? av.providers : publicState();
          out.aiVisibility = {
            status: "checked_with_user_keys",
            notPartOfScore: true,
            providers: list.map(function (p) {
              return {
                id: p.id,
                label: p.label,
                status: p.status,
                statusLabel: p.statusLabel,
                answer: p.answer || "",
                reason: p.status === "knows" || p.status === "unknown" ? "" : (p.reason || ""),
              };
            }),
          };
        }
        return out;
      };
      patchedPayload.__aivisPatched = true;
      window.buildReportPayload = patchedPayload;
    }
  }

  function init() {
    buildUi();
    patchVisibilityReport();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
