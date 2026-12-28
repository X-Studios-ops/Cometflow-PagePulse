const CONTACT_LINK = "mailto:cometflowspaceofficial@gmail.com";

const $ = (sel) => document.querySelector(sel);

const form = $("#checkForm");
const urlInput = $("#urlInput");
const checkBtn = $("#checkBtn");
const progress = $("#progress");
const progressFill = $("#progressFill");
const progressText = $("#progressText");
const errorBox = $("#errorBox");
const results = $("#results");
const overallScoreEl = $("#overallScore");
const scoreRingWrap = document.querySelector(".score-ring-wrap");
const ringFill = document.querySelector(".ring-fill");
const scoreSummary = $("#scoreSummary");
const scoreUrl = $("#scoreUrl");
const metricsEl = $("#metrics");
const siteChecksEl = $("#siteChecks");
const fixListEl = $("#fixList");
const manualReviewBtn = $("#manualReviewBtn");

manualReviewBtn.href = CONTACT_LINK;

// Dark mode toggle
const themeToggle = $("#themeToggle");
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const label = themeToggle.querySelector(".toggle-label");
  const icon = themeToggle.querySelector(".toggle-icon");
  if (label) label.textContent = theme === "dark" ? "Light" : "Dark";
  if (icon) icon.textContent = theme === "dark" ? "☀" : "☾";
  try { localStorage.setItem("theme", theme); } catch (e) {}
}
(function initTheme() {
  let t = null;
  try { t = localStorage.getItem("theme"); } catch (e) {}
  if (!t) {
    t = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  applyTheme(t);
})();
themeToggle.addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme");
  applyTheme(cur === "dark" ? "light" : "dark");
});

function normalizeUrl(raw) {
  let v = (raw || "").trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  try {
    const u = new URL(v);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname) return null;
    return u.toString();
  } catch (e) {
    return null;
  }
}

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.remove("hidden");
}
function hideError() {
  errorBox.classList.add("hidden");
  errorBox.textContent = "";
}

function setProgress(pct, text) {
  progress.classList.remove("hidden");
  progressFill.style.width = pct + "%";
  progressText.textContent = text;
}

function scoreClass(n) {
  if (n >= 90) return "green";
  if (n >= 50) return "yellow";
  return "red";
}

