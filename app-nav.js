/* Feature menu (Pass 8 + Pass 9): one left side menu for every feature and integration. */
(function () {
  "use strict";

  var GROUPS = [
    {
      label: "Overview",
      items: [
        { id: "sec-previews", text: "Device previews" },
        { id: "sec-social", text: "Social card" },
        { id: "sec-metrics", text: "Loading metrics" }
      ]
    },
    {
      label: "Checks",
      items: [
        { id: "sec-checks", text: "Site checks" },
        { id: "sec-ai", text: "AI readiness" },
        { id: "sec-pages", text: "Pages count" },
        { id: "sec-fetchable", text: "Pages Google can fetch" },
        { id: "sec-audits", text: "Failed audits" }
      ]
    },
    {
      label: "Integrations",
      items: [
        { href: "integrations.html", text: "All integrations", icon: "hub" },
        { href: "search-console.html", text: "Google Search Console", dot: "gsc", icon: "gsc" },
        { href: "analytics.html", text: "Google Analytics", dot: "ga", icon: "ga" },
        { href: "github.html", text: "GitHub", dot: "github", icon: "github" },
        { href: "bing-webmaster.html", text: "Bing Webmaster Tools", dot: "bing", icon: "bing" },
        { href: "slack.html", text: "Slack alerts", dot: "slack", icon: "slack" },
        { href: "brightlocal.html", text: "BrightLocal", dot: "brightlocal", icon: "brightlocal" },
        { href: "telegram.html", text: "Telegram", dot: "telegram", icon: "telegram" },
        { href: "trello.html", text: "Trello", dot: "trello", icon: "trello" },
        { href: "asana.html", text: "Asana", dot: "asana", icon: "asana" },
        { href: "clickup.html", text: "ClickUp", dot: "clickup", icon: "clickup" }
      ]
    },
    {
      label: "Tools",
      items: [
        { href: "/ai", text: "AI chat", icon: "ai" },
        { id: "sec-badge", text: "Score badge", icon: "badge" },
        { id: "manualReview", text: "Manual review" }
      ]
    },
    {
      label: "Legal",
      items: [
        { href: "privacy.html", text: "Privacy Policy", icon: "shield" },
        { href: "terms.html", text: "Terms of Use", icon: "doc" }
      ]
    }
  ];

  var ICONS = {
    ai: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>',
    hub: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15l6-6"/><path d="M10.5 6.5l1.2-1.2a4 4 0 0 1 5.6 5.6l-1.2 1.2"/><path d="M13.5 17.5l-1.2 1.2a4 4 0 0 1-5.6-5.6l1.2-1.2"/></svg>',
    gsc: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l4.5 4.5"/><path d="M8 12.5l1.7-2.3 1.5 1.8 1.4-2.6 1.1 3"/></svg>',
    ga: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M6 18v-6"/><path d="M12 18V6"/><path d="M18 18v-7"/></svg>',
    github: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="6" r="2"/><circle cx="8" cy="18" r="2"/><circle cx="16" cy="10" r="2"/><path d="M8 8v8"/><path d="M16 12c0 2.4-3 2.4-6 2.4"/></svg>',
    bing: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l4.5 4.5"/><path d="M10 8v5.5l3.5 1.4"/></svg>',
    cloudflare: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18h10a3.5 3.5 0 0 0 .5-6.97A5 5 0 0 0 8.5 9.5 3.5 3.5 0 0 0 7 18z"/></svg>',
    vercel: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19L12 7l7 12z"/></svg>',
    netlify: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 9-9 9-9-9z"/><path d="M12 9v6M9 12h6"/></svg>',
    wordpress: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M7.5 9l2.3 7 2.2-5 2.3 5 2.2-7"/></svg>',
    brightlocal: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/></svg>',
    localfalcon: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19L12 7l7 12z"/><circle cx="12" cy="14" r="2"/></svg>',
    slack: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM15 5a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 9a1 1 0 1 0-2 0 1 1 0 0 0 2 0zM5 15a1 1 0 1 0-2 0 1 1 0 0 0 2 0z"/><path d="M9 8h4v2H9zM14 9v4h-2V9zM9 14h4v2H9zM7 9v4h2V9z"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4L3 11l6 2 2 6 4-4 5 4z"/><path d="M9 13l12-9"/></svg>',
    trello: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 8v8M15 8v5"/></svg>',
    asana: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="2.5"/><circle cx="7" cy="16.5" r="2.5"/><circle cx="17" cy="16.5" r="2.5"/></svg>',
    clickup: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14l8-8 8 8"/><path d="M8 19l4-4 4 4"/></svg>',
    discord: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8c1.5-1.3 3.2-2 5-2s3.5.7 5 2"/><path d="M7 8l-1.5 8c1.5 1.3 3.2 2 5 2s3.5-.7 5-2L17 8"/><circle cx="9.5" cy="13" r="1"/><circle cx="14.5" cy="13" r="1"/></svg>',
    alerts: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 4v5c0 4-2.8 6.8-7 8-4.2-1.2-7-4-7-8V7z"/><path d="M9 12l2 2 4-4"/></svg>',
    badge: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4L4.2 8.7l5.4-.8z"/></svg>',
    shield: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    doc: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5M10 16h5"/></svg>'
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function notify(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(notify._timer);
    notify._timer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  function isConnected(kind) {
    try {
      if (kind === "github" && localStorage.getItem("pp_github_token")) return true;
      if (kind === "bing") return !!localStorage.getItem("pp_bing_api_key");
      if (kind === "cf") return !!localStorage.getItem("pp_cloudflare_token");
      if (kind === "vercel") return !!localStorage.getItem("pp_vercel_token");
      if (kind === "netlify") return !!localStorage.getItem("pp_netlify_token");
      if (kind === "wp") return !!localStorage.getItem("pp_wp_site");
      if (kind === "brightlocal") return !!localStorage.getItem("pp_brightlocal_key");
      if (kind === "localfalcon") return !!localStorage.getItem("pp_localfalcon_key");
      if (kind === "slack") return !!localStorage.getItem("pp_slack_webhook");
      if (kind === "discord") return !!localStorage.getItem("pp_discord_webhook");
      if (kind === "telegram") return !!localStorage.getItem("pp_telegram_token");
      if (kind === "trello") return !!(localStorage.getItem("pp_trello_key") && localStorage.getItem("pp_trello_token"));
      if (kind === "asana") return !!localStorage.getItem("pp_asana_token");
      if (kind === "clickup") return !!localStorage.getItem("pp_clickup_token");
      if (typeof connectStatus === "undefined" || !connectStatus) return false;
      if (kind === "gsc") return !!(connectStatus["GOOGLE_SEARCH_CONSOLE"] && connectStatus["GOOGLE_SEARCH_CONSOLE"].connected);
      if (kind === "ga") return !!(connectStatus["GOOGLE_ANALYTICS"] && connectStatus["GOOGLE_ANALYTICS"].connected);
      if (kind === "github") return !!(connectStatus["GITHUB"] && connectStatus["GITHUB"].connected);
    } catch (e) {}
    return false;
  }

  function isVisible(node) {
    return !!(node && node.offsetParent !== null && !node.closest(".hidden"));
  }

  function hasReport() {
    var r = document.getElementById("results");
    return !!(r && !r.classList.contains("hidden"));
  }

  function askForCheck() {
    notify("Run a check first to open this section.");
    closeDrawer();
    var form = document.getElementById("checkForm");
    if (form && form.scrollIntoView) form.scrollIntoView({ behavior: "smooth", block: "center" });
    var input = document.getElementById("urlInput");
    if (input) setTimeout(function () { input.focus({ preventScroll: true }); }, 350);
  }

  var nav, backdrop, toggle;

  function findTarget(id) {
    if (id === "manualReview") return document.getElementById("manualReview") || document.querySelector(".manual-review");
    return document.getElementById(id);
  }

  function goTo(id) {
    var target = findTarget(id);
    if (!isVisible(target)) {
      askForCheck();
      return false;
    }
    closeDrawer();
    var top = target.getBoundingClientRect().top + window.scrollY - 78;
    try {
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } catch (e) {
      window.scrollTo(0, Math.max(0, top));
    }
    if (id !== "manualReview") {
      target.classList.remove("pp-flash");
      void target.offsetWidth;
      target.classList.add("pp-flash");
    }
    var links = nav.querySelectorAll("a[data-target]");
    Array.prototype.forEach.call(links, function (a) {
      a.classList.toggle("active", a.getAttribute("data-target") === id);
    });
    return true;
  }

  function renderHistoryMenu() {
    var container = document.getElementById("pp-history-list");
    if (!container || !window.ppHistory) return;
    container.innerHTML = "";
    var entries = window.ppHistory.list();
    if (!entries.length) {
      container.appendChild(el("p", "pp-history-empty", "No saved scans yet."));
      return;
    }
    entries.forEach(function (entry) {
      var row = el("div", "pp-history-item");
      var openBtn = el("button", "pp-history-open", entry.url);
      openBtn.type = "button";
      openBtn.title = entry.url;
      openBtn.setAttribute("aria-label", "Open saved report for " + entry.url);
      openBtn.addEventListener("click", function () {
        window.ppHistory.open(entry.url);
        closeDrawer();
      });
      var removeBtn = el("button", "pp-history-remove", "\u00d7");
      removeBtn.type = "button";
      removeBtn.setAttribute("aria-label", "Remove " + entry.url + " from history");
      removeBtn.addEventListener("click", function () {
        window.ppHistory.remove(entry.url);
        renderHistoryMenu();
      });
      row.appendChild(openBtn);
      row.appendChild(removeBtn);
      container.appendChild(row);
    });
    var clearBtn = el("button", "pp-history-clear", "Clear all");
    clearBtn.type = "button";
    clearBtn.addEventListener("click", function () {
      if (!window.confirm("Clear all saved scans from this device?")) return;
      window.ppHistory.clear();
      renderHistoryMenu();
    });
    container.appendChild(clearBtn);
  }

  function build() {
    nav = el("nav", "pp-nav");
    nav.setAttribute("aria-label", "Features");

    var brand = el("div", "pp-nav-brand");
    var mark = el("span", "mark");
    mark.innerHTML = '<img src="assets/logo-mark.svg" alt="" width="32" height="28" />';
    brand.appendChild(mark);
    var name = el("span", "name");
    name.textContent = "SiteSage";
    brand.appendChild(name);
    nav.appendChild(brand);

    var closeBtn = el("button", "pp-nav-close", "\u00d7");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close features menu");
    closeBtn.addEventListener("click", closeDrawer);
    nav.appendChild(closeBtn);

    GROUPS.forEach(function (g) {
      var wrap = el("div", "pp-nav-group");
      wrap.appendChild(el("p", "pp-nav-label", g.label));
      g.items.forEach(function (item) {
        var a = el("a");
        if (item.href) {
          a.href = item.href;
        } else {
          a.href = "#" + item.id;
          a.setAttribute("data-target", item.id);
          a.addEventListener("click", function (e) {
            e.preventDefault();
            goTo(item.id);
          });
        }
        if (item.icon && ICONS[item.icon]) {
          var ico = el("span", "pp-ico");
          ico.setAttribute("aria-hidden", "true");
          ico.innerHTML = ICONS[item.icon];
          a.appendChild(ico);
        } else if (item.dot) {
          var dot = el("span", "pp-dot");
          dot.setAttribute("data-dot", item.dot);
          a.appendChild(dot);
        }
        if (item.icon && item.dot) {
          var dot2 = el("span", "pp-dot");
          dot2.setAttribute("data-dot", item.dot);
          a.appendChild(dot2);
        }
        a.appendChild(el("span", "label", item.text));
        wrap.appendChild(a);
      });
      nav.appendChild(wrap);
    });

    var historyGroup = el("div", "pp-nav-group");
    historyGroup.appendChild(el("p", "pp-nav-label", "History"));
    var historyList = el("div");
    historyList.id = "pp-history-list";
    historyGroup.appendChild(historyList);
    nav.appendChild(historyGroup);
    renderHistoryMenu();
    document.addEventListener("pp-history-changed", renderHistoryMenu);

    var foot = el("div", "pp-nav-foot");
    var pdf = el("button", "btn-secondary", "Save PDF");
    pdf.type = "button";
    pdf.addEventListener("click", function () {
      if (!hasReport()) { askForCheck(); return; }
      var b = document.getElementById("savePdfBtn");
      if (b) b.click();
      closeDrawer();
    });
    var copy = el("button", "btn-secondary", "Copy report");
    copy.type = "button";
    copy.addEventListener("click", function () {
      if (!hasReport()) { askForCheck(); return; }
      var b = document.getElementById("copyReportBtn");
      if (b) b.click();
      closeDrawer();
    });
    foot.appendChild(pdf);
    foot.appendChild(copy);
    nav.appendChild(foot);

    var collapse = el("button", "btn-secondary pp-nav-collapse", "Hide labels");
    collapse.type = "button";
    collapse.addEventListener("click", function () {
      var on = document.body.classList.toggle("pp-nav-collapsed");
      collapse.textContent = on ? "Show labels" : "Hide labels";
      try { localStorage.setItem("pp_nav_collapsed", on ? "1" : "0"); } catch (e) {}
    });
    nav.appendChild(collapse);

    backdrop = el("div", "pp-nav-backdrop");
    backdrop.addEventListener("click", closeDrawer);
    document.body.appendChild(backdrop);
    document.body.appendChild(nav);

    try {
      if (localStorage.getItem("pp_nav_collapsed") === "1") {
        document.body.classList.add("pp-nav-collapsed");
        collapse.textContent = "Show labels";
      }
    } catch (e) {}

    var header = document.querySelector(".header-inner");
    if (header) {
      toggle = el("button", "pp-nav-toggle", "\u2630");
      toggle.type = "button";
      toggle.setAttribute("aria-label", "Open features menu");
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", function () {
        if (nav.classList.contains("open")) closeDrawer(); else openDrawer();
      });
      header.insertBefore(toggle, header.firstChild);
    }

    paintDots();
    setInterval(paintDots, 4000);
  }

  function paintDots() {
    if (!nav) return;
    Array.prototype.forEach.call(nav.querySelectorAll("[data-dot]"), function (dot) {
      var kind = dot.getAttribute("data-dot");
      dot.classList.toggle("on", isConnected(kind));
    });
  }

  function openDrawer() {
    nav.classList.add("open");
    backdrop.classList.add("open");
    if (toggle) toggle.setAttribute("aria-expanded", "true");
  }

  function closeDrawer() {
    if (!nav) return;
    nav.classList.remove("open");
    backdrop.classList.remove("open");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
  }

  function spy() {
    if (!nav) return;
    var links = Array.prototype.slice.call(nav.querySelectorAll("a[data-target]"));
    if (!links.length) return;
    var sections = links
      .map(function (a) { return findTarget(a.getAttribute("data-target")); })
      .filter(isVisible);
    if (!sections.length) {
      links.forEach(function (a) { a.classList.remove("active"); });
      return;
    }
    var current = sections[0];
    var y = window.scrollY + 140;
    sections.forEach(function (s) {
      var top = s.getBoundingClientRect().top + window.scrollY;
      if (top <= y) current = s;
    });
    links.forEach(function (a) {
      a.classList.toggle("active", findTarget(a.getAttribute("data-target")) === current);
    });
  }

  function init() {
    build();
    window.addEventListener("scroll", spy, { passive: true });
    window.addEventListener("resize", spy);
    spy();
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeDrawer();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
