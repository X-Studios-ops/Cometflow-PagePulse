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

function renderScoreResult(score, url, source, scope) {
  const overall = score ? score.overall : null;
  const sourceNote = typeof sourceNoteFor === "function" ? sourceNoteFor(source, scope) : "";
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
  scoreSummary.textContent = "Overall score " + overall + " / 100" + (score.lighthouseAvailable ? "" : " — PageSpeed unavailable, score from site checks only") + (sourceNote ? ". " + sourceNote : "");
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
    status.textContent = sourceNote
      ? (source === "crux" ? "From CrUX (real user data)" : "From WebPageTest")
      : (n >= 90 ? "Good" : n >= 50 ? "Needs work" : "Poor");
  });

  renderScoreBreakdown(score);
  if (overall >= 90) celebrate();
}

function renderPsi(data, url, siteData) {
  const lhr = data.lighthouseResult;
  if (!lhr) throw new Error("No Lighthouse result returned.");
  const source = data.source || "psi";
  const score = computeScore(data, siteData || null);
  renderScoreResult(score, url, source, data.scope);
  renderMetrics(lhr);
  if (source === "psi") {
    renderFixes(lhr);
  } else {
    const note = sourceNoteFor(source, data.scope);
    quickWinsEl.innerHTML = "";
    quickWinsEl.classList.add("hidden");
    allFixes = [];
    fixListEl.innerHTML = `<p class="panel-sub">${esc(note)} PageSpeed audit details are not available for this source.</p>`;
  }
  if (typeof renderHowToFix === "function") renderHowToFix();
}

