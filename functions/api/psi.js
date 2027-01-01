// Cloudflare Pages Function: GET /api/psi?url=...&strategy=mobile|desktop
// Proxies Google PageSpeed Insights v5, injecting PSI_API_KEY from env.

import { psiCacheKey, readPsiCache, writePsiCache, hasRealLighthouse } from "./_psi-cache.js";
import { runPsiFallback } from "./_psi-fallback.js";

const TIMEOUT_MS = 30000;
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX = 20;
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
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v) && !/^https?:\/\//i.test(v)) return null;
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
  const { request, env } = context;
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

  const strategy = (url.searchParams.get("strategy") || "mobile").toLowerCase();
  if (strategy !== "mobile" && strategy !== "desktop") return json({ error: "Invalid strategy." }, 400);

  // TEMP test flag: inspect the CrUX fallback call in production.
  if (url.searchParams.get("forceFallback") === "1") {
    const testKey = env && (env.CRUX_API_KEY || env.PSI_API_KEY);
    const endpoint = "https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=" + encodeURIComponent(testKey || "");
    const raw = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: target.toString(), formFactor: strategy === "desktop" ? "DESKTOP" : "PHONE", metrics: ["largest_contentful_paint"] }),
    });
    const rawTxt = await raw.text();
    let rawJson = null;
    try { rawJson = JSON.parse(rawTxt); } catch (e) {}
    return json({
      cruxStatus: raw.status,
      cruxError: rawJson && rawJson.error ? rawJson.error.message : (rawJson && rawJson.record ? "ok" : rawTxt.slice(0, 300)),
      hasCruxKey: !!(env && env.CRUX_API_KEY),
      hasWptKey: !!(env && env.WPT_API_KEY),
      usingKey: env && env.CRUX_API_KEY ? "CRUX_API_KEY" : (env && env.PSI_API_KEY ? "PSI_API_KEY" : "none"),
    }, 200);
  }

  const key = env && env.PSI_API_KEY;
  if (!key) {
    const fallback = await runPsiFallback(env, target, strategy);
    if (fallback) return json(fallback, 200);
    return json({ error: "PSI_API_KEY is not configured on the server." }, 500);
  }

  // Serve a recent successful PSI payload from cache when available.
  const cacheKey = psiCacheKey(request.url, target, strategy);
  const cached = await readPsiCache(cacheKey);
  if (cached) return json(Object.assign({}, cached, { cached: true, source: "psi" }), 200);

  const endpoint = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
  const params = new URLSearchParams();
  params.set("url", target.toString());
  params.append("category", "performance");
  params.append("category", "seo");
  params.append("category", "accessibility");
  params.append("category", "best-practices");
  params.set("strategy", strategy);
  params.set("key", key);

  const BUSY_RE = /Unable to process request|quota/i;
  const RETRY_DELAYS = [2000, 5000];
  const TOTAL_CAP_MS = 50000;
  const started = Date.now();

  let lastStatus = 0;
  let lastDetail = "";

  for (let attempt = 0; attempt <= 2; attempt++) {
    if (Date.now() - started >= TOTAL_CAP_MS) break;
    const remaining = TOTAL_CAP_MS - (Date.now() - started);
    const perReqTimeout = Math.min(TIMEOUT_MS, remaining);
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), perReqTimeout);
    let res;
    try {
      res = await fetch(endpoint + "?" + params.toString(), { signal: controller.signal });
    } catch (e) {
      clearTimeout(t);
      lastStatus = 504;
      lastDetail = e && e.name === "AbortError" ? "PageSpeed request timed out." : (e && e.message ? e.message : "PageSpeed request failed");
      break;
    }
    clearTimeout(t);

    if (res.ok) {
      try {
        const data = await res.json();
        if (hasRealLighthouse(data)) await writePsiCache(cacheKey, data);
        return json(Object.assign({}, data, { source: "psi" }), 200);
      } catch (e) {
        lastStatus = res.status || 502;
        lastDetail = "PageSpeed returned invalid data.";
        break;
      }
    }

    lastStatus = res.status;
    let detail = "";
    try { const j = await res.json(); detail = j.error && j.error.message ? j.error.message : ""; } catch (e) {}
    lastDetail = detail || ("PageSpeed request failed (" + res.status + ")");

    const retryable = res.status === 429 || res.status === 500 || BUSY_RE.test(lastDetail);
    if (!retryable || attempt === 2) break;

    const wait = Math.min(RETRY_DELAYS[attempt] || 5000, TOTAL_CAP_MS - (Date.now() - started));
    if (wait <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }

  // PageSpeed is busy, rate limited or failed: try WebPageTest, then CrUX.
  const fallback = await runPsiFallback(env, target, strategy);
  if (fallback) return json(fallback, 200);

  const busy = lastStatus === 429 || lastStatus === 500 || BUSY_RE.test(lastDetail);
  const reason = busy
    ? "Some checks were incomplete. Looks like Google is busy right now. Please try again in a minute. Meanwhile, connect your integrations and chat with our AI to make your site even better."
    : "PageSpeed request failed.";
  return json({ error: reason, status: lastStatus, busy: busy }, busy ? 503 : (lastStatus || 502));
}
