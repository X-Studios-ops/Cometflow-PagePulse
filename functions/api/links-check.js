// Cloudflare Pages Function: POST /api/links-check
// Free broken link check: plain server fetch only, no paid API, no keys.
import {
  validateUrl,
  isPublicHost,
  isPrivateHost,
  stripTags,
} from "./_check-lib.js";

const PAGE_TIMEOUT_MS = 10000;
const MAX_HTML_BYTES = 200000;
const LINK_TIMEOUT_MS = 8000;
const TOTAL_BUDGET_MS = 20000;
const MAX_LINKS = 50;
const MAX_CONCURRENCY = 5;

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
  } catch (e) {}
  const buf = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let off = 0;
  chunks.forEach((c) => { buf.set(c, off); off += c.length; });
  return new TextDecoder("utf-8", { fatal: false }).decode(buf);
}

const STATUS_TEXT = {
  200: "OK", 301: "Moved Permanently", 302: "Found", 303: "See Other",
  307: "Temporary Redirect", 308: "Permanent Redirect", 400: "Bad Request",
  401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
  410: "Gone", 429: "Too Many Requests", 500: "Internal Server Error",
  502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout",
};

function statusText(code) { return STATUS_TEXT[code] || ""; }

function sameHost(a, b) {
  try {
    const ha = new URL(a).hostname.toLowerCase().replace(/^www\./, "");
    const hb = new URL(b).hostname.toLowerCase().replace(/^www\./, "");
    return ha === hb;
  } catch (e) { return false; }
}

const BOT_BLOCKING_HOSTS = new Set(["linkedin.com", "x.com", "twitter.com", "facebook.com", "instagram.com", "tiktok.com"]);
function isBotBlockingHost(host) {
  const h = String(host || "").toLowerCase().replace(/^www\./, "");
  if (BOT_BLOCKING_HOSTS.has(h)) return true;
  for (const d of BOT_BLOCKING_HOSTS) { if (h.endsWith("." + d)) return true; }
  return false;
}
function isBotBlockPage(text) {
  const t = String(text || "").toLowerCase();
  if (!t) return false;
  const signals = ["captcha", "unusual traffic", "automated", "robot", "blocked", "access denied", "verify you are human", "security check", "challenge", "enable javascript"];
  return signals.some((s) => t.includes(s));
}

function collectLinks(html, pageUrl) {
  const internal = [];
  const external = [];
  const seen = new Set();
  const re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const rawHref = String(m[1] || "").trim();
    const text = stripTags(String(m[2] || "")).trim().slice(0, 120);
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") || rawHref.startsWith("javascript:")) continue;
    let resolved;
    try { resolved = new URL(rawHref, pageUrl).toString(); } catch (e) { continue; }
    if (!/^https?:/i.test(resolved)) continue;
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    const item = { href: resolved, text: text || resolved, internal: sameHost(resolved, pageUrl) };
    if (item.internal) internal.push(item);
    else external.push(item);
  }
  return internal.concat(external);
}

function reasonFor(status, ok, timedOut, tooMany, blocked, rateLimited) {
  if (timedOut) return "timed out";
  if (tooMany) return "too many redirects";
  if (blocked) return "blocked";
  if (rateLimited) return "rate limited";
  if (status === 0) return "could not connect";
  if (status === 404) return "404 Not Found";
  if (status === 410) return "410 Gone";
  if (status >= 500) return "server error " + status;
  if (status === 403) return "403 Forbidden";
  if (status === 429) return "rate limited";
  if (!ok) {
    const t = statusText(status);
    return t ? (status + " " + t) : ("HTTP " + status);
  }
  return "";
}

