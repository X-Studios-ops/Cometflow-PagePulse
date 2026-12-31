// Cloudflare Pages Function: GET /api/mentions?url=...&name=...
// Finds pages on other websites that mention the checked site's name.
// Uses Bing HTML search on the server. Not part of the score.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const MAX_SITES = 10;
const MAX_SCANNED = 20;
const MAX_TITLE = 140;

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
  });
}
function isPrivateHost(h) {
  h = (h || "").toLowerCase();
  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "[::1]") return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const p = h.split(".").map(Number);
    if (p.some((n) => n > 255)) return true;
    return p[0] === 10 || p[0] === 127 || p[0] === 0 || p[0] >= 224 ||
      (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
  }
  if (h.includes(":")) return /^\[?(fc|fd|fe[89ab])/i.test(h);
  return false;
}
function parseTarget(raw) {
  if (!raw) return null;
  let v = String(raw).trim();
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  let u;
  try { u = new URL(v); } catch (e) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  if (!u.hostname || isPrivateHost(u.hostname)) return null;
  return u;
}
function dec(s) {
  return String(s || "")
    .replace(/&#x([0-9a-f]+);/gi, (m, x) => { try { return String.fromCodePoint(parseInt(x, 16)); } catch (e) { return m; } })
    .replace(/&#(\d+);/g, (m, x) => { try { return String.fromCodePoint(parseInt(x, 10)); } catch (e) { return m; } })
    .replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&");
}
function clean(html) {
  return dec(String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/?(?:strong|b|em|i|span|mark|u|small|sup|sub)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}
function norm(s) {
  return dec(String(s || "")).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function hasTerm(hay, term) {
  return !!term && (" " + hay + " ").includes(" " + term + " ");
}
function hostOf(u) {
  return String(u.hostname || "").toLowerCase().replace(/^www\./, "");
}
function isSameSite(host, own) {
  return host === own || host.endsWith("." + own);
}
function extractTitle(html) {
  const m = String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? clean(m[1]) : null;
}
function extractOgSiteName(html) {
  const re = /<meta\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    if (!/\bproperty\s*=\s*["']og:site_name["']/i.test(tag)) continue;
    const c = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
    if (c) return clean(c[1] !== undefined ? c[1] : c[2] !== undefined ? c[2] : c[3]);
  }
  return null;
}
function cleanBrand(raw) {
  let s = clean(raw || "");
  if (!s) return "";
  s = s.split(/\s+[—–|·•]\s+|\s+-\s+|\s+::\s+|\s*:\s+|\s+\/\s+/)[0].trim();
  s = s.replace(/^["'`]+|["'`]+$/g, "").trim();
  return s.slice(0, 60).trim();
}
function genericBrand(name) {
  const n = norm(name);
  return !n || n.length < 2 || ["home", "homepage", "welcome", "index", "untitled", "website", "page", "shop", "store"].includes(n);
}
async function fetchSiteBrand(target) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 7000);
  try {
    const res = await fetch(target.toString(), { headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml" }, redirect: "follow", signal: c.signal });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 400000);
    return { title: extractTitle(html), siteName: extractOgSiteName(html) };
  } catch (e) { return null; }
  finally { clearTimeout(t); }
}
function brandFromParts(name, title, siteName, target) {
  const given = cleanBrand(name);
  if (given && !genericBrand(given)) return given;
  const og = cleanBrand(siteName);
  if (og && !genericBrand(og)) return og;
  const t = cleanBrand(title);
  if (t && !genericBrand(t)) return t;
  return hostOf(target);
}
function decodeBingRedirect(href) {
  const raw = dec(href || "").trim();
  if (!raw) return null;
  let u;
  try { u = new URL(raw, "https://www.bing.com"); } catch (e) { return null; }
  if (/(^|\.)bing\.com$/i.test(u.hostname)) {
    if (!u.pathname.startsWith("/ck/a")) return null;
    const p = u.searchParams.get("u");
    if (!p || !p.startsWith("a1")) return null;
    try {
      let b = p.slice(2).replace(/-/g, "+").replace(/_/g, "/");
      while (b.length % 4) b += "=";
      const bin = atob(b);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const out = new URL(new TextDecoder().decode(bytes));
      return out.protocol === "http:" || out.protocol === "https:" ? out : null;
    } catch (e) { return null; }
  }
  return u.protocol === "http:" || u.protocol === "https:" ? u : null;
}
function parseBingResults(html) {
  const out = [];
  for (const chunk of String(html || "").split(/<li class="b_algo"/i).slice(1)) {
    const h2 = chunk.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/i);
    if (!h2) continue;
    const link = decodeBingRedirect(h2[1]);
    if (!link) continue;
    const title = clean(h2[2]).slice(0, MAX_TITLE);
    const sm = chunk.match(/<p[^>]*class="[^"]*b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
      || chunk.match(/<div[^>]*class="[^"]*b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i)
      || chunk.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    out.push({ title: title, url: link.toString(), snippet: sm ? clean(sm[1]).slice(0, 500) : "" });
    if (out.length >= MAX_SCANNED) break;
  }
  return out;
}
function bingBlocked(html) {
  const low = String(html || "").toLowerCase();
  if (/unusual traffic|verify you are human|access denied|attention required/.test(low)) return "Bing blocked the request";
  if (/captcha/.test(low) && !/<li class="b_algo"/i.test(html)) return "Bing blocked the request";
  return null;
}
async function fetchBingPage(query, first) {
  const u = "https://www.bing.com/search?q=" + encodeURIComponent(query) + "&count=30&first=" + first + "&setlang=en&cc=US";
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 9000);
  let res;
  try {
    res = await fetch(u, { headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" }, redirect: "follow", signal: c.signal });
  } catch (e) {
    clearTimeout(t);
    throw new Error("Bing request failed: " + (e && e.message ? e.message : "network error"));
  }
  clearTimeout(t);
  if (!res.ok) throw new Error("Bing returned HTTP " + res.status);
  return await res.text();
}
function unavailable(reason, brand, own, query) {
  return { status: "unavailable", checked: false, brand: brand || null, domain: own || null, query: query || null, count: null, sites: [], reason: reason || "Bing search is not available today." };
}

export async function onRequest(context) {
  const { request } = context;
  const reqUrl = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" } });
  if (request.method !== "GET") return json({ status: "error", error: "Method not allowed" }, 405);
  const target = parseTarget(reqUrl.searchParams.get("url"));
  if (!target) return json({ status: "error", error: "Enter a valid public website URL." }, 400);

  const own = hostOf(target);
  let brand = cleanBrand(reqUrl.searchParams.get("name") || "");
  if (!brand || genericBrand(brand)) {
    const info = await fetchSiteBrand(target);
    brand = brandFromParts(reqUrl.searchParams.get("name"), info && info.title, info && info.siteName, target);
  }
  if (!brand) brand = own;
  const cleanName = brand.replace(/"/g, " ").replace(/\s+/g, " ").trim();
  const query = '"' + cleanName + '"';
  if (!cleanName) return json(unavailable("Could not find a site name to search for.", brand, own, null), 200);

  let html1;
  try { html1 = await fetchBingPage(query, 1); }
  catch (e) { return json(unavailable("Bing request failed.", brand, own, query), 200); }
  const blocked = bingBlocked(html1);
  if (blocked) return json(unavailable(blocked + " (captcha or rate limit).", brand, own, query), 200);
  if (!(/<title>[^<]*search/i.test(html1) || /class="b_results"|id="b_results"/i.test(html1))) {
    return json(unavailable("Bing returned a page that is not a search result list.", brand, own, query), 200);
  }

  let results = parseBingResults(html1);
  if (results.length >= 8) {
    try {
      const html2 = await fetchBingPage(query, 11);
      if (!bingBlocked(html2)) {
        for (const r of parseBingResults(html2)) {
          if (results.length >= MAX_SCANNED) break;
          results.push(r);
        }
      }
    } catch (e) {}
  }
  const scanned = results.length;

  const terms = [];
  const bt = norm(brand);
  if (bt) terms.push(bt);
  const dt = norm(own);
  if (dt && dt !== bt) terms.push(dt);

  const seen = new Set();
  const found = [];
  for (const r of results) {
    let u;
    try { u = new URL(r.url); } catch (e) { continue; }
    const host = hostOf(u);
    if (!host || isSameSite(host, own) || seen.has(host)) continue;
    const hay = norm(r.title + " " + r.snippet);
    if (!terms.some((t) => hasTerm(hay, t))) continue;
    seen.add(host);
    ["msockid", "fclid", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach((k) => u.searchParams.delete(k));
    found.push({ domain: host, title: r.title || host, url: u.toString() });
  }
  const sites = found.slice(0, MAX_SITES);
  return json({ status: "ok", checked: true, brand: brand, domain: own, query: query, count: found.length, showing: sites.length, limit: MAX_SITES, scannedResults: scanned, source: "Bing web search", sites: sites, reason: null }, 200);
}
