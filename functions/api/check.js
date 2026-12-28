// Cloudflare Pages Function: GET /api/check?url=
// Returns security headers, sitemap/favicon presence, Open Graph tags, broken links.

const MAX_SUBREQUESTS = 50;
const MAX_LINKS = 30;
const TIMEOUT_MS = 15000;
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX = 20;

// Best-effort in-memory rate limiter (per worker instance).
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
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "[::1]") return true;
  // IP literal checks
  // IPv4
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = +ipv4[1], b = +ipv4[2], c = +ipv4[3], d = +ipv4[4];
    if ([a, b, c, d].some((n) => n > 255)) return true; // invalid -> block
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  // IPv6
  if (h.includes(":")) {
    if (h === "::1") return true;
    // fc00::/7 unique local
    if (/^f[cd]/i.test(h.replace(/^\[/, ""))) return true;
    // fe80::/10 link local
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
  if (!u.hostname) return null;
  if (isPrivateHost(u.hostname)) return null;
  return u;
}

// Subrequest counter
function makeFetcher() {
  let count = 0;
  async function fetchWithTimeout(url, opts = {}) {
    if (count >= MAX_SUBREQUESTS) {
      throw new Error("Subrequest limit reached");
    }
    count += 1;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...opts, signal: controller.signal, redirect: "manual" });
      // Handle redirects manually to count hops and re-validate.
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return res;
        let next;
        try { next = new URL(loc, url); } catch (e) { return res; }
        if (next.protocol !== "http:" && next.protocol !== "https:") return res;
        if (isPrivateHost(next.hostname)) {
          const err = new Error("Redirect to private host blocked");
          err.blocked = true;
          throw err;
        }
        // consume body
        try { await res.arrayBuffer(); } catch (e) {}
        return fetchWithTimeout(next.toString(), opts);
      }
      return res;
    } finally {
      clearTimeout(t);
    }
  }
  return { fetch: fetchWithTimeout, count: () => count };
}

function textFromResponse(res) {
  return res.text();
}

function getHeader(headers, name) {
  // headers is a Headers object or plain object
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : null;
}

function extractMeta(html, attr, value) {
  // attr = "property" or "name", value = "og:title" etc. Returns content.
  const re = new RegExp(`<meta[^>]*${attr}\\s*=\\s*["']${value}["'][^>]*>`, "i");
  const m = html.match(re);
  if (m) {
    const cm = m[0].match(/content\s*=\s*["']([^"']*)["']/i);
    if (cm) return cm[1];
  }
  // reverse order: content before property
  const re2 = new RegExp(`<meta[^>]*content\s*=\s*["']([^"']*)["'][^>]*${attr}\s*=\s*["']${value}["']`, "i");
  const m2 = html.match(re2);
  if (m2) return m2[1];
  return null;
}

function extractLinks(html, baseUrl) {
  const links = new Set();
  const re = /<a[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1].trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) continue;
    let resolved;
    try { resolved = new URL(href, baseUrl).toString(); } catch (e) { continue; }
    // only http/https
    if (!/^https?:/i.test(resolved)) continue;
    links.add(resolved);
  }
  return Array.from(links);
}

