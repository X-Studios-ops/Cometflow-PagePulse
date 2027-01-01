// Cloudflare Pages Function: GET /api/wp-info?site=<siteUrl>
// Optional headers: X-WP-User, X-WP-App-Password (the user's own WordPress credentials)
// Reads what the WordPress REST API returns: site name, post count, and REST API health.
// Without a password, only public REST API data is used.

import { json, preflight, cleanKey, upstreamFetch, networkMessage } from "./_byok.js";
import { validateUrl, isPublicHost } from "./_check-lib.js";

function notReachable() {
  return "Could not reach WordPress at this site. Check the site URL and try again.";
}

async function fetchPostCount(origin, authHeader) {
  const headers = authHeader ? { "Authorization": authHeader } : {};
  const res = await upstreamFetch(origin + "/wp-json/wp/v2/posts?per_page=1&_fields=id", { method: "GET", headers });
  if (res.status === 401 || res.status === 403) return { count: null, restricted: true };
  if (!res.ok) return { count: null, restricted: false };
  const total = res.headers ? res.headers.get("X-WP-Total") : null;
  const n = total != null ? parseInt(total, 10) : NaN;
  return { count: Number.isFinite(n) ? n : null, restricted: false };
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const url = new URL(request.url);
  const siteRaw = (url.searchParams.get("site") || "").trim();
  if (!siteRaw) return json({ error: "Enter your WordPress site URL first." }, 400);
  if (siteRaw.length > 300) return json({ error: "Enter a valid site URL." }, 400);

  const u = validateUrl(siteRaw);
  if (!u) return json({ error: "Enter a valid site URL." }, 400);
  if (!(await isPublicHost(u.hostname))) return json({ error: "Invalid or blocked site URL." }, 400);
  const origin = u.origin;

  const user = cleanKey(request.headers.get("X-WP-User"));
  const pass = cleanKey(request.headers.get("X-WP-App-Password"));
  if (pass && !user) return json({ error: "Enter your WordPress username too. Application passwords need a username." }, 400);

  let authHeader = null;
  if (pass && user) {
    const raw = user + ":" + pass;
    authHeader = "Basic " + btoa(unescape(encodeURIComponent(raw)));
  }

  try {
    const root = await upstreamFetch(origin + "/wp-json", { method: "GET" });
    if (!root.ok || !root.data || typeof root.data !== "object") {
      if (root.status === 404) return json({ error: "WordPress was not found at this site. Check the site URL." }, 502);
      return json({ error: "The WordPress REST API did not answer at this site. Check the site URL or that the REST API is enabled." }, 502);
    }
    const info = root.data;
    const siteName = typeof info.name === "string" && info.name ? info.name : null;
    if (!siteName && !Array.isArray(info.namespaces)) {
      return json({ error: "The WordPress REST API did not answer at this site. Check the site URL." }, 502);
    }

    let userName = null;
    if (authHeader) {
      const me = await upstreamFetch(origin + "/wp-json/wp/v2/users/me?context=edit", {
        method: "GET",
        headers: { "Authorization": authHeader },
      });
      if (me.status === 401 || me.status === 403) {
        return json({ error: "WordPress rejected the application password. Check the WordPress username and the application password." }, 401);
      }
      if (!me.ok || !me.data) {
        return json({ error: "WordPress did not answer the sign-in check. Try again." }, 502);
      }
      userName = me.data.name || me.data.slug || user;
    }

    const posts = await fetchPostCount(origin, authHeader);

    return json({
      site: origin,
      restOk: true,
      name: siteName || origin,
      authenticated: !!authHeader,
      userName,
      postCount: posts.count,
      postCountRestricted: posts.restricted,
    }, 200);
  } catch (e) {
    if (e && (e.kind === "timeout" || e.kind === "network")) return json({ error: "WordPress did not answer. Check the site URL and try again." }, 502);
    return json({ error: networkMessage(e && e.kind, "WordPress") || notReachable() }, 502);
  }
}
