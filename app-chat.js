/* SiteSage AI chat: BYOK key/model storage, chats, drawer and /api/ai-ask calls. */
(function () {
  "use strict";

  const PROVIDERS = [
    { id: "openai", label: "OpenAI" },
    { id: "anthropic", label: "Anthropic" },
    { id: "gemini", label: "Google Gemini" },
    { id: "moonshot", label: "Moonshot (Kimi)" },
    { id: "meta", label: "Meta" },
    { id: "openrouter", label: "OpenRouter" }
  ];
  const PROVIDER_LABEL = {};
  PROVIDERS.forEach(function (p) { PROVIDER_LABEL[p.id] = p.label; });

  const KEY_PREFIX = "pp_chat_key_";
  const MODEL_PREFIX = "pp_chat_model_";
  const SESSIONS_KEY = "pp_chat_sessions";
  const LAST_PROVIDER_KEY = "pp_chat_provider";
  const MAX_CHATS = 50;
  const MAX_STORED_MESSAGES = 80;

  const SUGGESTIONS = [
    "Why is my score low?",
    "What should I fix first?",
    "Explain my failed checks",
    "How do I improve my site's SEO?"
  ];

  function mascotMarkup(extraClass) {
    var cls = "mascot-wrap" + (extraClass ? " " + extraClass : "");
    return '<span class="' + cls + '" aria-hidden="true">' +
      '<svg class="mascot" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<ellipse class="mascot-shadow" cx="24" cy="44" rx="11" ry="2.2"></ellipse>' +
      '<g class="mascot-bob">' +
      '<path class="mascot-body" d="M24 4.5c11.4 0 19.5 7.7 19.5 19.9 0 11.9-7.6 19.9-19.5 19.9S4.5 35.5 4.5 23.6C4.5 12.2 12.6 4.5 24 4.5Z"></path>' +
      '<ellipse class="mascot-shine" cx="16" cy="13" rx="5.2" ry="3.4"></ellipse>' +
      '<g class="mascot-eyes">' +
      '<ellipse class="mascot-eye" cx="17.5" cy="22.5" rx="4.2" ry="4.8"></ellipse>' +
      '<ellipse class="mascot-eye" cx="30.5" cy="22.5" rx="4.2" ry="4.8"></ellipse>' +
      '<circle class="mascot-pupil" cx="18.6" cy="23.2" r="2.1"></circle>' +
      '<circle class="mascot-pupil" cx="31.6" cy="23.2" r="2.1"></circle>' +
      '<circle class="mascot-glint" cx="19.4" cy="22.2" r="0.75"></circle>' +
      '<circle class="mascot-glint" cx="32.4" cy="22.2" r="0.75"></circle>' +
      '</g>' +
      '<ellipse class="mascot-cheek" cx="12.5" cy="29" rx="2.6" ry="1.7"></ellipse>' +
      '<ellipse class="mascot-cheek" cx="35.5" cy="29" rx="2.6" ry="1.7"></ellipse>' +
      '<path class="mascot-mouth" d="M20.5 29.5c1.3 1.7 5.7 1.7 7 0"></path>' +
      '</g>' +
      '</svg>' +
      '</span>';
  }

  const els = {
    menuBtn: document.getElementById("chatMenuBtn"),
    drawer: document.getElementById("chatDrawer"),
    backdrop: document.getElementById("drawerBackdrop"),
    drawerClose: document.getElementById("drawerCloseBtn"),
    provider: document.getElementById("chatProvider"),
    model: document.getElementById("chatModel"),
    key: document.getElementById("chatKey"),
    saveKey: document.getElementById("saveKeyBtn"),
    clearKey: document.getElementById("clearKeyBtn"),
    savedState: document.getElementById("keySavedState"),
    pinned: document.getElementById("pinnedChats"),
    recent: document.getElementById("recentChats"),
    noChats: document.getElementById("noChatsNote"),
    newChat: document.getElementById("newChatBtn"),
    messages: document.getElementById("chatMessages"),
    form: document.getElementById("chatForm"),
    input: document.getElementById("chatInput"),
    send: document.getElementById("chatSendBtn"),
    stop: document.getElementById("chatStopBtn"),
    providerLine: document.getElementById("chatProviderLine"),
    contextChip: document.getElementById("checkContextChip"),
    toast: document.getElementById("toast"),
    themeToggle: document.getElementById("themeToggle")
  };

  const state = {
    provider: "openai",
    sessions: [],
    activeId: null,
    busy: false,
    controller: null,
    typingEl: null,
    toastTimer: null
  };

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }
  function storageRemove(key) {
    try { window.localStorage.removeItem(key); } catch (e) {}
  }
  function sessionGet(key) {
    try { return window.sessionStorage.getItem(key); } catch (e) { return null; }
  }

  function getKey(provider) { return storageGet(KEY_PREFIX + provider) || ""; }
  function getModel(provider) { return storageGet(MODEL_PREFIX + provider) || ""; }
  function setKey(provider, value) { if (value) storageSet(KEY_PREFIX + provider, value); else storageRemove(KEY_PREFIX + provider); }
  function setModel(provider, value) { if (value) storageSet(MODEL_PREFIX + provider, value); else storageRemove(MODEL_PREFIX + provider); }

  function maskKey(key) {
    if (!key) return "";
    if (key.length <= 4) return "••••";
    return "••••" + key.slice(-4);
  }

  function showToast(text) {
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add("show");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      els.toast.classList.remove("show");
    }, 2400);
  }

  function uid() {
    return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function makeTitle(text) {
    var t = String(text || "").replace(/\s+/g, " ").trim();
    if (!t) return "New chat";
    return t.length > 44 ? t.slice(0, 43).trim() + "…" : t;
  }

  /* ---------- Sessions storage ---------- */
  function loadSessions() {
    var raw = storageGet(SESSIONS_KEY);
    if (!raw) return [];
    var list;
    try { list = JSON.parse(raw); } catch (e) { return []; }
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (item) {
      if (!item || typeof item !== "object" || !item.id) return;
      out.push({
        id: String(item.id),
        title: typeof item.title === "string" && item.title.trim() ? item.title : "New chat",
        pinned: !!item.pinned,
        updated: Number(item.updated) || 0,
        messages: Array.isArray(item.messages) ? item.messages.filter(function (m) {
          return m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string";
        }).map(function (m) {
          return { role: m.role, content: m.content, error: !!m.error, stopped: !!m.stopped };
        }) : []
      });
    });
    return trimSessions(out);
  }

  function trimSessions(list) {
    if (list.length <= MAX_CHATS) return list;
    var pinned = list.filter(function (s) { return s.pinned; });
    var rest = list.filter(function (s) { return !s.pinned; });
    rest.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    return pinned.concat(rest.slice(0, Math.max(0, MAX_CHATS - pinned.length)));
  }

  function saveSessions() {
    var list = trimSessions(state.sessions.slice()).map(function (s) {
      return {
        id: s.id,
        title: s.title,
        pinned: !!s.pinned,
        updated: s.updated || 0,
        messages: (s.messages || []).slice(-MAX_STORED_MESSAGES)
      };
    });
    storageSet(SESSIONS_KEY, JSON.stringify(list));
    state.sessions = list;
  }

  function activeSession() {
    for (var i = 0; i < state.sessions.length; i++) {
      if (state.sessions[i].id === state.activeId) return state.sessions[i];
    }
    return null;
  }

  function createSession() {
    var s = { id: uid(), title: "New chat", pinned: false, updated: Date.now(), messages: [] };
    state.sessions.unshift(s);
    state.activeId = s.id;
    saveSessions();
    return s;
  }

  /* ---------- Check context ---------- */
  function readCheckContext() {
    var raw = sessionGet("pp_last_check");
    if (!raw) return null;
    try {
      var ctx = JSON.parse(raw);
      if (!ctx || typeof ctx !== "object") return null;
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function checkSummary(ctx) {
    if (!ctx || !ctx.siteUrl) return "";
    var parts = [ctx.siteUrl];
    if (typeof ctx.overallScore === "number") parts.push("score " + ctx.overallScore + "/100");
    if (Array.isArray(ctx.failedChecks) && ctx.failedChecks.length) parts.push(ctx.failedChecks.length + " failed checks");
    return parts.join(" · ");
  }

  function cleanReply(text) {
    return String(text || "").replace(/\*\*/g, "").replace(/\|/g, "").trim();
  }

  function renderContextChip() {
    if (!els.contextChip) return;
    var ctx = readCheckContext();
    var summary = checkSummary(ctx);
    if (summary) {
      els.contextChip.textContent = "Current check: " + summary;
      els.contextChip.classList.add("has-check");
      els.contextChip.title = "This check context is shared with the AI.";
    } else {
      els.contextChip.textContent = "No check has run on this site yet.";
      els.contextChip.classList.remove("has-check");
      els.contextChip.title = "Run a site check first so the AI can use real numbers.";
    }
  }

  function buildPrompt(userText, sessions) {
    var ctx = readCheckContext();
    var lines = [];
    lines.push("You are SiteSage AI, the friendly assistant inside Cometflow SiteSage, a website audit tool.");
    lines.push("Write like a friendly personal assistant in a chat app. Keep replies short: two or three short paragraphs, or a few short lines, like texting. Use simple everyday English. A little warmth and an emoji now and then is fine.");
    lines.push("Never use markdown tables. Never use headings. Never use bold stars (**). Never use long nested lists.");
    lines.push("Use bullet lists only when the user asks for steps, and then keep them to three or four short lines.");
    lines.push("Ask a short follow-up question when it helps.");
    lines.push("Answer only from real check data in this browser session. If no check has run yet, say so plainly. Do not invent scores, data, or features. Every number about the user's site must come from the check context below.");
    if (ctx && ctx.siteUrl) {
      lines.push("");
      lines.push("Current check context from this browser session:");
      lines.push("- Site URL: " + ctx.siteUrl);
      if (typeof ctx.overallScore === "number") lines.push("- Overall score: " + ctx.overallScore + "/100");
      if (ctx.categoryScores && typeof ctx.categoryScores === "object") {
        var cats = Object.keys(ctx.categoryScores).map(function (k) {
          return k + " " + ctx.categoryScores[k];
        }).join(", ");
        if (cats) lines.push("- Category scores: " + cats);
      }
      if (Array.isArray(ctx.failedChecks) && ctx.failedChecks.length) {
        lines.push("- Failed checks:");
        ctx.failedChecks.slice(0, 12).forEach(function (f) {
          if (typeof f === "string") lines.push("  - " + f);
          else if (f && typeof f === "object") {
            var name = f.title || f.name || f.id || "Check";
            var detail = f.detail || f.description || f.reason || "";
            lines.push("  - " + name + (detail ? ": " + detail : ""));
          }
        });
        if (ctx.failedChecks.length > 12) lines.push("  - (" + (ctx.failedChecks.length - 12) + " more failed checks not shown)");
      } else if (Array.isArray(ctx.failedChecks)) {
        lines.push("- Failed checks: none listed");
      }
      if (Array.isArray(ctx.topFixes) && ctx.topFixes.length) {
        lines.push("- Top suggested fixes: " + ctx.topFixes.slice(0, 6).join("; "));
      }
    } else {
      lines.push("");
      lines.push("No website check has run yet on this site. If the user asks about their score, failed checks, or site results, say plainly that no check has run yet and ask them to run a check on the home page first. Do not invent any scores or check results.");
    }
    lines.push("");
    lines.push("Integrations SiteSage has:");
    lines.push("- Google Search Console, Google Analytics (GA4), GitHub, Bing Webmaster Tools, Cloudflare, Vercel, Netlify, WordPress: connect with the user's own login or token, then SiteSage can talk about their real data.");
    lines.push("- BrightLocal and Local Falcon: local SEO tools that need the user's own paid API key.");
    lines.push("- Slack alerts and Discord alerts: send a message to the user's own Slack or Discord channel with their own webhook URL.");
    lines.push("- Email alerts: coming soon, not live yet.");
    lines.push("Facts to state only when asked: each integration has its own page at /integrations; users paste their own key or webhook and it stays in their browser only, never on our server; keys are never shared; some tools need a paid account. If the user asks how to connect something, give short steps in plain sentences and point to the integration's page. If the user asks about something SiteSage does not have, say so plainly and do not invent integrations or features.");
    lines.push("");
    lines.push("Recent conversation in this chat:");
    var history = sessions.slice(0, -1).slice(-10);
    history.forEach(function (m) {
      if (m.error || m.stopped) return;
      lines.push((m.role === "user" ? "User: " : "Assistant: ") + String(m.content || "").slice(0, 2000));
    });
    lines.push("User: " + userText);
    lines.push("Assistant:");
    return lines.join("\n");
  }

  /* ---------- Drawer ---------- */
  function openDrawer() {
    els.drawer.classList.add("open");
    els.backdrop.classList.add("open");
    els.drawer.setAttribute("aria-hidden", "false");
    els.menuBtn.setAttribute("aria-expanded", "true");
  }
  function closeDrawer() {
    els.drawer.classList.remove("open");
    els.backdrop.classList.remove("open");
    els.drawer.setAttribute("aria-hidden", "true");
    els.menuBtn.setAttribute("aria-expanded", "false");
  }

  /* ---------- Provider / key UI ---------- */
  function renderProviderLine() {
    if (!els.providerLine) return;
    var label = PROVIDER_LABEL[state.provider] || state.provider;
    var model = getModel(state.provider);
    var key = getKey(state.provider);
    els.providerLine.textContent = label + " · " + (model ? model : "model not set") + " · " + (key ? "key set" : "key not set");
  }

  function renderKeyState() {
    if (!els.savedState) return;
    var key = getKey(state.provider);
    var model = getModel(state.provider);
    if (key || model) {
      var parts = [];
      if (key) parts.push("key " + maskKey(key));
      parts.push(model ? "model " + model : "model not set");
      var strong = document.createElement("strong");
      strong.textContent = "Key and model saved on this device.";
      var span = document.createElement("span");
      span.className = "key-mask";
      span.textContent = parts.join(" · ");
      els.savedState.textContent = "";
      els.savedState.appendChild(strong);
      els.savedState.appendChild(span);
      return;
    }
    els.savedState.textContent = "No key saved for this provider. Add a key and model name to chat.";
  }

  function loadProviderForm() {
    var savedProvider = storageGet(LAST_PROVIDER_KEY);
    if (savedProvider && PROVIDER_LABEL[savedProvider]) state.provider = savedProvider;
    if (els.provider) els.provider.value = state.provider;
    if (els.model) {
      els.model.value = getModel(state.provider);
      els.model.placeholder = state.provider === "openrouter" ? "e.g. openai/gpt-4o-mini" : "Enter model name";
    }
    if (els.key) els.key.value = "";
    if (els.key) els.key.placeholder = getKey(state.provider) ? "Saved key: " + maskKey(getKey(state.provider)) + " (paste a new key to replace)" : "Paste your API key";
    renderKeyState();
    renderProviderLine();
  }

  function switchProvider(provider) {
    if (!PROVIDER_LABEL[provider]) return;
    state.provider = provider;
    storageSet(LAST_PROVIDER_KEY, provider);
    loadProviderForm();
  }

  function saveKeyAndModel() {
    var model = (els.model.value || "").trim();
    var key = (els.key.value || "").trim();
    var existingKey = getKey(state.provider);
    if (!key && !existingKey) {
      showToast("Add an API key first.");
      els.key.focus();
      return;
    }
    if (!model) {
      showToast("Add a model name first.");
      els.model.focus();
      return;
    }
    setModel(state.provider, model);
    if (key) setKey(state.provider, key);
    els.key.value = "";
    els.key.placeholder = "Saved key: " + maskKey(getKey(state.provider)) + " (paste a new key to replace)";
    renderKeyState();
    renderProviderLine();
    showToast("Saved on this device.");
  }

  function clearKeyAndModel() {
    setKey(state.provider, "");
    setModel(state.provider, "");
    if (els.key) {
      els.key.value = "";
      els.key.placeholder = "Paste your API key";
    }
    if (els.model) els.model.value = "";
    renderKeyState();
    renderProviderLine();
    showToast("Key and model cleared for " + (PROVIDER_LABEL[state.provider] || state.provider) + ".");
  }

  /* ---------- Chat list rendering ---------- */
  function pinSvg() {
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.8V4h6v6.8l2.4 2.7H6.6L9 10.8z"/></svg>';
  }

  function buildChatItem(session) {
    var item = document.createElement("div");
    item.className = "chat-item" + (session.id === state.activeId ? " active" : "");
    item.setAttribute("role", "button");
    item.setAttribute("tabindex", "0");
    item.dataset.id = session.id;

    var title = document.createElement("span");
    title.className = "chat-item-title";
    title.textContent = session.title || "New chat";
    title.title = session.title || "New chat";

    var pin = document.createElement("button");
    pin.type = "button";
    pin.className = "chat-item-btn pin" + (session.pinned ? " on" : "");
    pin.setAttribute("aria-label", session.pinned ? "Unpin chat" : "Pin chat");
    pin.setAttribute("aria-pressed", session.pinned ? "true" : "false");
    pin.title = session.pinned ? "Unpin chat" : "Pin chat";
    pin.innerHTML = pinSvg();
    pin.addEventListener("click", function (ev) {
      ev.stopPropagation();
      togglePin(session.id);
    });

    var del = document.createElement("button");
    del.type = "button";
    del.className = "chat-item-btn del";
    del.setAttribute("aria-label", "Delete chat");
    del.title = "Delete chat";
    del.textContent = "×";
    del.addEventListener("click", function (ev) {
      ev.stopPropagation();
      deleteChat(session.id);
    });

    item.appendChild(title);
    item.appendChild(pin);
    item.appendChild(del);
    item.addEventListener("click", function () { selectChat(session.id); });
    item.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        selectChat(session.id);
      }
    });
    return item;
  }

  function renderChatLists() {
    if (!els.pinned || !els.recent) return;
    els.pinned.textContent = "";
    els.recent.textContent = "";
    var pinned = state.sessions.filter(function (s) { return s.pinned; }).sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    var recent = state.sessions.filter(function (s) { return !s.pinned; }).sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });

    if (pinned.length) {
      var pHead = document.createElement("p");
      pHead.className = "chat-list-heading";
      pHead.textContent = "Pinned chats";
      var pList = document.createElement("div");
      pList.className = "chat-list";
      pinned.forEach(function (s) { pList.appendChild(buildChatItem(s)); });
      els.pinned.appendChild(pHead);
      els.pinned.appendChild(pList);
    }
    if (recent.length) {
      var rHead = document.createElement("p");
      rHead.className = "chat-list-heading";
      rHead.textContent = "Recent chats";
      var rList = document.createElement("div");
      rList.className = "chat-list";
      recent.forEach(function (s) { rList.appendChild(buildChatItem(s)); });
      els.recent.appendChild(rHead);
      els.recent.appendChild(rList);
    }
    if (els.noChats) els.noChats.classList.toggle("chat-hidden", state.sessions.length > 0);
  }

  function togglePin(id) {
    var s = state.sessions.find(function (x) { return x.id === id; });
    if (!s) return;
    s.pinned = !s.pinned;
    saveSessions();
    renderChatLists();
    showToast(s.pinned ? "Chat pinned." : "Chat unpinned.");
  }

  function deleteChat(id) {
    var s = state.sessions.find(function (x) { return x.id === id; });
    if (!s) return;
    var ok = window.confirm('Delete chat "' + (s.title || "New chat") + '"? This cannot be undone.');
    if (!ok) return;
    if (state.busy && state.activeId === id) {
      if (state.controller) state.controller.abort();
    }
    state.sessions = state.sessions.filter(function (x) { return x.id !== id; });
    if (state.activeId === id) {
      state.activeId = state.sessions.length ? sortedByUpdated()[0].id : null;
      if (!state.activeId) createSession();
    }
    saveSessions();
    renderChatLists();
    renderMessages();
    showToast("Chat deleted.");
  }

  function selectChat(id) {
    var s = state.sessions.find(function (x) { return x.id === id; });
    if (!s) return;
    if (state.busy && state.activeId !== id) {
      showToast("Wait for the current reply or press Stop first.");
      return;
    }
    state.activeId = id;
    saveSessions();
    renderChatLists();
    renderMessages();
    closeDrawer();
  }

  function sortedByUpdated() {
    return state.sessions.slice().sort(function (a, b) {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      return (b.updated || 0) - (a.updated || 0);
    });
  }

  /* ---------- Messages rendering ---------- */
  function scrollToBottom() {
    if (!els.messages) return;
    els.messages.scrollTop = els.messages.scrollHeight;
  }

  function renderEmptyState() {
    var wrap = document.createElement("div");
    wrap.className = "chat-empty";
    var mark = document.createElement("div");
    mark.className = "chat-empty-mark";
    mark.innerHTML = mascotMarkup("mascot-wrap--hero");
    var h2 = document.createElement("h2");
    h2.textContent = "Ask SiteSage ";
    var span = document.createElement("span");
    span.textContent = "anything";
    h2.appendChild(span);
    var p = document.createElement("p");
    p.textContent = "Your website check is the context. Ask why your score is low, what to fix first, or how to improve SEO.";
    var grid = document.createElement("div");
    grid.className = "chat-suggestions";
    SUGGESTIONS.forEach(function (q) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chat-suggestion";
      b.textContent = q;
      b.addEventListener("click", function () {
        els.input.value = q;
        autoGrow();
        updateSendState();
        submitMessage(q);
      });
      grid.appendChild(b);
    });
    wrap.appendChild(mark);
    wrap.appendChild(h2);
    wrap.appendChild(p);
    wrap.appendChild(grid);
    return wrap;
  }

  function renderMessages() {
    if (!els.messages) return;
    els.messages.textContent = "";
    state.typingEl = null;
    var s = activeSession();
    if (!s || !s.messages.length) {
      if (!s) {
        createSession();
        s = activeSession();
      }
      els.messages.appendChild(renderEmptyState());
      return;
    }
    s.messages.forEach(function (m, idx) {
      if (m.role === "user") {
        var row = document.createElement("div");
        row.className = "msg-row msg-row--user";
        var bubble = document.createElement("div");
        bubble.className = "msg-bubble msg-bubble--user";
        bubble.textContent = m.content;
        row.appendChild(bubble);
        els.messages.appendChild(row);
        return;
      }
      els.messages.appendChild(buildAiRow(m, idx, s));
    });
    scrollToBottom();
  }

  function buildAiRow(m, idx, s) {
    var row = document.createElement("div");
    row.className = "msg-row msg-row--ai";
    var avatar = document.createElement("span");
    avatar.className = "msg-avatar";
    avatar.innerHTML = mascotMarkup();
    var content = document.createElement("div");
    content.className = "msg-content";
    var bubble = document.createElement("div");
    bubble.className = "msg-bubble msg-bubble--ai" + (m.error ? " msg-bubble--error" : "") + (m.stopped ? " msg-bubble--stopped" : "");
    if (m.error) {
      var lbl = document.createElement("span");
      lbl.className = "msg-error-label";
      lbl.textContent = "Request failed";
      bubble.appendChild(lbl);
      bubble.appendChild(document.createTextNode(m.content));
    } else {
      bubble.textContent = m.content;
    }
    content.appendChild(bubble);
    if (m.error) {
      var prevUser = null;
      for (var i = idx - 1; i >= 0; i--) {
        if (s.messages[i].role === "user") { prevUser = s.messages[i]; break; }
      }
      if (prevUser && idx === s.messages.length - 1 && !state.busy) {
        var retry = document.createElement("button");
        retry.type = "button";
        retry.className = "msg-retry";
        retry.textContent = "Retry";
        retry.addEventListener("click", function () {
          if (state.busy) return;
          s.messages.pop();
          saveSessions();
          renderMessages();
          sendToApi(prevUser.content);
        });
        content.appendChild(retry);
      }
    }
    row.appendChild(avatar);
    row.appendChild(content);
    return row;
  }

  function appendTyping() {
    var row = document.createElement("div");
    row.className = "msg-row msg-row--ai";
    row.id = "chatTypingRow";
    var avatar = document.createElement("span");
    avatar.className = "msg-avatar";
    avatar.innerHTML = mascotMarkup("mascot-wrap--thinking");
    var typing = document.createElement("div");
    typing.className = "msg-typing";
    typing.setAttribute("aria-label", "SiteSage AI is writing");
    typing.innerHTML = "<span></span><span></span><span></span>";
    row.appendChild(avatar);
    row.appendChild(typing);
    els.messages.appendChild(row);
    state.typingEl = row;
    scrollToBottom();
  }

  function removeTyping() {
    if (state.typingEl && state.typingEl.parentNode) state.typingEl.parentNode.removeChild(state.typingEl);
    state.typingEl = null;
  }

  function autoGrow() {
    if (!els.input) return;
    els.input.style.height = "auto";
    els.input.style.height = Math.min(els.input.scrollHeight, 140) + "px";
  }

  function updateSendState() {
    if (!els.send || !els.input) return;
    els.send.disabled = state.busy || !els.input.value.trim();
    if (els.stop) els.stop.classList.toggle("chat-hidden", !state.busy);
    if (els.send) els.send.classList.toggle("chat-hidden", state.busy);
  }

  /* ---------- Sending ---------- */
  function submitMessage(text) {
    var value = String(text || elsv(els.input)).trim();
    if (!value || state.busy) return;
    var s = activeSession();
    if (!s) { s = createSession(); }
    if (!s.messages.length) {
      s.title = makeTitle(value);
    }
    s.messages.push({ role: "user", content: value });
    s.updated = Date.now();
    state.sessions.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    saveSessions();
    els.input.value = "";
    autoGrow();
    renderChatLists();
    renderMessages();
    sendToApi(value);
  }

  function elsv(el) { return el ? el.value : ""; }

  function sendToApi(text) {
    var s = activeSession();
    if (!s) return;
    var provider = state.provider;
    var model = getModel(provider);
    var key = getKey(provider);

    if (!key || !model) {
      var msg = "Add your model name to ask this AI about your site.";
      s.messages.push({ role: "assistant", content: msg, error: true });
      s.updated = Date.now();
      saveSessions();
      renderMessages();
      openDrawer();
      renderKeyState();
      return;
    }

    state.busy = true;
    state.controller = new AbortController();
    updateSendState();
    appendTyping();

    var prompt = buildPrompt(text, s.messages);
    fetch("/api/ai-ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: prompt, provider: provider, model: model, key: key }),
      signal: state.controller.signal
    })
      .then(function (res) {
        return res.text().then(function (bodyText) {
          var data = null;
          try { data = JSON.parse(bodyText); } catch (e) {}
          if (!res.ok || (data && data.ok === false)) {
            var errMsg = (data && (data.reason || data.error || data.message)) || bodyText || ("Request failed with status " + res.status);
            if (typeof errMsg !== "string") errMsg = JSON.stringify(errMsg);
            var err = new Error(errMsg);
            err.status = res.status;
            throw err;
          }
          var answer = data && (data.text || data.answer || data.reply || data.output);
          if (!answer) {
            throw new Error((data && (data.reason || data.error)) || "The provider returned an empty answer. Check the model name and try again.");
          }
          return cleanReply(String(answer).trim());
        });
      })
      .then(function (answer) {
        removeTyping();
        state.busy = false;
        state.controller = null;
        var cur = activeSession();
        if (cur) {
          cur.messages.push({ role: "assistant", content: answer });
          cur.updated = Date.now();
          saveSessions();
        }
        renderChatLists();
        renderMessages();
        updateSendState();
        els.input.focus();
      })
      .catch(function (err) {
        removeTyping();
        state.busy = false;
        state.controller = null;
        var cur = activeSession();
        if (!cur) { updateSendState(); return; }
        if (err && err.name === "AbortError") {
          cur.messages.push({ role: "assistant", content: "Reply stopped.", stopped: true });
        } else {
          var real = (err && err.message) ? err.message : "Request failed. Check your connection and key.";
          cur.messages.push({ role: "assistant", content: real, error: true });
        }
        cur.updated = Date.now();
        saveSessions();
        renderChatLists();
        renderMessages();
        updateSendState();
      });
  }

  function stopReply() {
    if (state.controller) state.controller.abort();
  }

  /* ---------- Theme (same behavior as home page) ---------- */
  function initTheme() {
    if (!els.themeToggle) return;
    function sync() {
      var dark = document.documentElement.getAttribute("data-theme") === "dark";
      var icon = els.themeToggle.querySelector(".toggle-icon");
      var label = els.themeToggle.querySelector(".toggle-label");
      if (icon) icon.textContent = dark ? "☾" : "☀";
      if (label) label.textContent = dark ? "Dark" : "Light";
    }
    els.themeToggle.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) {}
      sync();
    });
    sync();
  }

  /* ---------- Init ---------- */
  function init() {
    initTheme();
    loadProviderForm();
    renderContextChip();

    state.sessions = loadSessions();
    state.activeId = state.sessions.length ? sortedByUpdated()[0].id : null;
    if (!state.activeId) createSession();
    renderChatLists();
    renderMessages();
    updateSendState();

    if (els.menuBtn) els.menuBtn.addEventListener("click", openDrawer);
    if (els.drawerClose) els.drawerClose.addEventListener("click", closeDrawer);
    if (els.backdrop) els.backdrop.addEventListener("click", closeDrawer);
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && els.drawer.classList.contains("open")) closeDrawer();
    });

    if (els.provider) els.provider.addEventListener("change", function () { switchProvider(els.provider.value); });
    if (els.saveKey) els.saveKey.addEventListener("click", saveKeyAndModel);
    if (els.clearKey) els.clearKey.addEventListener("click", clearKeyAndModel);

    if (els.newChat) els.newChat.addEventListener("click", function () {
      if (state.busy) {
        showToast("Wait for the current reply or press Stop first.");
        return;
      }
      createSession();
      renderChatLists();
      renderMessages();
      updateSendState();
      closeDrawer();
      if (els.input) els.input.focus();
    });

    if (els.form) els.form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      submitMessage(els.input.value);
    });
    if (els.input) {
      els.input.addEventListener("input", function () { autoGrow(); updateSendState(); });
      els.input.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" && !ev.shiftKey) {
          ev.preventDefault();
          submitMessage(els.input.value);
        }
      });
    }
    if (els.stop) els.stop.addEventListener("click", stopReply);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();