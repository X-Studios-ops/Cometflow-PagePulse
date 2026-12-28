const PSI_API_KEY = "YOUR_PSI_API_KEY";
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
const scoreCircle = $("#scoreCircle");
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
  themeToggle.textContent = theme === "dark" ? "Light" : "Dark";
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

async function runPsi(url, strategy) {
  if (!PSI_API_KEY || PSI_API_KEY === "YOUR_PSI_API_KEY") {
    const err = new Error("PageSpeed API key is not configured. Set PSI_API_KEY in app.js.");
    err.status = 401;
    throw err;
  }
  const endpoint = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
  const params = new URLSearchParams();
  params.set("url", url);
  params.append("category", "performance");
  params.append("category", "seo");
  params.append("category", "accessibility");
  params.append("category", "best-practices");
  params.set("strategy", strategy);
  if (PSI_API_KEY && PSI_API_KEY !== "YOUR_PSI_API_KEY") params.set("key", PSI_API_KEY);

  const res = await fetch(endpoint + "?" + params.toString());
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = j.error && j.error.message ? j.error.message : ""; } catch (e) {}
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

function renderSiteChecks(data) {
  siteChecksEl.innerHTML = "";
  if (!data) {
    siteChecksEl.innerHTML = `<p class="panel-sub">Site check unavailable.</p>`;
    return;
  }
  const rows = [];
  const headers = data.headers || {};
  const headerList = [
    ["HSTS", headers.hsts],
    ["CSP", headers.csp],
    ["X-Content-Type-Options", headers.xContentTypeOptions],
    ["X-Frame-Options", headers.xFrameOptions],
    ["Referrer-Policy", headers.referrerPolicy],
  ];
  headerList.forEach(([name, info]) => {
    const ok = !!(info && info.present);
    rows.push({ label: name, value: ok ? "Present" : "Missing", ok, extra: ok && info.value ? info.value : "" });
  });
  rows.push({ label: "sitemap.xml", value: data.sitemap && data.sitemap.present ? "Present" : "Missing", ok: !!(data.sitemap && data.sitemap.present), extra: data.sitemap && data.sitemap.url ? data.sitemap.url : "" });
  rows.push({ label: "Favicon", value: data.favicon && data.favicon.present ? "Present" : "Missing", ok: !!(data.favicon && data.favicon.present), extra: data.favicon && data.favicon.url ? data.favicon.url : "" });

  const og = data.openGraph || {};
  rows.push({ label: "Open Graph title", value: og.title ? "Present" : "Missing", ok: !!og.title, extra: og.title || "" });
  rows.push({ label: "Open Graph description", value: og.description ? "Present" : "Missing", ok: !!og.description, extra: og.description || "" });
  rows.push({ label: "Open Graph image", value: og.image ? "Present" : "Missing", ok: !!og.image, extra: og.image || "" });

  if (data.brokenLinks) {
    const total = data.totalLinks || 0;
    const checked = data.checkedLinks || 0;
    const broken = data.brokenLinks.length;
    rows.push({ label: "Broken links", value: broken === 0 ? "None" : broken + " broken", ok: broken === 0, extra: "Checked " + checked + " of " + total + " links" });
  }

  rows.forEach((r) => {
    const div = document.createElement("div");
    div.className = "site-check " + (r.ok ? "ok" : "fail");
    div.innerHTML = `<span class="label">${esc(r.label)}</span><span class="value">${esc(r.value)}</span>${r.extra ? `<span class="extra">${esc(r.extra)}</span>` : ""}`;
    siteChecksEl.appendChild(div);
  });

  if (data.brokenLinks && data.brokenLinks.length) {
    const wrap = document.createElement("div");
    wrap.style.marginTop = "10px";
    const h = document.createElement("p");
    h.className = "panel-sub";
    h.textContent = "Broken link details:";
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
      // failed audit: score not null and < 1, and not manual/informative
      if (a.score === null || a.score === undefined) return;
      if (a.scoreDisplayMode === "informative") return;
      if (a.score >= 1) return;
      failed.push({ id: ref.id, audit: a, weight: ref.weight || 0 });
    });
    // most serious first: lower score first, then weight desc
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
      item.open = false;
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
            <button type="button" class="copy-prompt">Copy fix prompt</button>
          </div>
        </div>
      `;
      const btn = item.querySelector(".copy-prompt");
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
  // generic
  if (audit.description) {
    // strip HTML tags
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

  overallScoreEl.textContent = avg;
  scoreCircle.className = "score-circle " + scoreClass(avg);
  scoreSummary.textContent = "Overall score " + avg + " / 100";
  scoreUrl.textContent = (data.id || url);

  // cards
  document.querySelectorAll(".score-card").forEach((card) => {
    const key = card.getAttribute("data-cat");
    const n = scores[key];
    card.querySelector(".card-num").textContent = n;
    card.className = "score-card " + scoreClass(n);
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

  // progress updates
  let progressVal = 10;
  const ticker = setInterval(() => {
    progressVal = Math.min(progressVal + 5, 90);
    setProgress(progressVal, "Checking…");
  }, 400);

  await Promise.all([psiPromise, sitePromise]);
  clearInterval(ticker);
  setProgress(100, "Done");

  // render site checks if available
  if (siteData) renderSiteChecks(siteData);
  else siteChecksEl.innerHTML = `<p class="panel-sub">Site check failed: ${esc(siteErr ? siteErr.message : "unknown error")}</p>`;

  // render PSI if available
  if (psiData) {
    try { renderPsi(psiData, url); }
    catch (err) { psiErr = err; }
  }

  if (!psiData && psiErr) {
    // show psi error but still show site checks
    const msg = psiErr.message || "PageSpeed check failed.";
    // append to fix list area
    fixListEl.innerHTML = `<p class="panel-sub">${esc(msg)}</p>`;
    metricsEl.innerHTML = "";
    overallScoreEl.textContent = "—";
    scoreCircle.className = "score-circle";
    scoreSummary.textContent = "PageSpeed unavailable";
    scoreUrl.textContent = url;
    document.querySelectorAll(".score-card").forEach((c) => {
      c.querySelector(".card-num").textContent = "—";
      c.className = "score-card";
      c.querySelector(".card-status").textContent = "";
    });
  }

  // combined error reporting
  const errors = [];
  if (psiErr) errors.push("PageSpeed: " + (psiErr.message || "failed"));
  if (siteErr) errors.push("Site check: " + (siteErr.message || "failed"));
  if (errors.length === 2) {
    showError(errors.join(" | "));
  } else if (errors.length === 1) {
    // partial failure: show as note, not blocking
    // already rendered the other; show small note in error box? Use progress text area instead.
    // Show a non-blocking notice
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
