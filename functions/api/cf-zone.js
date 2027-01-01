// Cloudflare Pages Function: GET /api/cf-zone?zone_id=<zoneId>
// Header: X-CF-Token: <the user's own Cloudflare API token with Zone:Read>
// Basic zone info for one zone.

import { json, preflight, cleanKey, upstreamFetch, networkMessage, cfErrorMessage } from "./_byok.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const url = new URL(request.url);
  const zoneId = (url.searchParams.get("zone_id") || "").trim();
  if (!zoneId) return json({ error: "Missing zone_id." }, 400);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(zoneId)) return json({ error: "Invalid zone_id." }, 400);

  const token = cleanKey(request.headers.get("X-CF-Token"));
  if (!token) return json({ error: "Enter your Cloudflare API token first." }, 400);

  try {
    const endpoint = "https://api.cloudflare.com/client/v4/zones/" + encodeURIComponent(zoneId);
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data || data.success !== true || !data.result) {
      return json({ error: cfErrorMessage(res.status, data) }, res.ok ? 502 : res.status);
    }
    const z = data.result;
    const zone = {
      id: z.id || zoneId,
      name: z.name || "",
      status: z.status || "",
      paused: !!z.paused,
      plan: (z.plan && z.plan.name) || null,
      nameServers: Array.isArray(z.name_servers) ? z.name_servers : [],
      createdOn: z.created_on || null,
      accountName: (z.account && z.account.name) || null,
    };
    return json({ zone }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Cloudflare") }, 502);
  }
}
