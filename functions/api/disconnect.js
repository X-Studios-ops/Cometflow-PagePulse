// Cloudflare Pages Function: GET /api/disconnect?connected_account_id=<id>

import { getApiKey, noKeyResponse, json, revokeConnectedAccount, classifyError } from "./_composio.js";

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
    await revokeConnectedAccount(env, id);
    return json({ ok: true }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}
