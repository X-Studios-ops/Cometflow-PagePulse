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
    themeToggle: document.getElementById("themeToggle"),
    plusBtn: document.getElementById("chatPlusBtn"),
    attachMenu: document.getElementById("chatAttachMenu"),
    imageInput: document.getElementById("chatImageInput"),
    fileInput: document.getElementById("chatFileInput"),
    chips: document.getElementById("chatChips"),
    picker: document.getElementById("chatPicker"),
    notice: document.getElementById("chatNotice")
  };

  const state = {
    provider: "openai",
    sessions: [],
    activeId: null,
    busy: false,
    controller: null,
    typingEl: null,
    toastTimer: null,
    noticeTimer: null,
    attachments: [],
    intChips: [],
    pickerOpen: false,
    pickerIndex: -1,
    pickerQuery: "",
    pickerStart: -1,
    pickerList: []
  };
  var attSeq = 0;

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

  function getComposioUserId() {
    try {
      var id = storageGet("pp_composio_user_id");
      if (!id) {
        id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("u_" + Math.random().toString(36).slice(2) + Date.now());
        storageSet("pp_composio_user_id", id);
      }
      return id;
    } catch (e) {
      return "u_" + Math.random().toString(36).slice(2);
    }
  }

  var TOOL_STATUS = {
    fetch_page: "Reading page...",
    broken_links: "Checking broken links...",
    fetch_sitemap: "Reading sitemap...",
    read_markdown: "Reading page...",
    render_page: "Rendering page...",
    compare_sites: "Comparing competitor pages...",
    compare: "Comparing competitor pages...",
    gsc_sites: "Checking your Google Search Console sites...",
    gsc_search_data: "Checking your Google Search Console data...",
    ga_properties: "Checking your Google Analytics properties...",
    ga_report: "Checking your Google Analytics report...",
    github_repos: "Checking your GitHub repositories...",
    github_repo: "Checking your GitHub repository...",
    bing_sites: "Checking your Bing Webmaster sites...",
    bing_index: "Checking your Bing index data...",
    cloudflare_zones: "Checking your Cloudflare zones...",
    cloudflare_zone: "Checking your Cloudflare zone...",
    vercel_projects: "Checking your Vercel projects...",
    vercel_project: "Checking your Vercel project...",
    netlify_sites: "Checking your Netlify sites...",
    wordpress_info: "Checking your WordPress site...",
    brightlocal_locations: "Checking your BrightLocal locations...",
    localfalcon_account: "Checking your Local Falcon account..."
  };

  function fetchJson(url, headers) {
    return fetch(url, { headers: headers || {} }).then(function (res) {
      return res.text().then(function (bodyText) {
        var data = null;
        try { data = JSON.parse(bodyText); } catch (e) {}
        if (!res.ok) {
          var msg = (data && (data.error || data.message || data.reason)) || bodyText || ("Request failed (" + res.status + ")");
          if (typeof msg !== "string") msg = JSON.stringify(msg);
          throw new Error(msg);
        }
        if (!data) throw new Error("Empty response from server.");
        return data;
      });
    });
  }

  function postJson(url, body, headers) {
    return fetch(url, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers || {}), body: JSON.stringify(body || {}) }).then(function (res) {
      return res.text().then(function (bodyText) {
        var data = null;
        try { data = JSON.parse(bodyText); } catch (e) {}
        if (!res.ok) {
          var msg = (data && (data.error || data.message || data.reason)) || bodyText || ("Request failed (" + res.status + ")");
          if (typeof msg !== "string") msg = JSON.stringify(msg);
          throw new Error(msg);
        }
        if (!data) throw new Error("Empty response from server.");
        return data;
      });
    });
  }

  function lsGet(key) { try { return localStorage.getItem(key) || ""; } catch (e) { return ""; } }

  /* Strict matching: never fall back to the first item in a list. */
  function normHost(value) {
    var s = String(value || "").trim().toLowerCase();
    if (!s) return "";
    s = s.replace(/^sc-domain:\s*/, "");
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    s = s.split(/[\/?#]/)[0];
    s = s.replace(/:\d+$/, "");
    s = s.replace(/^www\./, "");
    s = s.replace(/\.$/, "");
    return s;
  }

  function pickUnique(list, scoreFn) {
    var best = null, bestScore = 0, tied = false;
    (list || []).forEach(function (item) {
      var sc = scoreFn(item);
      if (sc > bestScore) { best = item; bestScore = sc; tied = false; }
      else if (sc > 0 && sc === bestScore) tied = true;
    });
    return (best && !tied) ? best : null;
  }

  function scoreSite(requested, siteUrl) {
    var r = String(requested || "").trim().toLowerCase();
    var u = String(siteUrl || "").trim().toLowerCase();
    if (!r || !u) return 0;
    if (r === u) return 3;
    if (r.replace(/\/+$/, "") === u.replace(/\/+$/, "")) return 2;
    var rh = normHost(r), uh = normHost(u);
    return (rh && rh === uh) ? 1 : 0;
  }

  function stepLabel(tool, args) {
    args = args || {};
    if (tool === "fetch_page") return "Reading page " + (args.url || "");
    if (tool === "broken_links") return "Checking broken links " + (args.url || args.site || "");
    if (tool === "fetch_sitemap") return "Reading sitemap" + (args.url ? " for " + args.url : "");
    if (tool === "read_markdown") return "Reading page (markdown) " + (args.url || "");
    if (tool === "render_page") return "Rendering page " + (args.url || "");
    if (tool === "compare_sites" || tool === "compare") {
      var n = Array.isArray(args.competitors) ? args.competitors.length : 0;
      return "Comparing " + (n ? n : 0) + " competitor pages";
    }
    return TOOL_STATUS[tool] || "Checking your data...";
  }
  function stepWhat(tool, args) {
    args = args || {};
    if (tool === "fetch_page") return "page " + (args.url || "");
    if (tool === "broken_links") return "broken links";
    if (tool === "fetch_sitemap") return "sitemap" + (args.url ? " for " + args.url : "");
    if (tool === "read_markdown") return "page " + (args.url || "");
    if (tool === "render_page") return "rendered page " + (args.url || "");
    if (tool === "compare_sites" || tool === "compare") return "competitor comparison";
    return (TOOL_STATUS[tool] || tool).replace(/Checking your /, "").replace(/\.\.\./, "");
  }

  async function runIntegrationTool(name, args) {
    args = args || {};
    var uid = getComposioUserId();
    if (name === "gsc_sites") {
      return fetchJson("/api/sc-sites?user_id=" + encodeURIComponent(uid));
    }
    if (name === "gsc_search_data") {
      var sites = await fetchJson("/api/sc-sites?user_id=" + encodeURIComponent(uid));
      var siteList = (sites && sites.sites) || [];
      if (!siteList.length) throw new Error("Google Search Console is not connected or has no verified sites. Connect it first at /integrations.");
      var verified = siteList.map(function (s) { return { siteUrl: s.siteUrl, permissionLevel: s.permissionLevel || "" }; });
      var siteArg = args.site ? String(args.site).trim() : "";
      var picked = siteArg ? pickUnique(siteList, function (s) { return scoreSite(siteArg, s.siteUrl); }) : null;
      if (!picked) {
        return {
          error: siteArg
            ? "No verified Google Search Console site matches \"" + siteArg + "\". Ask the user which verified site they mean. Do not use data from a different site."
            : "No site was given. Ask the user which verified Google Search Console site they mean. Do not guess.",
          verified_sites: verified
        };
      }
      var gscLimit = Math.min(50, Math.max(1, parseInt(args.limit, 10) || 20));
      return fetchJson("/api/sc-analytics?user_id=" + encodeURIComponent(uid) + "&site=" + encodeURIComponent(picked.siteUrl) + "&limit=" + gscLimit);
    }
    if (name === "ga_properties") {
      return fetchJson("/api/ga-properties?user_id=" + encodeURIComponent(uid));
    }
    if (name === "ga_report") {
      var props = await fetchJson("/api/ga-properties?user_id=" + encodeURIComponent(uid));
      var propList = (props && props.properties) || [];
      if (!propList.length) throw new Error("Google Analytics is not connected or has no properties. Connect it first at /integrations.");
      var gaList = propList.map(function (p) { return { name: p.name, displayName: p.displayName || p.name, account: p.account || "" }; });
      var propArg = args.property ? String(args.property).trim() : "";
      var reqProp = propArg.toLowerCase().replace(/\/+$/, "");
      var pickedProp = propArg ? pickUnique(propList, function (p) {
        var nm = String(p.name || "").toLowerCase();
        var dn = String(p.displayName || "").toLowerCase();
        var ac = String(p.account || "").toLowerCase();
        if (nm === reqProp) return 3;
        if (nm && nm.split("/").pop() === reqProp) return 2;
        if (dn && dn === reqProp) return 2;
        if (ac && ac === reqProp) return 1;
        return 0;
      }) : null;
      if (!pickedProp) {
        return {
          error: propArg
            ? "No Google Analytics 4 property matches \"" + propArg + "\". Ask the user which property they mean. Do not use data from a different property."
            : "No property was given. Ask the user which Google Analytics 4 property they mean. Do not guess.",
          ga4_properties: gaList
        };
      }
      return fetchJson("/api/ga-report?user_id=" + encodeURIComponent(uid) + "&property=" + encodeURIComponent(pickedProp.name));
    }
    if (name === "github_repos") {
      return fetchJson("/api/gh-repos?user_id=" + encodeURIComponent(uid));
    }
    if (name === "github_repo") {
      var repos = await fetchJson("/api/gh-repos?user_id=" + encodeURIComponent(uid));
      var repoList = (repos && repos.repos) || [];
      if (!repoList.length) throw new Error("GitHub is not connected or has no repositories. Connect it first at /integrations.");
      var ghList = repoList.map(function (r) { return { full_name: r.full_name }; });
      var repoArg = args.repo ? String(args.repo).trim() : "";
      var reqRepo = repoArg.toLowerCase().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/+$/, "");
      var pickedRepo = repoArg ? pickUnique(repoList, function (r) {
        var full = String(r.full_name || "").toLowerCase();
        if (full === reqRepo) return 3;
        if (full.split("/").pop() === reqRepo) return 1;
        return 0;
      }) : null;
      if (!pickedRepo) {
        return {
          error: repoArg
            ? "No GitHub repository the token can see matches \"" + repoArg + "\". Ask the user which repository they mean. Do not use a different repository."
            : "No repository was given. Ask the user which GitHub repository they mean. Do not guess.",
          repos: ghList
        };
      }
      return fetchJson("/api/gh-inspect?user_id=" + encodeURIComponent(uid) + "&repo=" + encodeURIComponent(pickedRepo.full_name));
    }
    if (name === "bing_sites") {
      var bkey = lsGet("pp_bing_api_key");
      if (!bkey) throw new Error("Bing Webmaster Tools is not connected. Save your Bing API key on the Bing page at /integrations.");
      return fetchJson("/api/bing-sites", { "X-Bing-Api-Key": bkey });
    }
    if (name === "bing_index") {
      var bkey2 = lsGet("pp_bing_api_key");
      if (!bkey2) throw new Error("Bing Webmaster Tools is not connected. Save your Bing API key on the Bing page at /integrations.");
      var bsites = await fetchJson("/api/bing-sites", { "X-Bing-Api-Key": bkey2 });
      var bList = (bsites && bsites.sites) || [];
      if (!bList.length) throw new Error("No sites found in Bing Webmaster Tools.");
      var bArg = args.site ? String(args.site).trim() : "";
      var pickedBing = bArg ? pickUnique(bList, function (s) { return scoreSite(bArg, s.url); }) : null;
      if (!pickedBing) {
        return {
          error: bArg
            ? "No verified Bing Webmaster Tools site matches \"" + bArg + "\". Ask the user which verified site they mean. Do not use data from a different site."
            : "No site was given. Ask the user which verified Bing Webmaster Tools site they mean. Do not guess.",
          bing_sites: bList.map(function (s) { return { url: s.url }; })
        };
      }
      return fetchJson("/api/bing-index?site=" + encodeURIComponent(pickedBing.url), { "X-Bing-Api-Key": bkey2 });
    }
    if (name === "cloudflare_zones") {
      var cft = lsGet("pp_cloudflare_token");
      if (!cft) throw new Error("Cloudflare is not connected. Save your Cloudflare token on the Cloudflare page at /integrations.");
      return fetchJson("/api/cf-zones", { "X-CF-Token": cft });
    }
    if (name === "cloudflare_zone") {
      var cft2 = lsGet("pp_cloudflare_token");
      if (!cft2) throw new Error("Cloudflare is not connected. Save your Cloudflare token on the Cloudflare page at /integrations.");
      var zones = await fetchJson("/api/cf-zones", { "X-CF-Token": cft2 });
      var zList = (zones && zones.zones) || [];
      if (!zList.length) throw new Error("No zones found in Cloudflare.");
      var zArg = args.zone_id || args.id || args.zone || args.name || "";
      zArg = zArg ? String(zArg).trim() : "";
      var pickedZone = zArg ? pickUnique(zList, function (z) {
        if (z.id === zArg) return 3;
        if (String(z.name || "").toLowerCase() === zArg.toLowerCase()) return 3;
        var zh = normHost(zArg);
        if (zh && zh === normHost(z.name)) return 2;
        return 0;
      }) : null;
      if (!pickedZone) {
        return {
          error: zArg
            ? "No Cloudflare zone matches \"" + zArg + "\". Ask the user which zone they mean."
            : "No zone was given. Ask the user which Cloudflare zone they mean.",
          zones: zList.map(function (z) { return { id: z.id, name: z.name }; })
        };
      }
      return fetchJson("/api/cf-zone?zone_id=" + encodeURIComponent(pickedZone.id), { "X-CF-Token": cft2 });
    }
    if (name === "vercel_projects") {
      var vt = lsGet("pp_vercel_token");
      if (!vt) throw new Error("Vercel is not connected. Save your Vercel token on the Vercel page at /integrations.");
      return fetchJson("/api/vercel-projects", { "X-Vercel-Token": vt });
    }
    if (name === "vercel_project") {
      var vt2 = lsGet("pp_vercel_token");
      if (!vt2) throw new Error("Vercel is not connected. Save your Vercel token on the Vercel page at /integrations.");
      var vprojects = await fetchJson("/api/vercel-projects", { "X-Vercel-Token": vt2 });
      var vpList = (vprojects && vprojects.projects) || [];
      if (!vpList.length) throw new Error("No projects found in Vercel.");
      var vArg = args.id || args.name || args.project || "";
      vArg = vArg ? String(vArg).trim() : "";
      var pickedVp = vArg ? pickUnique(vpList, function (p) {
        if (p.id === vArg) return 3;
        if (String(p.name || "").toLowerCase() === vArg.toLowerCase()) return 3;
        return 0;
      }) : null;
      if (!pickedVp) {
        return {
          error: vArg
            ? "No Vercel project matches \"" + vArg + "\". Ask the user which project they mean."
            : "No project was given. Ask the user which Vercel project they mean.",
          projects: vpList.map(function (p) { return { id: p.id, name: p.name }; })
        };
      }
      return fetchJson("/api/vercel-project?id=" + encodeURIComponent(pickedVp.id), { "X-Vercel-Token": vt2 });
    }
    if (name === "netlify_sites") {
      var nt = lsGet("pp_netlify_token");
      if (!nt) throw new Error("Netlify is not connected. Save your Netlify token on the Netlify page at /integrations.");
      return fetchJson("/api/netlify-sites", { "X-Netlify-Token": nt });
    }
    if (name === "wordpress_info") {
      var site = args.site || lsGet("pp_wp_site");
      if (!site) throw new Error("WordPress is not connected. Save your WordPress site URL on the WordPress page at /integrations.");
      var headers = {};
      var u = lsGet("pp_wp_user");
      var p = lsGet("pp_wp_password");
      if (u && p) { headers["X-WP-User"] = u; headers["X-WP-App-Password"] = p; }
      return fetchJson("/api/wp-info?site=" + encodeURIComponent(site), headers);
    }
    if (name === "brightlocal_locations") {
      var bl = lsGet("pp_brightlocal_key");
      if (!bl) throw new Error("BrightLocal is not connected. Save your BrightLocal API key on the BrightLocal page at /integrations.");
      return fetchJson("/api/brightlocal-locations", { "X-Brightlocal-Api-Key": bl });
    }
    if (name === "localfalcon_account") {
      var lf = lsGet("pp_localfalcon_key");
      if (!lf) throw new Error("Local Falcon is not connected. Save your Local Falcon API key on the Local Falcon page at /integrations.");
      return fetchJson("/api/localfalcon-account", { "X-Localfalcon-Api-Key": lf });
    }
    if (name === "fetch_page") {
      return postJson("/api/agent-fetch", { action: "page", url: args.url });
    }
    if (name === "broken_links") {
      return postJson("/api/links-check", { url: args.url || args.site });
    }
    if (name === "fetch_sitemap") {
      var smPayload = { action: "sitemap", url: args.url };
      if (args.limit != null) smPayload.limit = Math.min(100, Math.max(1, parseInt(args.limit, 10) || 100));
      return postJson("/api/agent-fetch", smPayload);
    }
    if (name === "read_markdown") {
      return postJson("/api/agent-fetch", { action: "markdown", url: args.url });
    }
    if (name === "render_page") {
      return postJson("/api/agent-fetch", { action: "browser", url: args.url });
    }
    if (name === "compare_sites" || name === "compare") {
      return postJson("/api/agent-fetch", { action: "compare", target: args.target || args.url || args.site, competitors: Array.isArray(args.competitors) ? args.competitors : (args.competitor ? [args.competitor] : []) });
    }
    throw new Error("Unknown action: " + name);
  }

  function parseToolCall(text) {
    var raw = String(text || "");
    var fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    function tryParse(s) {
      s = String(s || "").trim();
      var start = s.indexOf("{");
      var end = s.lastIndexOf("}");
      if (start >= 0 && end > start) {
        try { return JSON.parse(s.slice(start, end + 1)); } catch (e) {}
      }
      try { return JSON.parse(s); } catch (e) {}
      return null;
    }
    var obj = tryParse(raw);
    if (!obj && fenced) obj = tryParse(fenced[1]);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    var name = obj.tool || obj.action || obj.name;
    if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(TOOL_STATUS, name)) return null;
    var args = obj.args || obj.arguments || obj.params || obj.input || {};
    if (typeof args === "string") { try { args = JSON.parse(args); } catch (e) { args = {}; } }
    if (!args || typeof args !== "object" || Array.isArray(args)) args = {};
    return { tool: name, args: args };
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

  function compactToolData(data, limit) {
    limit = limit || 12000;
    var copy;
    try { copy = JSON.parse(JSON.stringify(data)); } catch (e) { copy = data; }
    if (!copy) return "";
    function capFor(key) {
      var k = String(key || "").toLowerCase();
      if (k === "urls") return 100;
      if (k === "topqueries" || k === "toppages" || k === "rows" || k === "links" || k === "sites" || k === "repos") return 50;
      return 20;
    }
    function capArray(arr, cap) {
      if (!Array.isArray(arr)) return arr;
      if (arr.length <= cap) return arr;
      var kept = arr.slice(0, cap);
      kept.push("showing first " + cap + " of " + arr.length);
      return kept;
    }
    function trimArrays(o, keyHint) {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) {
        // keep top-level or hinted arrays whole up to cap
        var cap = capFor(keyHint || "");
        var kept = capArray(o, cap);
        // trim objects inside the kept items
        for (var i = 0; i < kept.length; i++) {
          if (kept[i] && typeof kept[i] === "object" && typeof kept[i] !== "string") trimArrays(kept[i], "");
        }
        return kept;
      }
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (Array.isArray(v)) {
          o[k] = capArray(v, capFor(k));
          // trim nested objects inside each item
          for (var i = 0; i < o[k].length; i++) {
            if (o[k][i] && typeof o[k][i] === "object" && typeof o[k][i] !== "string") trimArrays(o[k][i], "");
          }
        } else {
          trimArrays(v, k);
        }
      });
      return o;
    }
    var trimmed = trimArrays(copy, "");
    var s = "";
    try { s = JSON.stringify(trimmed); } catch (e) { try { s = JSON.stringify(copy); } catch (e2) { s = String(copy); } }
    if (s.length > limit) s = s.slice(0, limit) + "... (shortened)";
    return s;
  }

  function buildPrompt(userText, sessions, toolResults) {
    var ctx = readCheckContext();
    var lines = [];
    lines.push("You are SiteSage AI, the friendly assistant inside Cometflow SiteSage, a website audit tool.");
    lines.push("Write like a friendly personal assistant in a chat app. Keep replies short: two or three short paragraphs, or a few short lines, like texting. Use simple everyday English. A little warmth and an emoji now and then is fine.");
    lines.push("Never use markdown tables. Never use headings. Never use bold stars (**). Never use long nested lists.");
    lines.push("Use bullet lists only when the user asks for steps, and then keep them to three or four short lines.");
    lines.push("Ask a short follow-up question when it helps.");
    lines.push("Site matching rule: if the user names a site, match it to the correct verified property or site from that integration's list before you call a tool. If you cannot match it with confidence, ask the user which site they mean. Never use another property's data, and never guess or pick the first item in a list.");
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
    lines.push("Integrations: GSC, GA4, GitHub, Bing, Cloudflare, Vercel, Netlify, WordPress (login or token; real data); BrightLocal, Local Falcon (paid API key); Slack and Discord alerts (webhook); Email alerts (coming soon); Telegram (bot token), Trello (API key and token), Asana (personal access token), ClickUp (personal API token) with real account data.");
    lines.push("Real-data: GSC, GA4, GitHub, Bing, Cloudflare, Vercel, Netlify, WordPress, BrightLocal, Local Falcon, Telegram, Trello, Asana, ClickUp. Alerts only: Slack, Discord. Coming soon: Email.");
    lines.push("Facts if asked: each integration has its own page at /integrations; keys stay in the browser only, never on our server; some need paid accounts. Give short connect steps. Do not invent integrations.");
    lines.push("");
    lines.push("When the user wants real data from a connected integration, call one action. Reply with one JSON line only, like {\"tool\":\"bing_index\",\"args\":{\"site\":\"example.com\"}}.");
    lines.push("Actions:");
    lines.push("gsc_sites: verified sites. gsc_search_data(site): clicks, impressions, position, top queries/pages, 28d. ga_properties: GA4 properties. ga_report(property): users, sessions, views, top pages/referrers, 28d. github_repos: repos. github_repo(repo): health. bing_sites: sites. bing_index(site): indexed, crawled, errors. cloudflare_zones: zones. cloudflare_zone(zone_id): status, plan, NS. vercel_projects: projects. vercel_project(id): framework, deploy. netlify_sites: state, last publish. wordpress_info(site): name, posts, REST health. brightlocal_locations: locations. localfalcon_account: info, credits.");
    lines.push("Page tools (key-less, free): fetch_page(url): read a public page and return title, meta, headings, word count, links, JSON-LD, text. fetch_sitemap(url): read robots.txt and the sitemap, return up to 200 URLs. read_markdown(url): read a page through Jina Reader, fallback to plain text. render_page(url): render a page with a browser when Cloudflare env is set, else explain it is not available. compare_sites(target, competitors): compare a site with up to 3 competitor URLs. broken_links(url): check broken links on a page, returns checked/working/broken counts and first fix.");
    lines.push("Agent rules: use fetch_page for a site the user names. Read the sitemap before crawling many pages. Read at most 3 pages unless the user asks for more. Say plainly when a page could not be read. Never claim a fact that did not come from a page or an integration. For competitor compare, write a SHORT plain English report of 6 to 10 lines, no tables, no headings, no bold: what each site does better, what to fix first. Anything not confirmed must say could not confirm.");
    lines.push("If the user asks who their competitors are with no URLs, use the site page and sitemap, and plain search through a connected integration if one is connected. Otherwise say plainly that competitor links are needed to compare real data.");
    lines.push("You may call more than one action across steps to compare. After a tool result, answer in short friendly chat text, no tables, 2 to 4 plain numbers, one sentence on the difference. If error or not connected, say so and give short connect steps. Do not invent data.");
    lines.push("When the user asks for a list (top queries, top pages, sitemap, sites, repos, locations), answer with the real items and their numbers, each on its own short line. If the list is long, show top 10 and say 'showing top 10 of N', and offer 'want the rest?'. Keep the short friendly messenger style: no tables, no headings, no bold.");
    lines.push("If a tool result says no site matched and lists verified sites, ask the user which one they mean. Do not call another tool with a guessed site. Report numbers only for the exact site or property that the user named and the tool confirmed.");

    var chipLines = SiteSageChatPlus.promptLines(userText);
    for (var ci = 0; ci < chipLines.length; ci++) lines.push(chipLines[ci]);
    lines.push("");
    var history = (sessions || []).slice(-4);
    history.forEach(function (m) {
      if (m.error || m.stopped) return;
      lines.push((m.role === "user" ? "User: " : "Assistant: ") + String(m.content || "").slice(0, 600));
    });
    if (Array.isArray(toolResults) && toolResults.length) {
      toolResults.forEach(function (tr) {
        lines.push("");
        var argNote = "";
        if (tr.args && tr.args.url) argNote = " url=" + tr.args.url;
        else if (tr.args && tr.args.site) argNote = " site=" + tr.args.site;
        else if (tr.args && tr.args.target) argNote = " target=" + tr.args.target;
        lines.push("Real data from tool (tool: " + tr.tool + argNote + "):");
        lines.push(compactToolData(tr.data, 12000));
      });
    }
    lines.push("");
    lines.push("Instruction: Use the real data above to answer the user's original question in a short friendly chat message. If a tool returned an error or missing connection, say so plainly and give short connect steps.");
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
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(function () {
        if (els.messages) els.messages.scrollTop = els.messages.scrollHeight;
      });
    }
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
        var ucontent = document.createElement("div");
        ucontent.className = "msg-content";
        var bubble = document.createElement("div");
        bubble.className = "msg-bubble msg-bubble--user";
        bubble.textContent = m.content;
        ucontent.appendChild(bubble);
        var uavatar = document.createElement("span");
        uavatar.className = "msg-avatar msg-avatar--user";
        uavatar.setAttribute("aria-hidden", "true");
        uavatar.innerHTML = SiteSageChatPlus.userAvatarSvg;
        row.appendChild(ucontent);
        row.appendChild(uavatar);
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
          sendToApi(prevUser.content, []);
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
    typing.innerHTML = '<span class="msg-typing-label">Thinking</span><span class="msg-typing-dots"><span></span><span></span><span></span></span>';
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
    els.send.disabled = state.busy || (!els.input.value.trim() && !SiteSageChatPlus.hasContent());
    if (els.stop) els.stop.classList.toggle("chat-hidden", !state.busy);
    if (els.send) els.send.classList.toggle("chat-hidden", state.busy);
  }

  /* ---------- Sending ---------- */
  function submitMessage(text) {
    var intent = SiteSageChatPlus.takeMessage(String(text || elsv(els.input)));
    if (intent.error) return;
    var value = intent.text;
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
    if (intent.commit) intent.commit();
    autoGrow();
    renderChatLists();
    renderMessages();
    updateSendState();
    if (intent.images && intent.images.length) {
      var queued = intent;
      SiteSageChatPlus.prepareImages(intent.images).then(function (images) {
        if (!images.length) {
          SiteSageChatPlus.showNotice("This model cannot read images. Remove the image or choose a vision model.");
          return;
        }
        sendToApi(queued.text, images);
      });
    } else {
      sendToApi(value, []);
    }
  }

  function elsv(el) { return el ? el.value : ""; }

  function askAiOnce(prompt, provider, model, key, signal, images) {
    var payload = { prompt: prompt, provider: provider, model: model, key: key };
    if (images && images.length) payload.images = images;
    return fetch("/api/ai-ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: signal
    }).then(function (res) {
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
        return String(answer).trim();
      });
    });
  }

  function sendToApi(text, images) {
    images = images || [];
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
    SiteSageChatPlus.clearSteps();
    appendTyping();

    var working = s.messages.slice();
    var originalQuestion = text;
    var toolResults = [];
    var finalAnswer = null;
    var aborted = false;
    var browserCalls = 0;

    (async function () {
      try {
        var steps = 0;
        var hitLimit = false;
        while (steps < 6) {
          if (state.controller.signal.aborted) { aborted = true; break; }
          removeTyping();
          appendTyping();
          var prompt = buildPrompt(originalQuestion, working, toolResults);
          var answer = await askAiOnce(prompt, provider, model, key, state.controller.signal, steps === 0 ? images : []);
          var toolCall = parseToolCall(answer);
          if (!toolCall) {
            finalAnswer = cleanReply(answer);
            break;
          }
          steps += 1;
          var label = stepLabel(toolCall.tool, toolCall.args);
          var stepChip = SiteSageChatPlus.stepStart(label);
          var result;
          var stepOk = true;
          var failReason = "";
          if (toolCall.tool === "render_page") {
            if (browserCalls >= 3) {
              result = { ok: false, error: "Browser rendering is limited to 3 calls per message. Use plain fetch or markdown instead." };
              stepOk = false;
              failReason = result.error;
            } else {
              browserCalls += 1;
            }
          }
          if (!result) {
            try {
              result = await runIntegrationTool(toolCall.tool, toolCall.args);
              if (result && (result.error || result.ok === false)) {
                stepOk = false;
                failReason = String(result.error || result.reason || "unknown reason").replace(/\s+/g, " ").trim().slice(0, 120);
              }
            } catch (e) {
              failReason = String((e && e.message) ? e.message : "request failed").replace(/\s+/g, " ").trim().slice(0, 120);
              result = { ok: false, error: failReason };
              stepOk = false;
            }
          }
          if (!stepOk && stepChip) {
            var shortReason = failReason || "request failed";
            var lbl = stepChip.querySelector(".chat-step-text");
            if (lbl) lbl.textContent = "Could not read " + stepWhat(toolCall.tool, toolCall.args) + " (" + shortReason + ")";
          }
          SiteSageChatPlus.stepEnd(stepChip, stepOk);
          toolResults.push({ tool: toolCall.tool, args: toolCall.args || {}, data: result });
          if (steps >= 6) { hitLimit = true; break; }
        }
        if (!aborted && !finalAnswer && (hitLimit || steps >= 6)) {
          hitLimit = true;
          try {
            removeTyping();
            appendTyping();
            var limitPrompt = buildPrompt(originalQuestion, working, toolResults) + "\n\nSystem note: The tool limit (6 steps) was reached. Give the best answer you can from the data you already have. Do not ask to run another tool.";
            var last = await askAiOnce(limitPrompt, provider, model, key, state.controller.signal, []);
            finalAnswer = cleanReply(last);
          } catch (e) {
            finalAnswer = "I stopped after 6 steps. Ask me to go deeper on one part.";
          }
          if (finalAnswer && !/I stopped after 6 steps/i.test(finalAnswer)) {
            finalAnswer = finalAnswer + "\nI stopped after 6 steps. Ask me to go deeper on one part.";
          }
        }
        if (aborted) throw { name: "AbortError" };
        removeTyping();
        state.busy = false;
        state.controller = null;
        var cur = activeSession();
        if (cur) {
          if (finalAnswer) {
            cur.messages.push({ role: "assistant", content: finalAnswer });
          } else {
            cur.messages.push({ role: "assistant", content: "I could not finish checking that. Please try again.", error: true });
          }
          cur.updated = Date.now();
          saveSessions();
        }
        renderChatLists();
        renderMessages();
        updateSendState();
        els.input.focus();
      } catch (err) {
        removeTyping();
        state.busy = false;
        state.controller = null;
        var cur2 = activeSession();
        if (!cur2) { updateSendState(); return; }
        if (err && err.name === "AbortError") {
          cur2.messages.push({ role: "assistant", content: "Reply stopped.", stopped: true });
        } else {
          var real = (err && err.message) ? err.message : "Request failed. Check your connection and key.";
          cur2.messages.push({ role: "assistant", content: real, error: true });
        }
        cur2.updated = Date.now();
        saveSessions();
        renderChatLists();
        renderMessages();
        updateSendState();
      }
    })();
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
    SiteSageChatPlus.bind({
      els: els,
      getModel: function () { return getModel(state.provider); },
      refreshSend: updateSendState,
      autoGrow: autoGrow,
      scrollToBottom: scrollToBottom
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
