// Shared helpers for Composio integration (Pages Functions).
// All calls use COMPOSIO_API_KEY from env. Never expose the key to the browser.

const BASE = "https://backend.composio.dev/api/v3.1";

// Clean up keys pasted into Cloudflare with the variable name still in front,
// e.g. "COMPOSIO_API_KEY=ak_..." or " COMPOSIO_API_KEY = ak_...".
function cleanKey(raw) {
  let key = String(raw == null ? "" : raw).trim();
  if (!key) return null;
  if (key.startsWith("\"") || key.startsWith("'")) key = key.slice(1);
  if (key.endsWith("\"") || key.endsWith("'")) key = key.slice(0, -1);
  key = key.trim();
  const prefix = /^COMPOSIO_API_KEY\s*=\s*/i;
  if (prefix.test(key)) key = key.replace(prefix, "").trim();
  if (!key) return null;
  return key;
}

export function getApiKey(env) {
  return cleanKey(env && env.COMPOSIO_API_KEY);
}

export function noKeyResponse() {
  return json({ error: "COMPOSIO_API_KEY is not configured on the server. Add it in Cloudflare Pages env settings." }, 500);
}

export function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function composioFetch(env, path, opts = {}) {
  const key = getApiKey(env);
  if (!key) throw new Error("NO_KEY");
  const url = path.startsWith("http") ? path : (BASE + path);
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(url, {
      method: opts.method || "GET",
      headers: Object.assign({ "x-api-key": key, "Content-Type": "application/json" }, opts.headers || {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) {
      const msg = (data && data.error && (data.error.message || data.error)) || (typeof data === "string" ? data : null) || ("Composio error " + res.status);
      const err = new Error(msg);
      err.status = res.status;
      err.data = data;
      if (res.status === 401 || res.status === 403) err.kind = "auth";
      else if (res.status === 429) err.kind = "ratelimit";
      else if (res.status === 404) err.kind = "notfound";
      else err.kind = "upstream";
      throw err;
    }
    return data;
  } catch (e) {
    if (e && e.name === "AbortError") {
      const err = new Error("Composio request timed out.");
      err.kind = "timeout";
      throw err;
    }
    if (!e.kind) e.kind = "network";
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export function classifyError(e) {
  if (!e) return "Unknown error.";
  if (e.message === "NO_KEY") return "COMPOSIO_API_KEY is not configured on the server.";
  const msg = e.message || "Unknown error.";
  const lower = msg.toLowerCase();
  if (e.kind === "auth") return "The server key looks wrong. The value must be only your ak_... key, without the variable name in front. Check COMPOSIO_API_KEY in Cloudflare.";
  if (e.kind === "ratelimit") return "Rate limit reached. Try again later.";
  if (e.kind === "timeout") return "Request timed out. Try again.";
  if (e.kind === "network") return "Could not reach Composio. Check your connection.";
  if (lower.includes("not enabled") || lower.includes("toolkit")) return msg;
  if (lower.includes("expired") || lower.includes("revoked") || lower.includes("inactive")) return "Connection expired or revoked. Please reconnect.";
  return msg;
}

export async function createSession(env, userId, toolkits) {
  const body = { user_id: userId };
  if (toolkits && toolkits.length) body.toolkits = { enable: toolkits };
  return await composioFetch(env, "/tool_router/session", { method: "POST", body });
}

export async function linkToolkit(env, sessionId, toolkit, callbackUrl) {
  const body = { toolkit };
  if (callbackUrl) body.callback_url = callbackUrl;
  return await composioFetch(env, "/tool_router/session/" + encodeURIComponent(sessionId) + "/link", { method: "POST", body });
}

export async function listConnectedAccounts(env, userId, toolkitSlug) {
  const params = new URLSearchParams();
  if (userId) params.append("user_ids", userId);
  if (toolkitSlug) params.append("toolkit_slugs", toolkitSlug);
  params.append("limit", "20");
  const data = await composioFetch(env, "/connected_accounts?" + params.toString(), { method: "GET" });
  const items = (data && (data.items || data.connected_accounts || data)) || [];
  return Array.isArray(items) ? items : [];
}

export async function getConnectedAccount(env, id, userId) {
  let path = "/connected_accounts/" + encodeURIComponent(id);
  if (userId) path += "?user_id=" + encodeURIComponent(userId);
  return await composioFetch(env, path, { method: "GET" });
}

export async function revokeConnectedAccount(env, id, userId) {
  let path = "/connected_accounts/" + encodeURIComponent(id);
  if (userId) path += "?user_id=" + encodeURIComponent(userId);
  return await composioFetch(env, path, { method: "DELETE" });
}

export async function proxyExecute(env, opts) {
  const body = {
    endpoint: opts.endpoint,
    method: opts.method || "GET",
  };
  if (opts.connectedAccountId) {
    if (!opts.userId) {
      const err = new Error("user_id is required with connected_account_id. Add the user_id to this request.");
      err.kind = "missing_user";
      throw err;
    }
    body.connected_account_id = opts.connectedAccountId;
    body.user_id = opts.userId;
  } else if (opts.userId) {
    body.user_id = opts.userId;
  }
  if (opts.body) body.body = opts.body;
  if (opts.parameters) body.parameters = opts.parameters;
  if (opts.sessionId) {
    const path = "/tool_router/session/" + encodeURIComponent(opts.sessionId) + "/proxy_execute";
    const b = { toolkit_slug: opts.toolkitSlug, endpoint: opts.endpoint, method: opts.method || "GET" };
    if (opts.userId) b.user_id = opts.userId;
    if (opts.body) b.body = opts.body;
    if (opts.parameters) b.parameters = opts.parameters;
    return await composioFetch(env, path, { method: "POST", body: b });
  }
  return await composioFetch(env, "/tools/execute/proxy", { method: "POST", body });
}

export function activeAccount(accounts) {
  if (!Array.isArray(accounts) || !accounts.length) return null;
  const active = accounts.find((a) => String(a.status || "").toUpperCase() === "ACTIVE");
  return active || accounts[0];
}
