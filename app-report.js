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

function renderPagesCount(sm) {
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

const FIX_INFO = {
  "http-status": { why: "A broken response means visitors and search engines cannot load the page.", steps: ["Fix the server error or missing route.", "Make sure the URL returns HTTP 200.", "Re-run the check."] },
  "ttfb": { why: "A slow first byte delays the whole page load.", steps: ["Use a faster host or enable page caching.", "Reduce server work and database queries.", "Serve a cached version of the page."] },
  "redirect-loop": { why: "A redirect loop traps visitors and search engines.", steps: ["Check your redirect rules for cycles.", "Point each redirect to its final URL.", "Test the URL in a browser."] },
  "https-final": { why: "HTTP pages are marked not secure and can hurt trust and SEO.", steps: ["Install a TLS certificate.", "Serve the site over HTTPS.", "Update internal links to HTTPS."] },
  "https-redirect": { why: "Visitors on HTTP are not sent to the secure version.", steps: ["Add an HTTP to HTTPS redirect (301).", "Make sure it covers all paths.", "Test both http:// and https://."] },
  "viewport": { why: "Without a viewport tag the page is hard to use on phones.", steps: ["Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> to the head.", "Test on a phone.", "Re-run the check."] },
  "viewport-sane": { why: "A bad viewport setting breaks mobile layout.", steps: ["Use width=device-width, initial-scale=1.", "Remove fixed widths.", "Test on a phone."] },
  "title": { why: "The title shows in search results and browser tabs.", steps: ["Write a title of 30 to 60 characters.", "Include the main keyword and brand.", "Put it in the <title> tag."] },
  "meta-description": { why: "The description shows under your link in search results.", steps: ["Write a description of 120 to 160 characters.", "Summarise the page in plain words.", "Add it as <meta name=\"description\">."] },
  "single-h1": { why: "One clear H1 helps search engines and screen readers.", steps: ["Use exactly one <h1> per page.", "Make it describe the page topic.", "Demote other headings to <h2>."] },
  "canonical": { why: "A canonical tag prevents duplicate-content issues.", steps: ["Add <link rel=\"canonical\" href=\"...\"> to the head.", "Point it at the preferred URL.", "Keep it consistent across pages."] },
  "lang-attr": { why: "The lang attribute helps screen readers and search engines.", steps: ["Add lang=\"en\" (or your language) to the <html> tag.", "Use a valid language code.", "Re-run the check."] },
  "noindex": { why: "Noindex tells search engines not to list the page.", steps: ["Remove noindex if the page should be indexed.", "Check meta robots and X-Robots-Tag.", "Re-run the check."] },
  "images-alt": { why: "Alt text helps screen readers and image search.", steps: ["Add alt=\"...\" to every <img>.", "Describe what the image shows.", "Leave decorative images alt=\"\"."] },
  "cache-control": { why: "Caching speeds up repeat visits.", steps: ["Set a Cache-Control header with max-age.", "Use a CDN or server config.", "Test with the network tab."] },
  "content-encoding": { why: "Compression makes files smaller and faster.", steps: ["Enable gzip or brotli on the server.", "Compress HTML, CSS and JS.", "Verify the Content-Encoding header."] },
  "sitemap": { why: "A sitemap helps search engines find your pages.", steps: ["Create sitemap.xml listing your URLs.", "Place it at /sitemap.xml.", "Submit it in Search Console."] },
  "favicon": { why: "A favicon shows in browser tabs and bookmarks.", steps: ["Add a favicon.ico or PNG.", "Link it in the head.", "Test in a browser tab."] },
  "robots": { why: "robots.txt guides crawlers.", steps: ["Create /robots.txt.", "Allow the pages you want indexed.", "Point to your sitemap."] },
  "robots-blocks": { why: "robots.txt is blocking this page from crawlers.", steps: ["Remove the Disallow rule for this path.", "Allow the page in robots.txt.", "Re-run the check."] },
  "og-title": { why: "Open Graph title controls how the link looks when shared.", steps: ["Add <meta property=\"og:title\" content=\"...\">.", "Match it to your page title.", "Test with a link preview tool."] },
  "og-description": { why: "Open Graph description shows in shared links.", steps: ["Add <meta property=\"og:description\" content=\"...\">.", "Keep it under 200 characters.", "Test the preview."] },
  "og-image": { why: "Open Graph image shows as a thumbnail when shared.", steps: ["Add <meta property=\"og:image\" content=\"...\">.", "Use an image of at least 1200x630.", "Test the preview."] },
  "structured-data": { why: "Structured data helps search engines understand the page.", steps: ["Add JSON-LD with schema.org types.", "Validate with Google's Rich Results Test.", "Fix any parse errors."] },
  "hsts-max-age": { why: "A short HSTS max-age leaves visitors unprotected.", steps: ["Set max-age to at least 15768000 (6 months).", "Add includeSubDomains if possible.", "Add preload when ready."] },
  "hsts-subdomains": { why: "Subdomains are not covered by HSTS.", steps: ["Add includeSubDomains to the HSTS header.", "Check all subdomains work over HTTPS.", "Re-run the check."] },
  "hsts-preload": { why: "Preload puts your site in browsers' HSTS list.", steps: ["Submit to hstspreload.org.", "Keep HSTS for at least 1 year."] },
  "cookies": { why: "Unsafe cookies can leak data.", steps: ["Set Secure and SameSite on cookies.", "Use HttpOnly where possible.", "Re-run the check."] },
  "canonical-match": { why: "Canonical and final URL mismatch confuses search engines.", steps: ["Make the canonical match the final URL.", "Remove trailing slash differences.", "Re-run the check."] },
  "lang-valid": { why: "An invalid lang value confuses assistive tools.", steps: ["Use a valid language code like en or en-GB.", "Fix the lang attribute value.", "Re-run the check."] },
  "broken-links": { why: "Broken links hurt trust and SEO.", steps: ["Fix or remove the broken URLs.", "Check redirects and typos.", "Re-run the check."] },
  "mixed-content": { why: "Mixed content blocks or warns in browsers.", steps: ["Serve all assets over HTTPS.", "Fix http:// links in your HTML.", "Re-run the check."] },
  "cert-expiry": { why: "An expiring certificate can break the site.", steps: ["Renew the certificate before expiry.", "Set auto-renewal.", "Re-run the check."] },
};

function _fixInfo(id) { return FIX_INFO[id] || null; }

function _stepsFor(id, fallbackPlain) {
  const info = _fixInfo(id);
  let steps = info && info.steps ? info.steps.slice() : [];
  if (!steps.length) {
    if (fallbackPlain) steps.push(fallbackPlain);
    steps.push("Re-run the check to confirm it passes.");
  }
  if (steps.length < 2) steps.push("Re-run the check to confirm it passes.");
  if (steps.length > 4) steps = steps.slice(0, 4);
  return steps;
}

function _whyFor(id, auditOrRow) {
  const info = _fixInfo(id);
  if (info && info.why) return info.why;
  if (auditOrRow && auditOrRow.description) {
    const t = String(auditOrRow.description).replace(/<[^>]*>/g, "").trim();
    if (t) return t.slice(0, 120);
  }
  return "This check did not pass.";
}

function buildHowToFixes() {
  const fixes = [];
  if (typeof allFixes !== "undefined" && Array.isArray(allFixes)) {
    allFixes.forEach(function (f) {
      const a = f.audit || {};
      const value = a.displayValue ? a.displayValue : (a.score != null ? Math.round(a.score * 100) + "%" : "Not measured");
      fixes.push({
        name: a.title || f.id,
        why: _whyFor(f.id, a),
        steps: _stepsFor(f.id, f.plain),
        value: value,
        source: "pagespeed",
      });
    });
  }
  if (lastResult && lastResult.siteData) {
    const groups = (typeof buildSiteChecks === "function") ? (buildSiteChecks(lastResult.siteData) || []) : [];
    groups.forEach(function (g) {
      (g.rows || []).forEach(function (r) {
        if (r.status !== "fail") return;
        fixes.push({
          name: r.label,
          why: _whyFor(r.id, r),
          steps: _stepsFor(r.id, null),
          value: r.value || "Not measured",
          source: "site",
        });
      });
    });
  }
  return fixes;
}

function renderHowToFix() {
  const el = document.getElementById("howToFix");
  if (!el) return;
  const fixes = buildHowToFixes();
  if (lastResult) lastResult.fixes = fixes;
  const sourceNote = (lastResult && typeof sourceNoteFor === "function") ? sourceNoteFor(lastResult.source, lastResult.sourceScope) : '';
  const partialNote = ((lastResult && lastResult.psiBusy)
    ? '<p class="panel-sub">Some fixes are hidden because a few checks could not run.</p>'
    : '') + (sourceNote ? '<p class="panel-sub">' + esc(sourceNote) + '</p>' : '');
  if (!fixes.length) {
    el.innerHTML = '<div class="how-to-fix-card">' + partialNote + '<p class="panel-sub">Nothing to fix. All checks passed.</p></div>';
    return;
  }
  const items = fixes.map(function (f) {
    return '<div class="how-to-fix-item">' +
      '<div class="how-to-fix-head"><span class="how-to-fix-name">' + esc(f.name) + '</span><span class="how-to-fix-value">' + esc(f.value) + '</span></div>' +
      '<p class="how-to-fix-why">' + esc(f.why) + '</p>' +
      '<ol class="how-to-fix-steps">' + f.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join("") + '</ol>' +
      '</div>';
  }).join("");
  el.innerHTML = '<div class="how-to-fix-card">' +
    '<div class="section-head"><h3>How to fix</h3><p class="section-sub">Failed or weak checks only. Values are from this run.</p></div>' +
    partialNote +
    '<div class="how-to-fix-list">' + items + '</div>' +
    '<div class="how-to-fix-actions"><button type="button" class="btn-secondary btn-sm" id="copyFixesBtn">Copy fixes</button></div>' +
    '</div>';
  const btn = document.getElementById("copyFixesBtn");
  if (btn) btn.addEventListener("click", async function () {
    const text = fixes.map(function (f) {
      return f.name + " — " + f.value + "\n" + f.why + "\n" + f.steps.map(function (s, i) { return (i + 1) + ". " + s; }).join("\n");
    }).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = "Copied!";
      if (typeof showToast === "function") showToast("Fixes copied");
      setTimeout(function () { btn.textContent = "Copy fixes"; }, 1500);
    } catch (e) {
      btn.textContent = "Copy failed";
    }
  });
}

