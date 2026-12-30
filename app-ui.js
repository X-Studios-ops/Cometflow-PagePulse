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

function renderScoreBreakdown(score) {
  if (!scoreBreakdownEl) return;
  if (!score || score.overall == null) {
    scoreBreakdownEl.innerHTML = "";
    return;
  }
  const rows = SCORE_CATS.map((c) => {
    const cat = score.categories[c.key];
    const lhText = cat.lighthouse != null ? String(cat.lighthouse) : "not available";
    let deltaText;
    if (cat.mode === "lighthouse") {
      deltaText = (cat.delta > 0 ? "+" : "") + cat.delta + (cat.capped ? " (capped 0-100)" : "");
    } else if (cat.mode === "checks") {
      deltaText = "from site checks only";
    } else {
      deltaText = "not checked";
    }
    const finalText = cat.final != null ? String(cat.final) : "—";
    return `<div class="score-breakdown-row"><span class="sb-cat">${esc(c.label)}</span><span class="sb-lh">Lighthouse ${esc(lhText)}</span><span class="sb-checks">${esc(cat.passed + "/" + cat.checked)} site checks passed</span><span class="sb-delta">${esc(deltaText)}</span><span class="sb-final">${esc(finalText)}</span></div>`;
  }).join("");
  const finals = SCORE_CATS.map((c) => score.categories[c.key].final).filter((n) => n != null);
  const summary = finals.length
    ? "Overall = average of measured category scores = (" + finals.join(" + ") + ") / " + finals.length + " = " + score.overall
    : "Overall = not checked (no measured scores)";
  scoreBreakdownEl.innerHTML = `<div class="score-breakdown-head">How the score was made</div>${rows}<div class="score-breakdown-sum">${esc(summary)}</div>`;
}

function renderScoreResult(score, url) {
  const overall = score ? score.overall : null;
  scoreUrl.textContent = url || "";
  if (overall == null) {
    overallScoreEl.textContent = "—";
    setRing(0);
    scoreSummary.textContent = "No measured checks available.";
    if (gradeBadgeEl) {
      gradeBadgeEl.textContent = "";
      gradeBadgeEl.className = "grade-badge";
      gradeBadgeEl.setAttribute("aria-label", "Grade");
    }
    const gradeSentenceEl = $("#gradeSentence");
    if (gradeSentenceEl) gradeSentenceEl.textContent = "";
    document.querySelectorAll(".score-card").forEach((card) => {
      card.querySelector(".card-num").textContent = "—";
      card.classList.remove("green", "yellow", "red");
      card.querySelector(".card-status").textContent = "Not checked";
    });
    if (scoreBreakdownEl) scoreBreakdownEl.innerHTML = "";
    return;
  }

  countUp(overallScoreEl, overall, 1100);
  setRing(overall);
  const g = gradeInfo(overall);
  scoreSummary.textContent = "Overall score " + overall + " / 100" + (score.lighthouseAvailable ? "" : " — PageSpeed unavailable, score from site checks only");
  if (gradeBadgeEl) {
    gradeBadgeEl.textContent = g.grade;
    gradeBadgeEl.className = "grade-badge " + scoreClass(overall);
    gradeBadgeEl.setAttribute("aria-label", "Grade " + g.grade);
  }
  const gradeSentence = $("#gradeSentence");
  if (gradeSentence) gradeSentence.textContent = g.sentence;

  document.querySelectorAll(".score-card").forEach((card) => {
    const key = card.getAttribute("data-cat");
    const cat = score.categories[key];
    const n = cat ? cat.final : null;
    const num = card.querySelector(".card-num");
    const status = card.querySelector(".card-status");
    card.classList.remove("green", "yellow", "red");
    if (n == null) {
      num.textContent = "—";
      status.textContent = "Not checked";
      return;
    }
    countUp(num, n, 900);
    card.classList.add(scoreClass(n));
    status.textContent = n >= 90 ? "Good" : n >= 50 ? "Needs work" : "Poor";
  });

  renderScoreBreakdown(score);
  if (overall >= 90) celebrate();
}