async function checkLink(item, foundOn, deadline) {
  const href = item.href;
  const result = {
    href: href,
    text: item.text,
    foundOn: foundOn,
    internal: !!item.internal,
    status: 0,
    ok: false,
    redirects: 0,
    finalUrl: href,
    reason: "",
    couldNotConfirm: false,
  };

  if (Date.now() > deadline) {
    result.reason = "not checked";
    return result;
  }

  let u;
  try { u = new URL(href); } catch (e) { result.reason = "invalid URL"; return result; }
  if (isPrivateHost(u.hostname)) { result.reason = "blocked"; return result; }
  const allowed = await isPublicHost(u.hostname);
  if (!allowed) { result.reason = "blocked"; return result; }

  let timedOut = false;
  let tooMany = false;
  let blocked = false;
  let rateLimited = false;
  let unconfirmed = false;
  let bodyText = "";
  let current = href;
  let redirects = 0;

  try {
    for (let hop = 0; hop < 4; hop++) {
      if (Date.now() > deadline) { timedOut = true; break; }

      let res = null;
      let useGet = false;
      const c1 = new AbortController();
      const t1 = setTimeout(() => c1.abort(), LINK_TIMEOUT_MS);
      try {
        res = await fetch(current, {
          method: "HEAD",
          signal: c1.signal,
          redirect: "manual",
          headers: { "User-Agent": "SiteSageLinks/1.0 (+https://cometflow-sitesage.pages.dev)", "Accept": "*/*" },
        });
      } catch (e) {
        clearTimeout(t1);
        if (e && e.name === "AbortError") { timedOut = true; }
        useGet = true;
        res = null;
      }
      clearTimeout(t1);

      if (res && (res.status === 405 || res.status === 501)) useGet = true;

      if (useGet && !timedOut) {
        const c2 = new AbortController();
        const t2 = setTimeout(() => c2.abort(), LINK_TIMEOUT_MS);
        try {
          res = await fetch(current, {
            method: "GET",
            signal: c2.signal,
            redirect: "manual",
            headers: { "User-Agent": "SiteSageLinks/1.0 (+https://cometflow-sitesage.pages.dev)", "Accept": "*/*" },
          });
        } catch (e) {
          clearTimeout(t2);
          if (e && e.name === "AbortError") timedOut = true;
          res = null;
        }
        clearTimeout(t2);
        if (res) {
          if (isBotBlockingHost(u.hostname)) { try { bodyText = await res.clone().text(); } catch (e) { bodyText = ""; } }
          try { await res.arrayBuffer(); } catch (e) {}
        }
      } else if (res) {
        if (isBotBlockingHost(u.hostname)) { try { bodyText = await res.clone().text(); } catch (e) { bodyText = ""; } }
        try { await res.arrayBuffer(); } catch (e) {}
      }

      if (timedOut) break;
      if (!res) { result.status = 0; break; }

      if (res && !timedOut && (res.status === 403 || res.status === 429 || res.status === 503)) {
        const c3 = new AbortController();
        const t3 = setTimeout(() => c3.abort(), LINK_TIMEOUT_MS);
        try {
          const r2 = await fetch(current, {
            method: "GET",
            signal: c3.signal,
            redirect: "manual",
            headers: { "User-Agent": "SiteSageLinks/1.0 (+https://cometflow-sitesage.pages.dev)", "Accept": "*/*" },
          });
          clearTimeout(t3);
          if (r2) {
            if (isBotBlockingHost(u.hostname)) { try { bodyText = await r2.clone().text(); } catch (e) { bodyText = bodyText || ""; } }
            try { await r2.arrayBuffer(); } catch (e) {}
            res = r2;
          }
        } catch (e) {
          clearTimeout(t3);
          if (e && e.name === "AbortError") timedOut = true;
        }
      }
      if (timedOut) break;
      if (!res) { result.status = 0; break; }

      if (res.status === 429) rateLimited = true;

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) { result.status = res.status; result.finalUrl = current; break; }
        let next;
        try { next = new URL(loc, current).toString(); } catch (e) { result.status = res.status; result.finalUrl = current; break; }
        const nu = validateUrl(next);
        if (!nu) { result.status = res.status; result.finalUrl = current; break; }
        const hostOk = await isPublicHost(nu.hostname);
        if (!hostOk) { blocked = true; result.status = res.status; result.finalUrl = current; break; }
        redirects += 1;
        if (redirects > 3) { tooMany = true; result.status = res.status; result.finalUrl = current; break; }
        current = nu.toString();
        continue;
      }

      if (res.status === 999) unconfirmed = true;
      else if ((res.status === 401 || res.status === 403) && isBotBlockingHost(u.hostname)) unconfirmed = true;
      else if (isBotBlockingHost(u.hostname) && !res.ok && isBotBlockPage(bodyText)) unconfirmed = true;

      result.status = res.status;
      result.finalUrl = current;
      result.ok = res.ok;
      break;
    }
  } catch (e) {
    if (e && e.name === "AbortError") timedOut = true;
    else result.reason = "could not connect";
  }

  result.redirects = redirects;
  result.couldNotConfirm = !!unconfirmed;
  if (unconfirmed) result.reason = "could not confirm";
  else if (blocked) result.reason = "blocked";
  else if (timedOut) result.reason = "timed out";
  else if (tooMany) result.reason = "too many redirects";
  else if (rateLimited) result.reason = "rate limited";
  else if (result.status === 0 && !result.reason) result.reason = "could not connect";
  else if (!result.ok) result.reason = reasonFor(result.status, result.ok, false, false, false, false);
  else result.reason = "";

  return result;
}

function isSameHost(a, b) {
  try {
    const ha = new URL(a).hostname.toLowerCase().replace(/^www\./, "");
    const hb = new URL(b).hostname.toLowerCase().replace(/^www\./, "");
    return ha === hb;
  } catch (e) { return false; }
}

