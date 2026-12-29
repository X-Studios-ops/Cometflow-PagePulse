/* Feature menu (Pass 8): one left side menu for every feature and integration. */
(function () {
  "use strict";

  var GROUPS = [
    { label: "Overview", items: [
      { id: "sec-previews", text: "Device previews" },
      { id: "sec-social", text: "Social card" },
      { id: "sec-metrics", text: "Loading metrics" }
    ]},
    { label: "Checks", items: [
      { id: "sec-checks", text: "Site checks" },
      { id: "sec-ai", text: "AI readiness" },
      { id: "sec-pages", text: "Pages count" },
      { id: "sec-fetchable", text: "Pages Google can fetch" },
      { id: "sec-audits", text: "Failed audits" }
    ]},
    { label: "Integrations", items: [
      { id: "sec-gsc", text: "Google Search Console", dot: "gsc" },
      { id: "sec-ga", text: "Google Analytics", dot: "ga" },
      { id: "sec-github", text: "GitHub", dot: "github" }
    ]},
    { label: "Tools", items: [
      { id: "sec-aiexplain", text: "AI explain", dot: "ai" },
      { id: "sec-connect", text: "Connect accounts" }
    ]}
  ];

  function $(sel) { return document.querySelector(sel); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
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

  var nav, backdrop, toggle;

  function build() {
    nav = el("nav", "pp-nav");
    nav.setAttribute("aria-label", "Features");

    var brand = el("div", "pp-nav-brand");
    brand.appendChild(el("span", "mark", "P"));
    var name = el("span", "name");
    name.textContent = "PagePulse";
    brand.appendChild(name);
    nav.appendChild(brand);

    GROUPS.forEach(function (g) {
      var wrap = el("div", "pp-nav-group");
      wrap.appendChild(el("p", "pp-nav-label", g.label));
      g.items.forEach(function (item) {
        var a = el("a");
        a.href = "#" + item.id;
        a.setAttribute("data-target", item.id);
        if (item.dot) {
          var dot = el("span", "pp-dot");
          dot.setAttribute("data-dot", item.dot);
          a.appendChild(dot);
        }
        a.appendChild(el("span", "label", item.text));
        a.addEventListener("click", function () { closeDrawer(); });
        wrap.appendChild(a);
      });
      nav.appendChild(wrap);
    });

    var foot = el("div", "pp-nav-foot");
    var pdf = el("button", "btn-secondary", "Save PDF");
    pdf.type = "button";
    pdf.addEventListener("click", function () {
      var b = document.getElementById("savePdfBtn");
      if (b) b.click();
    });
    var copy = el("button", "btn-secondary", "Copy report");
    copy.type = "button";
    copy.addEventListener("click", function () {
      var b = document.getElementById("copyReportBtn");
      if (b) b.click();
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

    if (localStorage.getItem("pp_nav_collapsed") === "1") {
      document.body.classList.add("pp-nav-collapsed");
      collapse.textContent = "Show labels";
    }

    var header = document.querySelector(".header-inner");
    if (header) {
      toggle = el("button", "pp-nav-toggle", "☰");
      toggle.type = "button";
      toggle.setAttribute("aria-label", "Open features menu");
      toggle.addEventListener("click", openDrawer);
      header.insertBefore(toggle, header.firstChild);
    }

    paintDots();
    setInterval(paintDots, 4000);
  }

  function paintDots() {
    if (!nav) return;
    nav.querySelectorAll("[data-dot]").forEach(function (dot) {
      var kind = dot.getAttribute("data-dot");
      dot.classList.toggle("on", isConnected(kind));
    });
  }

  function openDrawer() {
    nav.classList.add("open");
    backdrop.classList.add("open");
  }

  function closeDrawer() {
    if (!nav) return;
    nav.classList.remove("open");
    backdrop.classList.remove("open");
  }

  function spy() {
    var links = Array.prototype.slice.call(nav.querySelectorAll("a[data-target]"));
    if (!links.length) return;
    var sections = links
      .map(function (a) { return document.getElementById(a.getAttribute("data-target")); })
      .filter(Boolean);
    if (!sections.length) return;
    var current = sections[0];
    var y = window.scrollY + 140;
    sections.forEach(function (s) {
      if (s.offsetTop <= y) current = s;
    });
    links.forEach(function (a) {
      a.classList.toggle("active", a.getAttribute("data-target") === current.id);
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
