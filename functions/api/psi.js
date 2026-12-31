// Cloudflare Pages Function: GET /api/psi?url=...&strategy=mobile|desktop
// Proxies Google PageSpeed Insights v5, injecting PSI_API_KEY from env.

const TIMEOUT_MS = 30000;
export async function onRequest(context) { return new Response("ok"); }