function renderPsi(data, url, siteData) {
  const lhr = data.lighthouseResult;
  if (!lhr) throw new Error("No Lighthouse result returned.");
  const score = computeScore(data, siteData || null);
  renderScoreResult(score, url);
  renderMetrics(lhr);
  renderFixes(lhr);
  if (typeof renderHowToFix === "function") renderHowToFix();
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

  let mentionsData = null;
  let mentionsErr = null;
  const mentionsPromise = sitePromise.then(() => {
    const name = (siteData && ((siteData.openGraph && siteData.openGraph.siteName) || (siteData.seo && siteData.seo.title))) || "";
    return runMentions(url, name)
      .then((d) => { mentionsData = d; })
      .catch((err) => { mentionsErr = err; });
  });

  let progressVal = 10;
  const ticker = setInterval(() => {
    progressVal = Math.min(progressVal + 5, 90);
    setProgress(progressVal, "Checking…");
  }, 400);

  await Promise.all([mobilePromise, desktopPromise, sitePromise, mentionsPromise]);
  clearInterval(ticker);
  setProgress(100, "Done");

  if (siteData) renderSiteChecks(siteData);
  else siteChecksEl.innerHTML = `<p class="panel-sub">Site check failed: ${esc(siteErr ? siteErr.message : "unknown error")}</p>`;

  const psiData = strategy === "desktop" ? psiDesktop : psiMobile;
  const psiErr = strategy === "desktop" ? psiDesktopErr : psiMobileErr;
  const psiBusy = !!(psiErr && /busy/i.test(psiErr.message || ""));

  const score = computeScore(psiData || null, siteData || null);
  if (psiData) {
    try { renderPsi(psiData, url, siteData || null); }
    catch (err) {
      renderScoreResult(score, url);
      fixListEl.innerHTML = `<p class="panel-sub">Could not render PageSpeed audits: ${esc(err.message || "unknown error")}</p>`;
    }
  } else {
    const msg = psiBusy
      ? "Google PageSpeed is busy right now. Wait about a minute and check again."
      : (psiErr ? (psiErr.message || "PageSpeed check failed.") : "PageSpeed results unavailable.");
    fixListEl.innerHTML = `<p class="panel-sub">${esc(msg)}</p>`;
    metricsEl.innerHTML = "";
    renderScoreResult(score, url);
    if (typeof renderHowToFix === "function") renderHowToFix();
    if (psiBusy) {
      document.querySelectorAll(".score-card").forEach((card) => {
        const status = card.querySelector(".card-status");
        if (status) status.textContent = "Not checked: Google was busy";
      });
    }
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

  renderMentions(mentionsData, mentionsErr);
  const mentionsResult = mentionsData || {
    status: "unavailable",
    checked: false,
    brand: null,
    domain: null,
    count: null,
    sites: [],
    reason: mentionsErr ? (mentionsErr.message || "Mentions check failed.") : "Bing search did not return data.",
  };
  lastResult = { psiData: psiData, psiMobile: psiMobile, psiDesktop: psiDesktop, siteData: siteData, url: url, strategy: strategy, score: score, mentions: mentionsResult, psiBusy: psiBusy };
  if (siteData) {
    renderPreviews(siteData, url);
    renderAiReadiness(siteData.aiReadiness);
    renderPagesCount(siteData.sitemap);
    fetchFetchable(url);
  }
  renderAiExplainCard();
  if (typeof renderHowToFix === "function") renderHowToFix();
  renderDevicePreviews(lastResult);
  results.classList.remove("hidden");
  if (miniScore) miniScore.textContent = score.overall != null ? String(score.overall) : "—";
  if (miniGrade) {
    if (score.overall != null) {
      const g = gradeInfo(score.overall);
      miniGrade.textContent = g.grade;
      miniGrade.className = "mini-grade " + scoreClass(score.overall);
    } else {
      miniGrade.textContent = "";
    }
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
    showToast("Report copied");
    setTimeout(() => (btn.textContent = "Copy report"), 1500);
  } catch (e) {
    btn.textContent = "Copy failed";
  }
});
$("#shareBtn") && $("#shareBtn").addEventListener("click", async () => {
  const btn = $("#shareBtn");
  const text = buildReportText();
  if (navigator.share) {
    try { await navigator.share({ title: "Cometflow SiteSage report", text: text }); }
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
  a.download = "sitesage-report.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
});

function buildReportText() {
  if (!lastResult) return "";
  const lines = [];
  lines.push("Cometflow SiteSage report");
  lines.push("URL: " + (lastResult.url || ""));
  if (lastResult.siteData) {
    lines.push("Final URL: " + (lastResult.siteData.finalUrl || ""));
  }
  const score = computeScore(lastResult.psiData || null, lastResult.siteData || null);
  if (score.overall != null) {
    const g = gradeInfo(score.overall);
    lines.push("Overall score: " + score.overall + " (" + g.grade + ")");
    SCORE_CATS.forEach((c) => {
      const cat = score.categories[c.key];
      let line = c.label + ": " + (cat.final != null ? cat.final : "not checked");
      if (cat.mode === "lighthouse") {
        line += " (Lighthouse " + cat.lighthouse + (cat.delta >= 0 ? " +" : " ") + cat.delta + " from site checks, " + cat.passed + "/" + cat.checked + " passed" + (cat.capped ? ", capped 0-100" : "") + ")";
      } else if (cat.mode === "checks") {
        line += " (Lighthouse not available, site checks only, " + cat.passed + "/" + cat.checked + " passed)";
      } else {
        line += " (not checked)";
      }
      lines.push(line);
    });
    const finals = SCORE_CATS.map((c) => score.categories[c.key].final).filter((n) => n != null);
    lines.push("Score breakdown: overall = average of (" + finals.join(" + ") + ") / " + finals.length + " = " + score.overall);
    if (lastResult.psiBusy) lines.push("PageSpeed: not checked — Google was busy. Try again in a minute.");
  } else {
    lines.push("Overall score: not checked");
    lines.push(lastResult.psiBusy ? "PageSpeed: not checked — Google was busy. Try again in a minute." : "PageSpeed: unavailable");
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
  lines.push("Brand mentions (not part of score):");
  const m = lastResult.mentions;
  if (m && m.status === "ok") {
    lines.push("Websites found on Bing: " + m.count + (m.brand ? " (site name: " + m.brand + ")" : ""));
    if (m.count > 0) {
      (m.sites || []).forEach((s, i) => {
        lines.push((i + 1) + ". " + s.domain + " — " + s.title + " — " + s.url);
      });
      if (m.count > (m.sites || []).length) lines.push("Showing first " + (m.sites || []).length + " of " + m.count + " websites found.");
    } else {
      lines.push("No other websites found that mention this name.");
    }
    lines.push("Source: " + (m.source || "Bing web search") + ". Pages on " + (m.domain || "the checked site") + " and its subdomains are not counted.");
  } else {
    lines.push("Not checked: " + ((m && m.reason) || "Bing search is not available today."));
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
  const score = computeScore(r.psiData || null, r.siteData || null);
  out.overallScore = score.overall;
  out.scores = {
    performance: score.categories.performance.final,
    accessibility: score.categories.accessibility.final,
    bestPractices: score.categories["best-practices"].final,
    seo: score.categories.seo.final,
  };
  out.scoreBreakdown = {
    performance: score.categories.performance,
    accessibility: score.categories.accessibility,
    bestPractices: score.categories["best-practices"],
    seo: score.categories.seo,
  };
  const m = r.mentions;
  out.brandMentions = m ? (m.status === "ok" ? {
    status: "ok",
    brand: m.brand,
    domain: m.domain,
    count: m.count,
    source: m.source,
    scannedResults: m.scannedResults,
    sites: (m.sites || []).map((s) => ({ domain: s.domain, title: s.title, url: s.url })),
    notPartOfScore: true,
  } : {
    status: "unavailable",
    reason: m.reason || "Bing search is not available today.",
    notPartOfScore: true,
  }) : null;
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
  out.fixes = Array.isArray(r.fixes) ? r.fixes : [];
  return out;
}


/* ============================================================
   Pass 7 polish: toast, example chips, sidebar actions
   ============================================================ */
function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove("show"), 2200);
}

document.querySelectorAll(".example-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    const u = btn.getAttribute("data-url");
    if (urlInput) { urlInput.value = u; urlInput.focus(); }
  });
});

const pdf2 = document.getElementById("savePdfBtn2");
const copy2 = document.getElementById("copyReportBtn2");
if (pdf2) pdf2.addEventListener("click", () => { const b = document.getElementById("savePdfBtn"); if (b) b.click(); });
if (copy2) copy2.addEventListener("click", () => { const b = document.getElementById("copyReportBtn"); if (b) b.click(); });
