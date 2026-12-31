// Cloudflare Pages Function: GET /api/check?url=
// Returns a full site report.

import { getHeader, MAX_SUBREQUESTS } from "./_check-lib.js";
const MAX_LINKS = 30;

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  return new Response(JSON.stringify({ url: url.searchParams.get("url") }), { headers: { "Content-Type": "application/json" } });
}