function renderReportUI(result) {
  if (!result) return;
  const url = result.url || "";
  const siteData = result.siteData || null;
  const psiData = result.psiData || null;
  const psiBusy = !!result.psiBusy;
  const score = result.score || computeScore(psiData, siteData);
  lastResult = result;

  const reportContainer = results.querySelector(".container");
  if (reportContainer) {
    const existingNote = reportContainer.querySelector(".pp-saved-note");
    if (existingNote) existingNote.remove();
    if (result.fromSaved) {
      const note = document.createElement("p");
      note.className = "pp-saved-note";
      note.textContent = "Saved on this device";
      reportContainer.prepend(note);
    }
  }

  if (siteData) renderSiteChecks(siteData);
  else siteChecksEl.innerHTML = `<p class="panel-sub">Site check failed: ${esc(result.siteErrorMessage || "unknown error")}</p>`;

  if (psiData) {
    try { renderPsi(psiData, url, siteData); }
    catch (err) {
      renderScoreResult(score, url);
      fixListEl.innerHTML = `<p class="panel-sub">Could not render PageSpeed audits: ${esc(err.message || "unknown error")}</p>`;
    }
  } else {
    const msg = psiBusy
      ? "Some checks were incomplete. Looks like Google is busy right now. Please try again in a minute. Meanwhile, connect your integrations and chat with our AI to make your site even better."
      : (result.psiErrorMessage || "PageSpeed results unavailable.");
    fixListEl.innerHTML = `<p class="panel-sub">${esc(msg)}</p>`;
    metricsEl.innerHTML = "";
    renderScoreResult(score, url);
    if (typeof renderHowToFix === "function") renderHowToFix();
    if (psiBusy) {
      document.querySelectorAll(".score-card").forEach((card) => {
        const status = card.querySelector(".card-status");
        if (status) status.textContent = "Incomplete: Google was busy";
      });
    }
  }

  results.querySelectorAll(".error-box.pp-note").forEach((n) => n.remove());
  const errLines = result.errorLines || [];
  if (errLines.length === 2) {
    showError(errLines.join(" | "));
  } else if (errLines.length === 1) {
    hideError();
    const note = document.createElement("div");
    note.className = "error-box pp-note";
    note.style.background = "var(--accent-soft)";
    note.style.color = "var(--text)";
    note.style.borderColor = "var(--accent)";
    note.textContent = errLines[0];
    results.prepend(note);
  } else {
    hideError();
  }

  renderMentions(result.mentions || null, null);
  if (siteData) {
    renderPreviews(siteData, url);
    renderAiReadiness(siteData.aiReadiness);
    renderPagesCount(siteData.sitemap);
  }
  if (typeof renderHowToFix === "function") renderHowToFix();
  if (siteData) {
    if (result.fetchable !== undefined) renderFetchableResult(result.fetchable);
    else if (result.fromSaved) renderFetchableResult({ none: true });
    else fetchFetchable(url);
  } else if (result.fromSaved) {
    renderFetchableResult({ none: true });
  }
  if (typeof saveCheckContext === "function") saveCheckContext(result);
  if (typeof renderBrokenLinks === "function") renderBrokenLinks(result.linksCheck || (siteData && siteData.linksCheck) || null, url);
  renderDevicePreviews(result);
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
  document.dispatchEvent(new CustomEvent("pp-report-rendered", { detail: { url: url } }));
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

  if (window.ppHistory) {
    const saved = window.ppHistory.get(url);
    if (saved) {
      window.ppHistory.open(url);
      return;
    }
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

  let linksCheck = null;
  let linksErr = null;
  const linksPromise = runLinksCheck(url)
    .then((d) => { linksCheck = d; })
    .catch((err) => { linksErr = err; });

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

  await Promise.all([mobilePromise, desktopPromise, sitePromise, mentionsPromise, linksPromise]);
  clearInterval(ticker);
  setProgress(100, "Done");

  const psiData = strategy === "desktop" ? psiDesktop : psiMobile;
  const psiErr = strategy === "desktop" ? psiDesktopErr : psiMobileErr;
  const source = (psiData && psiData.source) || "";
  const sourceScope = (psiData && psiData.scope) || "";
  const psiBusy = !!(psiErr && /busy/i.test(psiErr.message || ""));
  if (siteData && linksCheck) siteData.linksCheck = linksCheck;
  if (siteData && linksErr) siteData.linksCheck = { ok: false, error: linksErr.message || "Links check failed." };
  if (!siteData && linksCheck) {
    // keep links result available even if site check failed
  }
  const score = computeScore(psiData || null, siteData || null);

  const errors = [];
  if (psiErr) errors.push("PageSpeed: " + (psiErr.message || "failed"));
  if (siteErr) errors.push("Site check: " + (siteErr.message || "failed"));

  const mentionsResult = mentionsData || {
    status: "unavailable",
    checked: false,
    brand: null,
    domain: null,
    count: null,
    sites: [],
    reason: mentionsErr ? (mentionsErr.message || "Mentions check failed.") : "Bing search did not return data.",
  };
  lastResult = {
    psiData: psiData,
    psiMobile: psiMobile,
    psiDesktop: psiDesktop,
    siteData: siteData,
    linksCheck: linksCheck || (linksErr ? { ok: false, error: linksErr.message || "Links check failed." } : null),
    url: url,
    strategy: strategy,
    score: score,
    mentions: mentionsResult,
    psiBusy: psiBusy,
    source: source,
    sourceScope: sourceScope,
    siteErrorMessage: siteErr ? (siteErr.message || "unknown error") : "",
    psiErrorMessage: psiErr ? (psiErr.message || "PageSpeed check failed.") : "",
    errorLines: errors,
    savedAt: Date.now(),
  };
  renderReportUI(lastResult);
  if (typeof saveScan === "function") saveScan(lastResult);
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
    if (lastResult.source && lastResult.source !== "psi") {
      const note = sourceNoteFor(lastResult.source, lastResult.sourceScope);
      if (note) lines.push(note);
    }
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

const fetchableEl = $("#fetchableCount");
function renderFetchableResult(payload) {
  if (!fetchableEl) return;
  if (!payload || payload.none) {
    fetchableEl.innerHTML = `<p class="panel-sub">Not saved in this report.</p>`;
    return;
  }
  if (payload.empty) {
    fetchableEl.innerHTML = `<p class="panel-sub">No sitemap pages found to sample. Page count is not available for this site yet.</p>`;
    return;
  }
  if (payload.error) {
    fetchableEl.innerHTML = `<p class="panel-sub">Fetchable check not available: ${esc(payload.error)}</p>`;
    return;
  }
  const data = payload.data || {};
  const brokenCount = payload.brokenCount != null ? payload.brokenCount : ((lastResult && lastResult.siteData && lastResult.siteData.brokenLinks) ? lastResult.siteData.brokenLinks.length : 0);
  fetchableEl.innerHTML = `
    <div class="pages-count-row">
      <div class="pages-count-num">${esc(String(data.fetchable))} of ${esc(String(data.sampled))}</div>
      <div class="pages-count-sub">sampled pages fetchable by Google (of ${esc(String(data.totalSitemapUrls))} in sitemap). Broken links: ${esc(String(brokenCount))}.</div>
    </div>
    <p class="panel-sub" style="margin-top:6px;">This tells whether Google can fetch and index these pages. It is not the number already indexed in Google; that number needs a connected Google Search Console account.</p>
  `;
}
async function fetchFetchable(url) {
  if (!fetchableEl) return;
  fetchableEl.innerHTML = `<p class="panel-sub">Checking sampled pages…</p>`;
  let payload;
  try {
    const res = await fetch("/api/fetchable?url=" + encodeURIComponent(url));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Fetchable check failed");
    if (!data.sampled) {
      payload = { empty: true };
    } else {
      const brokenCount = (lastResult && lastResult.siteData && lastResult.siteData.brokenLinks) ? lastResult.siteData.brokenLinks.length : 0;
      payload = { data: data, brokenCount: brokenCount };
    }
  } catch (e) {
    payload = { error: e.message || "unknown error" };
  }
  if (lastResult && lastResult.url === url) {
    lastResult.fetchable = payload;
    if (typeof updateSavedScan === "function") updateSavedScan(lastResult);
  }
  if (lastResult && lastResult.url === url) renderFetchableResult(payload);
}

function saveCheckContext(result) {
  if (!result) return;
  try {
    const score = result.score || computeScore(result.psiData || null, result.siteData || null);
    const cats = {};
    SCORE_CATS.forEach((c) => {
      const cat = score.categories[c.key];
      if (cat && cat.final != null) cats[c.label] = cat.final;
    });
    let failed = [];
    if (result.siteData && typeof buildSiteChecks === "function") {
      const rows = flattenSiteChecks(buildSiteChecks(result.siteData) || []);
      failed = rows.filter((r) => r.status === "fail").map((r) => r.label + (r.value ? " (" + r.value + ")" : "")).slice(0, 25);
    }
    const topFixes = Array.isArray(result.fixes) ? result.fixes.slice(0, 8).map((f) => f.name).filter(Boolean) : [];
    const ctx = {
      siteUrl: result.url || "",
      overallScore: score.overall != null ? score.overall : null,
      categoryScores: cats,
      failedChecks: failed,
      topFixes: topFixes,
    };
    sessionStorage.setItem("pp_last_check", JSON.stringify(ctx));
  } catch (e) {}
}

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
