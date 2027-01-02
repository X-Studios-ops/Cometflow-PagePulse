// Cloudflare Pages Function: POST /api/agent-fetch
// Key-less page reading tools for the SiteSage chat agent.
// Actions: page, sitemap, markdown, browser, compare.

import {
  validateUrl,
  isPublicHost,
  extractTitle,
  extractMeta,
  findTags,
  parseAttrs,
  stripTags,
  parseRobotsText,
  MAX_SUBREQUESTS,
} from "./_check-lib.js";

const PAGE_TIMEOUT_MS = 10000;
const MAX_HTML_BYTES = 200000;
const MAX_TEXT_CHARS = 8000;
const MAX_SITEMAP_URLS = 200;
const MAX_COMPARE = 3;

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
  });
}

function isAllowedOrigin(value) {
  if (!value) return false;
  let u;
  try { u = new URL(value); } catch (e) { return false; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if (host === "cometflow-sitesage.pages.dev" || host.endsWith(".cometflow-sitesage.pages.dev")) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") return true;
  return false;
}

function err(action, url, reason, source) {
  return { ok: false, action: action || "", url: url || "", source: source || "none", error: String(reason || "Something went wrong."), data: null };
}

function ok(action, url, source, data) {
  return { ok: true, action: action, url: url || "", source: source, data: data, error: null };
}

async function safeFetch(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
  try {
    const res = await fetch(url, Object.assign({}, options || {}, { signal: controller.signal, redirect: "manual" }));
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function readBodyLimited(res, maxBytes) {
  if (!res || !res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      const value = part.value;
      total += value.length;
      if (total > maxBytes) {
        const allowed = maxBytes - (total - value.length);
        if (allowed > 0) chunks.push(value.slice(0, allowed));
        try { reader.cancel(); } catch (e) {}
        break;
      }
      chunks.push(value);
    }
  } catch (e) { /* return what we have */ }
  const buf = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let off = 0;
  chunks.forEach((c) => { buf.set(c, off); off += c.length; });
  return new TextDecoder("utf-8", { fatal: false }).decode(buf);
}

function isHtmlContentType(ct) {
  const v = String(ct || "").toLowerCase();
  return !v || v.includes("text/html") || v.includes("application/xhtml");
}

async function fetchPageOnce(rawUrl) {
  const u = validateUrl(rawUrl);
  if (!u) return { error: "That URL is not allowed. Use a public http or https URL." };
  const allowed = await isPublicHost(u.hostname);
  if (!allowed) return { error: "That host is not allowed." };

  let current = u.toString();
  for (let hop = 0; hop < 4; hop++) {
    let res;
    try { res = await safeFetch(current, { headers: { "User-Agent": "SiteSageAgent/1.0 (+https://cometflow-sitesage.pages.dev)", "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" } }); } catch (e) {
      return { error: "The page could not be reached (" + (e && e.name === "AbortError" ? "timeout" : "network error") + ")." };
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      try { await res.arrayBuffer(); } catch (e) {}
      if (!loc) return { error: "The page redirected without a location." };
      let next;
      try { next = new URL(loc, current).toString(); } catch (e) { return { error: "The page redirect URL was not valid." }; }
      const nu = validateUrl(next);
      if (!nu) return { error: "The page redirected to a URL that is not allowed." };
      const okHost = await isPublicHost(nu.hostname);
      if (!okHost) return { error: "The page redirected to a host that is not allowed." };
      current = nu.toString();
      continue;
    }
    if (!res.ok) {
      try { await res.arrayBuffer(); } catch (e) {}
      return { error: "The page returned HTTP " + res.status + "." };
    }
    const html = await readBodyLimited(res, MAX_HTML_BYTES);
    return { url: current, status: res.status, html: html, contentType: res.headers.get("content-type") || "" };
  }
  return { error: "Too many redirects." };
}

function extractPageData(url, html) {
  const title = extractTitle(html);
  const metaDescription = extractMeta(html, "name", "description");
  const h1 = [];
  const h2 = [];
  findTags(html, "h1").forEach((tag) => { const m = html.match(new RegExp(tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([\\s\\S]*?)<\\/h1>", "i")); if (m) { const t = stripTags(m[1]).trim(); if (t && h1.length < 10) h1.push(t.slice(0, 200)); } });
  // safer h1/h2 extraction
  const h1s = [];
  const h1re = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
  let hm;
  while ((hm = h1re.exec(html)) !== null) { const t = stripTags(hm[1]).trim(); if (t && h1s.length < 10) h1s.push(t.slice(0, 200)); }
  const h2s = [];
  const h2re = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;
  while ((hm = h2re.exec(html)) !== null) { const t = stripTags(hm[1]).trim(); if (t && h2s.length < 15) h2s.push(t.slice(0, 200)); }

  const text = stripTags(html);
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  let baseHost = "";
  try { baseHost = new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch (e) {}
  const links = [];
  const seen = new Set();
  const linkRe = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let lm;
  let sameOrigin = 0;
  let external = 0;
  while ((lm = linkRe.exec(html)) !== null) {
    const href = String(lm[1] || "").trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) continue;
    let resolved;
    try { resolved = new URL(href, url).toString(); } catch (e) { continue; }
    if (!/^https?:/i.test(resolved)) continue;
    let host = "";
    try { host = new URL(resolved).hostname.toLowerCase().replace(/^www\./, ""); } catch (e) { host = ""; }
    const isSame = host && baseHost && host === baseHost;
    if (isSame) sameOrigin++; else external++;
    if (!seen.has(resolved) && links.length < 100) { seen.add(resolved); links.push({ url: resolved, sameOrigin: !!isSame }); }
  }

  const jsonLd = [];
  const ldRe = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let jm;
  while ((jm = ldRe.exec(html)) !== null && jsonLd.length < 8) {
    const raw = jm[1].trim().slice(0, 4000);
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    const types = [];
    function collectTypes(obj, depth) {
      if (!obj || depth > 5) return;
      if (Array.isArray(obj)) { obj.forEach((x) => collectTypes(x, depth)); return; }
      if (typeof obj === "object") {
        if (obj["@type"]) {
          const t = obj["@type"];
          if (Array.isArray(t)) t.forEach((x) => types.push(String(x))); else types.push(String(t));
        }
        Object.keys(obj).forEach((k) => { if (k !== "@type" && obj[k] && typeof obj[k] === "object") collectTypes(obj[k], depth + 1); });
      }
    }
    if (parsed) collectTypes(parsed, 0);
    jsonLd.push({ types: Array.from(new Set(types)).slice(0, 10), rawPreview: raw.slice(0, 500) });
  }

  return {
    title: title ? String(title).trim().slice(0, 300) : null,
    metaDescription: metaDescription ? String(metaDescription).trim().slice(0, 500) : null,
    h1: h1s,
    h2: h2s,
    wordCount: words.length,
    links: links,
    sameOriginLinks: sameOrigin,
    externalLinks: external,
    jsonLd: jsonLd,
    readableText: text.slice(0, MAX_TEXT_CHARS),
  };
}

async function doPage(rawUrl) {
  const page = await fetchPageOnce(rawUrl);
  if (page.error) return err("page", rawUrl, page.error, "fetch");
  const data = extractPageData(page.url, page.html);
  data.status = page.status;
  data.contentType = page.contentType;
  return ok("page", page.url, "fetch", data);
}

async function doMarkdown(rawUrl) {
  const u = validateUrl(rawUrl);
  if (!u) return err("markdown", rawUrl, "That URL is not allowed. Use a public http or https URL.", "jina");
  const allowed = await isPublicHost(u.hostname);
  if (!allowed) return err("markdown", rawUrl, "That host is not allowed.", "jina");
  const target = u.toString();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch("https://r.jina.ai/" + target, {
      headers: { "Accept": "text/plain, text/markdown, */*", "User-Agent": "SiteSageAgent/1.0" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const text = (await res.text()).trim();
      if (text) {
        return ok("markdown", target, "jina", { markdown: text.slice(0, MAX_TEXT_CHARS), length: text.length, fallback: false });
      }
    } else {
      try { await res.text(); } catch (e) {}
    }
  } catch (e) {
    // fall through to page fallback
  }
  const page = await fetchPageOnce(target);
  if (page.error) return err("markdown", target, "Jina Reader failed and plain fetch also failed: " + page.error, "fetch");
  const data = extractPageData(page.url, page.html);
  return ok("markdown", page.url, "fetch-fallback", { markdown: data.readableText, length: data.readableText.length, fallback: true, fallbackReason: "Jina Reader was not available. Used plain page text instead." });
}

function parseSitemapUrls(xml, baseUrl) {
  const urls = [];
  const locRe = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let m;
  while ((m = locRe.exec(xml)) !== null) {
    let loc = String(m[1] || "").trim();
    if (!loc) continue;
    try { loc = new URL(loc, baseUrl).toString(); } catch (e) { continue; }
    urls.push(loc);
    if (urls.length >= MAX_SITEMAP_URLS) break;
  }
  return urls;
}

async function fetchTextSafe(rawUrl) {
  const page = await fetchPageOnce(rawUrl);
  if (page.error) return { error: page.error, url: rawUrl };
  return { url: page.url, text: page.html, status: page.status };
}

async function doSitemap(rawUrl, limit) {
  limit = Math.min(200, Math.max(1, parseInt(limit, 10) || 200));
  const u = validateUrl(rawUrl);
  if (!u) return err("sitemap", rawUrl, "That URL is not allowed. Use a public http or https URL.", "fetch");
  const allowed = await isPublicHost(u.hostname);
  if (!allowed) return err("sitemap", rawUrl, "That host is not allowed.", "fetch");

  const origin = u.origin;
  const tried = [];
  let sitemapUrl = null;

  // 1) robots.txt
  const robots = await fetchTextSafe(origin + "/robots.txt");
  if (!robots.error && robots.text) {
    const parsed = parseRobotsText(robots.text);
    if (parsed && Array.isArray(parsed.sitemaps) && parsed.sitemaps.length) {
      sitemapUrl = parsed.sitemaps[0];
      tried.push({ url: origin + "/robots.txt", found: sitemapUrl });
    } else {
      tried.push({ url: origin + "/robots.txt", found: null });
    }
  } else {
    tried.push({ url: origin + "/robots.txt", found: null, error: robots.error || "not found" });
  }

  // 2) fallback to /sitemap.xml
  if (!sitemapUrl) {
    sitemapUrl = origin + "/sitemap.xml";
    tried.push({ url: sitemapUrl, found: "fallback" });
  }

  let sm = await fetchTextSafe(sitemapUrl);
  if (sm.error) return err("sitemap", sitemapUrl, "Could not read sitemap: " + sm.error, "fetch");

  let xml = sm.text || "";
  let isIndex = /<sitemapindex[\s>]/i.test(xml);
  let childUrl = null;
  if (isIndex) {
    const children = parseSitemapUrls(xml, sm.url);
    if (!children.length) return err("sitemap", sm.url, "Sitemap index had no child sitemaps.", "fetch");
    childUrl = children[0];
    const child = await fetchTextSafe(childUrl);
    if (child.error) return err("sitemap", childUrl, "Could not read child sitemap: " + child.error, "fetch");
    xml = child.text || "";
    sm = child;
  }

  const urls = parseSitemapUrls(xml, sm.url);
  return ok("sitemap", sm.url, "fetch", {
    origin: origin,
    sitemapUrl: sm.url,
    fromRobots: tried,
    wasIndex: isIndex,
    childSitemap: childUrl,
    urls: urls.slice(0, limit),
    count: urls.length,
  });
}

function capBrowserState() {
  // Simple in-memory rate cap per isolate: 1 call per 10s, 3 per 60s window best-effort.
  // Cloudflare isolates are ephemeral; this is a best-effort guard, not a global quota.
  const g = globalThis.__ss_browser_cap || { times: [] };
  const now = Date.now();
  g.times = g.times.filter((t) => now - t < 60000);
  const last = g.times.length ? g.times[g.times.length - 1] : 0;
  if (now - last < 10000) return { ok: false, reason: "Browser rendering is limited to 1 call every 10 seconds. Try again in a moment." };
  if (g.times.length >= 3) return { ok: false, reason: "Browser rendering is limited to 3 calls per minute. Try plain fetch or markdown for now." };
  g.times.push(now);
  globalThis.__ss_browser_cap = g;
  return { ok: true };
}

async function doBrowser(rawUrl, env) {
  const u = validateUrl(rawUrl);
  if (!u) return err("browser", rawUrl, "That URL is not allowed. Use a public http or https URL.", "browser");
  const allowed = await isPublicHost(u.hostname);
  if (!allowed) return err("browser", rawUrl, "That host is not allowed.", "browser");
  const account = env && env.CF_ACCOUNT_ID;
  const token = env && env.CF_API_TOKEN;
  if (!account || !token) {
    return err("browser", u.toString(), "Browser rendering needs a Cloudflare account id and API token. The agent can still read pages with plain fetch.", "browser");
  }
  const cap = capBrowserState();
  if (!cap.ok) return err("browser", u.toString(), cap.reason, "browser");

  const endpoint = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/browser-rendering/content";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ url: u.toString() }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!res.ok) {
      const msg = (data && data.errors && data.errors[0] && data.errors[0].message) ? data.errors[0].message : ("HTTP " + res.status);
      return err("browser", u.toString(), "Browser rendering failed: " + String(msg).slice(0, 160), "browser");
    }
    // Cloudflare returns {success, result: "<html...>"} or {success,result:{...}} depending on endpoint
    let html = "";
    if (data && typeof data.result === "string") html = data.result;
    else if (data && data.result && typeof data.result === "object" && typeof data.result.content === "string") html = data.result.content;
    else if (typeof data === "string") html = data;
    else html = text;
    const readable = stripTags(String(html || "")).slice(0, MAX_TEXT_CHARS);
    const title = extractTitle(String(html || ""));
    return ok("browser", u.toString(), "cloudflare-browser-rendering", { title: title || null, readableText: readable, length: readable.length });
  } catch (e) {
    clearTimeout(timer);
    return err("browser", u.toString(), "Browser rendering request failed (" + (e && e.name === "AbortError" ? "timeout" : "network error") + ").", "browser");
  }
}

function pickLine(text, keywords) {
  const lines = String(text || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const lowerKeys = keywords.map((k) => k.toLowerCase());
  for (const line of lines) {
    const lc = line.toLowerCase();
    if (lowerKeys.some((k) => lc.includes(k)) && line.length >= 8 && line.length <= 220) return line;
  }
  return null;
}

function findKeywordHits(text, keywords) {
  const lc = String(text || "").toLowerCase();
  const hits = [];
  keywords.forEach((k) => { if (lc.includes(k.toLowerCase())) hits.push(k); });
  return hits;
}

async function doCompare(body) {
  const target = String(body.target || body.url || "").trim();
  const rawCompetitors = Array.isArray(body.competitors) ? body.competitors : [];
  const competitors = rawCompetitors.map((x) => String(x || "").trim()).filter(Boolean).slice(0, MAX_COMPARE);
  if (!target) return err("compare", "", "No target site was given.", "compare");
  if (!competitors.length) return err("compare", target, "No competitor URLs were given. Add up to 3 competitor links to compare real data.", "compare");

  const all = [target].concat(competitors);
  const results = [];
  for (const url of all) {
    const page = await fetchPageOnce(url);
    if (page.error) {
      results.push({ url: url, ok: false, error: page.error });
      continue;
    }
    const data = extractPageData(page.url, page.html);
    const text = (data.readableText || "").toLowerCase();
    const pricingKeywords = ["pricing", "price", "plan", "plans", "free", "per month", "$", "€", "£"];
    const featureKeywords = ["blog", "pricing", "docs", "documentation", "integrations", "api", "login", "sign up", "signup"];
    const frameworkSigns = [];
    const fwChecks = [
      { name: "Next.js", re: /_next\/static|__NEXT_DATA__/i },
      { name: "WordPress", re: /wp-content|wp-includes/i },
      { name: "Shopify", re: /cdn\.shopify\.com/i },
      { name: "Webflow", re: /webflow/i },
      { name: "Wix", re: /wixstatic|wixsite/i },
      { name: "Squarespace", re: /squarespace/i },
      { name: "React", re: /data-reactroot|react/i },
    ];
    fwChecks.forEach((c) => { if (c.re.test(page.html)) frameworkSigns.push(c.name); });
    const pricingHits = findKeywordHits(text, pricingKeywords);
    const featureHits = findKeywordHits(text, featureKeywords);
    const pricingLine = pickLine(data.readableText, ["pricing", "price", "plan", "per month", "$", "free trial"]);
    results.push({
      url: page.url,
      ok: true,
      title: data.title,
      metaDescription: data.metaDescription,
      h1: data.h1.slice(0, 2),
      wordCount: data.wordCount,
      sameOriginLinks: data.sameOriginLinks,
      externalLinks: data.externalLinks,
      frameworkSigns: frameworkSigns,
      pricingKeywords: pricingHits,
      pricingLine: pricingLine,
      featureKeywords: featureHits,
      jsonLdTypes: Array.from(new Set(data.jsonLd.flatMap((b) => b.types || []))).slice(0, 10),
    });
  }
  return ok("compare", target, "fetch", { target: target, competitors: competitors, pages: results, note: "CrUX/load-time hint is not included in compare (no CrUX key-less fetch here). Use the site's PSI check for load time." });
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "POST") return json(err("", "", "Method not allowed.", "none"), 405);

  const requestSource = request.headers.get("origin") || request.headers.get("referer") || "";
  if (!isAllowedOrigin(requestSource)) {
    return json(err("", "", "This request can only be sent from the SiteSage website.", "none"), 403);
  }

  let body;
  try { body = await request.json(); } catch (e) { return json(err("", "", "Invalid JSON body.", "none"), 400); }
  const action = String((body && body.action) || "").toLowerCase().trim();
  const url = String((body && body.url) || "").trim();

  try {
    if (action === "page") return json(await doPage(url));
    if (action === "markdown") return json(await doMarkdown(url));
    if (action === "sitemap") return json(await doSitemap(url, body && body.limit));
    if (action === "browser") return json(await doBrowser(url, env));
    if (action === "compare") return json(await doCompare(body || {}));
    return json(err(action, url, "Unknown action. Use page, sitemap, markdown, browser or compare.", "none"), 400);
  } catch (e) {
    return json(err(action, url, "The agent could not finish this step.", "none"), 200);
  }
}
