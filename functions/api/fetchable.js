// Cloudflare Pages Function: GET /api/fetchable?url=
// Samples up to 15 sitemap URLs and reports how many Google can fetch.

import { isPrivateHost, validateUrl, isPublicHost } from "./_check-lib.js";

const MAX_SUBREQUESTS = 50;
const MAX_SAMPLE = 15;
const TIMEOUT_MS = 15000;
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX = 20;

// Best-effort rate limit: this Map lives in memory for one Worker isolate only.
// It resets on a new isolate and is not shared between Cloudflare locations.
// Keep it as the cheap first gate. The Cache API is not used: it is per-location,
// not atomic, and can be evicted, so it cannot enforce a shared limit reliably.
const rateMap = new Map();
function getClientIp(request) { return request.headers.get("CF-Connecting-IP") || request.headers.get("x-forwarded-for") || "unknown"; }
function rateLimit(ip) {
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now - entry.start > RATE_LIMIT_WINDOW_MS) { rateMap.set(ip, { start: now, count: 1 }); return true; }
  entry.count += 1;
  if (entry.count > RATE_LIMIT_MAX) return false;
  return true;
}

function makeFetcher(hostCache) {
  let count = 0;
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
    try { return await fetch(url, { ...opts, signal: controller.signal, redirect: "manual" }); }
    finally { clearTimeout(t); }
  }
  return { fetch: fetchWithTimeout, count: () => count };
}

function getHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : null;
}

function parseRobotsText(text) {
  const lines = String(text || "").split(/\r?\n/);
  const sections = [];
  let current = null;
  const sitemaps = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "sitemap") { if (val) sitemaps.push(val); continue; }
    if (key === "user-agent") {
      if (!current || current.rules.length > 0) { current = { agents: [], rules: [] }; sections.push(current); }
      current.agents.push(val);
      continue;
    }
    if (!current) { current = { agents: ["*"], rules: [] }; sections.push(current); }
    if (key === "disallow" || key === "allow") current.rules.push({ type: key, value: val });
  }
  return { sections, sitemaps };
}

// Check if a path is blocked for Googlebot (or wildcard) per robots.txt
function pathBlockedForGooglebot(sections, path) {
  const lc = "googlebot";
  const explicit = sections.filter((s) => s.agents.some((a) => a.toLowerCase() === lc));
  const wildcard = sections.filter((s) => s.agents.some((a) => a === "*"));
  const evalSections = explicit.length ? explicit : (wildcard.length ? wildcard : []);
  if (!evalSections.length) return false;
  let blocked = false;
  for (const sec of evalSections) {
    for (const r of sec.rules) {
      if (r.type !== "disallow") continue;
      const v = r.value;
      if (!v) continue;
      if (v === "/") { blocked = true; break; }
      if (path.startsWith(v)) { blocked = true; break; }
    }
    if (blocked) break;
  }
  return blocked;
}