function renderBrokenLinks(data, url) {
  if (!brokenLinksEl) return;
  brokenLinksEl.innerHTML = "";
  if (!data || data.ok === false) {
    const msg = (data && data.error) ? data.error : "Could not check this site right now.";
    brokenLinksEl.innerHTML = '<p class="panel-sub">Broken links: could not check this site right now.</p>';
    if (msg && msg !== "Could not check this site right now.") {
      brokenLinksEl.innerHTML += '<p class="panel-sub">' + esc(msg) + '</p>';
    }
    return;
  }
  const checked = Number(data.checked) || 0;
  const broken = Number(data.broken) || 0;
  const working = Number(data.working) || 0;
  const notChecked = Number(data.notChecked) || 0;
  const summary = document.createElement("div");
  summary.className = "broken-links-summary";
  summary.innerHTML = '<div class="site-check ' + (broken === 0 ? "ok" : "fail") + '"><span class="label">Links checked</span><span class="value">' + esc(String(checked)) + ' links checked, ' + esc(String(broken)) + ' broken</span><span class="extra">' + esc(String(working)) + ' working' + (notChecked ? ', ' + esc(String(notChecked)) + ' not checked' : '') + '</span></div>';
  brokenLinksEl.appendChild(summary);

  if (data.firstFix) {
    const ff = document.createElement("p");
    ff.className = "broken-links-firstfix";
    ff.textContent = String(data.firstFix);
    brokenLinksEl.appendChild(ff);
  }

  const cnc = Array.isArray(data.couldNotConfirm) ? data.couldNotConfirm : [];
  if (cnc.length) {
    const p = document.createElement("p");
    p.className = "panel-sub";
    p.textContent = cnc.length + " links could not be confirmed (site blocks bots).";
    brokenLinksEl.appendChild(p);
  }

  const byImpact = data.byImpact || { high: [], medium: [], low: [] };
  const groups = [
    { key: "high", title: "High impact", cls: "fail" },
    { key: "medium", title: "Medium impact", cls: "fail" },
    { key: "low", title: "Low impact", cls: "na" },
  ];
  let shown = 0;
  groups.forEach(function (g) {
    const items = byImpact[g.key] || [];
    if (!items.length) return;
    const wrap = document.createElement("div");
    wrap.className = "site-check-group";
    const h = document.createElement("h4");
    h.textContent = g.title;
    wrap.appendChild(h);
    items.forEach(function (l) {
      const div = document.createElement("div");
      div.className = "site-check " + g.cls;
      const urlText = String(l.href || "");
      const foundOn = String(l.foundOn || url || "");
      div.innerHTML = '<span class="label">' + esc(String(l.text || urlText)) + '</span>' +
        '<span class="value">' + esc(String(l.reason || (l.status || "error"))) + '</span>' +
        '<span class="extra broken-link-url">' + esc(urlText) + '</span>' +
        '<span class="extra">Found on: ' + esc(foundOn) + '</span>';
      wrap.appendChild(div);
      shown++;
    });
    brokenLinksEl.appendChild(wrap);
  });

}
