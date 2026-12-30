// Cloudflare Pages Function: GET /api/gh-repos?user_id=<id>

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
    const accounts = await listConnectedAccounts(env, userId, "github");
    const acc = activeAccount(accounts);
    if (!acc) return json({ error: "GitHub is not connected via Composio. Connect it first." }, 400);

    const repos = [];
    let page = 1;
    while (page <= 5) {
      const res = await proxyExecute(env, {
        connectedAccountId: acc.id,
        userId: userId,
        endpoint: "/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=updated&page=" + page,
        method: "GET",
        parameters: [{ name: "Accept", value: "application/vnd.github+json", type: "header" }],
      });
      const data = res && (res.data || res);
      if (!Array.isArray(data) || data.length === 0) break;
      for (const r of data) repos.push({ full_name: r.full_name, private: !!r.private });
      if (data.length < 100) break;
      page += 1;
    }
    return json({ repos }, 200);
  } catch (e) {
    return json({ error: classifyError(e) }, e && e.status ? e.status : 500);
  }
}