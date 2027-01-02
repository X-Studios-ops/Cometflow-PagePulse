// Cloudflare Pages Function: GET /api/asana-info
// Header: X-Asana-Token: <the user's own Asana personal access token>
// Makes one real Asana API call to fetch the user profile. The token is never stored or logged.

import { json, preflight, cleanKey, upstreamFetch, networkMessage } from "./_byok.js";
import { isPublicHost } from "./_check-lib.js";

function asanaError(status, data) {
  const first = data && Array.isArray(data.errors) && data.errors.length ? data.errors[0] : null;
  const msg = (first && first.message) || (data && data.message) || "";
  if (status === 401 || status === 403 || /unauthori|forbidden|token|not authorized/i.test(msg)) {
    return "The Asana personal access token was rejected (status " + status + "). Check that the token is correct and active in your Asana account.";
  }
  if (status === 429) return "Asana rate limit reached (status 429). Try again later.";
  if (status >= 500) return "Asana is having a problem right now (status " + status + "). Try again later.";
  if (msg) return "Asana returned an error (status " + status + "): " + msg;
  return "Asana returned an error (status " + status + ").";
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const token = cleanKey(request.headers.get("X-Asana-Token"));
  if (!token) return json({ error: "Enter your Asana personal access token first." }, 400);

  const host = "app.asana.com";
  if (!(await isPublicHost(host))) return json({ error: "Could not reach Asana." }, 502);

  try {
    const endpoint = "https://app.asana.com/api/1.0/users/me?opt_fields=name,email,workspaces.name";
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "Authorization": "Bearer " + token, "Accept": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data || !data.data) {
      return json({ error: asanaError(res.status, data) }, res.ok ? 502 : res.status);
    }
    const user = data.data || {};
    const workspaces = Array.isArray(user.workspaces)
      ? user.workspaces.map((w) => (w && w.name) || "").filter(Boolean)
      : [];
    return json({
      gid: user.gid || "",
      name: user.name || "",
      email: user.email || "",
      workspaces,
    }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Asana") }, 502);
  }
}
