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
    html = `<div class="frame frame--tablet"><div class="frame-screen"><img src="${esc(tabletUrl)}" alt="Tablet screenshot of ${esc(url)}" loading="lazy" onload="var c=this.closest('.device-preview').querySelector('.device-caption');if(c)c.textContent='Capture at 768px width via WordPress mshots.';" onerror="this.style.display='none';this.parentElement.innerHTML='<div class=\\'frame-screen--empty\\'>Screenshot not available — capture failed or timed out.</div>';" /></div></div><p class="device-caption">Capturing, a few seconds…</p>`;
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
        showToast("Fix prompt copied");
        setTimeout(() => (btn.textContent = "Copy fix prompt"), 1500);
      } catch (e) {
        btn.textContent = "Copy failed";
      }
    });
    fixListEl.appendChild(item);
  });
}

