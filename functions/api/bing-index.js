// Cloudflare Pages Function: GET /api/bing-index?site=<siteUrl>
// Header: X-Bing-Api-Key: <the user's own Bing Webmaster API key>
// Basic index data for one verified site, from Bing GetCrawlStats.

import { json, preflight, cleanKey, upstreamFetch, networkMessage, bingErrorMessage } from "./_byok.js";

function bingDate(v) {
  if (!v) return null;
  if (typeof v === "string") {
    const m = v.match(/\/Date\((-?\d+)/);
    if (m) {
      const d = new Date(Number(m[1]));
      return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
    }
  }
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const url = new URL(request.url);
  const site = (url.searchParams.get("site") || "").trim();
  if (!site) return json({ error: "Missing site." }, 400);
  if (site.length > 200 || !/^https?:\/\//i.test(site)) return json({ error: "Invalid site." }, 400);

  const key = cleanKey(request.headers.get("X-Bing-Api-Key"));
  if (!key) return json({ error: "Enter your Bing Webmaster API key first." }, 400);

  try {
    const endpoint = "https://ssl.bing.com/webmaster/api.svc/json/GetCrawlStats?siteUrl=" +
      encodeURIComponent(site) + "&apikey=" + encodeURIComponent(key);
    const res = await upstreamFetch(endpoint, { method: "GET" });
    const data = res.data;
    if (!res.ok || (data && (data.ErrorCode || data.Message)) || !data) {
      return json({ error: bingErrorMessage(res.status, data) }, res.ok ? 502 : res.status);
    }
    const rows = Array.isArray(data.d) ? data.d.slice() : [];
    rows.sort((a, b) => {
      const da = (a && a.Date) || "";
      const db = (b && b.Date) || "";
      return String(db).localeCompare(String(da));
    });
    const latest = rows.length ? rows[0] : null;
    if (!latest) {
      return json({ site, hasData: false, date: null, inIndex: null, crawledPages: null, crawlErrors: null }, 200);
    }
    return json({
      site,
      hasData: true,
      date: bingDate(latest.Date),
      inIndex: typeof latest.InIndex === "number" ? latest.InIndex : null,
      crawledPages: typeof latest.CrawledPages === "number" ? latest.CrawledPages : null,
      crawlErrors: typeof latest.CrawlErrors === "number" ? latest.CrawlErrors : null,
    }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Bing Webmaster Tools") }, 502);
  }
}
