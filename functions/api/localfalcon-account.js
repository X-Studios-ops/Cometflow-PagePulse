// Cloudflare Pages Function: GET /api/localfalcon-account
// Header: X-Localfalcon-Api-Key: <the user's own Local Falcon API key>
// Makes one real Local Falcon API call to fetch account info. Key is never stored.

import { json, preflight, cleanKey, upstreamFetch, networkMessage } from "./_byok.js";
import { isPublicHost } from "./_check-lib.js";

function localfalconError(status, data) {
  const msg = (data && (data.message || data.error || (Array.isArray(data.errors) && data.errors[0] && data.errors[0].message))) || "";
  if (status === 401 || status === 403 || /api.?key|unauthori|forbidden|not valid|invalid|token/i.test(msg)) {
    return "The Local Falcon API key was rejected. Check that the key is correct and active in your Local Falcon account.";
  }
  if (status === 429) return "Local Falcon rate limit reached. Try again later.";
  if (status >= 500) return "Local Falcon is having a problem right now. Try again later.";
  if (msg) return "Local Falcon returned an error: " + msg;
  return "Local Falcon returned an error (" + status + ").";
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const key = cleanKey(request.headers.get("X-Localfalcon-Api-Key"));
  if (!key) return json({ error: "Enter your Local Falcon API key first." }, 400);

  const host = "api.localfalcon.com";
  if (!(await isPublicHost(host))) return json({ error: "Could not reach Local Falcon." }, 502);

  try {
    const endpoint = "https://api.localfalcon.com/v2/account";
    const body = new URLSearchParams();
    body.set("api_key", key);
    const res = await upstreamFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
      body: body.toString(),
    });
    const data = res.data;
    if (!res.ok || !data) {
      return json({ error: localfalconError(res.status, data) }, res.ok ? 502 : res.status);
    }
    const account = (data && (data.data || data.account || data)) || {};
    const credits = account.credits != null ? account.credits : (account.available_credits != null ? account.available_credits : null);
    const plan = account.plan || account.subscription || account.tier || null;
    const email = account.email || account.user_email || null;
    const name = account.name || account.user_name || account.username || null;
    return json({ credits, plan, email, name, raw: account }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Local Falcon") }, 502);
  }
}
