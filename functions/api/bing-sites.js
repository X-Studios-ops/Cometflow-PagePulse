// Cloudflare Pages Function: GET /api/bing-sites
// Header: X-Bing-Api-Key: <the user's own Bing Webmaster API key>
// Lists the sites in the user's Bing Webmaster Tools account.

import { json, preflight, cleanKey, upstreamFetch, networkMessage, bingErrorMessage } from "./_byok.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const key = cleanKey(request.headers.get("X-Bing-Api-Key"));
  if (!key) return json({ error: "Enter your Bing Webmaster API key first." }, 400);

  try {
    const url = "https://ssl.bing.com/webmaster/api.svc/json/GetUserSites?apikey=" + encodeURIComponent(key);
    const res = await upstreamFetch(url, { method: "GET" });
    const data = res.data;
    if (!res.ok || (data && (data.ErrorCode || data.Message)) || !data) {
      return json({ error: bingErrorMessage(res.status, data) }, res.ok ? 502 : res.status);
    }
    const rows = Array.isArray(data.d) ? data.d : [];
    // Only the site URL and its verified flag. Never send back verification codes.
    const sites = rows.map((s) => ({ url: s.Url || "", verified: !!s.IsVerified })).filter((s) => s.url);
    return json({ sites }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Bing Webmaster Tools") }, 502);
  }
}
