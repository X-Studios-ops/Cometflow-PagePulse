// Cloudflare Pages Function: GET /api/check?url=
// Returns a full site report: security headers, sitemap/favicon, Open Graph,
// broken links, HTTPS/SSL, mobile, on-page SEO, images, robots.txt,
// caching/compression, mixed content, redirect chain, response info,
// AI readiness, and page count from sitemap.

const MAX_SUBREQUESTS = 50;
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
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  let u;
  try { u = new URL(v); } catch (e) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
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

function getHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : null;
}

// ---------- HTML helpers ----------
function matchTag(html, re) { const m = html.match(re); return m ? m : null; }
function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim() : null;
}
function extractMeta(html, attrName, attrValue) {
  const re1 = new RegExp(`<meta[^>]*${attrName}\\s*=\\s*["']${attrValue}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, "i");
  const m1 = html.match(re1);
  if (m1) return m1[1];
  const re2 = new RegExp(`<meta[^>]*content\\s*=\\s*["']([^"']*)["'][^>]*${attrName}\\s*=\\s*["']${attrValue}["']`, "i");
  const m2 = html.match(re2);
  if (m2) return m2[1];
  const re3 = new RegExp(`<meta[^>]*${attrName}\\s*=\\s*["']${attrValue}["'][^>]*>`, "i");
  const m3 = html.match(re3);
  if (m3) {
    const cm = m3[0].match(/content\s*=\s*["']([^"']*)["']/i);
    if (cm) return cm[1];
  }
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
function extractLang(html) {
  const m = html.match(/<html[^>]*lang\s*=\s*["']([^"']+)["']/i);
  return m ? m[1] : null;
}
function extractViewport(html) {
  return extractMeta(html, "name", "viewport");
}
function countTag(html, tag) {
  const re = new RegExp(`<${tag}\\b`, "gi");
  const m = html.match(re);
  return m ? m.length : 0;
}
function headingOrderIssues(html) {
  const re = /<h([1-6])\b/gi;
  const levels = [];
  let m;
  while ((m = re.exec(html)) !== null) levels.push(parseInt(m[1], 10));
  const issues = [];
  const h1count = levels.filter((l) => l === 1).length;
  if (h1count > 1) issues.push("Multiple h1 tags (" + h1count + ")");
  if (h1count === 0) issues.push("No h1 tag");
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] - levels[i - 1] > 1) {
      issues.push("Heading level skips from h" + levels[i - 1] + " to h" + levels[i]);
      if (issues.length > 6) break;
    }
  }
  return issues;
}
function countImages(html) {
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  let missingAlt = 0;
  imgs.forEach((tag) => {
    const m = tag.match(/alt\s*=\s*["']([^"']*)["']/i);
    if (!m || m[1].trim() === "") missingAlt += 1;
  });
  return { total: imgs.length, missingAlt };
}
function mixedContent(html) {
  const examples = [];
  const re = /(src|href)\s*=\s*["'](http:\/\/[^"']+)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (examples.length < 5) examples.push(m[2]);
  }
  return { count: (html.match(/(src|href)\s*=\s*["']http:\/\//gi) || []).length, examples };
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
    if (!/^https?:/i.test(resolved)) continue;
    links.add(resolved);
  }
  return Array.from(links);
}
function extractFavicon(html, baseUrl) {
  const re = /<link[^>]*rel\s*=\s*["'][^"']*icon[^"']*[\"'][^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const hm = m[0].match(/href\s*=\s*["']([^"']+)["']/i);
    if (hm) {
      try { return new URL(hm[1], baseUrl).toString(); } catch (e) {}
    }
  }
  try { return new URL("/favicon.ico", baseUrl).toString(); } catch (e) { return null; }
}
function extractMetaOG(html, prop) {
  return extractMeta(html, "property", prop);
}

// ---------- New check helpers ----------
function extractStructuredData(html) {
  const blocks = [];
  const re = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const raw = m[1].trim();
    let parsed = null;
    let error = null;
    try { parsed = JSON.parse(raw); } catch (e) { error = String(e && e.message ? e.message : e); }
    const types = [];
    function collectTypes(obj, depth) {
      if (!obj || depth > 6) return;
      if (Array.isArray(obj)) { obj.forEach((x) => collectTypes(x, depth)); return; }
      if (typeof obj === "object") {
        if (obj["@type"]) {
          const t = obj["@type"];
          if (Array.isArray(t)) types.push(...t); else types.push(t);
        }
        for (const k of Object.keys(obj)) {
          if (k === "@type") continue;
          if (typeof obj[k] === "object" && obj[k] !== null) collectTypes(obj[k], depth + 1);
        }
      }
    }
    if (parsed) collectTypes(parsed, 0);
    blocks.push({ index: blocks.length, ok: !error, error: error, types: [...new Set(types)] });
  }
  const failed = blocks.filter((b) => !b.ok).length;
  const typeNames = [...new Set(blocks.flatMap((b) => b.types))];
  return { count: blocks.length, types: typeNames, failed: failed, blocks: blocks };
}

function extractTechSignals(html, headers) {
  const server = getHeader(headers, "server");
  const cdnHeaders = ["cf-ray", "x-cache", "x-cdn", "x-served-by", "via", "x-amz-cf-id", "x-vercel-id", "x-netlify", "x-fastly-request-id"];
  const cdn = [];
  cdnHeaders.forEach((h) => {
    const v = getHeader(headers, h);
    if (v) cdn.push({ header: h, value: v });
  });
  const analytics = [];
  const analyticsChecks = [
    { name: "Google Analytics", re: /google-analytics\.com|gtag\(|UA-\d|G-[A-Z0-9]+/i },
    { name: "Google Tag Manager", re: /googletagmanager\.com|GTM-[A-Z0-9]+/i },
    { name: "Meta Pixel", re: /facebook\.net\/.*fbevents|fbq\(/i },
    { name: "Plausible", re: /plausible\.io/i },
  ];
  analyticsChecks.forEach((c) => { if (c.re.test(html)) analytics.push(c.name); });
  const genMatch = html.match(/<meta[^>]*name\s*=\s*["']generator["'][^>]*content\s*=\s*["']([^"']*)["']/i) || html.match(/<meta[^>]*content\s*=\s*["']([^"']*)["'][^>]*name\s*=\s*["']generator["']/i);
  const generator = genMatch ? genMatch[1] : null;
  const frameworkHints = [];
  const fwChecks = [
    { name: "React", re: /react(?:\.min)?\.js|__REACT|data-reactroot/i },
    { name: "Vue", re: /vue(?:\.min)?\.js|__VUE__|v-bind:|v-if=/i },
    { name: "Angular", re: /angular(?:\.min)?\.js|ng-version|ng-app/i },
    { name: "Next.js", re: /_next\/static|__NEXT_DATA__/i },
    { name: "Nuxt", re: /_nuxt\/|__NUXT__/i },
    { name: "Svelte", re: /svelte/i },
    { name: "WordPress", re: /wp-content|wp-includes/i },
    { name: "Shopify", re: /cdn\.shopify\.com/i },
  ];
  fwChecks.forEach((c) => { if (c.re.test(html)) frameworkHints.push(c.name); });
  const via = getHeader(headers, "via");
  const altSvc = getHeader(headers, "alt-svc");
  const protocol = via ? via : null;
  return {
    server: server,
    cdn: cdn,
    analytics: analytics,
    generator: generator,
    frameworkHints: frameworkHints,
    protocol: protocol,
    protocolNote: protocol ? null : "HTTP protocol version not exposed by the response.",
    altSvc: altSvc,
  };
}

function cookieSafety(headers) {
  let cookies = [];
  try {
    if (typeof headers.getSetCookie === "function") cookies = headers.getSetCookie();
    else {
      const sc = getHeader(headers, "set-cookie");
      if (sc) cookies = [sc];
    }
  } catch (e) { cookies = []; }
  const issues = [];
  cookies.forEach((c) => {
    const lower = String(c).toLowerCase();
    const name = String(c).split("=")[0].trim();
    const secure = /(^|;\s*)secure(\s*;|$)/i.test(lower) || /\bsecure\b/.test(lower);
    const sameSiteMatch = lower.match(/samesite\s*=\s*(\w+)/);
    const sameSite = sameSiteMatch ? sameSiteMatch[1] : null;
    if (!secure || !sameSite) {
      issues.push({ name: name, secure: !!secure, sameSite: sameSite || "missing" });
    }
  });
  return { total: cookies.length, unsafe: issues, checked: true };
}

function hstsQuality(hstsValue) {
  if (!hstsValue) return { present: false, maxAge: null, longEnough: false, includeSubDomains: false, preload: false };
  const m = hstsValue.match(/max-age\s*=\s*(\d+)/i);
  const maxAge = m ? parseInt(m[1], 10) : null;
  const includeSubDomains = /includesubdomains/i.test(hstsValue);
  const preload = /preload/i.test(hstsValue);
  const longEnough = maxAge !== null && maxAge >= 15768000;
  return { present: true, maxAge: maxAge, longEnough: longEnough, includeSubDomains: includeSubDomains, preload: preload };
}

function langValidity(lang) {
  if (!lang) return { present: false, value: null, valid: null };
  const valid = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(String(lang).trim());
  return { present: true, value: lang, valid: valid };
}

function canonicalConsistency(finalUrl, canonical) {
  if (!canonical) return { present: false, canonical: null, finalUrl: finalUrl, matchesFinal: null, reason: "No canonical link found." };
  let resolved;
  try { resolved = new URL(canonical, finalUrl).toString(); } catch (e) { resolved = canonical; }
  const norm = (u) => String(u).replace(/\/$/, "").toLowerCase();
  const matches = norm(resolved) === norm(finalUrl);
  return { present: true, canonical: resolved, finalUrl: finalUrl, matchesFinal: matches };
}

function duplicateDetails(html) {
  const titleCount = (html.match(/<title\b/gi) || []).length;
  const metaDescCount = (html.match(/<meta[^>]*name\s*=\s*["']description["']/gi) || []).length;
  const canonicalCount = (html.match(/<link[^>]*rel\s*=\s*["']canonical["']/gi) || []).length;
  const h1Count = (html.match(/<h1\b/gi) || []).length;
  return { titleCount: titleCount, metaDescriptionCount: metaDescCount, canonicalCount: canonicalCount, h1Count: h1Count };
}

// ---------- Robots.txt parsing ----------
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
    if (key === "sitemap") {
      if (val) sitemaps.push(val);
      continue;
    }
    if (key === "user-agent") {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        sections.push(current);
      }
      current.agents.push(val);
      continue;
    }
    if (!current) {
      current = { agents: ["*"], rules: [] };
      sections.push(current);
    }
    if (key === "disallow" || key === "allow") {
      current.rules.push({ type: key, value: val });
    }
  }
  // remove empty trailing sections
  return { sections, sitemaps };
}

function botStatus(sections, bot) {
  const lcBot = bot.toLowerCase();
  const explicitSections = sections.filter((s) => s.agents.some((a) => a.toLowerCase() === lcBot));
  const wildcardSections = sections.filter((s) => s.agents.some((a) => a === "*"));
  let via = "default";
  let evalSections = [];
  if (explicitSections.length) {
    evalSections = explicitSections;
    via = "explicit";
  } else if (wildcardSections.length) {
    evalSections = wildcardSections;
    via = "wildcard";
  } else {
    return { status: "not mentioned", via: "default", rule: null };
  }
  // blocked if any disallow covers root
  let blockedRule = null;
  for (const sec of evalSections) {
    for (const r of sec.rules) {
      if (r.type === "disallow") {
        const v = r.value;
        if (v === "" ) continue;
        if (v === "/" ) { blockedRule = v; break; }
        if (v === "/*" ) { blockedRule = v; break; }
      }
    }
    if (blockedRule) break;
  }
  if (blockedRule) return { status: "blocked", via: via, rule: "Disallow: " + blockedRule };
  return { status: "allowed", via: via, rule: null };
}

// ---------- Semantic HTML ----------
function stripTags(html) {
  return String(html || "").replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ").trim();
}
function wordCount(html) {
  const text = stripTags(html);
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

// ---------- Sitemap parsing ----------
async function parseSitemaps(startUrls, f) {
  const visited = new Set();
  const pageUrls = new Set();
  const queue = [...startUrls];
  let sitemapsChecked = 0;
  while (queue.length > 0 && f && (typeof f.count === "function" ? f.count() < MAX_SUBREQUESTS - 2 : true)) {
    const sm = queue.shift();
    if (visited.has(sm)) continue;
    visited.add(sm);
    sitemapsChecked += 1;
    let res;
    try { res = await f(sm, { method: "GET" }); } catch (e) { continue; }
    if (!res || !res.ok) { try { await res.arrayBuffer(); } catch (e) {} continue; }
    let text;
    try { text = await res.text(); } catch (e) { continue; }
    if (/<sitemapindex/i.test(text)) {
      const locs = [...text.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
      for (const l of locs) {
        if (!visited.has(l) && queue.length < 20) queue.push(l);
      }
    } else {
      const locs = [...text.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
      for (const l of locs) pageUrls.add(l);
    }
    if (sitemapsChecked > 15) break;
  }
  const arr = Array.from(pageUrls);
  return { count: arr.length, sample: arr.slice(0, 20), sitemapsChecked: visited.size };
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

  const { fetch: f, rawFetch, count, chain } = makeFetcher();
  const t0 = Date.now();
  try {
    const pageRes = await f(target.toString());
    const ttfb = Date.now() - t0;
    if (!pageRes.ok) return json({ error: "Could not fetch site (" + pageRes.status + ")." }, 502);

    const finalUrl = pageRes.url || target.toString();
    try {
      const fu = new URL(finalUrl);
      if (isPrivateHost(fu.hostname)) return json({ error: "Blocked: redirect to private host." }, 400);
    } catch (e) {}

    const html = await pageRes.text();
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
    if (faviconUrl) {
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
      certificateValid: finalUrl.toLowerCase().startsWith("https:"),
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
        broken.push({ url: link, status: 0, error: String(e && e.message ? e.message : e) });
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

    return json(result, 200);
  } catch (e) {
    const msg = e && e.blocked ? "Blocked: redirect to private host." : (e && e.message ? e.message : "Check failed");
    return json({ error: msg }, 500);
  }
}