function esc(s) {
  if (s == null) return "";
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function setRing(score) {
  const n = Math.max(0, Math.min(100, Number(score) || 0));
  const circumference = 326.73;
  const offset = circumference * (1 - n / 100);
  if (ringFill) ringFill.style.strokeDashoffset = offset;
  if (scoreRingWrap) {
    scoreRingWrap.classList.remove("green", "yellow", "red");
    scoreRingWrap.classList.add(scoreClass(n));
  }
}

async function runPsi(url, strategy) {
  const res = await fetch("/api/psi?url=" + encodeURIComponent(url) + "&strategy=" + encodeURIComponent(strategy));
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = j.error || ""; } catch (e) { detail = await res.text(); }
    const err = new Error(detail || ("PageSpeed request failed (" + res.status + ")"));
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function runSiteCheck(url) {
  const res = await fetch("/api/check?url=" + encodeURIComponent(url));
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = j.error || ""; } catch (e) { detail = await res.text(); }
    const err = new Error(detail || ("Site check failed (" + res.status + ")"));
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function renderMetrics(lhr) {
  metricsEl.innerHTML = "";
  const audits = lhr.audits || {};
  const metricDefs = [
    { id: "first-contentful-paint", label: "First Contentful Paint" },
    { id: "largest-contentful-paint", label: "Largest Contentful Paint" },
    { id: "total-blocking-time", label: "Total Blocking Time" },
    { id: "cumulative-layout-shift", label: "Cumulative Layout Shift" },
    { id: "speed-index", label: "Speed Index" },
    { id: "interactive", label: "Time to Interactive" },
  ];
  metricDefs.forEach((m) => {
    const a = audits[m.id];
    const div = document.createElement("div");
    div.className = "metric" + (a && a.displayValue ? "" : " na");
    const val = a && a.displayValue ? a.displayValue : "n/a";
    div.innerHTML = `<span class="metric-label">${esc(m.label)}</span><span class="metric-value">${esc(val)}</span>`;
    metricsEl.appendChild(div);
  });
}

function siteCheckRow(label, value, ok, extra) {
  const div = document.createElement("div");
  div.className = "site-check " + (ok ? "ok" : "fail");
  div.innerHTML = `<span class="label">${esc(label)}</span><span class="value">${esc(value)}</span>${extra ? `<span class="extra">${esc(extra)}</span>` : ""}`;
  return div;
}

function siteCheckGroup(title, rows) {
  const wrap = document.createElement("div");
  wrap.className = "site-check-group";
  const h = document.createElement("h4");
  h.textContent = title;
  wrap.appendChild(h);
  rows.forEach((r) => wrap.appendChild(r));
  return wrap;
}

function renderSiteChecks(data) {
  siteChecksEl.innerHTML = "";
  if (!data) {
    siteChecksEl.innerHTML = `<p class="panel-sub">Site check unavailable.</p>`;
    return;
  }

  // Response & redirect
  const respRows = [];
  respRows.push(siteCheckRow("HTTP status", String(data.response && data.response.status), (data.response && data.response.status) < 400, data.response && data.response.contentType));
  respRows.push(siteCheckRow("TTFB", (data.response && data.response.ttfbMs) + " ms", (data.response && data.response.ttfbMs) < 1000, "Time to first byte"));
  respRows.push(siteCheckRow("HTML size", (data.response && data.response.htmlSizeKb) + " KB", true, ""));
  respRows.push(siteCheckRow("Redirect hops", String(data.redirect && data.redirect.hops), !(data.redirect && data.redirect.loop), (data.redirect && data.redirect.chain || []).join(" → ")));
  if (data.redirect && data.redirect.loop) {
    const div = document.createElement("div");
    div.className = "site-check fail";
    div.innerHTML = `<span class="label">Redirect loop</span><span class="value">Detected</span>`;
    respRows.push(div);
  }
  siteChecksEl.appendChild(siteCheckGroup("Response & redirects", respRows));

  // HTTPS
  const httpsRows = [];
  const h = data.https || {};
  httpsRows.push(siteCheckRow("Final URL is HTTPS", h.finalIsHttps ? "Yes" : "No", !!h.finalIsHttps, data.finalUrl));
  httpsRows.push(siteCheckRow("HTTP redirects to HTTPS", h.httpRedirectsToHttps ? "Yes" : "No", !!h.httpRedirectsToHttps, ""));
  httpsRows.push(siteCheckRow("Certificate valid", h.certificateValid ? "Yes" : "No", !!h.certificateValid, ""));
  siteChecksEl.appendChild(siteCheckGroup("HTTPS / SSL", httpsRows));

  // Mobile
  const m = data.mobile || {};
  const mobileRows = [];
  mobileRows.push(siteCheckRow("Viewport meta", m.viewportPresent ? "Present" : "Missing", !!m.viewportPresent, m.viewportContent || ""));
  mobileRows.push(siteCheckRow("Viewport sane", m.sane ? "Yes" : "No", !!m.sane, "width=device-width expected"));
  siteChecksEl.appendChild(siteCheckGroup("Mobile", mobileRows));

  // On-page SEO
  const s = data.seo || {};
  const seoRows = [];
  seoRows.push(siteCheckRow("Title", s.title ? "Present" : "Missing", !!s.title && s.titleLength >= 30 && s.titleLength <= 60, (s.titleLength || 0) + " chars" + (s.title ? " — " + s.title : "")));
  seoRows.push(siteCheckRow("Meta description", s.description ? "Present" : "Missing", !!s.description && s.descriptionLength >= 120 && s.descriptionLength <= 160, (s.descriptionLength || 0) + " chars"));
  seoRows.push(siteCheckRow("Single h1", s.h1Count === 1 ? "Yes" : (s.h1Count + " found"), s.h1Count === 1, ""));
  if (s.headingIssues && s.headingIssues.length) {
    s.headingIssues.forEach((iss) => {
      const div = document.createElement("div");
      div.className = "site-check fail";
      div.innerHTML = `<span class="label">Heading issue</span><span class="value">${esc(iss)}</span>`;
      seoRows.push(div);
    });
  }
  seoRows.push(siteCheckRow("Canonical", s.canonical ? "Present" : "Missing", !!s.canonical, s.canonical || ""));
  seoRows.push(siteCheckRow("Lang attribute", s.lang ? "Present" : "Missing", !!s.lang, s.lang || ""));
  seoRows.push(siteCheckRow("Robots noindex", s.noindex ? "Yes (noindex)" : "No", !s.noindex, ""));
  siteChecksEl.appendChild(siteCheckGroup("On-page SEO", seoRows));

  // Images
  const im = data.images || {};
  const imgRows = [];
  imgRows.push(siteCheckRow("Total images", String(im.total || 0), true, ""));
  imgRows.push(siteCheckRow("Missing alt text", String(im.missingAlt || 0), (im.missingAlt || 0) === 0, (im.missingAlt || 0) + " of " + (im.total || 0)));
  siteChecksEl.appendChild(siteCheckGroup("Images", imgRows));

  // Security headers
  const headers = data.securityHeaders || {};
  const secRows = [];
  const headerList = [
    ["HSTS", headers.hsts],
    ["CSP", headers.csp],
    ["X-Content-Type-Options", headers.xContentTypeOptions],
    ["X-Frame-Options", headers.xFrameOptions],
    ["Referrer-Policy", headers.referrerPolicy],
  ];
  headerList.forEach(([name, info]) => {
    const ok = !!(info && info.present);
    secRows.push(siteCheckRow(name, ok ? "Present" : "Missing", ok, ok && info.value ? info.value : ""));
  });
  siteChecksEl.appendChild(siteCheckGroup("Security headers", secRows));

  // Caching
  const c = data.caching || {};
  const cacheRows = [];
  cacheRows.push(siteCheckRow("Cache-Control", c.cacheControl ? "Present" : "Missing", !!c.cacheControl, c.cacheControl || ""));
  cacheRows.push(siteCheckRow("Content-Encoding", c.contentEncoding ? "Present" : "Missing", !!c.contentEncoding, c.contentEncoding || ""));
  siteChecksEl.appendChild(siteCheckGroup("Caching & compression", cacheRows));

  // Site files
  const fileRows = [];
  fileRows.push(siteCheckRow("sitemap.xml", data.sitemap && data.sitemap.present ? "Present" : "Missing", !!(data.sitemap && data.sitemap.present), data.sitemap && data.sitemap.url ? data.sitemap.url : ""));
  fileRows.push(siteCheckRow("Favicon", data.favicon && data.favicon.present ? "Present" : "Missing", !!(data.favicon && data.favicon.present), data.favicon && data.favicon.url ? data.favicon.url : ""));
  fileRows.push(siteCheckRow("robots.txt", data.robots && data.robots.present ? "Present" : "Missing", !!(data.robots && data.robots.present), data.robots && data.robots.url ? data.robots.url : ""));
  if (data.robots && data.robots.present) {
    fileRows.push(siteCheckRow("robots.txt blocks page", data.robots.blocksPage ? "Yes" : "No", !data.robots.blocksPage, ""));
  }
  siteChecksEl.appendChild(siteCheckGroup("Site files", fileRows));

  // Open Graph
  const og = data.openGraph || {};
  const ogRows = [];
  ogRows.push(siteCheckRow("Open Graph title", og.title ? "Present" : "Missing", !!og.title, og.title || ""));
  ogRows.push(siteCheckRow("Open Graph description", og.description ? "Present" : "Missing", !!og.description, og.description || ""));
  ogRows.push(siteCheckRow("Open Graph image", og.image ? "Present" : "Missing", !!og.image, og.image || ""));
  siteChecksEl.appendChild(siteCheckGroup("Open Graph", ogRows));

  // Mixed content
  if (data.mixedContent) {
    const mc = data.mixedContent;
    const mcRows = [];
    mcRows.push(siteCheckRow("Mixed content items", String(mc.count || 0), (mc.count || 0) === 0, (mc.examples || []).join(", ")));
    siteChecksEl.appendChild(siteCheckGroup("Mixed content", mcRows));
  }

  // Broken links
  const brokenRows = [];
  const total = data.totalLinks || 0;
  const checked = data.checkedLinks || 0;
  const brokenCount = (data.brokenLinks || []).length;
  brokenRows.push(siteCheckRow("Broken links", brokenCount === 0 ? "None" : brokenCount + " broken", brokenCount === 0, "Checked " + checked + " of " + total + " links"));
  siteChecksEl.appendChild(siteCheckGroup("Broken links", brokenRows));

  if (data.brokenLinks && data.brokenLinks.length) {
    const wrap = document.createElement("div");
    wrap.className = "site-check-group";
    const h = document.createElement("h4");
    h.textContent = "Broken link details";
    wrap.appendChild(h);
    data.brokenLinks.forEach((b) => {
      const div = document.createElement("div");
      div.className = "site-check fail";
      div.innerHTML = `<span class="label">${esc(b.url)}</span><span class="value">${esc(b.status || b.error || "error")}</span>`;
      wrap.appendChild(div);
    });
    siteChecksEl.appendChild(wrap);
  }
}

function renderFixes(lhr) {
  fixListEl.innerHTML = "";
  if (!lhr) {
    fixListEl.innerHTML = `<p class="panel-sub">PageSpeed results unavailable, so no audits to show.</p>`;
    return;
  }
  const cats = lhr.categories || {};
  const audits = lhr.audits || {};
  const failedByCat = {};
  Object.keys(cats).forEach((key) => {
    const cat = cats[key];
    if (!cat || !cat.auditRefs) return;
    const failed = [];
    cat.auditRefs.forEach((ref) => {
      const a = audits[ref.id];
      if (!a) return;
      if (a.score === null || a.score === undefined) return;
      if (a.scoreDisplayMode === "informative") return;
      if (a.score >= 1) return;
      failed.push({ id: ref.id, audit: a, weight: ref.weight || 0 });
    });
    failed.sort((x, y) => (x.audit.score - y.audit.score) || (y.weight - x.weight));
    if (failed.length) failedByCat[key] = { title: cat.title, failed };
  });

  const catOrder = ["performance", "accessibility", "best-practices", "seo"];
  let any = false;
  catOrder.forEach((key) => {
    const g = failedByCat[key];
    if (!g) return;
    any = true;
    g.failed.forEach((f) => {
      const a = f.audit;
      const item = document.createElement("details");
      item.className = "fix-item";
      const title = a.title || f.id;
      const scorePct = a.score == null ? "" : Math.round(a.score * 100);
      const plain = plainLanguageFix(f.id, a);
      const prompt = buildFixPrompt(f.id, a, scoreUrl.textContent);
      item.innerHTML = `
        <summary><span class="fix-cat">${esc(g.title)}</span> ${esc(title)} ${scorePct !== "" ? "(" + scorePct + "%)" : ""}</summary>
        <div class="fix-body">
          <p class="fix-desc">${esc(a.description || "")}</p>
          <p class="fix-plain"><strong>Fix:</strong> ${esc(plain)}</p>
          <div class="fix-actions">
            <button type="button" class="copy-prompt-btn">Copy fix prompt</button>
          </div>
        </div>
      `;
      const btn = item.querySelector(".copy-prompt-btn");
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(prompt);
          btn.textContent = "Copied!";
          setTimeout(() => (btn.textContent = "Copy fix prompt"), 1500);
        } catch (e) {
          btn.textContent = "Copy failed";
        }
      });
      fixListEl.appendChild(item);
    });
  });

  if (!any) {
    fixListEl.innerHTML = `<p class="panel-sub">No failed audits found. Nice work!</p>`;
  }
}