function extractFavicon(html, baseUrl) {
  // look for <link rel="icon" ... href="...">
  const re = /<link[^>]*rel\s*=\s*["'][^"']*icon[^"']*["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const hm = m[0].match(/href\s*=\s*["']([^"']+)["']/i);
    if (hm) {
      try { return new URL(hm[1], baseUrl).toString(); } catch (e) {}
    }
  }
  // default
  try { return new URL("/favicon.ico", baseUrl).toString(); } catch (e) { return null; }
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  // CORS preflight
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

  if (request.method !== "GET") {
    return json({ error: "Method not allowed" }, 405);
  }

  const ip = getClientIp(request);
  if (!rateLimit(ip)) {
    return json({ error: "Rate limit exceeded. Try again later." }, 429);
  }

  const targetRaw = url.searchParams.get("url");
  const target = validateUrl(targetRaw);
  if (!target) {
    return json({ error: "Invalid or blocked URL." }, 400);
  }

  const { fetch: f, count } = makeFetcher();

  try {
    // Fetch main page
    const pageRes = await f(target.toString());
    if (!pageRes.ok) {
      return json({ error: "Could not fetch site (" + pageRes.status + ")." }, 502);
    }
    // Re-check final URL after redirects (manual redirect already validated hostnames)
    const finalUrl = pageRes.url || target.toString();
    try {
      const fu = new URL(finalUrl);
      if (isPrivateHost(fu.hostname)) {
        return json({ error: "Blocked: redirect to private host." }, 400);
      }
    } catch (e) {}

    const html = await pageRes.text();

    const headers = pageRes.headers;
    const headerInfo = {
      hsts: { present: !!getHeader(headers, "strict-transport-security"), value: getHeader(headers, "strict-transport-security") },
      csp: { present: !!getHeader(headers, "content-security-policy"), value: getHeader(headers, "content-security-policy") },
      xContentTypeOptions: { present: !!getHeader(headers, "x-content-type-options"), value: getHeader(headers, "x-content-type-options") },
      xFrameOptions: { present: !!getHeader(headers, "x-frame-options"), value: getHeader(headers, "x-frame-options") },
      referrerPolicy: { present: !!getHeader(headers, "referrer-policy"), value: getHeader(headers, "referrer-policy") },
    };

    // sitemap
    let sitemapPresent = false;
    let sitemapUrl = null;
    try {
      const smUrl = new URL("/sitemap.xml", finalUrl).toString();
      const smRes = await f(smUrl, { method: "GET" });
      if (smRes.ok) { sitemapPresent = true; sitemapUrl = smUrl; }
      try { await smRes.arrayBuffer(); } catch (e) {}
    } catch (e) {}

    // favicon
    let faviconPresent = false;
    let faviconUrl = extractFavicon(html, finalUrl);
    if (faviconUrl) {
      try {
        const favRes = await f(faviconUrl, { method: "HEAD" });
        if (favRes.ok) faviconPresent = true;
        else {
          // try GET
          const favRes2 = await f(faviconUrl, { method: "GET" });
          if (favRes2.ok) faviconPresent = true;
          try { await favRes2.arrayBuffer(); } catch (e) {}
        }
        try { await favRes.arrayBuffer(); } catch (e) {}
      } catch (e) {
        faviconPresent = false;
      }
    }
    if (!faviconPresent) {
      // try default
      try {
        const def = new URL("/favicon.ico", finalUrl).toString();
        const r = await f(def, { method: "GET" });
        if (r.ok) { faviconPresent = true; faviconUrl = def; }
        try { await r.arrayBuffer(); } catch (e) {}
      } catch (e) {}
    }

    // Open Graph
    const openGraph = {
      title: extractMeta(html, "property", "og:title"),
      description: extractMeta(html, "property", "og:description"),
      image: extractMeta(html, "property", "og:image"),
    };

    // Broken links
    const allLinks = extractLinks(html, finalUrl);
    const toCheck = allLinks.slice(0, MAX_LINKS);
    const broken = [];
    // check in parallel but cap subrequests
    await Promise.all(toCheck.map(async (link) => {
      // re-validate
      let u;
      try { u = new URL(link); } catch (e) { return; }
      if (isPrivateHost(u.hostname)) return;
      try {
        let res = await f(link, { method: "HEAD" });
        if (res.status === 405 || res.status === 501) {
          // method not allowed, try GET
          res = await f(link, { method: "GET" });
          try { await res.arrayBuffer(); } catch (e) {}
        } else {
          try { await res.arrayBuffer(); } catch (e) {}
        }
        if (!res.ok && res.status !== 405) {
          broken.push({ url: link, status: res.status });
        }
      } catch (e) {
        broken.push({ url: link, status: 0, error: String(e && e.message ? e.message : e) });
      }
    }));

    const result = {
      url: target.toString(),
      finalUrl,
      headers: headerInfo,
      sitemap: { present: sitemapPresent, url: sitemapUrl },
      favicon: { present: faviconPresent, url: faviconUrl },
      openGraph,
      brokenLinks: broken,
      totalLinks: allLinks.length,
      checkedLinks: toCheck.length,
      subrequests: count(),
    };

    return json(result, 200);
  } catch (e) {
    const msg = e && e.blocked ? "Blocked: redirect to private host." : (e && e.message ? e.message : "Check failed");
    return json({ error: msg }, 500);
  }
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
