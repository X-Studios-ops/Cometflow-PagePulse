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
const scoreBreakdownEl = $("#scoreBreakdown");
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
const brokenLinksEl = $("#brokenLinksBlock");

manualReviewBtn.href = CONTACT_LINK;

let lastResult = null;
let allFixes = [];
let currentFilter = "all";
let currentSearch = "";
let currentDevice = "mobile";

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

function sourceNoteFor(source, scope) {
  if (source === "crux") {
    return "PageSpeed was busy, so these numbers came from real user data (CrUX)" + (scope === "origin" ? " for the whole site" : "") + ".";
  }
  if (source === "webpagetest") return "These numbers came from WebPageTest because PageSpeed was busy.";
  return "";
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

async function runLinksCheck(url) {
  const res = await fetch("/api/links-check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: url }),
  });
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = j.error || ""; } catch (e) { detail = await res.text(); }
    const err = new Error(detail || ("Links check failed (" + res.status + ")"));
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
    { id: "interaction-to-next-paint", label: "Interaction to Next Paint", optional: true },
  ];
  metricDefs.forEach((m) => {
    const a = audits[m.id];
    if (m.optional && !a) return;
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

const SCORE_CATS = [
  { key: "performance", label: "Performance" },
  { key: "accessibility", label: "Accessibility" },
  { key: "best-practices", label: "Best Practices" },
  { key: "seo", label: "SEO" },
];

function lighthouseCategoryScores(psiData) {
  const out = {};
  const lhr = psiData && psiData.lighthouseResult;
  const cats = (lhr && lhr.categories) || {};
  SCORE_CATS.forEach((c) => {
    const cat = cats[c.key];
    out[c.key] = cat && typeof cat.score === "number" && isFinite(cat.score) ? Math.round(cat.score * 100) : null;
  });
  return out;
}

function computeScore(psiData, siteData) {
  const lh = lighthouseCategoryScores(psiData);
  const groups = buildSiteChecks(siteData);
  const checks = flattenSiteChecks(groups);
  const categories = {};
  let lighthouseAvailable = false;

  SCORE_CATS.forEach((c) => {
    const catChecks = checks.filter((r) => r.category === c.key);
    const passed = catChecks.filter((r) => r.status === "pass").length;
    const failed = catChecks.filter((r) => r.status === "fail").length;
    const checked = passed + failed;
    const signed = catChecks.reduce((sum, r) => sum + (r.status === "pass" ? r.weight : -r.weight), 0);
    const base = lh[c.key];
    let final = null;
    let delta = null;
    let capped = false;
    let mode = "none";
    if (base != null) {
      mode = "lighthouse";
      lighthouseAvailable = true;
      const raw = base + signed;
      final = Math.max(0, Math.min(100, raw));
      delta = final - base;
      capped = raw !== final;
    } else if (checked > 0) {
      mode = "checks";
      const passWeight = catChecks.filter((r) => r.status === "pass").reduce((sum, r) => sum + r.weight, 0);
      const totalWeight = catChecks.reduce((sum, r) => sum + r.weight, 0);
      final = totalWeight > 0 ? Math.round((100 * passWeight) / totalWeight) : null;
      delta = null;
    }
    categories[c.key] = {
      key: c.key,
      label: c.label,
      lighthouse: base,
      final: final,
      delta: delta,
      signed: signed,
      capped: capped,
      mode: mode,
      passed: passed,
      checked: checked,
      weight: catChecks.reduce((sum, r) => sum + r.weight, 0),
    };
  });

  const finals = SCORE_CATS.map((c) => categories[c.key].final).filter((n) => n != null);
  const overall = finals.length ? Math.round(finals.reduce((a, b) => a + b, 0) / finals.length) : null;

  return {
    overall: overall,
    lighthouseAvailable: lighthouseAvailable,
    hasSiteChecks: !!groups,
    categories: categories,
    checks: checks,
  };
}

function renderSiteChecks(data) {
  siteChecksEl.innerHTML = "";
  if (!data) {
    siteChecksEl.innerHTML = `<p class="panel-sub">Site check unavailable.</p>`;
    return;
  }
  const groups = buildSiteChecks(data) || [];
  groups.forEach((g) => {
    const wrap = document.createElement("div");
    wrap.className = "site-check-group";
    const h = document.createElement("h4");
    h.textContent = g.title;
    wrap.appendChild(h);
    g.rows.forEach((r) => {
      const cls = r.status === "pass" ? "ok" : r.status === "fail" ? "fail" : r.status === "na" ? "na" : "info";
      const div = document.createElement("div");
      div.className = "site-check " + cls;
      div.innerHTML = `<span class="label">${esc(r.label)}</span><span class="value">${esc(r.value)}</span>${r.extra ? `<span class="extra">${esc(r.extra)}</span>` : ""}`;
      wrap.appendChild(div);
    });
    siteChecksEl.appendChild(wrap);
  });
}
