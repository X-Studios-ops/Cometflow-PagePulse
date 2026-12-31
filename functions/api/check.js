// Cloudflare Pages Function: GET /api/check?url=
// Returns a full site report.

import { getHeader, MAX_SUBREQUESTS, matchTag, parseAttrs, findTags, extractTitle, extractMeta, extractCanonical, extractLang, extractViewport, countTag, headingOrderIssues, countImages, mixedContent, extractLinks, extractFavicon, extractMetaOG, extractStructuredData, extractTechSignals, cookieSafety, hstsQuality, langValidity, canonicalConsistency, duplicateDetails, parseRobotsText, botStatus, stripTags, wordCount, parseSitemaps } from "./_check-lib.js";
const MAX_LINKS = 30;
const MAX_REDIRECTS = 10;
const TIMEOUT_MS = 15000;
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX = 20;

const AI_BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-Web", "PerplexityBot", "Google-Extended", "CCBot", "Applebot-Extended", "Bytespider", "meta-externalagent"];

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

function isPrivateHost(hostname) {
  const h = (hostname || "").toLowerCase();
  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "[::1]") return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = +ipv4[1], b = +ipv4[2], c = +ipv4[3], d = +ipv4[4];
    if ([a, b, c, d].some((n) => n > 255)) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (h.includes(":")) {
    if (h === "::1") return true;
    if (/^f[cd]/i.test(h.replace(/^\[/, ""))) return true;
    if (/^fe[89ab]/i.test(h.replace(/^\[/, ""))) return true;
    return false;
  }
  return false;
}

function validateUrl(raw) {
  if (!raw) return null;
  let v = String(raw).trim();
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  let u;
  try { u = new URL(v); } catch (e) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  if (!u.hostname) return null;
  if (isPrivateHost(u.hostname)) return null;
  return u;
}

function makeFetcher() {
  let count = 0;
  const chain = [];
  async function fetchWithTimeout(url, opts = {}) {
    if (count >= MAX_SUBREQUESTS) throw new Error("Subrequest limit reached");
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
            if (isPrivateHost(next.hostname)) { const err = new Error("Redirect to private host blocked"); err.blocked = true; throw err; }
            if (chain.length === 0) chain.push(url);
            chain.push(next.toString());
            if (chain.length > MAX_REDIRECTS + 1) return res;
            try { await res.arrayBuffer(); } catch (e) {}
            return fetchWithTimeout(next.toString(), opts);
          }
        }
      }
      if (chain.length === 0) chain.push(url);
      return res;
    } finally { clearTimeout(t); }
  }
  async function rawFetch(url, opts = {}) {
    if (count >= MAX_SUBREQUESTS) throw new Error("Subrequest limit reached");
    count += 1;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try { return await fetch(url, { ...opts, signal: controller.signal, redirect: "manual" }); }
    finally { clearTimeout(t); }
  }
  return { fetch: fetchWithTimeout, rawFetch, count: () => count, chain };
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const ip = getClientIp(request);
  if (!rateLimit(ip)) return json({ error: "Rate limit exceeded. Try again later." }, 429);
  const target = validateUrl(url.searchParams.get("url"));
  if (!target) return json({ error: "Invalid or blocked URL." }, 400);
  const { fetch: f, rawFetch, count, chain } = makeFetcher();
  const t0 = Date.now();
  try {
    const pageRes = await f(target.toString());
    const ttfb = Date.now() - t0;
    if (!pageRes.ok) return json({ error: "Could not fetch site (" + pageRes.status + ")." }, 502);
    const finalUrl = pageRes.url || target.toString();
    try { const fu = new URL(finalUrl); if (isPrivateHost(fu.hostname)) return json({ error: "Blocked: redirect to private host." }, 400); } catch (e) {}
    const html = (await pageRes.text()).slice(0, 2000000);
    const headers = pageRes.headers;
    if (chain.length === 0) chain.push(target.toString());
    if (chain[chain.length - 1] !== finalUrl) chain.push(finalUrl);
    const unique = new Set(chain);
    const loop = unique.size !== chain.length;
    return json({ url: target.toString(), finalUrl, ok: true, htmlSize: html.length, subrequests: count() }, 200);
  } catch (e) {
    const msg = e && e.blocked ? "Blocked: redirect to private host." : "Check failed.";
    return json({ error: msg }, 500);
  }
}
