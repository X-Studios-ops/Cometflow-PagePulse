// Cloudflare Pages Function: GET /api/trello-info
// Headers: X-Trello-Key and X-Trello-Token (the user's own Trello API key and token).
// Makes one real Trello API call to fetch the member profile. Credentials are never stored or logged.

import { json, preflight, cleanKey, upstreamFetch, networkMessage } from "./_byok.js";
import { isPublicHost } from "./_check-lib.js";

function trelloError(status, data) {
  const msg = (data && (data.message || data.error)) || "";
  if (status === 401 || status === 403 || /invalid|unauthori|forbidden|key|token/i.test(msg)) {
    return "The Trello API key or token was rejected (status " + status + "). Check that both are copied correctly from your Trello account.";
  }
  if (status === 429) return "Trello rate limit reached (status 429). Try again later.";
  if (status >= 500) return "Trello is having a problem right now (status " + status + "). Try again later.";
  if (msg) return "Trello returned an error (status " + status + "): " + msg;
  return "Trello returned an error (status " + status + ").";
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const key = cleanKey(request.headers.get("X-Trello-Key"));
  const token = cleanKey(request.headers.get("X-Trello-Token"));
  if (!key) return json({ error: "Enter your Trello API key first." }, 400);
  if (!token) return json({ error: "Enter your Trello token first." }, 400);

  const host = "api.trello.com";
  if (!(await isPublicHost(host))) return json({ error: "Could not reach Trello." }, 502);

  try {
    const endpoint = "https://api.trello.com/1/members/me?key=" + encodeURIComponent(key) +
      "&token=" + encodeURIComponent(token) + "&fields=fullName,username";
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "Accept": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data || typeof data !== "object") {
      return json({ error: trelloError(res.status, data) }, res.ok ? 502 : res.status);
    }
    return json({
      id: data.id || "",
      fullName: data.fullName || data.fullname || data.name || "",
      username: data.username || "",
    }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Trello") }, 502);
  }
}
