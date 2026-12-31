// Cloudflare Pages Function: GET /api/check?url=
// Returns a full site report: security headers, sitemap/favicon, Open Graph,
// broken links, HTTPS/SSL, mobile, on-page SEO, images, robots.txt,
// caching/compression, mixed content, redirect chain, response info,
// AI readiness, and page count from sitemap.

import { getHeader, MAX_SUBREQUESTS, isPrivateHost, validateUrl, isPublicHost, matchTag, parseAttrs, findTags, extractTitle, extractMeta, extractCanonical, extractLang, extractViewport, countTag, headingOrderIssues, countImages, mixedContent, extractLinks, extractFavicon, extractMetaOG, extractStructuredData, extractTechSignals, cookieSafety, hstsQuality, langValidity, canonicalConsistency, duplicateDetails, parseRobotsText, botStatus, stripTags, wordCount, parseSitemaps } from "./_check-lib.js";
const MAX_LINKS = 30;
const MAX_REDIRECTS = 10;
const TIMEOUT_MS = 15000;
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX = 20;

const AI_BOTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-Web",
  "PerplexityBot", "Google-Extended", "CCBot", "Applebot-Extended",
  "Bytespider", "meta-externalagent",
];

// Best-effort rate limit: this Map lives in memory for one Worker isolate only.
// It resets on a new isolate and is not shared between Cloudflare locations.
// Keep it as the cheap first gate. The Cache API is not used: it is per-location,
// not atomic, and can be evicted, so it cannot enforce a shared limit reliably.
const rateMap = new Map();

function getClientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("x-forwarded-for") || "unknown";
}
function rateLimit(ip) {
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now - entry.start > RATE_LIMIT_WINDOW_MS) {
    rateMap.set(ip, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  if (entry.count > RATE_LIMIT_MAX) return false;
  return true;
}

function makeFetcher(hostCache) {
  let count = 0;
  const chain = [];
  async function fetchWithTimeout(url, opts = {}) {
    if (count >= MAX_SUBREQUESTS) throw new Error("Subrequest limit reached");
    let hostname = "";
    try { hostname = new URL(url).hostname; } catch (e) { throw new Error("Invalid URL"); }
    if (!(await isPublicHost(hostname, hostCache))) {
      const err = new Error("Blocked: private host");
      err.blocked = true;
      throw err;
    }
    count += 1;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...opts, signal: controller.signal, redirect: "manual" });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (loc) {
          let next;
          try { next = new URL(loc, url); } catch (e) { return res; }
          if (next.protocol === "http:" || next.protocol === "https:") {
            if (isPrivateHost(next.hostname)) {
              const err = new Error("Redirect to private host blocked");
              err.blocked = true;
              throw err;
            }
            if (chain.length === 0) chain.push(url);
            chain.push(next.toString());
            if (chain.length > MAX_REDIRECTS + 1) {
              return res;
            }
            try { await res.arrayBuffer(); } catch (e) {}
            return fetchWithTimeout(next.toString(), opts);
          }
        }
      }
      if (chain.length === 0) chain.push(url);
      return res;
    } finally {
      clearTimeout(t);
    }
  }
  async function rawFetch(url, opts = {}) {
    if (count >= MAX_SUBREQUESTS) throw new Error("Subrequest limit reached");
    let hostname = "";
    try { hostname = new URL(url).hostname; } catch (e) { throw new Error("Invalid URL"); }
    if (!(await isPublicHost(hostname, hostCache))) {
      const err = new Error("Blocked: private host");
      err.blocked = true;
      throw err;
    }
    count += 1;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      return await fetch(url, { ...opts, signal: controller.signal, redirect: "manual" });
    } finally {
      clearTimeout(t);
    }
  }
  return { fetch: fetchWithTimeout, rawFetch, count: () => count, chain };
}

// ---------- HTML helpers ----------
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    },
  });
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const ip = getClientIp(request);
  if (!rateLimit(ip)) return json({ error: "Rate limit exceeded. Try again later." }, 429);

  const target = validateUrl(url.searchParams.get("url"));
  if (!target) return json({ error: "Invalid or blocked URL." }, 400);
  const hostCache = new Map();
  if (!(await isPublicHost(target.hostname, hostCache))) return json({ error: "Invalid or blocked URL." }, 400);

  try {
    const result = await runSiteCheck(target, hostCache);
    return json(result, 200);
  } catch (e) {
    const status = e && e.status ? e.status : 500;
    const msg = e && e.blocked ? "Blocked: redirect to private host." : (e && e.userMessage ? e.userMessage : "Check failed.");
    return json({ error: msg }, status);
  }
}

