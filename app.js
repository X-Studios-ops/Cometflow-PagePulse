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

manualReviewBtn.href = CONTACT_LINK;

let lastResult = null;
let allFixes = [];
let currentFilter = "all";
let currentSearch = "";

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

  // Structured data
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

  // Tech signals
  const ts = data.techSignals || {};
  const tsRows = [];
  tsRows.push(siteCheckRow("Server", ts.server ? "Present" : "Not sent", !!ts.server, ts.server || ""));
  tsRows.push(siteCheckRow("CDN headers", (ts.cdn && ts.cdn.length) ? (ts.cdn.length + " found") : "None", !!(ts.cdn && ts.cdn.length), (ts.cdn || []).map((c) => c.header).join(", ")));
  tsRows.push(siteCheckRow("Analytics / tags", (ts.analytics && ts.analytics.length) ? ts.analytics.join(", ") : "None found", true, ""));
  tsRows.push(siteCheckRow("Generator", ts.generator ? "Present" : "Not set", !!ts.generator, ts.generator || ""));
  tsRows.push(siteCheckRow("Framework hints", (ts.frameworkHints && ts.frameworkHints.length) ? ts.frameworkHints.join(", ") : "None", true, "hints only"));
  tsRows.push(siteCheckRow("HTTP protocol", ts.protocol ? ts.protocol : "Not exposed", !!ts.protocol, ts.protocol ? "" : (ts.protocolNote || "")));
  siteChecksEl.appendChild(siteCheckGroup("Tech signals", tsRows));

  // HSTS quality
  const hq = data.hstsQuality || {};
  const hstsRows = [];
  hstsRows.push(siteCheckRow("HSTS max-age", hq.present ? (hq.maxAge != null ? hq.maxAge + " s" : "Missing") : "Not present", !!hq.longEnough, hq.longEnough ? "long enough" : (hq.present ? "too short" : "")));
  hstsRows.push(siteCheckRow("includeSubDomains", hq.includeSubDomains ? "Yes" : "No", !!hq.includeSubDomains, ""));
  hstsRows.push(siteCheckRow("preload", hq.preload ? "Yes" : "No", !!hq.preload, ""));
  siteChecksEl.appendChild(siteCheckGroup("HSTS quality", hstsRows));

  // Cookies
  const ck = data.cookies || {};
  const ckRows = [];
  ckRows.push(siteCheckRow("Set-Cookie count", String(ck.total || 0), true, ""));
  ckRows.push(siteCheckRow("Unsafe cookies", (ck.unsafe && ck.unsafe.length) ? (ck.unsafe.length + " unsafe") : "None", !(ck.unsafe && ck.unsafe.length), (ck.unsafe || []).map((c) => c.name + " (Secure=" + c.secure + ", SameSite=" + c.sameSite + ")").join(", ")));
  siteChecksEl.appendChild(siteCheckGroup("Cookie safety", ckRows));

  // Canonical consistency
  const cc = data.canonicalConsistency || {};
  const ccRows = [];
  ccRows.push(siteCheckRow("Canonical present", cc.present ? "Yes" : "No", !!cc.present, cc.canonical || ""));
  ccRows.push(siteCheckRow("Canonical matches final URL", cc.present ? (cc.matchesFinal ? "Yes" : "No") : "n/a", cc.present ? !!cc.matchesFinal : null, cc.finalUrl || ""));
  siteChecksEl.appendChild(siteCheckGroup("Canonical & trailing slash", ccRows));

  // Language validity
  const lv = data.langValidity || {};
  const langRows = [];
  langRows.push(siteCheckRow("Lang value", lv.present ? lv.value : "Missing", lv.present ? !!lv.valid : false, lv.valid === null ? "" : (lv.valid ? "looks valid" : "looks invalid")));
  siteChecksEl.appendChild(siteCheckGroup("Language", langRows));

  // Duplicate tags
  const dup = (data.seo && data.seo.duplicates) || {};
  const dupRows = [];
  dupRows.push(siteCheckRow("title tags", String(dup.titleCount != null ? dup.titleCount : 0), (dup.titleCount || 0) <= 1, ""));
  dupRows.push(siteCheckRow("meta description tags", String(dup.metaDescriptionCount != null ? dup.metaDescriptionCount : 0), (dup.metaDescriptionCount || 0) <= 1, ""));
  dupRows.push(siteCheckRow("canonical tags", String(dup.canonicalCount != null ? dup.canonicalCount : 0), (dup.canonicalCount || 0) <= 1, ""));
  dupRows.push(siteCheckRow("h1 tags", String(dup.h1Count != null ? dup.h1Count : (data.seo && data.seo.h1Count)), (data.seo && data.seo.h1Count) === 1, ""));
  siteChecksEl.appendChild(siteCheckGroup("Duplicate tags", dupRows));

  // Certificate
  const cert = data.certificate || {};
  const certRows = [];
  certRows.push(siteCheckRow("Certificate details", cert.checked ? "Checked" : "Not checked", cert.checked ? true : null, cert.reason || ""));
  if (cert.checked) {
    certRows.push(siteCheckRow("Days until expiry", cert.daysUntilExpiry != null ? String(cert.daysUntilExpiry) : "n/a", (cert.daysUntilExpiry || 0) > 0, ""));
    certRows.push(siteCheckRow("Issuer", cert.issuer || "n/a", !!cert.issuer, ""));
    certRows.push(siteCheckRow("TLS version", cert.tlsVersion || "n/a", !!cert.tlsVersion, ""));
  }
  siteChecksEl.appendChild(siteCheckGroup("HTTPS certificate", certRows));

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
  const s = document.createElement("div");
  s.className = "preview-social-inner";
  const imgHtml = socialImg
    ? `<img class="ps-img" src="${esc(socialImg)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.classList.add('no-img');" />`
    : `<div class="ps-img ps-img--empty">No image</div>`;
  s.innerHTML = `
    ${imgHtml}
    <div class="ps-body">
      <div class="ps-site">${esc(host)}</div>
      <div class="ps-title">${esc(socialTitle)}</div>
      <div class="ps-desc">${esc(socialDesc)}</div>
    </div>
  `;
  socialPreviewEl.appendChild(s);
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

  // Top 3 quick wins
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
  // grade sentence
  let gradeSentence = $("#gradeSentence");
  if (!gradeSentence) {
    gradeSentence = document.createElement("p");
    gradeSentence.id = "gradeSentence";
    gradeSentence.className = "grade-sentence";
    scoreSummary.insertAdjacentElement("afterend", gradeSentence);
  }
  gradeSentence.textContent = g.sentence;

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

  lastResult = { psiData: psiData, siteData: siteData, url: url, strategy: strategy };
  if (siteData) renderPreviews(siteData, url);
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

// Filter tabs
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

// Grade helper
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

// Action row handlers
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

// Mini header on scroll
function updateMiniHeader() {
  if (!miniHeader) return;
  const resultsEl = $("#results");
  if (!resultsEl || resultsEl.classList.contains("hidden")) { miniHeader.classList.add("hidden"); return; }
  if (window.scrollY > 260) miniHeader.classList.remove("hidden");
  else miniHeader.classList.add("hidden");
}
window.addEventListener("scroll", updateMiniHeader, { passive: true });
