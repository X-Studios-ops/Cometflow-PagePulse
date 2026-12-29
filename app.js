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

function renderPreviews(data, url) {
  if (!googlePreviewEl || !socialPreviewEl) return;
  googlePreviewEl.innerHTML = "";
  socialPreviewEl.innerHTML = "";

  const seo = (data && data.seo) || {};
  const og = (data && data.openGraph) || {};
  const finalUrl = (data && data.finalUrl) || url;
  let host = "";
  try { host = new URL(finalUrl).hostname; } catch (e) { host = finalUrl; }

  const title = seo.title || og.title || "Untitled page";
  const desc = seo.description || og.description || "No meta description found.";
  const path = finalUrl.replace(/^https?:\/\//, "");

  const g = document.createElement("div");
  g.className = "preview-google-inner";
  g.innerHTML = `
    <div class="pg-url">${esc(host)} › ${esc(path.length > 60 ? path.slice(0, 60) + "…" : path)}</div>
    <div class="pg-title">${esc(title)}</div>
    <div class="pg-desc">${esc(desc)}</div>
  `;
  googlePreviewEl.appendChild(g);

  const socialTitle = og.title || seo.title || "Untitled page";
  const socialDesc = og.description || seo.description || "No description found.";
  const socialImg = og.image || "";
  const socialSite = og.siteName || host;
  const s = document.createElement("div");
  s.className = "preview-social-inner";
  const imgHtml = socialImg
    ? `<img class="ps-img" src="${esc(socialImg)}" alt="" loading="lazy" onerror="this.style.display='none';this.parentElement.querySelector('.ps-img-fallback').classList.remove('hidden');" /><div class="ps-img ps-img-fallback hidden">Image failed to load</div>`
    : `<div class="ps-img ps-img--empty">No image</div>`;
  s.innerHTML = `
    ${imgHtml}
    <div class="ps-body">
      <div class="ps-site">${esc(socialSite)}</div>
      <div class="ps-title">${esc(socialTitle)}</div>
      <div class="ps-desc">${esc(socialDesc)}</div>
    </div>
  `;
  socialPreviewEl.appendChild(s);
}

// Device previews
function psiScreenshot(psiData) {
  const lhr = psiData && psiData.lighthouseResult;
  const audit = lhr && lhr.audits && lhr.audits["final-screenshot"];
  if (audit) {
    if (audit.details && audit.details.data) return audit.details.data;
    if (audit.details && Array.isArray(audit.details.items) && audit.details.items[0] && audit.details.items[0].data) return audit.details.items[0].data;
    if (audit.screenshot && audit.screenshot.data) return audit.screenshot.data;
  }
  if (lhr && lhr.fullPageScreenshot && lhr.fullPageScreenshot.screenshot && lhr.fullPageScreenshot.screenshot.data) return lhr.fullPageScreenshot.screenshot.data;
  return null;
}

function renderDevicePreviews(result) {
  if (!devicePreviewEl) return;
  const mobileShot = result && result.psiMobile ? psiScreenshot(result.psiMobile) : null;
  const desktopShot = result && result.psiDesktop ? psiScreenshot(result.psiDesktop) : null;
  const url = result ? result.url : "";
  devicePreviewEl.dataset.mobile = mobileShot || "";
  devicePreviewEl.dataset.desktop = desktopShot || "";
  devicePreviewEl.dataset.tablet = "https://s.wordpress.com/mshots/v1/" + encodeURIComponent(url) + "?w=768&h=1024";
  devicePreviewEl.dataset.url = url;
  drawDevice(currentDevice);
}

function drawDevice(device) {
  if (!devicePreviewEl) return;
  const mobileShot = devicePreviewEl.dataset.mobile || "";
  const desktopShot = devicePreviewEl.dataset.desktop || "";
  const tabletUrl = devicePreviewEl.dataset.tablet || "";
  const url = devicePreviewEl.dataset.url || "";
  let html = "";
  if (device === "mobile") {
    if (mobileShot) {
      html = `<div class="frame frame--phone"><div class="frame-screen"><img src="${esc(mobileShot)}" alt="Mobile screenshot of ${esc(url)}" /></div></div><p class="device-caption">Mobile capture from PageSpeed Insights.</p>`;
    } else {
      html = `<div class="frame frame--phone"><div class="frame-screen frame-screen--empty">Screenshot not available — PageSpeed did not return a mobile final screenshot.</div></div>`;
    }
  } else if (device === "tablet") {
    html = `<div class="frame frame--tablet"><div class="frame-screen"><img src="${esc(tabletUrl)}" alt="Tablet screenshot of ${esc(url)}" loading="lazy" onerror="this.style.display='none';this.parentElement.innerHTML='<div class=\\'frame-screen--empty\\'>Screenshot not available — capture failed or timed out.</div>';" /></div></div><p class="device-caption">Capture at 768px width via WordPress mshots. May take a moment to load.</p>`;
  } else {
    if (desktopShot) {
      html = `<div class="frame frame--laptop"><div class="frame-screen"><img src="${esc(desktopShot)}" alt="Desktop screenshot of ${esc(url)}" /></div><div class="frame-base"></div></div><p class="device-caption">Desktop capture from PageSpeed Insights.</p>`;
    } else {
      html = `<div class="frame frame--laptop"><div class="frame-screen frame-screen--empty">Screenshot not available — PageSpeed did not return a desktop final screenshot.</div><div class="frame-base"></div></div>`;
    }
  }
  devicePreviewEl.innerHTML = html;
}

document.querySelectorAll(".device-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".device-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentDevice = btn.getAttribute("data-device") || "mobile";
    drawDevice(currentDevice);
  });
});

