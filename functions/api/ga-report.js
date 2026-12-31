// Cloudflare Pages Function: GET /api/ga-report?user_id=<id>&property=<properties/123>

import { getApiKey, noKeyResponse, json, listConnectedAccounts, activeAccount, proxyExecute, classifyError } from "./_composio.js";

function fmtDate(d) { return d.toISOString().slice(0, 10); }

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const userId = (url.searchParams.get("user_id") || "").trim();
  const property = (url.searchParams.get("property") || "").trim();
  if (!userId) return json({ error: "Missing user_id." }, 400);
  if (!property) return json({ error: "Missing property." }, 400);
  if (!/^properties\/\d+$/.test(property)) return json({ error: "Invalid property." }, 400);
  if (!getApiKey(env)) return noKeyResponse();

  const end = new Date();
  const start = new Date(); start.setDate(start.getDate() - 27);
  const startDate = fmtDate(start);
  const endDate = fmtDate(end);

  try {
    const accounts = await listConnectedAccounts(env, userId, "google_analytics");
    const acc = activeAccount(accounts);
    if (!acc) return json({ error: "Google Analytics is not connected. Connect it first." }, 400);

    const endpoint = "https://analyticsdata.googleapis.com/v1beta/" + property + ":runReport";

    const totalsRes = await proxyExecute(env, {
      connectedAccountId: acc.id,
      userId: userId,
      endpoint,
      method: "POST",
      body: {
        dateRanges: [{ startDate, endDate }],
        metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" }],
      },
    });
    const totalsData = totalsRes && (totalsRes.data || totalsRes);
    let activeUsers = 0, sessions = 0, views = 0;
    if (totalsData && Array.isArray(totalsData.rows) && totalsData.rows.length) {
      const vals = totalsData.rows[0].metricValues || [];
      activeUsers = Number((vals[0] && vals[0].value) || 0);
      sessions = Number((vals[1] && vals[1].value) || 0);
      views = Number((vals[2] && vals[2].value) || 0);
    }

    const pagesRes = await proxyExecute(env, {
      connectedAccountId: acc.id,
      userId: userId,
      endpoint,
      method: "POST",
      body: {
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: "pagePath" }],
        metrics: [{ name: "screenPageViews" }],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: 10,
      },
    });
    const pagesData = pagesRes && (pagesRes.data || pagesRes);
    const topPages = (pagesData && Array.isArray(pagesData.rows) ? pagesData.rows : []).map((r) => ({
      page: (r.dimensionValues && r.dimensionValues[0] && r.dimensionValues[0].value) || "",
      views: Number((r.metricValues && r.metricValues[0] && r.metricValues[0].value) || 0),
    }));

    const refRes = await proxyExecute(env, {
      connectedAccountId: acc.id,
      userId: userId,
      endpoint,
      method: "POST",
      body: {
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: "sessionSource" }, { name: "sessionMedium" }],
        metrics: [{ name: "sessions" }],
        dimensionFilter: {
          orGroup: {
            expressions: [
              { filter: { fieldName: "sessionMedium", stringFilter: { value: "referral" } } },
              { filter: { fieldName: "sessionMedium", stringFilter: { value: "organic" } } },
            ],
          },
        },
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: 10,
      },
    });
    const refData = refRes && (refRes.data || refRes);
    const topReferrers = (refData && Array.isArray(refData.rows) ? refData.rows : []).map((r) => ({
      source: (r.dimensionValues && r.dimensionValues[0] && r.dimensionValues[0].value) || "",
      medium: (r.dimensionValues && r.dimensionValues[1] && r.dimensionValues[1].value) || "",
      sessions: Number((r.metricValues && r.metricValues[0] && r.metricValues[0].value) || 0),
    }));

    return json({
      property,
      range: { start: startDate, end: endDate },
      activeUsers,
      sessions,
      views,
      topPages,
      topReferrers,
    }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}