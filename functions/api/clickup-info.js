// Cloudflare Pages Function: GET /api/clickup-info
// Header: X-Clickup-Token: <the user's own ClickUp personal API token>
// Makes one real ClickUp API call to fetch the user profile. The token is never stored or logged.

import { json, preflight, cleanKey, upstreamFetch, networkMessage } from "./_byok.js";
import { isPublicHost } from "./_check-lib.js";

function clickupError(status, data) {
  const msg = (data && (data.err || data.message || data.error)) || "";
  if (status === 401 || status === 403 || /token|unauthori|forbidden|invalid/i.test(msg)) {
    return "The ClickUp personal API token was rejected (status " + status + "). Check that the token is correct in ClickUp under Settings, then Apps.";
  }
  if (status === 429) return "ClickUp rate limit reached (status 429). Try again later.";
  if (status >= 500) return "ClickUp is having a problem right now (status " + status + "). Try again later.";
  if (msg) return "ClickUp returned an error (status " + status + "): " + msg;
  return "ClickUp returned an error (status " + status + ").";
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const token = cleanKey(request.headers.get("X-Clickup-Token"));
  if (!token) return json({ error: "Enter your ClickUp personal API token first." }, 400);

  const host = "api.clickup.com";
  if (!(await isPublicHost(host))) return json({ error: "Could not reach ClickUp." }, 502);

  try {
    const endpoint = "https://api.clickup.com/api/v2/user";
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "Authorization": token, "Accept": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data || !data.user) {
      return json({ error: clickupError(res.status, data) }, res.ok ? 502 : res.status);
    }
    const user = data.user || {};
    return json({
      id: user.id != null ? user.id : "",
      name: user.username || "",
      email: user.email || "",
    }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "ClickUp") }, 502);
  }
}
