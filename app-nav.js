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
        { href: "integrations.html#connect", text: "Connect accounts" },
        { href: "integrations.html#gsc", text: "Google Search Console", dot: "gsc" },
        { href: "integrations.html#ga", text: "Google Analytics", dot: "ga" },
        { href: "integrations.html#github", text: "GitHub", dot: "github" }
      ]
    },
    {
      label: "Tools",
      items: [
        { id: "sec-aiexplain", text: "AI explain", dot: "ai" },
        { id: "manualReview", text: "Manual review" }
      ]
    }
  ];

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

  function ensureSectionIds() {
    var aiCard = document.getElementById("aiExplainCard");
    if (aiCard) {
      var sec = aiCard.closest("section");
      if (sec && !sec.id) sec.id = "sec-aiexplain";
    }
  }

  function isConnected(kind) {
    try {
      if (kind === "ai") {
        return !!(localStorage.getItem("pp_gemini_key") || localStorage.getItem("pp_openrouter_key"));
      }
      if (kind === "github" && localStorage.getItem("pp_github_token")) return true;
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

  function build() {
    nav = el("nav", "pp-nav");
    nav.setAttribute("aria-label", "Features");

    var brand = el("div", "pp-nav-brand");
    brand.appendChild(el("span", "mark", "P"));
    var name = el("span", "name");
    name.textContent = "PagePulse";
    brand.appendChild(name);
    nav.appendChild(brand);

    var closeBtn = el("button", "pp-nav-close", "×");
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
        if (item.dot) {
          var dot = el("span", "pp-dot");
          dot.setAttribute("data-dot", item.dot);
          a.appendChild(dot);
        }
        a.appendChild(el("span", "label", item.text));
        wrap.appendChild(a);
      });
      nav.appendChild(wrap);
    });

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
      toggle = el("button", "pp-nav-toggle", "☰");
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
    ensureSectionIds();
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