export async function onRequest(context) {
  const { request } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);

  const origin = request.headers.get("origin") || request.headers.get("referer") || "";
  if (!isAllowedOrigin(origin)) return json({ ok: false, error: "This request can only be sent from the SiteSage website." }, 403);

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const rawUrl = String((body && body.url) || "").trim();
  const u = validateUrl(rawUrl);
  if (!u) return json({ ok: false, url: rawUrl, error: "That URL is not allowed. Use a public http or https URL." }, 400);
  const hostOk = await isPublicHost(u.hostname);
  if (!hostOk) return json({ ok: false, url: rawUrl, error: "That host is not allowed." }, 400);

  const pageUrl = u.toString();
  const deadline = Date.now() + TOTAL_BUDGET_MS;

  let html = "";
  let finalPageUrl = pageUrl;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(pageUrl, {
        signal: controller.signal,
        redirect: "follow",
        headers: { "User-Agent": "SiteSageLinks/1.0 (+https://cometflow-sitesage.pages.dev)", "Accept": "text/html,application/xhtml+xml" },
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res || !res.ok) {
      const status = res ? res.status : 0;
      if (status === 403 || status === 429) {
        return json({ ok: false, url: pageUrl, checked: 0, working: 0, broken: 0, notChecked: 0, links: [], byImpact: { high: [], medium: [], low: [] }, firstFix: "", error: "Could not confirm" }, 200);
      }
      return json({ ok: false, url: pageUrl, checked: 0, working: 0, broken: 0, notChecked: 0, links: [], byImpact: { high: [], medium: [], low: [] }, firstFix: "", error: "Could not read this page right now." }, 200);
    }
    finalPageUrl = res.url || pageUrl;
    try {
      const fu = new URL(finalPageUrl);
      if (isPrivateHost(fu.hostname)) {
        return json({ ok: false, url: pageUrl, error: "Could not confirm", checked: 0, working: 0, broken: 0, notChecked: 0, links: [], byImpact: { high: [], medium: [], low: [] }, firstFix: "" }, 200);
      }
    } catch (e) {}
    html = await readBodyLimited(res, MAX_HTML_BYTES);
  } catch (e) {
    const msg = (e && e.name === "AbortError") ? "timed out" : "network error";
    const errText = msg === "timed out" ? "The page took too long to load." : "Could not read this page right now.";
    return json({ ok: false, url: pageUrl, checked: 0, working: 0, broken: 0, notChecked: 0, links: [], byImpact: { high: [], medium: [], low: [] }, firstFix: "", error: errText }, 200);
  }

  const collected = collectLinks(html, finalPageUrl);
  const toCheck = collected.slice(0, MAX_LINKS);

  const results = [];
  let i = 0;
  async function worker() {
    while (i < toCheck.length) {
      const idx = i++;
      if (Date.now() > deadline) {
        const r = {
          href: toCheck[idx].href,
          text: toCheck[idx].text,
          foundOn: finalPageUrl,
          internal: toCheck[idx].internal,
          status: 0,
          ok: false,
          redirects: 0,
          finalUrl: toCheck[idx].href,
          reason: "not checked",
          couldNotConfirm: false,
        };
        results[idx] = r;
        continue;
      }
      results[idx] = await checkLink(toCheck[idx], finalPageUrl, deadline);
    }
  }
  const workers = [];
  for (let w = 0; w < Math.min(MAX_CONCURRENCY, toCheck.length); w++) workers.push(worker());
  await Promise.all(workers);

  for (let k = 0; k < toCheck.length; k++) {
    if (!results[k]) {
      results[k] = {
        href: toCheck[k].href,
        text: toCheck[k].text,
        foundOn: finalPageUrl,
        internal: toCheck[k].internal,
        status: 0,
        ok: false,
        redirects: 0,
        finalUrl: toCheck[k].href,
        reason: "not checked",
        couldNotConfirm: false,
      };
    }
  }

  const checked = results.filter((r) => r.reason !== "not checked").length;
  const working = results.filter((r) => r.ok).length;
  const couldNotConfirmList = results.filter((r) => r.couldNotConfirm);
  const brokenList = results.filter((r) => !r.ok && r.reason !== "not checked" && !r.couldNotConfirm);
  const broken = brokenList.length;
  const notChecked = toCheck.length - checked;

  const byImpact = { high: [], medium: [], low: [] };
  brokenList.forEach((r) => {
    let impact = "medium";
    if (r.reason === "timed out" || r.reason === "too many redirects") impact = "low";
    else if (r.internal) impact = "high";
    else impact = "medium";
    byImpact[impact].push(r);
  });

  let firstFix = "";
  if (broken === 0) {
    firstFix = "No broken links found in the first " + checked + " links checked.";
  } else {
    const pick = byImpact.high[0] || byImpact.medium[0] || byImpact.low[0];
    if (pick) {
      firstFix = "Fix first: \"" + pick.text + "\" on " + pick.foundOn + " (" + pick.reason + ").";
    }
  }

  return json({
    ok: true,
    url: finalPageUrl,
    checked: checked,
    working: working,
    broken: broken,
    notChecked: notChecked,
    links: results,
    couldNotConfirm: couldNotConfirmList,
    byImpact: byImpact,
    firstFix: firstFix,
    error: null,
  }, 200);
}