function plainLanguageFix(id, audit) {
  const dv = audit.displayValue ? " (" + audit.displayValue + ")" : "";
  const map = {
    "first-contentful-paint": "Make the page show content faster. Reduce render-blocking resources and server response time.",
    "largest-contentful-paint": "Speed up the largest visible element. Optimize images and server response time.",
    "total-blocking-time": "Reduce long JavaScript tasks that block the main thread.",
    "cumulative-layout-shift": "Prevent layout jumps by setting image dimensions and avoiding late-injected content.",
    "speed-index": "Show content faster by reducing render-blocking resources.",
    "interactive": "Make the page interactive sooner by reducing JavaScript execution.",
  };
  if (map[id]) return map[id] + dv;
  if (audit.description) {
    const text = String(audit.description).replace(/<[^>]*>/g, "").trim();
    return "Address this issue: " + text.slice(0, 180) + (text.length > 180 ? "…" : "");
  }
  return "Review and fix this issue.";
}

function buildFixPrompt(id, audit, url) {
  const title = audit.title || id;
  const desc = String(audit.description || "").replace(/<[^>]*>/g, "").trim();
  return [
    "Fix this website issue for the page: " + url,
    "",
    "Issue: " + title,
    desc ? "Details: " + desc : "",
    audit.displayValue ? "Measured value: " + audit.displayValue : "",
    "",
    "Please provide concrete code changes and steps to resolve this issue.",
  ].filter(Boolean).join("\n");
}

