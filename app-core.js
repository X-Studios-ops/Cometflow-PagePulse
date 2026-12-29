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
const quickWinsEl = $("#quickWins");
const fixSearchEl = $("#fixSearch");
const googlePreviewEl = $("#googlePreview");
const socialPreviewEl = $("#socialPreview");
const gradeBadgeEl = $("#gradeBadge");
const miniHeader = $("#miniHeader");
const miniScore = $("#miniScore");
const miniGrade = $("#miniGrade");
const miniUrl = $("#miniUrl");
const manualReviewBtn = $("#manualReviewBtn");
const devicePreviewEl = $("#devicePreview");
const aiReadinessEl = $("#aiReadiness");
const pagesCountEl = $("#pagesCount");

manualReviewBtn.href = CONTACT_LINK;

let lastResult = null;
let allFixes = [];
let currentFilter = "all";
let currentSearch = "";
let currentDevice = "mobile";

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
  return String(s).replace(/[&<>\"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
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
  div.className = "site-check " + (ok === true ? "ok" : ok === false ? "fail" : "na");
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

// Reuse original renderSiteChecks (abbreviated import by keeping full). We'll keep full from original.
function renderSiteChecks(data) {
  siteChecksEl.innerHTML = "";
  if (!data) {
    siteChecksEl.innerHTML = `<p class="panel-sub">Site check unavailable.</p>`;
    return;
  }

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

  const httpsRows = [];
  const h = data.https || {};
  httpsRows.push(siteCheckRow("Final URL is HTTPS", h.finalIsHttps ? "Yes" : "No", !!h.finalIsHttps, data.finalUrl));
  httpsRows.push(siteCheckRow("HTTP redirects to HTTPS", h.httpRedirectsToHttps ? "Yes" : "No", !!h.httpRedirectsToHttps, ""));
  httpsRows.push(siteCheckRow("Certificate valid", h.certificateValid ? "Yes" : "No", !!h.certificateValid, ""));
  siteChecksEl.appendChild(siteCheckGroup("HTTPS / SSL", httpsRows));

  const m = data.mobile || {};
  const mobileRows = [];
  mobileRows.push(siteCheckRow("Viewport meta", m.viewportPresent ? "Present" : "Missing", !!m.viewportPresent, m.viewportContent || ""));
  mobileRows.push(siteCheckRow("Viewport sane", m.sane ? "Yes" : "No", !!m.sane, "width=device-width expected"));
  siteChecksEl.appendChild(siteCheckGroup("Mobile", mobileRows));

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

  const im = data.images || {};
  const imgRows = [];
  imgRows.push(siteCheckRow("Total images", String(im.total || 0), true, ""));
  imgRows.push(siteCheckRow("Missing alt text", String(im.missingAlt || 0), (im.missingAlt || 0) === 0, (im.missingAlt || 0) + " of " + (im.total || 0)));
  siteChecksEl.appendChild(siteCheckGroup("Images", imgRows));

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

  const c = data.caching || {};
  const cacheRows = [];
  cacheRows.push(siteCheckRow("Cache-Control", c.cacheControl ? "Present" : "Missing", !!c.cacheControl, c.cacheControl || ""));
  cacheRows.push(siteCheckRow("Content-Encoding", c.contentEncoding ? "Present" : "Missing", !!c.contentEncoding, c.contentEncoding || ""));
  siteChecksEl.appendChild(siteCheckGroup("Caching & compression", cacheRows));

  const fileRows = [];
  fileRows.push(siteCheckRow("sitemap.xml", data.sitemap && data.sitemap.present ? "Present" : "Missing", !!(data.sitemap && data.sitemap.present), data.sitemap && data.sitemap.url ? data.sitemap.url : ""));
  fileRows.push(siteCheckRow("Favicon", data.favicon && data.favicon.present ? "Present" : "Missing", !!(data.favicon && data.favicon.present), data.favicon && data.favicon.url ? data.favicon.url : ""));
  fileRows.push(siteCheckRow("robots.txt", data.robots && data.robots.present ? "Present" : "Missing", !!(data.robots && data.robots.present), data.robots && data.robots.url ? data.robots.url : ""));
  if (data.robots && data.robots.present) {
    fileRows.push(siteCheckRow("robots.txt blocks page", data.robots.blocksPage ? "Yes" : "No", !data.robots.blocksPage, ""));
  }
  siteChecksEl.appendChild(siteCheckGroup("Site files", fileRows));

  const og = data.openGraph || {};
  const ogRows = [];
  ogRows.push(siteCheckRow("Open Graph title", og.title ? "Present" : "Missing", !!og.title, og.title || ""));
  ogRows.push(siteCheckRow("Open Graph description", og.description ? "Present" : "Missing", !!og.description, og.description || ""));
  ogRows.push(siteCheckRow("Open Graph image", og.image ? "Present" : "Missing", !!og.image, og.image || ""));
  siteChecksEl.appendChild(siteCheckGroup("Open Graph", ogRows));

  const sd = data.structuredData || {};
  const sdRows = [];
  sdRows.push(siteCheckRow("JSON-LD blocks", String(sd.count || 0), true, (sd.types || []).join(", ")));
  if (sd.failed) {
    const div = document.createElement("div");
    div.className = "site-check fail";
    div.innerHTML = `<span class="label">Invalid JSON-LD</span><span class="value">${esc(sd.failed)}</span>`;
    sdRows.push(div);
  }
  if (sd.blocks && sd.blocks.length) {
    sd.blocks.forEach((b) => {
      if (b.ok) return;
      const div = document.createElement("div");
      div.className = "site-check fail";
      div.innerHTML = `<span class="label">JSON-LD parse error</span><span class="value">${esc(b.error || "invalid")}</span>`;
      sdRows.push(div);
    });
  }
  siteChecksEl.appendChild(siteCheckGroup("Structured data", sdRows));

  const ts = data.techSignals || {};
  const tsRows = [];
  tsRows.push(siteCheckRow("Server", ts.server ? "Present" : "Not sent", !!ts.server, ts.server || ""));
  tsRows.push(siteCheckRow("CDN headers", (ts.cdn && ts.cdn.length) ? (ts.cdn.length + " found") : "None", !!(ts.cdn && ts.cdn.length), (ts.cdn || []).map((c) => c.header).join(", ")));
  tsRows.push(siteCheckRow("Analytics / tags", (ts.analytics && ts.analytics.length) ? ts.analytics.join(", ") : "None found", true, ""));
  tsRows.push(siteCheckRow("Generator", ts.generator ? "Present" : "Not set", !!ts.generator, ts.generator || ""));
  tsRows.push(siteCheckRow("Framework hints", (ts.frameworkHints && ts.frameworkHints.length) ? ts.frameworkHints.join(", ") : "None", true, "hints only"));
  tsRows.push(siteCheckRow("HTTP protocol", ts.protocol ? ts.protocol : "Not exposed", !!ts.protocol, ts.protocol ? "" : (ts.protocolNote || "")));
  siteChecksEl.appendChild(siteCheckGroup("Tech signals", tsRows));

  const hq = data.hstsQuality || {};
  const hstsRows = [];
  hstsRows.push(siteCheckRow("HSTS max-age", hq.present ? (hq.maxAge != null ? hq.maxAge + " s" : "Missing") : "Not present", !!hq.longEnough, hq.longEnough ? "long enough" : (hq.present ? "too short" : "")));
  hstsRows.push(siteCheckRow("includeSubDomains", hq.includeSubDomains ? "Yes" : "No", !!hq.includeSubDomains, ""));
  hstsRows.push(siteCheckRow("preload", hq.preload ? "Yes" : "No", !!hq.preload, ""));
  siteChecksEl.appendChild(siteCheckGroup("HSTS quality", hstsRows));

  const ck = data.cookies || {};
  const ckRows = [];
  ckRows.push(siteCheckRow("Set-Cookie count", String(ck.total || 0), true, ""));
  ckRows.push(siteCheckRow("Unsafe cookies", (ck.unsafe && ck.unsafe.length) ? (ck.unsafe.length + " unsafe") : "None", !(ck.unsafe && ck.unsafe.length), (ck.unsafe || []).map((c) => c.name + " (Secure=" + c.secure + ", SameSite=" + c.sameSite + ")").join(", ")));
  siteChecksEl.appendChild(siteCheckGroup("Cookie safety", ckRows));

  const cc = data.canonicalConsistency || {};
  const ccRows = [];
  ccRows.push(siteCheckRow("Canonical present", cc.present ? "Yes" : "No", !!cc.present, cc.canonical || ""));
  ccRows.push(siteCheckRow("Canonical matches final URL", cc.present ? (cc.matchesFinal ? "Yes" : "No") : "n/a", cc.present ? !!cc.matchesFinal : null, cc.finalUrl || ""));
  siteChecksEl.appendChild(siteCheckGroup("Canonical & trailing slash", ccRows));

  const lv = data.langValidity || {};
  const langRows = [];
  langRows.push(siteCheckRow("Lang value", lv.present ? lv.value : "Missing", lv.present ? !!lv.valid : false, lv.valid === null ? "" : (lv.valid ? "looks valid" : "looks invalid")));
  siteChecksEl.appendChild(siteCheckGroup("Language", langRows));

  const dup = (data.seo && data.seo.duplicates) || {};
  const dupRows = [];
  dupRows.push(siteCheckRow("title tags", String(dup.titleCount != null ? dup.titleCount : 0), (dup.titleCount || 0) <= 1, ""));
  dupRows.push(siteCheckRow("meta description tags", String(dup.metaDescriptionCount != null ? dup.metaDescriptionCount : 0), (dup.metaDescriptionCount || 0) <= 1, ""));
  dupRows.push(siteCheckRow("canonical tags", String(dup.canonicalCount != null ? dup.canonicalCount : 0), (dup.canonicalCount || 0) <= 1, ""));
  dupRows.push(siteCheckRow("h1 tags", String(dup.h1Count != null ? dup.h1Count : (data.seo && data.seo.h1Count)), (data.seo && data.seo.h1Count) === 1, ""));
  siteChecksEl.appendChild(siteCheckGroup("Duplicate tags", dupRows));

  const cert = data.certificate || {};
  const certRows = [];
  certRows.push(siteCheckRow("Certificate details", cert.checked ? "Checked" : "Not checked", cert.checked ? true : null, cert.reason || ""));
  if (cert.checked) {
    certRows.push(siteCheckRow("Days until expiry", cert.daysUntilExpiry != null ? String(cert.daysUntilExpiry) : "n/a", (cert.daysUntilExpiry || 0) > 0, ""));
    certRows.push(siteCheckRow("Issuer", cert.issuer || "n/a", !!cert.issuer, ""));
    certRows.push(siteCheckRow("TLS version", cert.tlsVersion || "n/a", !!cert.tlsVersion, ""));
  }
  siteChecksEl.appendChild(siteCheckGroup("HTTPS certificate", certRows));

  if (data.mixedContent) {
    const mc = data.mixedContent;
    const mcRows = [];
    mcRows.push(siteCheckRow("Mixed content items", String(mc.count || 0), (mc.count || 0) === 0, (mc.examples || []).join(", ")));
    siteChecksEl.appendChild(siteCheckGroup("Mixed content", mcRows));
  }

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

