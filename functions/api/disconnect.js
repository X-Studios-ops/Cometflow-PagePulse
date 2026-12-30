// Cloudflare Pages Function: GET /api/disconnect?connected_account_id=<id>

import { getApiKey, noKeyResponse, json, getConnectedAccount, revokeConnectedAccount, classifyError } from "./_composio.js";

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const id = (url.searchParams.get("connected_account_id") || "").trim();
  if (!id) return json({ error: "Missing connected_account_id." }, 400);
  if (!getApiKey(env)) return noKeyResponse();
  try {
    let userId = (url.searchParams.get("user_id") || "").trim();
    if (!userId) {
      try {
        const detail = await getConnectedAccount(env, id);
        const d = detail && (detail.data || detail);
        userId = (d && d.user_id) || (detail && detail.user_id) || "";
      } catch (e) {}
    }
    if (!userId) return json({ error: "Missing user_id for connected account." }, 400);
    await revokeConnectedAccount(env, id, userId);
    return json({ ok: true }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}
