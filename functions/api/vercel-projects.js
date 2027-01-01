// Cloudflare Pages Function: GET /api/vercel-projects
// Header: X-Vercel-Token: <the user's own Vercel API token>
// Lists the projects in the user's Vercel account.

import { json, preflight, cleanKey, upstreamFetch, networkMessage, vercelErrorMessage } from "./_byok.js";

function aliases(project) {
  const out = [];
  try {
    const prod = project && project.targets && project.targets.production && project.targets.production.alias;
    if (Array.isArray(prod)) out.push(...prod);
  } catch (e) {}
  try {
    const dep = project && Array.isArray(project.latestDeployments) && project.latestDeployments[0];
    if (dep && Array.isArray(dep.alias)) out.push(...dep.alias);
  } catch (e) {}
  return out.filter((d, i) => typeof d === "string" && d && out.indexOf(d) === i);
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const token = cleanKey(request.headers.get("X-Vercel-Token"));
  if (!token) return json({ error: "Enter your Vercel API token first." }, 400);

  try {
    const endpoint = "https://api.vercel.com/v5/projects?limit=100";
    const res = await upstreamFetch(endpoint, {
      method: "GET",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data) {
      return json({ error: vercelErrorMessage(res.status, data) }, res.ok ? 502 : res.status);
    }
    const rows = Array.isArray(data.projects) ? data.projects : [];
    const projects = rows.map((p) => ({
      id: p.id || "",
      name: p.name || "",
      framework: p.framework || null,
      domains: aliases(p),
    })).filter((p) => p.id && p.name);
    return json({ projects }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Vercel") }, 502);
  }
}
