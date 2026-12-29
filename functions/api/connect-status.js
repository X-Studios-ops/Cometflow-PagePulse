// Cloudflare Pages Function: GET /api/connect-status?toolkit=<name>&user_id=<id>

import { getApiKey, noKeyResponse, json, listConnectedAccounts, activeAccount, getConnectedAccount, classifyError } from "./_composio.js";

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const toolkitRaw = (url.searchParams.get("toolkit") || "").trim().toLowerCase();
  const userId = (url.searchParams.get("user_id") || "").trim();
  if (!toolkitRaw) return json({ error: "Missing toolkit." }, 400);
  if (!userId) return json({ error: "Missing user_id." }, 400);

  const aliasMap = {
    "google_search_console": "GOOGLE_SEARCH_CONSOLE",
    "search_console": "GOOGLE_SEARCH_CONSOLE",
    "gsc": "GOOGLE_SEARCH_CONSOLE",
    "google_analytics": "GOOGLE_ANALYTICS",
    "ga4": "GOOGLE_ANALYTICS",
    "googleanalytics": "GOOGLE_ANALYTICS",
    "github": "GITHUB",
    "gh": "GITHUB",
  };
  const slug = aliasMap[toolkitRaw] || toolkitRaw.toUpperCase();

  if (!getApiKey(env)) return noKeyResponse();

  try {
    const accounts = await listConnectedAccounts(env, userId, slug);
    const acc = activeAccount(accounts);
    if (!acc) {
      return json({ connected: false, toolkit: slug, account_name: null, connected_account_id: null, status: "NOT_CONNECTED" }, 200);
    }
    let name = null;
    const data = acc.data || acc.connection_data || acc.metadata || {};
    name = data.email || data.name || data.login || data.displayName || data.display_name || null;
    if (!name) {
      try {
        const detail = await getConnectedAccount(env, acc.id);
        const d = detail && (detail.data || detail);
        name = (d && (d.email || d.name || d.login || d.displayName || d.display_name)) || null;
      } catch (e) {}
    }
    const status = String(acc.status || "").toUpperCase();
    const connected = status === "ACTIVE" || status === "CONNECTED";
    return json({
      connected: connected,
      toolkit: slug,
      status: status || "UNKNOWN",
      account_name: name,
      connected_account_id: acc.id,
    }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}
