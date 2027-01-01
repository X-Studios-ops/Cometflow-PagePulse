/* Score badge card: sits at the end of the checks and gives an embeddable badge. */
(function () {
  "use strict";

  var SITE_URL = "https://cometflow-sitesage.pages.dev";

  function esc(s) {
    if (s == null) return "";
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function toast(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  function injectStyle() {
    if (document.getElementById("badgeStyles")) return;
    var st = document.createElement("style");
    st.id = "badgeStyles";
    st.textContent = [
      ".badge-card{position:relative;overflow:hidden;border-radius:22px;border:1px solid var(--border);background:var(--card);padding:24px;}",
      ".badge-card::before{content:\"\";position:absolute;inset:-40% -10% auto auto;width:340px;height:340px;border-radius:50%;background:radial-gradient(circle,var(--accent-glow),transparent 62%);opacity:.75;pointer-events:none;}",
      ".badge-card-inner{position:relative;}",
      ".badge-card h3{margin:0 0 6px;font-family:var(--font-display);font-size:20px;letter-spacing:-0.02em;color:var(--text);}",
      ".badge-card p.badge-sub{margin:0 0 18px;color:var(--muted);font-size:14px;line-height:1.55;max-width:600px;}",
      ".badge-preview{display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding:20px 16px;border-radius:16px;border:1px solid var(--border);background:radial-gradient(120% 140% at 0% 0%, var(--accent-soft), transparent 55%), var(--bg-soft);margin-bottom:16px;}",
      ".badge-preview img{display:block;max-width:100%;height:auto;border-radius:16px;box-shadow:0 18px 40px -20px rgba(0,0,0,.55);}",
      ".badge-preview .badge-note{font-size:12px;color:var(--muted);}",
      ".badge-code{width:100%;box-sizing:border-box;min-height:76px;padding:12px 14px;border-radius:12px;border:1px solid var(--border);background:var(--bg-soft);color:var(--text);font-family:var(--font-mono);font-size:12px;line-height:1.5;resize:vertical;margin-bottom:12px;}",
      ".badge-actions{display:flex;flex-wrap:wrap;gap:10px;}",
      ".badge-actions button{cursor:pointer;}",
      ".badge-empty{font-size:13.5px;color:var(--muted);}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function gradeFor(avg) {
    if (avg >= 95) return "A+";
    if (avg >= 90) return "A";
    if (avg >= 80) return "B";
    if (avg >= 65) return "C";
    if (avg >= 50) return "D";
    return "F";
  }

  var badgeToken = 0;

  function buildCard() {
    var actionsRow = document.getElementById("downloadJsonBtn");
    if (!actionsRow) return null;
    var anchor = actionsRow.closest(".actions-row");
    if (!anchor) return null;
    var wrap = anchor.parentElement;
    if (!wrap) return null;
    var existing = document.getElementById("sec-badge");
    if (existing) return existing;

    var section = document.createElement("section");
    section.id = "sec-badge";
    section.className = "section section--report";
    section.innerHTML =
      '<div class="container">' +
        '<div class="badge-card">' +
          '<div class="badge-card-inner">' +
            '<h3>Show your score badge on your site</h3>' +
            '<p class="badge-sub">A live badge made by checking this page. Paste the code on your website so visitors see how it scored.</p>' +
            '<div id="badgePreview" class="badge-preview"></div>' +
            '<textarea id="badgeCode" class="badge-code" readonly aria-label="Badge embed code"></textarea>' +
            '<div class="badge-actions">' +
              '<button type="button" id="badgeCopyHtml" class="btn-secondary">Copy HTML</button>' +
              '<button type="button" id="badgeCopyMd" class="btn-secondary">Copy Markdown</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    wrap.parentNode.insertBefore(section, wrap.nextSibling);

    document.getElementById("badgeCopyHtml").addEventListener("click", function () {
      copyText(document.getElementById("badgeCode").value, "Badge HTML copied");
    });
    document.getElementById("badgeCopyMd").addEventListener("click", function () {
      var md = document.getElementById("badgeCode").getAttribute("data-md") || "";
      copyText(md, "Badge Markdown copied");
    });
    return section;
  }

  function copyText(text, okMsg) {
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, function () { toast("Copy failed"); });
        return;
      }
    } catch (e) {}
    toast("Copy failed");
  }

  function renderBadge() {
    var section = document.getElementById("sec-badge");
    if (!section) return;
    var preview = document.getElementById("badgePreview");
    var code = document.getElementById("badgeCode");
    var pageUrl = SITE_URL;
    var hasReport = false;
    try {
      hasReport = !!(typeof lastResult !== "undefined" && lastResult && lastResult.url);
      if (hasReport) pageUrl = lastResult.url;
    } catch (e) { hasReport = false; }
    if (!hasReport) {
      preview.innerHTML = '<span class="badge-empty">The badge needs at least one measured score. Run a check first.</span>';
      code.value = "";
      code.setAttribute("data-md", "");
      return;
    }
    var token = ++badgeToken;
    var strategy = "mobile";
    try {
      if (typeof lastResult !== "undefined" && lastResult && lastResult.strategy === "desktop") strategy = "desktop";
    } catch (e) {}
    var badgeSrc = SITE_URL + "/api/badge?url=" + encodeURIComponent(pageUrl) + "&strategy=" + encodeURIComponent(strategy);
    var alt = "Cometflow SiteSage score badge for " + pageUrl;
    preview.innerHTML = '<img src="' + esc(badgeSrc) + '" width="320" height="88" alt="' + esc(alt) + '" />' +
      '<span class="badge-note" id="badgeScoreCaption">Live badge with this page\'s score.</span>';
    var html = '<a href="' + esc(SITE_URL) + '" target="_blank" rel="noopener">' +
      '<img src="' + esc(badgeSrc) + '" width="320" height="88" alt="' + esc(alt) + '" /></a>';
    var md = '[![Cometflow SiteSage score badge](' + badgeSrc + ')](' + SITE_URL + ')';
    code.value = html;
    code.setAttribute("data-md", md);
    fetch(badgeSrc + "&format=json").then(function (res) {
      if (!res.ok) throw new Error("badge");
      return res.json();
    }).then(function (data) {
      if (token !== badgeToken) return;
      var n = Number(data && data.score);
      if (!isFinite(n)) return;
      var g = (data && data.grade) || gradeFor(n);
      var cap = document.getElementById("badgeScoreCaption");
      if (cap) cap.textContent = "Live badge with this page's score: " + n + " / 100 · Grade " + g;
      var img = preview.querySelector("img");
      if (img) img.alt = "Cometflow SiteSage score badge: " + n + " / 100, Grade " + g + ", for " + pageUrl;
    }).catch(function () {
      if (token !== badgeToken) return;
      var cap = document.getElementById("badgeScoreCaption");
      if (cap) cap.textContent = "Live badge with this page's score.";
      var img = preview.querySelector("img");
      if (img) img.alt = "Cometflow SiteSage score badge: " + n + " / 100, Grade " + g + ", for " + pageUrl;
    });
  }

  function init() {
    injectStyle();
    buildCard();
    renderBadge();
    var results = document.getElementById("results");
    if (results && window.MutationObserver) {
      var obs = new MutationObserver(function () {
        if (!results.classList.contains("hidden")) setTimeout(renderBadge, 50);
      });
      obs.observe(results, { attributes: true, attributeFilter: ["class"] });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