function renderPsi(data, url) {
  const lhr = data.lighthouseResult;
  if (!lhr) throw new Error("No Lighthouse result returned.");

  const cats = lhr.categories || {};
  const scores = {
    performance: cats.performance ? Math.round((cats.performance.score || 0) * 100) : 0,
    accessibility: cats.accessibility ? Math.round((cats.accessibility.score || 0) * 100) : 0,
    "best-practices": cats["best-practices"] ? Math.round((cats["best-practices"].score || 0) * 100) : 0,
    seo: cats.seo ? Math.round((cats.seo.score || 0) * 100) : 0,
  };
  const avg = Math.round((scores.performance + scores.accessibility + scores["best-practices"] + scores.seo) / 4);

  overallScoreEl.textContent = avg;
  setRing(avg);
  scoreSummary.textContent = "Overall score " + avg + " / 100";
  scoreUrl.textContent = (data.id || url);

  document.querySelectorAll(".score-card").forEach((card) => {
    const key = card.getAttribute("data-cat");
    const n = scores[key];
    card.querySelector(".card-num").textContent = n;
    card.classList.remove("green", "yellow", "red");
    card.classList.add(scoreClass(n));
    const status = card.querySelector(".card-status");
    status.textContent = n >= 90 ? "Good" : n >= 50 ? "Needs work" : "Poor";
  });

  renderMetrics(lhr);
  renderFixes(lhr);
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideError();
  results.classList.add("hidden");

  const url = normalizeUrl(urlInput.value);
  if (!url) {
    showError("Please enter a valid URL.");
    return;
  }

  const strategy = (form.querySelector('input[name="strategy"]:checked') || {}).value || "mobile";

  checkBtn.disabled = true;
  setProgress(10, "Checking…");

  let psiData = null;
  let psiErr = null;
  let siteData = null;
  let siteErr = null;

  const psiPromise = runPsi(url, strategy)
    .then((d) => { psiData = d; })
    .catch((err) => { psiErr = err; });

  const sitePromise = runSiteCheck(url)
    .then((d) => { siteData = d; })
    .catch((err) => { siteErr = err; });

  let progressVal = 10;
  const ticker = setInterval(() => {
    progressVal = Math.min(progressVal + 5, 90);
    setProgress(progressVal, "Checking…");
  }, 400);

  await Promise.all([psiPromise, sitePromise]);
  clearInterval(ticker);
  setProgress(100, "Done");

  if (siteData) renderSiteChecks(siteData);
  else siteChecksEl.innerHTML = `<p class="panel-sub">Site check failed: ${esc(siteErr ? siteErr.message : "unknown error")}</p>`;

  if (psiData) {
    try { renderPsi(psiData, url); }
    catch (err) { psiErr = err; }
  }

  if (!psiData && psiErr) {
    const msg = psiErr.message || "PageSpeed check failed.";
    fixListEl.innerHTML = `<p class="panel-sub">${esc(msg)}</p>`;
    metricsEl.innerHTML = "";
    overallScoreEl.textContent = "—";
    setRing(0);
    scoreSummary.textContent = "PageSpeed unavailable";
    scoreUrl.textContent = url;
    document.querySelectorAll(".score-card").forEach((c) => {
      c.querySelector(".card-num").textContent = "—";
      c.classList.remove("green", "yellow", "red");
      c.querySelector(".card-status").textContent = "";
    });
  }

  const errors = [];
  if (psiErr) errors.push("PageSpeed: " + (psiErr.message || "failed"));
  if (siteErr) errors.push("Site check: " + (siteErr.message || "failed"));
  if (errors.length === 2) {
    showError(errors.join(" | "));
  } else if (errors.length === 1) {
    const note = document.createElement("div");
    note.className = "error-box";
    note.style.background = "var(--accent-soft)";
    note.style.color = "var(--text)";
    note.style.borderColor = "var(--accent)";
    note.textContent = errors[0];
    results.prepend(note);
  }

  results.classList.remove("hidden");
  checkBtn.disabled = false;
  setTimeout(() => progress.classList.add("hidden"), 1200);
});

$("#savePdfBtn").addEventListener("click", () => window.print());
