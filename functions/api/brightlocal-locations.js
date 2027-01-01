// Cloudflare Pages Function: GET /api/brightlocal-locations
// Header: X-Brightlocal-Api-Key: <the user's own BrightLocal API key>
// Makes one real BrightLocal API call to list locations. Key is never stored.

import { json, preflight, cleanKey, upstreamFetch, networkMessage } from "./_byok.js";
import { isPublicHost } from "./_check-lib.js";

function brightlocalError(status, data) {
  const msg = (data && (data.message || data.error || data.errors && data.errors[0] && data.errors[0].message)) || "";
  if (status === 401 || status === 403 || /api.?key|unauthori|forbidden|not valid|invalid|token/i.test(msg)) {
    return "The BrightLocal API key was rejected. Check that the key is correct and active in your BrightLocal account.";
  }
  if (status === 429) return "BrightLocal rate limit reached. Try again later.";
  if (status >= 500) return "BrightLocal is having a problem right now. Try again later.";
  if (msg) return "BrightLocal returned an error: " + msg;
  return "BrightLocal returned an error (" + status + ").";
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const key = cleanKey(request.headers.get("X-Brightlocal-Api-Key"));
  if (!key) return json({ error: "Enter your BrightLocal API key first." }, 400);

  const host = "api.brightlocal.com";
  if (!(await isPublicHost(host))) return json({ error: "Could not reach BrightLocal." }, 502);

  try {
    const endpoint = "https://api.brightlocal.com/manage/v1/locations?num_per_page=10&page=1";
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "x-api-key": key, "Accept": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data) {
      return json({ error: brightlocalError(res.status, data) }, res.ok ? 502 : res.status);
    }
    const items = Array.isArray(data.items) ? data.items : [];
    const locations = items.map((it) => {
      const loc = it && it.location ? it.location : it || {};
      return {
        id: loc.location_id || loc.id || null,
        name: loc.business_name || loc.name || "",
        reference: loc.location_reference || loc.reference || "",
        city: loc.city || "",
        country: loc.country || "",
      };
    }).filter((l) => l.name || l.id);
    const total = typeof data.total_count === "number" ? data.total_count : (data.total || locations.length);
    return json({ total, locations }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "BrightLocal") }, 502);
  }
}
