// Cloudflare Pages Function: GET /api/vercel-project?id=<projectId>
// Header: X-Vercel-Token: <the user's own Vercel API token>
// One Vercel project: framework, latest deploy state, and domain.

import { json, preflight, cleanKey, upstreamFetch, networkMessage, vercelErrorMessage } from "./_byok.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const url = new URL(request.url);
  const id = (url.searchParams.get("id") || "").trim();
  if (!id) return json({ error: "Missing project id." }, 400);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return json({ error: "Invalid project id." }, 400);

  const token = cleanKey(request.headers.get("X-Vercel-Token"));
  if (!token) return json({ error: "Enter your Vercel API token first." }, 400);

  const headers = { "Authorization": "Bearer " + token, "Content-Type": "application/json" };
  try {
    const pRes = await upstreamFetch("https://api.vercel.com/v5/projects/" + encodeURIComponent(id), { method: "GET", headers });
    if (!pRes.ok || !pRes.data) {
      return json({ error: vercelErrorMessage(pRes.status, pRes.data) }, pRes.ok ? 502 : pRes.status);
    }
    const p = pRes.data;

    let latestState = null;
    let latestUrl = null;
    let latestAlias = null;
    const dRes = await upstreamFetch("https://api.vercel.com/v6/deployments?projectId=" + encodeURIComponent(id) + "&limit=1", { method: "GET", headers });
    if (dRes.ok && dRes.data && Array.isArray(dRes.data.deployments) && dRes.data.deployments.length) {
      const d = dRes.data.deployments[0];
      latestState = d.readyState || d.state || null;
      latestUrl = d.url || null;
      latestAlias = Array.isArray(d.alias) && d.alias.length ? d.alias[0] : null;
    }

    const prodAlias = p.targets && p.targets.production && Array.isArray(p.targets.production.alias) && p.targets.production.alias.length
      ? p.targets.production.alias[0]
      : null;

    return json({
      project: {
        id: p.id || id,
        name: p.name || "",
        framework: p.framework || null,
        latestDeployState: latestState,
        latestDeployUrl: latestUrl,
        latestDeployAlias: latestAlias,
        domain: latestAlias || prodAlias || latestUrl || null,
      },
    }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Vercel") }, 502);
  }
}
