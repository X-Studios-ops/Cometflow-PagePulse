// Shared HTML and check helpers for the check, badge and fetchable endpoints.
const MAX_SUBREQUESTS = 50;
const DNS_TIMEOUT_MS = 1500;

function getHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : null;
}

function matchTag(html, re) { const m = html.match(re); return m ? m : null; }
function parseAttrs(tag) {
  const attrs = {};
  const body = String(tag || "").replace(/^<\/?[a-zA-Z0-9:-]+/, "").replace(/\/?>$/, "");
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ""));
    if (!(key in attrs)) attrs[key] = val;
  }
  return attrs;
}
function findTags(html, tag) {
  const out = [];
  const re = new RegExp(`<${tag}\\b[^>]*>`, "gi");
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[0]);
  return out;
}
function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim() : null;
}
function extractMeta(html, attrName, attrValue) {
  const want = String(attrValue).toLowerCase();
  const key = attrName.toLowerCase();
  for (const tag of findTags(html, "meta")) {
    const attrs = parseAttrs(tag);
    if (String(attrs[key] || "").toLowerCase() === want) {
      return attrs.content !== undefined ? attrs.content : null;
    }
  }
  return null;
}
function extractCanonical(html) {
  for (const tag of findTags(html, "link")) {
    const attrs = parseAttrs(tag);
    const rels = String(attrs.rel || "").toLowerCase().split(/\s+/);
    if (rels.includes("canonical") && attrs.href) return attrs.href;
  }
  return null;
}
function extractLang(html) {
  for (const tag of findTags(html, "html")) {
    const attrs = parseAttrs(tag);
    if (attrs.lang) return attrs.lang;
  }
  return null;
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
    const attrs = parseAttrs(tag);
    if (attrs.alt === undefined) missingAlt += 1;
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
  for (const tag of findTags(html, "link")) {
    const attrs = parseAttrs(tag);
    const rel = String(attrs.rel || "").toLowerCase();
    if (rel.includes("icon") && attrs.href) {
      if (/^data:/i.test(attrs.href)) return attrs.href;
      try { return new URL(attrs.href, baseUrl).toString(); } catch (e) {}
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
  let metaDescCount = 0;
  findTags(html, "meta").forEach((tag) => {
    const attrs = parseAttrs(tag);
    if (String(attrs.name || "").toLowerCase() === "description") metaDescCount += 1;
  });
  let canonicalCount = 0;
  findTags(html, "link").forEach((tag) => {
    const attrs = parseAttrs(tag);
    if (String(attrs.rel || "").toLowerCase().split(/\s+/).includes("canonical")) canonicalCount += 1;
  });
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

// ---------- URL and SSRF guards ----------
function isPrivateHost(hostname) {
  let h = String(hostname || "").toLowerCase().trim();
  if (h.startsWith("[") && h.endsWith("]")) h = h.slice(1, -1);
  if (h === "localhost" || h === "0.0.0.0" || h === "::" || h === "::1") return true;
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
  const mapped = h.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (mapped) return isPrivateHost(mapped[1]);
  if (h.includes(":")) {
    if (h === "::1") return true;
    if (/^f[cd]/i.test(h)) return true;
    if (/^fe[89ab]/i.test(h)) return true;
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

async function dnsLookup(hostname, type) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DNS_TIMEOUT_MS);
  try {
    const res = await fetch("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(hostname) + "&type=" + type, {
      headers: { accept: "application/dns-json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !Array.isArray(data.Answer)) return { addresses: [] };
    const want = type === "A" ? 1 : 28;
    const addresses = data.Answer.filter((a) => a && a.type === want && typeof a.data === "string").map((a) => a.data);
    return { addresses };
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Check that a hostname is public, including its DNS answers (DNS rebinding guard).
// Uses DNS-over-HTTPS for A and AAAA records with a short timeout.
// Fail safe: if the lookup itself fails or times out, allow the fetch as before so
// normal sites keep working. Only a returned address in a private or loopback range blocks it.
async function isPublicHost(hostname, cache) {
  const h = String(hostname || "").toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (!h) return false;
  if (isPrivateHost(h)) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":")) return true;
  if (cache && cache.has(h)) return cache.get(h);
  const results = await Promise.all([dnsLookup(h, "A"), dnsLookup(h, "AAAA")]);
  let allowed = true;
  for (const result of results) {
    if (!result) continue;
    if (result.addresses.some((addr) => isPrivateHost(addr))) { allowed = false; break; }
  }
  if (cache) cache.set(h, allowed);
  return allowed;
}

export { getHeader, MAX_SUBREQUESTS, isPrivateHost, validateUrl, isPublicHost, matchTag, parseAttrs, findTags, extractTitle, extractMeta, extractCanonical, extractLang, extractViewport, countTag, headingOrderIssues, countImages, mixedContent, extractLinks, extractFavicon, extractMetaOG, extractStructuredData, extractTechSignals, cookieSafety, hstsQuality, langValidity, canonicalConsistency, duplicateDetails, parseRobotsText, botStatus, stripTags, wordCount, parseSitemaps };
