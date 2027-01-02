// Cloudflare Pages Function: GET /api/sc-analytics?user_id=<id>&site=<siteUrl>

import { getApiKey, noKeyResponse, json, listConnectedAccounts, activeAccount, proxyExecute, classifyError } from "./_composio.js";

function fmtDate(d) { return d.toISOString().slice(0, 10); }

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const userId = (url.searchParams.get("user_id") || "").trim();
  const site = (url.searchParams.get("site") || "").trim();
  const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));
  if (!userId) return json({ error: "Missing user_id." }, 400);
  if (!site) return json({ error: "Missing site." }, 400);
  if (site.length > 200) return json({ error: "Invalid site." }, 400);
  if (!getApiKey(env)) return noKeyResponse();

  const end = new Date(); end.setDate(end.getDate() - 3);
  const start = new Date(end); start.setDate(start.getDate() - 27);
  const startDate = fmtDate(start);
  const endDate = fmtDate(end);
  const body = { startDate, endDate };

  try {
    const accounts = await listConnectedAccounts(env, userId, "google_search_console");
    const acc = activeAccount(accounts);
    if (!acc) return json({ error: "Google Search Console is not connected. Connect it first." }, 400);

    const base = "https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(site) + "/searchAnalytics/query";

    const totalsRes = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: base, method: "POST", body: Object.assign({}, body, { rowLimit: 1 }) });
    const totalsData = totalsRes && (totalsRes.data || totalsRes);
    let clicks = 0, impressions = 0, position = 0, ctr = 0;
    if (totalsData && Array.isArray(totalsData.rows) && totalsData.rows.length) {
      const r = totalsData.rows[0];
      clicks = r.clicks || 0;
      impressions = r.impressions || 0;
      position = r.position || 0;
      ctr = r.ctr || 0;
    }

    const qRes = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: base, method: "POST", body: Object.assign({}, body, { dimensions: ["query"], rowLimit: limit }) });
    const qData = qRes && (qRes.data || qRes);
    const topQueries = (qData && Array.isArray(qData.rows) ? qData.rows : []).map((r) => ({
      query: (r.keys && r.keys[0]) || "",
      clicks: r.clicks || 0,
      impressions: r.impressions || 0,
      position: r.position || 0,
    }));

    const pRes = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: base, method: "POST", body: Object.assign({}, body, { dimensions: ["page"], rowLimit: limit }) });
    const pData = pRes && (pRes.data || pRes);
    const topPages = (pData && Array.isArray(pData.rows) ? pData.rows : []).map((r) => ({
      page: (r.keys && r.keys[0]) || "",
      clicks: r.clicks || 0,
      impressions: r.impressions || 0,
      position: r.position || 0,
    }));

    const pcRes = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: base, method: "POST", body: Object.assign({}, body, { dimensions: ["page"], rowLimit: 1000 }) });
    const pcData = pcRes && (pcRes.data || pcRes);
    const pagesWithImpressions = (pcData && Array.isArray(pcData.rows)) ? pcData.rows.length : 0;

    return json({
      site,
      range: { start: startDate, end: endDate },
      totals: { clicks, impressions, position, ctr },
      pagesWithImpressions,
      topQueries,
      topPages,
    }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}