// AI readiness render
function renderAiReadiness(ar) {
  if (!aiReadinessEl) return;
  if (!ar) {
    aiReadinessEl.innerHTML = `<p class="panel-sub">AI readiness unavailable.</p>`;
    return;
  }
  const bots = ar.bots || {};
  const botRows = ar.botList.map((bot) => {
    const r = bots[bot] || { status: "not mentioned", via: "default", rule: null };
    const statusClass = r.status === "blocked" ? "fail" : r.status === "allowed" ? "ok" : "na";
    const extra = r.via !== "explicit" ? (r.via === "wildcard" ? "via wildcard" : "not mentioned in robots.txt") : (r.rule || "");
    return `<div class="site-check ${statusClass}"><span class="label">${esc(bot)}</span><span class="value">${esc(r.status)}</span>${extra ? `<span class="extra">${esc(extra)}</span>` : ""}</div>`;
  }).join("");

  const llms = ar.llmsTxt || {};
  const llmsFull = ar.llmsFullTxt || {};
  const sem = ar.semantic || {};
  const idx = ar.indexability || {};

  const types = (ar.structuredTypes || []).length ? ar.structuredTypes.join(", ") : "None found";

  aiReadinessEl.innerHTML = `
    <div class="ai-verdict">${esc(ar.verdict || "")}</div>
    <div class="site-check-group">
      <h4>robots.txt AI bots</h4>
      ${botRows}
    </div>
    <div class="site-check-group">
      <h4>llms.txt</h4>
      <div class="site-check ${llms.present ? "ok" : "na"}"><span class="label">llms.txt</span><span class="value">${llms.present ? "Present" : "Missing"}</span>${llms.present ? `<span class="extra">${esc(llms.url)} (${llms.size} bytes)</span>` : ""}</div>
      <div class="site-check ${llmsFull.present ? "ok" : "na"}"><span class="label">llms-full.txt</span><span class="value">${llmsFull.present ? "Present" : "Missing"}</span>${llmsFull.present ? `<span class="extra">${esc(llmsFull.url)} (${llmsFull.size} bytes)</span>` : ""}</div>
    </div>
    <div class="site-check-group">
      <h4>Semantic HTML</h4>
      <div class="site-check ${sem.hasMain ? "ok" : "fail"}"><span class="label">main element</span><span class="value">${sem.hasMain ? "Present" : "Missing"}</span></div>
      <div class="site-check ${sem.hasArticle ? "ok" : "na"}"><span class="label">article element</span><span class="value">${sem.hasArticle ? "Present" : "Missing"}</span></div>
      <div class="site-check ${sem.hasHeader ? "ok" : "na"}"><span class="label">header element</span><span class="value">${sem.hasHeader ? "Present" : "Missing"}</span></div>
      <div class="site-check ${sem.hasNav ? "ok" : "na"}"><span class="label">nav element</span><span class="value">${sem.hasNav ? "Present" : "Missing"}</span></div>
      <div class="site-check"><span class="label">Headings</span><span class="value">${sem.headings || 0}</span><span class="extra">h1: ${sem.h1Count || 0}, h2: ${sem.h2Count || 0}, h3: ${sem.h3Count || 0}</span></div>
      <div class="site-check"><span class="label">Word count</span><span class="value">${sem.wordCount || 0}</span></div>
      <div class="site-check"><span class="label">Text-to-HTML ratio</span><span class="value">${sem.textToHtmlRatio || 0}%</span></div>
    </div>
    <div class="site-check-group">
      <h4>Structured data types</h4>
      <div class="site-check"><span class="label">Types found</span><span class="value">${esc(types)}</span></div>
    </div>
    <div class="site-check-group">
      <h4>Indexability</h4>
      <div class="site-check ${idx.noindex ? "fail" : "ok"}"><span class="label">noindex</span><span class="value">${idx.noindex ? "Yes (noindex)" : "No"}</span>${idx.metaRobots ? `<span class="extra">meta robots: ${esc(idx.metaRobots)}</span>` : ""}</div>
      <div class="site-check"><span class="label">X-Robots-Tag</span><span class="value">${idx.xRobotsTag ? esc(idx.xRobotsTag) : "Not set"}</span></div>
      <div class="site-check"><span class="label">Canonical</span><span class="value">${idx.canonical ? "Present" : "Missing"}</span>${idx.canonical ? `<span class="extra">${esc(idx.canonical)}</span>` : ""}</div>
    </div>
  `;
}