function extractMeta(html, attrName, attrValue) {
  const re1 = new RegExp(`<meta[^>]*${attrName}\\s*=\\s*["']${attrValue}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, "i");
  const m1 = html.match(re1);
  if (m1) return m1[1];
  const re2 = new RegExp(`<meta[^>]*content\\s*=\\s*["']([^"']*)["'][^>]*${attrName}\\s*=\\s*["']${attrValue}["']`, "i");
  const m2 = html.match(re2);
  if (m2) return m2[1];
  return null;
}
function extractCanonical(html) {
  const re1 = /<link[^>]*rel\s*=\s*["']canonical["'][^>]*href\s*=\s*["']([^"']+)["']/i;
  const m1 = html.match(re1);
  if (m1) return m1[1];
  const re2 = /<link[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["']canonical["']/i;
  const m2 = html.match(re2);
  if (m2) return m2[1];
  return null;
}

async function parseSitemaps(startUrls, fetchFn, countFn) {
  const visited = new Set();
  const pageUrls = new Set();
  const queue = [...startUrls];
  let sitemapsChecked = 0;
  while (queue.length > 0 && countFn() < MAX_SUBREQUESTS - 3) {
    const sm = queue.shift();
    if (visited.has(sm)) continue;
    visited.add(sm);
    sitemapsChecked += 1;
    let res;
    try { res = await fetchFn(sm, { method: "GET" }); } catch (e) { continue; }
    if (!res || !res.ok) { try { await res.arrayBuffer(); } catch (e) {} continue; }
    let text;
    try { text = await res.text(); } catch (e) { continue; }
    if (/<sitemapindex/i.test(text)) {
      const locs = [...text.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
      for (const l of locs) { if (!visited.has(l) && queue.length < 10) queue.push(l); }
    } else {
      const locs = [...text.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
      for (const l of locs) pageUrls.add(l);
    }
    if (sitemapsChecked > 8) break;
  }
  return { urls: Array.from(pageUrls), sitemapsChecked: visited.size };
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
  });
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);
  if (!rateLimit(ip)) return json({ error: "Rate limit exceeded." }, 429);
  const target = validateUrl(url.searchParams.get("url"));
  if (!target) return json({ error: "Invalid or blocked URL." }, 400);
  const hostCache = new Map();
  if (!(await isPublicHost(target.hostname, hostCache))) return json({ error: "Invalid or blocked URL." }, 400);

  const { fetch: f, count } = makeFetcher(hostCache);
  try {
    const pageRes = await f(target.toString());
    if (!pageRes.ok) { try { await pageRes.arrayBuffer(); } catch (e) {} return json({ error: "Could not fetch site (" + pageRes.status + ")." }, 502); }
    const finalUrl = pageRes.url || target.toString();
    try { const fu = new URL(finalUrl); if (isPrivateHost(fu.hostname)) return json({ error: "Blocked: redirect to private host." }, 400); } catch (e) {}
    await pageRes.arrayBuffer();

    // robots.txt
    let robotsText = null;
    const robotsSitemaps = [];
    let robotsParsed = { sections: [], sitemaps: [] };
    try {
      const rbUrl = new URL("/robots.txt", finalUrl).toString();
      const rbRes = await f(rbUrl, { method: "GET" });
      if (rbRes.ok) {
        robotsText = await rbRes.text();
        robotsParsed = parseRobotsText(robotsText);
        robotsSitemaps.push(...robotsParsed.sitemaps);
      } else { try { await rbRes.arrayBuffer(); } catch (e) {} }
    } catch (e) {}

    // sitemap
    const sitemapStartUrls = [];
    try {
      const smUrl = new URL("/sitemap.xml", finalUrl).toString();
      const smRes = await f(smUrl, { method: "GET" });
      if (smRes.ok) { sitemapStartUrls.push(smUrl); }
      try { await smRes.arrayBuffer(); } catch (e) {}
    } catch (e) {}
    robotsSitemaps.forEach((u) => {
      try { sitemapStartUrls.push(new URL(u, finalUrl).toString()); } catch (e) { sitemapStartUrls.push(u); }
    });
    const uniqueSm = [...new Set(sitemapStartUrls)];
    let pageUrls = [];
    let sitemapsChecked = 0;
    if (uniqueSm.length) {
      const parsed = await parseSitemaps(uniqueSm, f, count);
      pageUrls = parsed.urls;
      sitemapsChecked = parsed.sitemapsChecked;
    }

    const sample = pageUrls.slice(0, MAX_SAMPLE);
    const details = [];
    let fetchable = 0;
    for (const u of sample) {
      if (count() >= MAX_SUBREQUESTS - 1) break;
      let status = 0;
      let blockedByRobots = false;
      let noindex = false;
      let canonicalElsewhere = false;
      let canonical = null;
      try {
        const pu = new URL(u);
        if (isPrivateHost(pu.hostname)) { details.push({ url: u, status: 0, blockedByRobots: false, noindex: false, canonicalElsewhere: false, error: "private host" }); continue; }
      } catch (e) {}
      // robots check (path based on final site origin? use url path)
      try {
        const pu = new URL(u);
        const path = pu.pathname || "/";
        blockedByRobots = pathBlockedForGooglebot(robotsParsed.sections, path);
      } catch (e) {}
      let res;
      try { res = await f(u, { method: "GET" }); } catch (e) { details.push({ url: u, status: 0, blockedByRobots, noindex, canonicalElsewhere }); continue; }
      status = res.status;
      const headers = res.headers;
      const xRobots = getHeader(headers, "x-robots-tag");
      let html = "";
      if (res.ok) {
        try { html = (await res.text()).slice(0, 500000); } catch (e) { html = ""; }
      } else {
        try { await res.arrayBuffer(); } catch (e) {}
      }
      if (xRobots && String(xRobots).toLowerCase().includes("noindex")) noindex = true;
      if (html) {
        const metaRobots = extractMeta(html, "name", "robots");
        if (metaRobots && String(metaRobots).toLowerCase().includes("noindex")) noindex = true;
        canonical = extractCanonical(html);
        if (canonical) {
          try {
            const resolved = new URL(canonical, u).toString();
            const norm = (x) => String(x).replace(/\/$/, "").toLowerCase();
            if (norm(resolved) !== norm(u)) canonicalElsewhere = true;
          } catch (e) {}
        }
      }
      const isFetchable = status >= 200 && status < 300 && !blockedByRobots && !noindex && !canonicalElsewhere;
      if (isFetchable) fetchable += 1;
      details.push({ url: u, status: status, blockedByRobots: blockedByRobots, noindex: noindex, canonicalElsewhere: canonicalElsewhere });
    }

    return json({
      url: target.toString(),
      finalUrl: finalUrl,
      sampled: sample.length,
      totalSitemapUrls: pageUrls.length,
      fetchable: fetchable,
      sitemapsChecked: sitemapsChecked,
      details: details,
      subrequests: count(),
    }, 200);
  } catch (e) {
    if (e && e.blocked) return json({ error: "Blocked: private host." }, 400);
    return json({ error: "Fetchable check failed." }, 500);
  }
}