// Run the full site check for a validated URL. Shared with the badge endpoint.
export async function runSiteCheck(target, hostCache) {
  const { fetch: f, rawFetch, count, chain } = makeFetcher(hostCache);
  const t0 = Date.now();
  {
    const pageRes = await f(target.toString());
    const ttfb = Date.now() - t0;
    if (!pageRes.ok) {
      const err = new Error("Could not fetch site (" + pageRes.status + ").");
      err.status = 502;
      err.userMessage = err.message;
      throw err;
    }

    const finalUrl = pageRes.url || target.toString();
    try {
      const fu = new URL(finalUrl);
      if (isPrivateHost(fu.hostname)) {
        const err = new Error("Blocked: redirect to private host.");
        err.blocked = true;
        throw err;
      }
    } catch (e) {
      if (e && e.blocked) throw e;
    }

    const html = (await pageRes.text()).slice(0, 2000000);
    const headers = pageRes.headers;

    if (chain.length === 0) chain.push(target.toString());
    if (chain[chain.length - 1] !== finalUrl) chain.push(finalUrl);
    const unique = new Set(chain);
    const loop = unique.size !== chain.length;

    const securityHeaders = {
      hsts: { present: !!getHeader(headers, "strict-transport-security"), value: getHeader(headers, "strict-transport-security") },
      csp: { present: !!getHeader(headers, "content-security-policy"), value: getHeader(headers, "content-security-policy") },
      xContentTypeOptions: { present: !!getHeader(headers, "x-content-type-options"), value: getHeader(headers, "x-content-type-options") },
      xFrameOptions: { present: !!getHeader(headers, "x-frame-options"), value: getHeader(headers, "x-frame-options") },
      referrerPolicy: { present: !!getHeader(headers, "referrer-policy"), value: getHeader(headers, "referrer-policy") },
    };

    const caching = {
      cacheControl: getHeader(headers, "cache-control"),
      contentEncoding: getHeader(headers, "content-encoding"),
    };

    const hstsHeaderVal = getHeader(headers, "strict-transport-security");
    const hstsQ = hstsQuality(hstsHeaderVal);
    const cookies = cookieSafety(headers);

    // robots.txt
    let robotsPresent = false, robotsUrl = null, robotsBlocksPage = false, robotsText = null;
    const robotsSitemaps = [];
    let robotsParsed = { sections: [], sitemaps: [] };
    try {
      const rbUrl = new URL("/robots.txt", finalUrl).toString();
      const rbRes = await f(rbUrl, { method: "GET" });
      if (rbRes.ok) {
        robotsPresent = true;
        robotsUrl = rbUrl;
        robotsText = await rbRes.text();
        robotsParsed = parseRobotsText(robotsText);
        robotsSitemaps.push(...robotsParsed.sitemaps);
        // blocks page?
        const pagePath = new URL(finalUrl).pathname || "/";
        const lines = robotsText.split(/\r?\n/);
        let applies = false;
        const disallows = [];
        for (const raw of lines) {
          const line = raw.trim();
          if (!line || line.startsWith("#")) continue;
          const [k, ...rest] = line.split(":");
          const key = (k || "").trim().toLowerCase();
          const val = rest.join(":").trim();
          if (key === "user-agent") {
            applies = (val === "*");
          } else if (key === "disallow" && applies) {
            disallows.push(val);
          }
        }
        for (const d of disallows) {
          if (d === "") continue;
          if (d === "/") { robotsBlocksPage = true; break; }
          if (pagePath.startsWith(d)) { robotsBlocksPage = true; break; }
        }
      } else {
        try { await rbRes.arrayBuffer(); } catch (e) {}
      }
    } catch (e) {}

    // AI bot rules
    const aiBotRules = {};
    AI_BOTS.forEach((bot) => {
      const r = botStatus(robotsParsed.sections, bot);
      aiBotRules[bot] = r;
    });

    // llms.txt
    let llmsTxt = { present: false, url: null, size: null };
    let llmsFullTxt = { present: false, url: null, size: null };
    try {
      const u = new URL("/llms.txt", finalUrl).toString();
      const r = await f(u, { method: "GET" });
      if (r.ok) {
        llmsTxt.present = true;
        llmsTxt.url = u;
        const t = await r.text();
        llmsTxt.size = t.length;
      } else { try { await r.arrayBuffer(); } catch (e) {} }
    } catch (e) {}
    try {
      const u = new URL("/llms-full.txt", finalUrl).toString();
      const r = await f(u, { method: "GET" });
      if (r.ok) {
        llmsFullTxt.present = true;
        llmsFullTxt.url = u;
        const t = await r.text();
        llmsFullTxt.size = t.length;
      } else { try { await r.arrayBuffer(); } catch (e) {} }
    } catch (e) {}

    // sitemap + page count
    let sitemapPresent = false, sitemapUrl = null;
    const sitemapStartUrls = [];
    try {
      const smUrl = new URL("/sitemap.xml", finalUrl).toString();
      const smRes = await f(smUrl, { method: "GET" });
      if (smRes.ok) { sitemapPresent = true; sitemapUrl = smUrl; sitemapStartUrls.push(smUrl); }
      try { await smRes.arrayBuffer(); } catch (e) {}
    } catch (e) {}
    // robots sitemaps
    robotsSitemaps.forEach((u) => {
      try { sitemapStartUrls.push(new URL(u, finalUrl).toString()); } catch (e) { sitemapStartUrls.push(u); }
      sitemapPresent = true;
      if (!sitemapUrl) sitemapUrl = u;
    });
    // de-dupe
    const uniqueSm = [...new Set(sitemapStartUrls)];
    let pageCount = { count: 0, sample: [], sitemapsChecked: 0 };
    if (uniqueSm.length) {
      pageCount = await parseSitemaps(uniqueSm, f);
      if (pageCount.count > 0) sitemapPresent = true;
      if (!sitemapUrl && uniqueSm.length) sitemapUrl = uniqueSm[0];
    }

    // favicon
    let faviconPresent = false, faviconUrl = extractFavicon(html, finalUrl);
    if (faviconUrl && /^data:/i.test(faviconUrl)) {
      faviconPresent = true;
    } else if (faviconUrl) {
      try {
        const favRes = await f(faviconUrl, { method: "HEAD" });
        if (favRes.ok) faviconPresent = true;
        else {
          const favRes2 = await f(faviconUrl, { method: "GET" });
          if (favRes2.ok) faviconPresent = true;
          try { await favRes2.arrayBuffer(); } catch (e) {}
        }
        try { await favRes.arrayBuffer(); } catch (e) {}
      } catch (e) { faviconPresent = false; }
    }
    if (!faviconPresent) {
      try {
        const def = new URL("/favicon.ico", finalUrl).toString();
        const r = await f(def, { method: "GET" });
        if (r.ok) { faviconPresent = true; faviconUrl = def; }
        try { await r.arrayBuffer(); } catch (e) {}
      } catch (e) {}
    }

    // Open Graph
    const openGraph = {
      title: extractMetaOG(html, "og:title"),
      description: extractMetaOG(html, "og:description"),
      image: extractMetaOG(html, "og:image"),
      url: extractMetaOG(html, "og:url"),
      siteName: extractMetaOG(html, "og:site_name"),
      type: extractMetaOG(html, "og:type"),
    };

    // Mobile
    const viewportContent = extractViewport(html);
    const mobile = {
      viewportPresent: !!viewportContent,
      viewportContent: viewportContent,
      sane: !!viewportContent && /width\s*=\s*device-width/i.test(viewportContent),
    };

    // On-page SEO
    const title = extractTitle(html);
    const metaDesc = extractMeta(html, "name", "description");
    const h1Count = countTag(html, "h1");
    const seo = {
      title: title,
      titleLength: title ? title.length : 0,
      description: metaDesc,
      descriptionLength: metaDesc ? metaDesc.length : 0,
      h1Count: h1Count,
      headingIssues: headingOrderIssues(html),
      canonical: extractCanonical(html),
      lang: extractLang(html),
      langValid: null,
      noindex: (extractMeta(html, "name", "robots") || "").toLowerCase().includes("noindex"),
    };

    const images = countImages(html);
    const structuredData = extractStructuredData(html);
    const techSignals = extractTechSignals(html, headers);
    const langVal = langValidity(seo.lang);
    seo.langValid = langVal.valid;
    const canonConsistency = canonicalConsistency(finalUrl, seo.canonical);
    const duplicates = duplicateDetails(html);
    seo.duplicates = duplicates;
    const mixed = (finalUrl.toLowerCase().startsWith("https:")) ? mixedContent(html) : { count: 0, examples: [] };

    // HTTPS / SSL
    let httpRedirectsToHttps = false;
    try {
      const httpUrl = "http://" + new URL(finalUrl).host + "/";
      const httpRes = await rawFetch(httpUrl, { method: "GET" });
      const loc = httpRes.headers.get("location");
      if (loc && loc.toLowerCase().startsWith("https")) httpRedirectsToHttps = true;
      else if (httpRes.status >= 300 && httpRes.status < 400 && httpRes.headers.get("location")) {
        httpRedirectsToHttps = httpRes.headers.get("location").toLowerCase().startsWith("https");
      }
      try { await httpRes.arrayBuffer(); } catch (e) {}
    } catch (e) {}
    const httpsInfo = {
      finalIsHttps: finalUrl.toLowerCase().startsWith("https:"),
      httpRedirectsToHttps: httpRedirectsToHttps,
      certificateValid: null,
      certificateNote: "Certificate validity is not exposed by the runtime fetch API.",
    };

    const certificate = {
      checked: false,
      reason: "Certificate details (days until expiry, issuer, TLS version) are not exposed by the runtime fetch API.",
      daysUntilExpiry: null,
      issuer: null,
      tlsVersion: null,
    };

    // Semantic HTML
    const wc = wordCount(html);
    const semantic = {
      hasMain: countTag(html, "main") > 0,
      hasArticle: countTag(html, "article") > 0,
      hasHeader: countTag(html, "header") > 0,
      hasNav: countTag(html, "nav") > 0,
      mainCount: countTag(html, "main"),
      articleCount: countTag(html, "article"),
      headerCount: countTag(html, "header"),
      navCount: countTag(html, "nav"),
      h1Count: countTag(html, "h1"),
      h2Count: countTag(html, "h2"),
      h3Count: countTag(html, "h3"),
      wordCount: wc,
      textToHtmlRatio: html.length > 0 ? Math.round((stripTags(html).length / html.length) * 100) : 0,
      headings: (html.match(/<h[1-6]\b/gi) || []).length,
    };

    // Indexability
    const xRobotsTag = getHeader(headers, "x-robots-tag");
    const metaRobots = extractMeta(html, "name", "robots");
    const indexability = {
      metaRobots: metaRobots,
      xRobotsTag: xRobotsTag,
      noindex: (metaRobots || "").toLowerCase().includes("noindex") || (xRobotsTag || "").toLowerCase().includes("noindex"),
      canonical: seo.canonical,
    };

    // AI readiness verdict
    const blockedBots = AI_BOTS.filter((b) => aiBotRules[b] && aiBotRules[b].status === "blocked");
    let aiVerdict = "AI crawlers can read this page.";
    if (indexability.noindex) {
      aiVerdict = "Page is marked noindex, so search and AI crawlers are told not to index it.";
    } else if (blockedBots.length) {
      aiVerdict = "robots.txt blocks these AI bots: " + blockedBots.join(", ") + ".";
    } else if (llmsTxt.present) {
      aiVerdict = "AI crawlers can read this page; llms.txt is present.";
    }

    const aiReadiness = {
      bots: aiBotRules,
      botList: AI_BOTS,
      llmsTxt: llmsTxt,
      llmsFullTxt: llmsFullTxt,
      semantic: semantic,
      structuredTypes: structuredData.types,
      indexability: indexability,
      verdict: aiVerdict,
    };

    // Broken links
    const allLinks = extractLinks(html, finalUrl);
    const toCheck = allLinks.slice(0, MAX_LINKS);
    const broken = [];
    let checked = 0;
    await Promise.all(toCheck.map(async (link) => {
      if (count() >= MAX_SUBREQUESTS - 1) return;
      let u;
      try { u = new URL(link); } catch (e) { return; }
      if (isPrivateHost(u.hostname)) return;
      checked += 1;
      try {
        let res = await f(link, { method: "HEAD" });
        if (res.status === 405 || res.status === 501) {
          res = await f(link, { method: "GET" });
          try { await res.arrayBuffer(); } catch (e) {}
        } else {
          try { await res.arrayBuffer(); } catch (e) {}
        }
        if (!res.ok && res.status !== 405) {
          broken.push({ url: link, status: res.status });
        }
      } catch (e) {
        broken.push({ url: link, status: 0 });
      }
    }));

    const result = {
      url: target.toString(),
      finalUrl,
      response: {
        status: pageRes.status,
        ttfbMs: ttfb,
        htmlSizeKb: Math.round((html.length / 1024) * 10) / 10,
        contentType: getHeader(headers, "content-type"),
      },
      redirect: {
        hops: Math.max(0, chain.length - 1),
        chain: chain,
        loop: loop,
      },
      https: httpsInfo,
      certificate: certificate,
      hstsQuality: hstsQ,
      securityHeaders,
      caching,
      sitemap: { present: sitemapPresent, url: sitemapUrl, count: pageCount.count, sample: pageCount.sample, sitemapsChecked: pageCount.sitemapsChecked },
      favicon: { present: faviconPresent, url: faviconUrl },
      robots: { present: robotsPresent, url: robotsUrl, blocksPage: robotsBlocksPage, sitemaps: robotsSitemaps },
      openGraph,
      cookies: cookies,
      structuredData: structuredData,
      techSignals: techSignals,
      canonicalConsistency: canonConsistency,
      langValidity: langVal,
      mobile,
      seo,
      images,
      mixedContent: mixed,
      brokenLinks: broken,
      totalLinks: allLinks.length,
      checkedLinks: checked,
      subrequests: count(),
      aiReadiness: aiReadiness,
    };

    return result;
  }
}
