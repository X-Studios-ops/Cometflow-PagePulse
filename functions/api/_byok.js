// Shared helpers for user-key integrations: Bing, Cloudflare, Vercel, Netlify and WordPress.
// The user's own key arrives in a request header, is used for one upstream call,
// and is never stored or logged on our side. Never echo a key in a response.

export function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export function preflight() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Bing-Api-Key, X-CF-Token, X-Vercel-Token, X-Netlify-Token, X-WP-User, X-WP-App-Password, X-Brightlocal-Api-Key, X-Localfalcon-Api-Key, X-Telegram-Token, X-Telegram-Chat, X-Trello-Key, X-Trello-Token, X-Asana-Token, X-Clickup-Token",
    },
  });
}

// Trim spaces, quotes, and an accidental "Bearer " prefix from a pasted key.
export function cleanKey(raw) {
  let key = String(raw == null ? "" : raw).trim();
  if (!key) return null;
  if (/^bearer\s+/i.test(key)) key = key.replace(/^bearer\s+/i, "").trim();
  if (key.length >= 2 && ((key.startsWith("\"") && key.endsWith("\"")) || (key.startsWith("'") && key.endsWith("'")))) {
    key = key.slice(1, -1).trim();
  }
  return key || null;
}

export async function upstreamFetch(url, opts) {
  const o = opts || {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, {
      method: o.method || "GET",
      headers: o.headers || {},
      body: o.body,
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    return { ok: res.ok, status: res.status, data, headers: res.headers };
  } catch (e) {
    const err = new Error(e && e.name === "AbortError" ? "timeout" : "network");
    err.kind = err.message;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function networkMessage(kind, service) {
  if (kind === "timeout") return "The " + service + " request timed out. Try again.";
  return "Could not reach " + service + ". Check your connection and try again.";
}

export function bingErrorMessage(status, data) {
  const msg = (data && (data.Message || data.message)) || "";
  if (status === 401 || status === 403 || /api.?key|unauthori|forbidden|not valid|invalid/i.test(msg)) {
    return "The Bing Webmaster API key was rejected. Check that the key is correct and active in Bing Webmaster Tools.";
  }
  if (status === 429) return "Bing rate limit reached. Try again later.";
  if (status >= 500) return "Bing Webmaster Tools is having a problem right now. Try again later.";
  if (msg) return "Bing returned an error: " + msg;
  return "Bing returned an error (" + status + ").";
}

export function cfErrorMessage(status, data) {
  const first = data && Array.isArray(data.errors) && data.errors.length ? data.errors[0] : null;
  const code = first && first.code;
  const msg = (first && first.message) || "";
  if (status === 401 || status === 403 || code === 9109 || code === 10000 || code === 6003) {
    return "The Cloudflare API token was rejected. Check that the token is valid and has the Zone:Read permission.";
  }
  if (status === 429 || code === 971) return "Cloudflare rate limit reached. Try again later.";
  if (status >= 500) return "Cloudflare is having a problem right now. Try again later.";
  if (msg) return "Cloudflare returned an error: " + msg;
  return "Cloudflare returned an error (" + status + ").";
}

export function vercelErrorMessage(status, data) {
  const err = data && data.error ? data.error : null;
  const code = err && err.code;
  const msg = (err && err.message) || "";
  if (status === 401 || status === 403 || code === "forbidden" || code === "unauthorized" || /token|auth|forbidden|not authorized|permission/i.test(msg)) {
    return "The Vercel API token was rejected or has no access. Check that the token is valid and active in your Vercel account settings.";
  }
  if (status === 429 || code === "too_many_requests") return "Vercel rate limit reached. Try again later.";
  if (status >= 500) return "Vercel is having a problem right now. Try again later.";
  if (msg) return "Vercel returned an error: " + msg;
  return "Vercel returned an error (" + status + ").";
}

export function netlifyErrorMessage(status, data) {
  const msg = (data && (data.message || data.error)) || "";
  if (status === 401 || status === 403) return "The Netlify personal access token was rejected. Check that the token is correct and active in Netlify user settings.";
  if (status === 429) return "Netlify rate limit reached. Try again later.";
  if (status >= 500) return "Netlify is having a problem right now. Try again later.";
  if (msg) return "Netlify returned an error: " + msg;
  return "Netlify returned an error (" + status + ").";
}