// Pages count render
function renderPagesCount(sm) {
  if (!pagesCountEl) return;
  if (!sm || !sm.present) {
    pagesCountEl.innerHTML = `<p class="panel-sub">No sitemap found. Page count not available.</p>`;
    return;
  }
  const sample = (sm.sample || []).map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a></li>`).join("");
  pagesCountEl.innerHTML = `
    <div class="site-check ok"><span class="label">Pages found</span><span class="value">${sm.count}</span><span class="extra">Sitemaps checked: ${sm.sitemapsChecked || 1}</span></div>
    ${sm.url ? `<div class="site-check"><span class="label">Sitemap URL</span><span class="value">${esc(sm.url)}</span></div>` : ""}
    ${sample ? `<div class="pages-sample"><h4>Sample URLs</h4><ul>${sample}</ul></div>` : ""}
  `;
}

function renderFixes(lhr) {
  fixListEl.innerHTML = "";
  quickWinsEl.innerHTML = "";
  quickWinsEl.classList.add("hidden");
  allFixes = [];
  if (!lhr) {
    fixListEl.innerHTML = `<p class="panel-sub">PageSpeed results unavailable, so no audits to show.</p>`;
    return;
  }
  const cats = lhr.categories || {};
  const audits = lhr.audits || {};
  const catOrder = ["performance", "accessibility", "best-practices", "seo"];
  catOrder.forEach((key) => {
    const cat = cats[key];
    if (!cat || !cat.auditRefs) return;
    cat.auditRefs.forEach((ref) => {
      const a = audits[ref.id];
      if (!a) return;
      if (a.score === null || a.score === undefined) return;
      if (a.scoreDisplayMode === "informative") return;
      if (a.score >= 1) return;
      const plain = plainLanguageFix(ref.id, a);
      const prompt = buildFixPrompt(ref.id, a, scoreUrl.textContent);
      const serious = (a.score < 0.5) || ((ref.weight || 0) >= 5);
      allFixes.push({ id: ref.id, catKey: key, catTitle: cat.title, audit: a, weight: ref.weight || 0, plain: plain, prompt: prompt, serious: serious });
    });
  });
  allFixes.sort((x, y) => (x.audit.score - y.audit.score) || (y.weight - x.weight));

  if (allFixes.length) {
    quickWinsEl.classList.remove("hidden");
    const top = allFixes.slice(0, 3);
    const wrap = document.createElement("div");
    wrap.className = "quick-wins-inner";
    const h = document.createElement("h4");
    h.textContent = "Top 3 quick wins";
    wrap.appendChild(h);
    const list = document.createElement("ol");
    list.className = "quick-wins-list";
    top.forEach((f) => {
      const li = document.createElement("li");
      const title = f.audit.title || f.id;
      li.innerHTML = `<strong>${esc(title)}</strong> <span class="qw-fix">${esc(f.plain)}</span>`;
      list.appendChild(li);
    });
    wrap.appendChild(list);
    quickWinsEl.appendChild(wrap);
  }

  renderFixList();
}

function renderFixList() {
  fixListEl.innerHTML = "";
  let items = allFixes.slice();
  if (currentFilter === "serious") items = items.filter((f) => f.serious);
  if (currentFilter === "minor") items = items.filter((f) => !f.serious);
  if (currentSearch.trim()) {
    const q = currentSearch.trim().toLowerCase();
    items = items.filter((f) => {
      const t = ((f.audit.title || f.id) + " " + (f.audit.description || "") + " " + f.plain + " " + f.catTitle).toLowerCase();
      return t.includes(q);
    });
  }
  if (!items.length) {
    fixListEl.innerHTML = `<p class="panel-sub">${allFixes.length ? "No fixes match your filter." : "No failed audits found. Nice work!"}</p>`;
    return;
  }
  items.forEach((f) => {
    const a = f.audit;
    const item = document.createElement("details");
    item.className = "fix-item";
    const title = a.title || f.id;
    const scorePct = a.score == null ? "" : Math.round(a.score * 100);
    item.innerHTML = `
      <summary><span class="fix-cat">${esc(f.catTitle)}</span> ${esc(title)} ${scorePct !== "" ? "(" + scorePct + "%)" : ""}</summary>
      <div class="fix-body">
        <p class="fix-desc">${esc(a.description || "")}</p>
        <p class="fix-plain"><strong>Fix:</strong> ${esc(f.plain)}</p>
        <div class="fix-actions">
          <button type="button" class="copy-prompt-btn">Copy fix prompt</button>
        </div>
      </div>
    `;
    const btn = item.querySelector(".copy-prompt-btn");
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(f.prompt);
        btn.textContent = "Copied!";
        setTimeout(() => (btn.textContent = "Copy fix prompt"), 1500);
      } catch (e) {
        btn.textContent = "Copy failed";
      }
    });
    fixListEl.appendChild(item);
  });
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
  return "Review and fix this audit item.";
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

  countUp(overallScoreEl, avg, 1100);
  setRing(avg);
  const g = gradeInfo(avg);
  scoreSummary.textContent = "Overall score " + avg + " / 100";
  scoreUrl.textContent = (data.id || url);
  if (gradeBadgeEl) {
    gradeBadgeEl.textContent = g.grade;
    gradeBadgeEl.className = "grade-badge " + scoreClass(avg);
    gradeBadgeEl.setAttribute("aria-label", "Grade " + g.grade);
  }
  const gradeSentence = $("#gradeSentence");
  if (gradeSentence) gradeSentence.textContent = g.sentence;

  document.querySelectorAll(".score-card").forEach((card) => {
    const key = card.getAttribute("data-cat");
    const n = scores[key];
    countUp(card.querySelector(".card-num"), n, 900);
    card.classList.remove("green", "yellow", "red");
    card.classList.add(scoreClass(n));
    const status = card.querySelector(".card-status");
    status.textContent = n >= 90 ? "Good" : n >= 50 ? "Needs work" : "Poor";
  });

  if (avg >= 90) celebrate();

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

  let psiMobile = null;
  let psiDesktop = null;
  let psiMobileErr = null;
  let psiDesktopErr = null;
  let siteData = null;
  let siteErr = null;

  const mobilePromise = runPsi(url, "mobile")
    .then((d) => { psiMobile = d; })
    .catch((err) => { psiMobileErr = err; });
  const desktopPromise = runPsi(url, "desktop")
    .then((d) => { psiDesktop = d; })
    .catch((err) => { psiDesktopErr = err; });
  const sitePromise = runSiteCheck(url)
    .then((d) => { siteData = d; })
    .catch((err) => { siteErr = err; });

  let progressVal = 10;
  const ticker = setInterval(() => {
    progressVal = Math.min(progressVal + 5, 90);
    setProgress(progressVal, "Checking…");
  }, 400);

  await Promise.all([mobilePromise, desktopPromise, sitePromise]);
  clearInterval(ticker);
  setProgress(100, "Done");

  if (siteData) renderSiteChecks(siteData);
  else siteChecksEl.innerHTML = `<p class="panel-sub">Site check failed: ${esc(siteErr ? siteErr.message : "unknown error")}</p>`;

  const psiData = strategy === "desktop" ? psiDesktop : psiMobile;
  const psiErr = strategy === "desktop" ? psiDesktopErr : psiMobileErr;

  if (psiData) {
    try { renderPsi(psiData, url); }
    catch (err) { /* ignore */ }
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

  lastResult = { psiData: psiData, psiMobile: psiMobile, psiDesktop: psiDesktop, siteData: siteData, url: url, strategy: strategy };
  if (siteData) {
    renderPreviews(siteData, url);
    renderAiReadiness(siteData.aiReadiness);
    renderPagesCount(siteData.sitemap);
    fetchFetchable(url);
  }
  renderAiExplainCard();
  renderGithubCard();
  renderConnectCard();
  renderGscCard();
  renderGaCard();
  renderComposioGithub();
  renderDevicePreviews(lastResult);
  results.classList.remove("hidden");
  if (psiData) {
    try {
      const lhr = psiData.lighthouseResult || {};
      const cats = lhr.categories || {};
      const scores = {
        performance: cats.performance ? Math.round((cats.performance.score || 0) * 100) : 0,
        accessibility: cats.accessibility ? Math.round((cats.accessibility.score || 0) * 100) : 0,
        "best-practices": cats["best-practices"] ? Math.round((cats["best-practices"].score || 0) * 100) : 0,
        seo: cats.seo ? Math.round((cats.seo.score || 0) * 100) : 0,
      };
      const avg = Math.round((scores.performance + scores.accessibility + scores["best-practices"] + scores.seo) / 4);
      if (miniScore) miniScore.textContent = avg;
      const g = gradeInfo(avg);
      if (miniGrade) { miniGrade.textContent = g.grade; miniGrade.className = "mini-grade " + scoreClass(avg); }
    } catch (e) {}
  }
  if (miniUrl) miniUrl.textContent = url;
  updateMiniHeader();
  checkBtn.disabled = false;
  setTimeout(() => progress.classList.add("hidden"), 1200);
});

$("#savePdfBtn").addEventListener("click", () => window.print());

document.querySelectorAll(".filter-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.getAttribute("data-filter") || "all";
    renderFixList();
  });
});
if (fixSearchEl) {
  fixSearchEl.addEventListener("input", () => {
    currentSearch = fixSearchEl.value || "";
    renderFixList();
  });
}

function gradeInfo(score) {
  if (score >= 95) return { grade: "A+", sentence: "Excellent work — your site is in great shape." };
  if (score >= 90) return { grade: "A", sentence: "Strong results. A few tweaks and you are top tier." };
  if (score >= 80) return { grade: "B", sentence: "Good, but there is clear room to improve." };
  if (score >= 65) return { grade: "C", sentence: "Decent, yet several issues hold it back." };
  if (score >= 50) return { grade: "D", sentence: "Needs attention before it performs well." };
  return { grade: "F", sentence: "Significant problems. Start with the quick wins." };
}

function countUp(el, target, duration) {
  if (!el) return;
  const t = Math.max(0, Math.min(100, Number(target) || 0));
  const start = performance.now();
  const from = 0;
  function step(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = Math.round(from + (t - from) * eased);
    el.textContent = val;
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = t;
  }
  requestAnimationFrame(step);
}

function celebrate() {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const container = document.createElement("div");
  container.className = "celebration";
  document.body.appendChild(container);
  const colors = ["#0057ff", "#4f8bff", "#1f9d55", "#c98a00"];
  for (let i = 0; i < 40; i++) {
    const p = document.createElement("span");
    p.className = "confetti";
    const x = Math.random() * 100;
    const delay = Math.random() * 0.3;
    const hue = colors[Math.floor(Math.random() * colors.length)];
    p.style.left = x + "vw";
    p.style.background = hue;
    p.style.animationDelay = delay + "s";
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    container.appendChild(p);
  }
  setTimeout(() => container.remove(), 2500);
}

$("#copyReportBtn") && $("#copyReportBtn").addEventListener("click", async () => {
  const btn = $("#copyReportBtn");
  const text = buildReportText();
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = "Copied!";
    setTimeout(() => (btn.textContent = "Copy report"), 1500);
  } catch (e) {
    btn.textContent = "Copy failed";
  }
});
$("#shareBtn") && $("#shareBtn").addEventListener("click", async () => {
  const btn = $("#shareBtn");
  const text = buildReportText();
  if (navigator.share) {
    try { await navigator.share({ title: "Cometflow PagePulse report", text: text }); }
    catch (e) {}
  } else {
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Share"), 1500);
    } catch (e) {}
  }
});
$("#downloadJsonBtn") && $("#downloadJsonBtn").addEventListener("click", () => {
  if (!lastResult) return;
  const blob = new Blob([JSON.stringify(lastResult, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "pagepulse-report.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
});

function buildReportText() {
  if (!lastResult) return "";
  const lines = [];
  lines.push("Cometflow PagePulse report");
  lines.push("URL: " + (lastResult.url || ""));
  if (lastResult.siteData) {
    lines.push("Final URL: " + (lastResult.siteData.finalUrl || ""));
  }
  if (lastResult.psiData) {
    const lhr = lastResult.psiData.lighthouseResult || {};
    const cats = lhr.categories || {};
    const scores = {
      performance: cats.performance ? Math.round((cats.performance.score || 0) * 100) : 0,
      accessibility: cats.accessibility ? Math.round((cats.accessibility.score || 0) * 100) : 0,
      "best-practices": cats["best-practices"] ? Math.round((cats["best-practices"].score || 0) * 100) : 0,
      seo: cats.seo ? Math.round((cats.seo.score || 0) * 100) : 0,
    };
    const avg = Math.round((scores.performance + scores.accessibility + scores["best-practices"] + scores.seo) / 4);
    const g = gradeInfo(avg);
    lines.push("Overall score: " + avg + " (" + g.grade + ")");
    lines.push("Performance: " + scores.performance);
    lines.push("Accessibility: " + scores.accessibility);
    lines.push("Best Practices: " + scores["best-practices"]);
    lines.push("SEO: " + scores.seo);
  } else {
    lines.push("PageSpeed: unavailable");
  }
  if (lastResult.siteData) {
    const d = lastResult.siteData;
    lines.push("");
    lines.push("Site checks:");
    lines.push("HTTP status: " + (d.response && d.response.status));
    lines.push("TTFB: " + (d.response && d.response.ttfbMs) + " ms");
    lines.push("Final is HTTPS: " + (d.https && d.https.finalIsHttps));
    lines.push("Broken links: " + ((d.brokenLinks || []).length));
    lines.push("Missing alt (images): " + ((d.images && d.images.missingAlt) || 0) + " of " + ((d.images && d.images.total) || 0));
    if (d.sitemap) lines.push("Pages (sitemap): " + (d.sitemap.count || 0));
    if (d.aiReadiness) lines.push("AI readiness verdict: " + (d.aiReadiness.verdict || ""));
  }
  lines.push("");
  lines.push("Top fixes:");
  allFixes.slice(0, 8).forEach((f, i) => {
    lines.push((i + 1) + ". " + (f.audit.title || f.id) + " — " + f.plain);
  });
  lines.push("");
  lines.push("By Pratyush Ranjan Roul");
  return lines.join("\n");
}

function updateMiniHeader() {
  if (!miniHeader) return;
  const resultsEl = $("#results");
  if (!resultsEl || resultsEl.classList.contains("hidden")) { miniHeader.classList.add("hidden"); return; }
  if (window.scrollY > 260) miniHeader.classList.remove("hidden");
  else miniHeader.classList.add("hidden");
}
window.addEventListener("scroll", updateMiniHeader, { passive: true });

// "Copy share preview" not needed; keep social card as is.
/* ============================================================
   Fetchable pages check
   ============================================================ */
const fetchableEl = $("#fetchableCount");
async function fetchFetchable(url) {
  if (!fetchableEl) return;
  fetchableEl.innerHTML = `<p class="panel-sub">Checking sampled pages…</p>`;
  try {
    const res = await fetch("/api/fetchable?url=" + encodeURIComponent(url));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Fetchable check failed");
    const brokenCount = (lastResult && lastResult.siteData && lastResult.siteData.brokenLinks) ? lastResult.siteData.brokenLinks.length : 0;
    fetchableEl.innerHTML = `
      <div class="pages-count-row">
        <div class="pages-count-num">${esc(String(data.fetchable))} of ${esc(String(data.sampled))}</div>
        <div class="pages-count-sub">sampled pages fetchable by Google (of ${esc(String(data.totalSitemapUrls))} in sitemap). Broken links: ${esc(String(brokenCount))}.</div>
      </div>
      <p class="panel-sub" style="margin-top:6px;">This tells whether Google can fetch and index these pages. It is not the number already indexed in Google; that number needs a connected Google Search Console account.</p>
    `;
  } catch (e) {
    fetchableEl.innerHTML = `<p class="panel-sub">Fetchable check not available: ${esc(e.message || "unknown error")}</p>`;
  }
}

/* ============================================================
   BYOK AI explain
   ============================================================ */
const AI_PROVIDER_KEY = "pp_ai_provider";
const GEMINI_KEY_STORAGE = "pp_gemini_key";
const OPENROUTER_KEY_STORAGE = "pp_openrouter_key";
const GITHUB_TOKEN_STORAGE = "pp_github_token";

function getAiProvider() { return localStorage.getItem(AI_PROVIDER_KEY) || "gemini"; }
function getAiKey(provider) {
  return localStorage.getItem(provider === "openrouter" ? OPENROUTER_KEY_STORAGE : GEMINI_KEY_STORAGE) || "";
}
function setAiKey(provider, key) {
  if (provider === "openrouter") localStorage.setItem(OPENROUTER_KEY_STORAGE, key);
  else localStorage.setItem(GEMINI_KEY_STORAGE, key);
  localStorage.setItem(AI_PROVIDER_KEY, provider);
}
function removeAiKey(provider) {
  if (provider === "openrouter") localStorage.removeItem(OPENROUTER_KEY_STORAGE);
  else localStorage.removeItem(GEMINI_KEY_STORAGE);
}

function buildReportPayload() {
  const r = lastResult;
  if (!r) return null;
  const out = { url: r.url };
  if (r.psiData) {
    const lhr = r.psiData.lighthouseResult || {};
    const cats = lhr.categories || {};
    out.scores = {
      performance: cats.performance ? Math.round((cats.performance.score || 0) * 100) : null,
      accessibility: cats.accessibility ? Math.round((cats.accessibility.score || 0) * 100) : null,
      bestPractices: cats["best-practices"] ? Math.round((cats["best-practices"].score || 0) * 100) : null,
      seo: cats.seo ? Math.round((cats.seo.score || 0) * 100) : null,
    };
  }
  if (r.siteData) {
    const d = r.siteData;
    out.httpStatus = d.response && d.response.status;
    out.ttfbMs = d.response && d.response.ttfbMs;
    out.finalIsHttps = d.https && d.https.finalIsHttps;
    out.brokenLinkCount = (d.brokenLinks || []).length;
    out.missingAlt = d.images ? d.images.missingAlt : null;
    out.totalImages = d.images ? d.images.total : null;
    out.sitemapPages = d.sitemap ? d.sitemap.count : null;
    out.aiReadiness = d.aiReadiness ? {
      verdict: d.aiReadiness.verdict,
      llmsTxt: d.aiReadiness.llmsTxt && d.aiReadiness.llmsTxt.present,
      llmsFullTxt: d.aiReadiness.llmsFullTxt && d.aiReadiness.llmsFullTxt.present,
      blockedBots: Object.entries(d.aiReadiness.bots || {}).filter(([k, v]) => v.status === "blocked").map(([k]) => k),
      allowedBots: Object.entries(d.aiReadiness.bots || {}).filter(([k, v]) => v.status === "allowed").map(([k]) => k),
    } : null;
    out.failingChecks = (d.checks || []).filter((c) => c.status !== "pass").map((c) => ({ id: c.id, status: c.status, title: c.title })).slice(0, 20);
    out.headers = d.headers ? Object.keys(d.headers).slice(0, 30) : null;
  }
  return out;
}

const aiExplainEl = $("#aiExplainCard");
function renderAiExplainCard() {
  if (!aiExplainEl) return;
  const provider = getAiProvider();
  const key = getAiKey(provider);
  aiExplainEl.innerHTML = `
    <div class="row">
      <select id="aiProvider">
        <option value="gemini" ${provider === "gemini" ? "selected" : ""}>Google Gemini</option>
        <option value="openrouter" ${provider === "openrouter" ? "selected" : ""}>OpenRouter</option>
      </select>
      <input id="aiKeyInput" type="password" placeholder="${provider === "openrouter" ? "sk-or-..." : "AIza..."}" value="${esc(key)}" />
      <button class="btn" id="aiSaveBtn">Save key</button>
      <button class="btn-secondary" id="aiRemoveBtn">Remove key</button>
    </div>
    <div class="hint">The key is saved on this device only (localStorage). It is never sent to our server. Get a free key: <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> or <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a>.</div>
    <div class="row" style="margin-top:10px;">
      <button class="btn" id="aiExplainBtn">Explain this report</button>
      <button class="btn-secondary" id="aiExplainRepoBtn">Explain repo findings</button>
    </div>
    <div class="status" id="aiStatus"></div>
    <div class="result" id="aiResult"></div>
  `;
  $("#aiProvider").addEventListener("change", (e) => {
    const p = e.target.value;
    localStorage.setItem(AI_PROVIDER_KEY, p);
    renderAiExplainCard();
  });
  $("#aiSaveBtn").addEventListener("click", () => {
    const p = $("#aiProvider").value;
    const k = $("#aiKeyInput").value.trim();
    if (!k) { $("#aiStatus").textContent = "Enter a key first."; return; }
    setAiKey(p, k);
    $("#aiStatus").textContent = "Key saved on this device.";
  });
  $("#aiRemoveBtn").addEventListener("click", () => {
    const p = $("#aiProvider").value;
    removeAiKey(p);
    $("#aiKeyInput").value = "";
    $("#aiStatus").textContent = "Key removed.";
  });
  $("#aiExplainBtn").addEventListener("click", () => runAiExplain("report"));
  $("#aiExplainRepoBtn").addEventListener("click", () => runAiExplain("repo"));
}

let lastRepoPayload = null;
async function runAiExplain(mode) {
  const provider = $("#aiProvider").value;
  const key = getAiKey(provider);
  const status = $("#aiStatus");
  const result = $("#aiResult");
  if (!key) { status.textContent = "No key saved. Paste one above."; return; }
  let payload = null;
  if (mode === "report") payload = buildReportPayload();
  else if (mode === "repo") payload = lastRepoPayload;
  if (!payload) { status.textContent = "Nothing to explain yet."; return; }
  status.textContent = "Asking the model…";
  result.textContent = "";
  const compact = JSON.stringify(payload);
  const prompt = "You are a web quality advisor. Using only the JSON report data below (no invented facts or numbers), answer in short plain sentences: the 3 biggest problems, why each matters, and one concrete fix per problem. Report data: " + compact;
  try {
    let text = "";
    if (provider === "gemini") {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" + encodeURIComponent(key), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) throw new Error("Invalid key or permission denied.");
        if (res.status === 429) throw new Error("Quota exceeded. Try later or use another key.");
        throw new Error((data && data.error && data.error.message) || ("Provider error " + res.status));
      }
      text = (((data.candidates || [])[0] || {}).content || {}).parts || [];
      text = text.map((p) => p.text || "").join("\n");
    } else {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({ model: "openai/gpt-4o-mini", messages: [{ role: "user", content: prompt }] }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) throw new Error("Invalid key or permission denied.");
        if (res.status === 429) throw new Error("Quota exceeded. Try later or use another key.");
        throw new Error((data && data.error && data.error.message) || ("Provider error " + res.status));
      }
      text = (((data.choices || [])[0] || {}).message || {}).content || "";
    }
    if (!text) throw new Error("Empty response from provider.");
    result.textContent = text;
    status.textContent = "Done.";
  } catch (e) {
    let msg = e && e.message ? e.message : "Provider unreachable.";
    if (msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("network")) msg = "Provider unreachable. Check your connection.";
    status.textContent = msg;
  }
}
/* ============================================================
   GitHub connect
   ============================================================ */
const githubEl = $("#githubCard");
function renderGithubCard() {
  if (!githubEl) return;
  const token = localStorage.getItem(GITHUB_TOKEN_STORAGE) || "";
  githubEl.innerHTML = `
    <div class="row">
      <input id="ghToken" type="password" placeholder="ghp_... or fine-grained token" value="${esc(token)}" />
      <button class="btn" id="ghSaveBtn">Save token</button>
      <button class="btn-secondary" id="ghRemoveBtn">Remove token</button>
    </div>
    <div class="hint">Token stays on this device only (localStorage). Use a read-only token. Get one at github.com/settings/tokens.</div>
    <div class="status" id="ghStatus"></div>
    <div id="ghAccount"></div>
    <div class="row" style="margin-top:10px;">
      <input id="ghSearch" type="text" placeholder="Search repos" />
    </div>
    <div id="ghRepoList" class="repo-list"></div>
    <div id="ghInspection"></div>
  `;
  $("#ghSaveBtn").addEventListener("click", () => {
    const t = $("#ghToken").value.trim();
    if (!t) { $("#ghStatus").textContent = "Enter a token first."; return; }
    localStorage.setItem(GITHUB_TOKEN_STORAGE, t);
    $("#ghStatus").textContent = "Token saved on this device.";
    loadGithubAccount();
  });
  $("#ghRemoveBtn").addEventListener("click", () => {
    localStorage.removeItem(GITHUB_TOKEN_STORAGE);
    $("#ghToken").value = "";
    $("#ghStatus").textContent = "Token removed.";
    $("#ghAccount").innerHTML = "";
    $("#ghRepoList").innerHTML = "";
    $("#ghInspection").innerHTML = "";
  });
  if (token) loadGithubAccount();
  const searchEl = $("#ghSearch");
  if (searchEl) searchEl.addEventListener("input", () => filterRepoList(searchEl.value));
}

let allRepos = [];
async function ghFetch(path, token) {
  const res = await fetch("https://api.github.com" + path, {
    headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && data.message) ? data.message : ("GitHub error " + res.status);
    throw new Error(msg);
  }
  return { data, headers: res.headers };
}

async function loadGithubAccount() {
  const token = localStorage.getItem(GITHUB_TOKEN_STORAGE);
  if (!token) return;
  const status = $("#ghStatus");
  const account = $("#ghAccount");
  try {
    const { data: user } = await ghFetch("/user", token);
    account.innerHTML = `<p style="margin-top:8px;"><strong>${esc(user.login)}</strong> ${user.name ? "— " + esc(user.name) : ""}</p>`;
    status.textContent = "Connected.";
    await loadRepos(token);
  } catch (e) {
    status.textContent = e.message || "Could not connect.";
  }
}

async function loadRepos(token) {
  const listEl = $("#ghRepoList");
  listEl.innerHTML = `<p class="panel-sub">Loading repositories…</p>`;
  allRepos = [];
  try {
    let page = 1;
    while (page <= 5) {
      const { data, headers } = await ghFetch("/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=updated&page=" + page, token);
      if (!Array.isArray(data) || data.length === 0) break;
      allRepos = allRepos.concat(data);
      const link = headers.get ? headers.get("link") : null;
      if (!link || !/rel="next"/.test(link)) break;
      page += 1;
    }
    renderRepoList(allRepos);
  } catch (e) {
    listEl.innerHTML = `<p class="panel-sub">Could not load repos: ${esc(e.message)}</p>`;
  }
}

function renderRepoList(repos) {
  const listEl = $("#ghRepoList");
  if (!repos.length) { listEl.innerHTML = `<p class="panel-sub">No repositories found.</p>`; return; }
  listEl.innerHTML = repos.map((r) => `
    <div class="repo-item" data-full="${esc(r.full_name)}">
      <span class="name">${esc(r.full_name)}</span>
      <span class="vis">${r.private ? "private" : "public"}</span>
    </div>
  `).join("");
  listEl.querySelectorAll(".repo-item").forEach((el) => {
    el.addEventListener("click", () => inspectRepo(el.getAttribute("data-full")));
  });
}

function filterRepoList(q) {
  const lower = (q || "").toLowerCase();
  const filtered = allRepos.filter((r) => r.full_name.toLowerCase().includes(lower));
  renderRepoList(filtered);
}

async function inspectRepo(fullName) {
  const token = localStorage.getItem(GITHUB_TOKEN_STORAGE);
  if (!token) return;
  const insp = $("#ghInspection");
  insp.innerHTML = `<p class="panel-sub">Inspecting ${esc(fullName)}…</p>`;
  try {
    const { data: repo } = await ghFetch("/repos/" + fullName, token);
    let languages = {};
    try { const r = await ghFetch("/repos/" + fullName + "/languages", token); languages = r.data || {}; } catch (e) {}
    let readmeTitle = null, readmeFirst = "";
    let readmePresent = false, readmeSize = 0;
    try {
      const { data: rm } = await ghFetch("/repos/" + fullName + "/readme", token);
      readmePresent = true;
      readmeSize = rm.size || 0;
      if (rm.content) {
        const text = atob(rm.content.replace(/\n/g, ""));
        const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || "";
        readmeTitle = firstLine.replace(/^#+\s*/, "").trim() || null;
        readmeFirst = text.split(/\r?\n/).slice(0, 5).join(" ").slice(0, 240);
      }
    } catch (e) { readmePresent = false; }
    let lastCommitDate = null, lastCommitAuthor = null;
    try {
      const { data: commits } = await ghFetch("/repos/" + fullName + "/commits?per_page=1", token);
      if (Array.isArray(commits) && commits.length) {
        lastCommitDate = commits[0].commit && commits[0].commit.committer && commits[0].commit.committer.date;
        lastCommitAuthor = commits[0].commit && commits[0].commit.author && commits[0].commit.author.name;
      }
    } catch (e) {}
    let openIssues = 0, issueTitles = [];
    let openPrs = 0, prTitles = [];
    try {
      const { data: issues } = await ghFetch("/repos/" + fullName + "/issues?state=open&per_page=10", token);
      if (Array.isArray(issues)) {
        const realIssues = issues.filter((i) => !i.pull_request);
        openIssues = repo.open_issues_count || 0;
        issueTitles = realIssues.slice(0, 5).map((i) => i.title);
      }
    } catch (e) {}
    try {
      const { data: prsData } = await ghFetch("/repos/" + fullName + "/pulls?state=open&per_page=10", token);
      if (Array.isArray(prsData)) { openPrs = prsData.length; prTitles = prsData.slice(0, 5).map((p) => p.title); }
    } catch (e) {}
    let latestRelease = null;
    try {
      const { data: rel } = await ghFetch("/repos/" + fullName + "/releases/latest", token);
      latestRelease = rel && rel.tag_name ? rel.tag_name : null;
    } catch (e) { latestRelease = null; }
    let rootFileCount = 0, hasWorkflows = false, hasTestsFolder = false, hasLockfile = false, hasTestScript = false;
    try {
      const { data: contents } = await ghFetch("/repos/" + fullName + "/contents/", token);
      if (Array.isArray(contents)) {
        rootFileCount = contents.length;
        for (const c of contents) {
          const n = (c.name || "").toLowerCase();
          if (n === "package-lock.json" || n === "yarn.lock" || n === "pnpm-lock.yaml" || n === "gemfile.lock" || n === "poetry.lock" || n === "cargo.lock" || n === "go.sum") hasLockfile = true;
          if (n === "tests" || n === "test" || n === "__tests__" || n === "spec") hasTestsFolder = true;
        }
      }
    } catch (e) {}
    try {
      const { data: wf } = await ghFetch("/repos/" + fullName + "/contents/.github/workflows", token);
      if (Array.isArray(wf) && wf.length > 0) hasWorkflows = true;
    } catch (e) { hasWorkflows = false; }
    try {
      const { data: pkg } = await ghFetch("/repos/" + fullName + "/contents/package.json", token);
      if (pkg && pkg.content) {
        const txt = atob(pkg.content.replace(/\n/g, ""));
        const j = JSON.parse(txt);
        if (j.scripts && j.scripts.test) hasTestScript = true;
      }
    } catch (e) {}

    const inspection = {
      defaultBranch: repo.default_branch,
      lastCommitDate: lastCommitDate,
      lastCommitAuthor: lastCommitAuthor,
      openIssues: openIssues,
      openPrs: openPrs,
      prTitles: prTitles,
      latestRelease: latestRelease,
      languages: Object.keys(languages),
      license: repo.license ? repo.license.spdx_id : null,
      description: repo.description,
      topics: repo.topics || [],
      rootFileCount: rootFileCount,
      readmeTitle: readmeTitle,
      readmeFirstLines: readmeFirst,
    };

    const now = Date.now();
    const commitAgeDays = lastCommitDate ? Math.floor((now - new Date(lastCommitDate).getTime()) / 86400000) : null;
    const health = [];
    health.push({ label: "README present with enough content", status: readmePresent && readmeSize > 200 ? "pass" : (readmePresent ? "warn" : "fail") });
    health.push({ label: "License present", status: repo.license ? "pass" : "fail" });
    health.push({ label: "Description set", status: repo.description ? "pass" : "warn" });
    health.push({ label: "Topics set", status: (repo.topics && repo.topics.length) ? "pass" : "warn" });
    health.push({ label: "Workflow file exists (.github/workflows)", status: hasWorkflows ? "pass" : "warn" });
    health.push({ label: "Tests folder or test script", status: (hasTestsFolder || hasTestScript) ? "pass" : "warn" });
    health.push({ label: "Dependency lockfile present", status: hasLockfile ? "pass" : "warn" });
    health.push({ label: "Last commit age", status: commitAgeDays === null ? "warn" : (commitAgeDays <= 90 ? "pass" : (commitAgeDays <= 365 ? "warn" : "fail")) });
    health.push({ label: "Open issues without recent activity", status: openIssues === 0 ? "pass" : (openIssues < 10 ? "warn" : "fail") });

    lastRepoPayload = { repo: repo.full_name, inspection: inspection, health: health };

    insp.innerHTML = `
      <h4 style="margin-top:12px;">${esc(repo.full_name)}</h4>
      <p class="panel-sub">Default branch: ${esc(repo.default_branch || "—")} · Last commit: ${esc(lastCommitDate ? new Date(lastCommitDate).toLocaleDateString() + " by " + (lastCommitAuthor || "unknown") : "not available")} · Open issues: ${esc(String(openIssues))} · Open PRs: ${esc(String(openPrs))}</p>
      <p class="panel-sub">Latest release: ${esc(latestRelease || "none")} · Languages: ${esc((Object.keys(languages).join(", ") || "none"))} · License: ${esc(repo.license ? repo.license.spdx_id : "none")} · Root files: ${esc(String(rootFileCount))}</p>
      <p class="panel-sub">README: ${esc(readmeTitle || (readmePresent ? "present" : "missing"))} ${readmePresent ? "· first lines: " + esc(readmeFirst) : ""}</p>
      ${issueTitles.length ? `<p class="panel-sub">Recent open issues: ${issueTitles.map(esc).join("; ")}</p>` : ""}
      ${prTitles.length ? `<p class="panel-sub">Open PRs: ${prTitles.map(esc).join("; ")}</p>` : ""}
      <div class="health">
        ${health.map((h) => `<div class="health-row"><span>${esc(h.label)}</span><span class="badge badge-${h.status}">${esc(h.status)}</span></div>`).join("")}
      </div>
    `;
  } catch (e) {
    insp.innerHTML = `<p class="panel-sub">Inspection failed: ${esc(e.message)}</p>`;
  }
}

renderAiExplainCard();
renderGithubCard();

/* ============================================================
   Composio connect (Pass 6)
   ============================================================ */
const COMPOSIO_USER_KEY = "pp_composio_user_id";
function getComposioUserId() {
  try {
    let id = localStorage.getItem(COMPOSIO_USER_KEY);
    if (!id) {
      id = (crypto && crypto.randomUUID) ? crypto.randomUUID() : ("u_" + Math.random().toString(36).slice(2) + Date.now());
      localStorage.setItem(COMPOSIO_USER_KEY, id);
    }
    return id;
  } catch (e) {
    return "u_" + Math.random().toString(36).slice(2);
  }
}

const connectCardEl = $("#connectCard");
const gscCardEl = $("#gscCard");
const gaCardEl = $("#gaCard");

const COMPOSIO_TOOLKITS = [
  { key: "gsc", slug: "GOOGLE_SEARCH_CONSOLE", name: "Google Search Console", scopes: "Search Analytics read only" },
  { key: "ga", slug: "GOOGLE_ANALYTICS", name: "Google Analytics (GA4)", scopes: "GA4 read only" },
  { key: "github", slug: "GITHUB", name: "GitHub", scopes: "Repo read" },
];

let connectStatus = {}; // slug -> status object

async function fetchConnectStatus(slug) {
  const uid = getComposioUserId();
  const res = await fetch("/api/connect-status?toolkit=" + encodeURIComponent(slug) + "&user_id=" + encodeURIComponent(uid));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Status check failed");
  return data;
}

function accountStorageKey(slug) { return "pp_composio_account_" + slug; }

async function refreshConnectStatus(slug) {
  try {
    const s = await fetchConnectStatus(slug);
    connectStatus[slug] = s;
    if (s.connected_account_id) {
      try { localStorage.setItem(accountStorageKey(slug), s.connected_account_id); } catch (e) {}
    } else {
      try { localStorage.removeItem(accountStorageKey(slug)); } catch (e) {}
    }
  } catch (e) {
    connectStatus[slug] = { connected: false, status: "ERROR", error: e.message };
  }
}

function renderConnectCard() {
  if (!connectCardEl) return;
  const rows = COMPOSIO_TOOLKITS.map((t) => {
    const s = connectStatus[t.slug] || {};
    const connected = !!s.connected;
    const name = s.account_name ? esc(s.account_name) : "";
    const statusText = connected ? ("Connected" + (name ? " as " + name : "")) : (s.status === "ERROR" ? ("Error: " + esc(s.error || "")) : "Not connected");
    const btn = connected
      ? `<button type="button" class="btn-secondary" data-action="disconnect" data-slug="${esc(t.slug)}" data-acct="${esc(s.connected_account_id || "")}">Disconnect</button>`
      : `<button type="button" class="btn" data-action="connect" data-slug="${esc(t.slug)}">Connect</button>`;
    const refresh = `<button type="button" class="btn-secondary" data-action="refresh" data-slug="${esc(t.slug)}">Refresh status</button>`;
    return `
      <div class="connect-row" data-slug="${esc(t.slug)}">
        <div class="connect-info">
          <div class="connect-name">${esc(t.name)}</div>
          <div class="connect-scopes">${esc(t.scopes)}</div>
          <div class="connect-status ${connected ? "ok" : "na"}">${statusText}</div>
        </div>
        <div class="connect-actions">${btn} ${refresh}</div>
      </div>
    `;
  }).join("");
  connectCardEl.innerHTML = `<div class="connect-list">${rows}</div><p class="panel-sub" style="margin-top:10px;">Your browser id: <code>${esc(getComposioUserId())}</code>. Connections are tied to this browser. No polling; click Refresh status after approving.</p>`;

  connectCardEl.querySelectorAll("[data-action='connect']").forEach((b) => {
    b.addEventListener("click", async () => {
      const slug = b.getAttribute("data-slug");
      b.disabled = true;
      b.textContent = "Opening…";
      try {
        const uid = getComposioUserId();
        const res = await fetch("/api/connect?toolkit=" + encodeURIComponent(slug) + "&user_id=" + encodeURIComponent(uid));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Connect failed");
        window.open(data.redirect_url, "_blank", "noopener");
        const row = connectCardEl.querySelector(`.connect-row[data-slug="${slug}"] .connect-status`);
        if (row) row.textContent = "Waiting for approval in the new tab. Approve, then click Refresh status.";
      } catch (e) {
        alert(e.message || "Connect failed");
      } finally {
        b.disabled = false;
        b.textContent = "Connect";
      }
    });
  });
  connectCardEl.querySelectorAll("[data-action='disconnect']").forEach((b) => {
    b.addEventListener("click", async () => {
      const acct = b.getAttribute("data-acct");
      if (!acct) return;
      b.disabled = true;
      try {
        const res = await fetch("/api/disconnect?connected_account_id=" + encodeURIComponent(acct));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Disconnect failed");
        await refreshConnectStatus(b.getAttribute("data-slug"));
        renderConnectCard();
        renderGscCard();
        renderGaCard();
      } catch (e) {
        alert(e.message || "Disconnect failed");
      } finally {
        b.disabled = false;
      }
    });
  });
  connectCardEl.querySelectorAll("[data-action='refresh']").forEach((b) => {
    b.addEventListener("click", async () => {
      const slug = b.getAttribute("data-slug");
      b.disabled = true;
      try {
        await refreshConnectStatus(slug);
        renderConnectCard();
        if (slug === "GOOGLE_SEARCH_CONSOLE") renderGscCard();
        if (slug === "GOOGLE_ANALYTICS") renderGaCard();
        if (slug === "GITHUB") renderComposioGithub();
      } catch (e) {}
      finally { b.disabled = false; }
    });
  });
}

async function initConnectCard() {
  for (const t of COMPOSIO_TOOLKITS) await refreshConnectStatus(t.slug);
  renderConnectCard();
}

/* ============================================================
   Google visibility (Search Console)
   ============================================================ */
async function loadScSites() {
  const uid = getComposioUserId();
  const res = await fetch("/api/sc-sites?user_id=" + encodeURIComponent(uid));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load sites");
  return data.sites || [];
}

async function loadScAnalytics(site) {
  const uid = getComposioUserId();
  const res = await fetch("/api/sc-analytics?user_id=" + encodeURIComponent(uid) + "&site=" + encodeURIComponent(site));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load analytics");
  return data;
}

function renderGscCard() {
  if (!gscCardEl) return;
  const s = connectStatus["GOOGLE_SEARCH_CONSOLE"] || {};
  if (!s.connected) {
    gscCardEl.innerHTML = `<p class="panel-sub">Connect Google Search Console in the card above to see real search data.</p>`;
    return;
  }
  gscCardEl.innerHTML = `<p class="panel-sub">Loading verified sites…</p>`;
  loadScSites().then((sites) => {
    if (!sites.length) {
      gscCardEl.innerHTML = `<p class="panel-sub">No verified sites found in your Search Console account.</p>`;
      return;
    }
    const opts = sites.map((s) => `<option value="${esc(s.siteUrl)}">${esc(s.siteUrl)} (${esc(s.permissionLevel || "")})</option>`).join("");
    gscCardEl.innerHTML = `
      <div class="row">
        <select id="gscSite">${opts}</select>
        <button class="btn" id="gscLoadBtn">Load 28-day data</button>
      </div>
      <div id="gscResult" style="margin-top:12px;"></div>
    `;
    $("#gscLoadBtn").addEventListener("click", async () => {
      const site = $("#gscSite").value;
      const out = $("#gscResult");
      out.innerHTML = `<p class="panel-sub">Loading…</p>`;
      try {
        const d = await loadScAnalytics(site);
        const t = d.totals || {};
        const qRows = (d.topQueries || []).map((q) => `<tr><td>${esc(q.query)}</td><td>${esc(q.clicks)}</td><td>${esc(q.impressions)}</td><td>${esc(Number(q.position).toFixed(1))}</td></tr>`).join("");
        const pRows = (d.topPages || []).map((p) => `<tr><td>${esc(p.page)}</td><td>${esc(p.clicks)}</td><td>${esc(p.impressions)}</td><td>${esc(Number(p.position).toFixed(1))}</td></tr>`).join("");
        out.innerHTML = `
          <div class="pages-count-row">
            <div class="pages-count-num">${esc(String(t.clicks || 0))}</div>
            <div class="pages-count-sub">clicks · ${esc(String(t.impressions || 0))} impressions · avg position ${esc(Number(t.position || 0).toFixed(1))} · ${esc(String(d.pagesWithImpressions || 0))} pages with impressions</div>
          </div>
          <p class="panel-sub">Real Search Console data, ${esc(d.range.start)} to ${esc(d.range.end)}.</p>
          <h4 style="margin-top:10px;">Top queries</h4>
          <table class="mini-table"><thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>Position</th></tr></thead><tbody>${qRows || "<tr><td colspan=4>None</td></tr>"}</tbody></table>
          <h4 style="margin-top:10px;">Top pages</h4>
          <table class="mini-table"><thead><tr><th>Page</th><th>Clicks</th><th>Impressions</th><th>Position</th></tr></thead><tbody>${pRows || "<tr><td colspan=4>None</td></tr>"}</tbody></table>
        `;
      } catch (e) {
        out.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
      }
    });
  }).catch((e) => {
    gscCardEl.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
  });
}

/* ============================================================
   Traffic and referring sites (GA4)
   ============================================================ */
async function loadGaProperties() {
  const uid = getComposioUserId();
  const res = await fetch("/api/ga-properties?user_id=" + encodeURIComponent(uid));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load properties");
  return data.properties || [];
}

async function loadGaReport(property) {
  const uid = getComposioUserId();
  const res = await fetch("/api/ga-report?user_id=" + encodeURIComponent(uid) + "&property=" + encodeURIComponent(property));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load report");
  return data;
}

function renderGaCard() {
  if (!gaCardEl) return;
  const s = connectStatus["GOOGLE_ANALYTICS"] || {};
  if (!s.connected) {
    gaCardEl.innerHTML = `<p class="panel-sub">Connect Google Analytics in the card above to see real traffic data.</p>`;
    return;
  }
  gaCardEl.innerHTML = `<p class="panel-sub">Loading properties…</p>`;
  loadGaProperties().then((props) => {
    if (!props.length) {
      gaCardEl.innerHTML = `<p class="panel-sub">No GA4 properties found in your account.</p>`;
      return;
    }
    const opts = props.map((p) => `<option value="${esc(p.name)}">${esc(p.displayName)}</option>`).join("");
    gaCardEl.innerHTML = `
      <div class="row">
        <select id="gaProperty">${opts}</select>
        <button class="btn" id="gaLoadBtn">Load 28-day data</button>
      </div>
      <div id="gaResult" style="margin-top:12px;"></div>
    `;
    $("#gaLoadBtn").addEventListener("click", async () => {
      const property = $("#gaProperty").value;
      const out = $("#gaResult");
      out.innerHTML = `<p class="panel-sub">Loading…</p>`;
      try {
        const d = await loadGaReport(property);
        const refRows = (d.topReferrers || []).map((r) => `<tr><td>${esc(r.source)}</td><td>${esc(r.medium)}</td><td>${esc(r.sessions)}</td></tr>`).join("");
        const pRows = (d.topPages || []).map((p) => `<tr><td>${esc(p.page)}</td><td>${esc(p.views)}</td></tr>`).join("");
        out.innerHTML = `
          <div class="pages-count-row">
            <div class="pages-count-num">${esc(String(d.activeUsers || 0))}</div>
            <div class="pages-count-sub">active users · ${esc(String(d.sessions || 0))} sessions · ${esc(String(d.views || 0))} views</div>
          </div>
          <p class="panel-sub">Real GA4 data, ${esc(d.range.start)} to ${esc(d.range.end)}.</p>
          <h4 style="margin-top:10px;">Top referring sites</h4>
          <table class="mini-table"><thead><tr><th>Source</th><th>Medium</th><th>Sessions</th></tr></thead><tbody>${refRows || "<tr><td colspan=3>None</td></tr>"}</tbody></table>
          <h4 style="margin-top:10px;">Top pages</h4>
          <table class="mini-table"><thead><tr><th>Page</th><th>Views</th></tr></thead><tbody>${pRows || "<tr><td colspan=2>None</td></tr>"}</tbody></table>
        `;
      } catch (e) {
        out.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
      }
    });
  }).catch((e) => {
    gaCardEl.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
  });
}

/* ============================================================
   GitHub via Composio (in addition to manual token)
   ============================================================ */
const composioGithubEl = null; // reuse githubCard? We'll inject a subsection
function renderComposioGithub() {
  // Add a subsection inside the github card area is complex; instead append to githubCard if connected.
  const githubEl2 = $("#githubCard");
  if (!githubEl2) return;
  const s = connectStatus["GITHUB"] || {};
  if (!s.connected) return;
  // avoid duplicate
  if (githubEl2.querySelector(".composio-gh")) return;
  const block = document.createElement("div");
  block.className = "composio-gh";
  block.style.marginTop = "14px";
  block.innerHTML = `
    <hr style="border:none;border-top:1px solid var(--line);margin:12px 0;" />
    <p class="panel-sub"><strong>Composio GitHub connected.</strong> Load repos from your connected account.</p>
    <button type="button" class="btn" id="cghLoadRepos">Load repos via Composio</button>
    <div id="cghRepoList" class="repo-list" style="margin-top:8px;"></div>
    <div id="cghInspection"></div>
  `;
  githubEl2.appendChild(block);
  $("#cghLoadRepos").addEventListener("click", async () => {
    const listEl = $("#cghRepoList");
    listEl.innerHTML = `<p class="panel-sub">Loading…</p>`;
    try {
      const uid = getComposioUserId();
      const res = await fetch("/api/gh-repos?user_id=" + encodeURIComponent(uid));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      const repos = data.repos || [];
      if (!repos.length) { listEl.innerHTML = `<p class="panel-sub">No repositories found.</p>`; return; }
      listEl.innerHTML = repos.map((r) => `<div class="repo-item" data-full="${esc(r.full_name)}"><span class="name">${esc(r.full_name)}</span><span class="vis">${r.private ? "private" : "public"}</span></div>`).join("");
      listEl.querySelectorAll(".repo-item").forEach((el) => {
        el.addEventListener("click", () => inspectComposioRepo(el.getAttribute("data-full")));
      });
    } catch (e) {
      listEl.innerHTML = `<p class="panel-sub">Error: ${esc(e.message)}</p>`;
    }
  });
}

async function inspectComposioRepo(fullName) {
  const insp = $("#cghInspection");
  insp.innerHTML = `<p class="panel-sub">Inspecting ${esc(fullName)}…</p>`;
  try {
    const uid = getComposioUserId();
    const res = await fetch("/api/gh-inspect?user_id=" + encodeURIComponent(uid) + "&repo=" + encodeURIComponent(fullName));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed");
    const insp2 = data.inspection || {};
    const health = data.health || [];
    const now = Date.now();
    const lc = insp2.lastCommitDate ? new Date(insp2.lastCommitDate).toLocaleDateString() : "not available";
    insp.innerHTML = `
      <h4 style="margin-top:12px;">${esc(data.repo)}</h4>
      <p class="panel-sub">Default branch: ${esc(insp2.defaultBranch || "—")} · Last commit: ${esc(lc)}${insp2.lastCommitAuthor ? " by " + esc(insp2.lastCommitAuthor) : ""} · Open issues: ${esc(String(insp2.openIssues || 0))} · Open PRs: ${esc(String(insp2.openPrs || 0))}</p>
      <p class="panel-sub">Latest release: ${esc(insp2.latestRelease || "none")} · Languages: ${esc((insp2.languages || []).join(", ") || "none")} · License: ${esc(insp2.license || "none")} · Root files: ${esc(String(insp2.rootFileCount || 0))}</p>
      <p class="panel-sub">README: ${esc(insp2.readmeTitle || "present")} ${insp2.readmeFirstLines ? "· first lines: " + esc(insp2.readmeFirstLines) : ""}</p>
      <div class="health">
        ${health.map((h) => `<div class="health-row"><span>${esc(h.label)}</span><span class="badge badge-${h.status}">${esc(h.status)}</span></div>`).join("")}
      </div>
    `;
  } catch (e) {
    insp.innerHTML = `<p class="panel-sub">Inspection failed: ${esc(e.message)}</p>`;
  }
}

// Hook into existing render flow: call initConnectCard and render cards after a check.
const _origRenderAiExplainCard = renderAiExplainCard;
// wrap not needed; just call in submit handler already calls renderAiExplainCard/renderGithubCard.
// Add calls by monkeypatching not possible; instead append calls where renderGithubCard called.
// We'll call init lazily.
initConnectCard().then(() => {
  renderGscCard();
  renderGaCard();
  renderComposioGithub();
}).catch(() => {});

// Also re-render connect-dependent cards when a check finishes
const _origSubmit = form.onsubmit;
