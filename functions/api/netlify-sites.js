// Cloudflare Pages Function: GET /api/netlify-sites
// Header: X-Netlify-Token: <the user's own Netlify personal access token>
// Lists the sites in the user's Netlify account with state, build settings and last publish time.

import { json, preflight, cleanKey, upstreamFetch, networkMessage, netlifyErrorMessage } from "./_byok.js";

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const token = cleanKey(request.headers.get("X-Netlify-Token"));
  if (!token) return json({ error: "Enter your Netlify personal access token first." }, 400);

  try {
    const endpoint = "https://api.netlify.com/api/v1/sites?per_page=100";
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !Array.isArray(data)) {
      return json({ error: netlifyErrorMessage(res.status, data) }, res.ok ? 502 : res.status);
    }
    const sites = data.map((s) => {
      const bs = s.build_settings || {};
      const pd = s.published_deploy || {};
      return {
        id: s.id || "",
        name: s.name || "",
        state: s.state || "",
        customDomain: s.custom_domain || null,
        url: s.ssl_url || s.url || "",
        build: {
          repoUrl: bs.repo_url || null,
          branch: bs.repo_branch || null,
          publishDir: bs.publish_dir || null,
          command: bs.build_command || null,
        },
        publishedAt: pd.published_at || null,
      };
    }).filter((s) => s.id && s.name);
    return json({ sites }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Netlify") }, 502);
  }
}
