// Cloudflare Pages Function: GET /api/sc-sites?user_id=<id>

import { getApiKey, noKeyResponse, json, listConnectedAccounts, activeAccount, proxyExecute, classifyError } from "./_composio.js";

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const userId = (url.searchParams.get("user_id") || "").trim();
  if (!userId) return json({ error: "Missing user_id." }, 400);
  if (!getApiKey(env)) return noKeyResponse();

  try {
    const accounts = await listConnectedAccounts(env, userId, "google_search_console");
    const acc = activeAccount(accounts);
    if (!acc) return json({ error: "Google Search Console is not connected. Connect it first." }, 400);
    const res = await proxyExecute(env, {
      connectedAccountId: acc.id,
      userId: userId,
      endpoint: "https://www.googleapis.com/webmasters/v3/sites",
      method: "GET",
    });
    const data = res && (res.data || res);
    const entries = (data && (data.siteEntry || data.siteEntries)) || [];
    const sites = entries.map((s) => ({ siteUrl: s.siteUrl, permissionLevel: s.permissionLevel }));
    return json({ sites }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}