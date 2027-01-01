// Cloudflare Pages Function: GET /api/cf-zones
// Header: X-CF-Token: <the user's own Cloudflare API token with Zone:Read>
// Lists the zones (sites) in the user's Cloudflare account.

import { json, preflight, cleanKey, upstreamFetch, networkMessage, cfErrorMessage } from "./_byok.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const token = cleanKey(request.headers.get("X-CF-Token"));
  if (!token) return json({ error: "Enter your Cloudflare API token first." }, 400);

  try {
    const endpoint = "https://api.cloudflare.com/client/v4/zones?per_page=50&order=name&direction=asc";
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data || data.success !== true) {
      return json({ error: cfErrorMessage(res.status, data) }, res.ok ? 502 : res.status);
    }
    const rows = Array.isArray(data.result) ? data.result : [];
    const zones = rows.map((z) => ({
      id: z.id || "",
      name: z.name || "",
      status: z.status || "",
      plan: (z.plan && z.plan.name) || null,
    })).filter((z) => z.id && z.name);
    return json({ zones }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Cloudflare") }, 502);
  }
}
