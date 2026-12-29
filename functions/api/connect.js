// Cloudflare Pages Function: GET /api/connect?toolkit=<name>&user_id=<id>
// Asks Composio for a Connect Link for this browser's user id.

import { getApiKey, noKeyResponse, json, createSession, linkToolkit, classifyError } from "./_composio.js";

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const toolkit = (url.searchParams.get("toolkit") || "").trim().toLowerCase();
  const userId = (url.searchParams.get("user_id") || "").trim();
  if (!toolkit) return json({ error: "Missing toolkit." }, 400);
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
  const slug = aliasMap[toolkit] || toolkit.toUpperCase();

  if (!getApiKey(env)) return noKeyResponse();

  try {
    const session = await createSession(env, userId, [slug]);
    const sessionId = session && session.session_id;
    if (!sessionId) throw new Error("No session id returned.");
    const link = await linkToolkit(env, sessionId, slug);
    const redirectUrl = link && (link.redirect_url || link.redirectUrl);
    const connectedAccountId = link && (link.connected_account_id || link.connectedAccountId);
    if (!redirectUrl) throw new Error("No redirect URL returned.");
    return json({ redirect_url: redirectUrl, connected_account_id: connectedAccountId, session_id: sessionId, toolkit: slug }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}
