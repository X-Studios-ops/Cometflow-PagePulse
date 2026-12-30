// Cloudflare Pages Function: GET /api/ga-properties?user_id=<id>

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
    const accounts = await listConnectedAccounts(env, userId, "google_analytics");
    const acc = activeAccount(accounts);
    if (!acc) return json({ error: "Google Analytics is not connected. Connect it first." }, 400);

    const accRes = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "https://analyticsadmin.googleapis.com/v1beta/accounts", method: "GET" });
    const accData = accRes && (accRes.data || accRes);
    const acctList = (accData && (accData.accounts || [])) || [];

    const properties = [];
    const toCheck = acctList.slice(0, 5);
    for (const a of toCheck) {
      const name = a.name;
      if (!name) continue;
      try {
        const pRes = await proxyExecute(env, { connectedAccountId: acc.id, userId: userId, endpoint: "https://analyticsadmin.googleapis.com/v1beta/properties?filter=" + encodeURIComponent("parent:" + name), method: "GET" });
        const pData = pRes && (pRes.data || pRes);
        const plist = (pData && (pData.properties || [])) || [];
        for (const p of plist) {
          properties.push({ name: p.name, displayName: p.displayName || p.name, account: name });
        }
      } catch (e) {}
    }
    return json({ properties }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}