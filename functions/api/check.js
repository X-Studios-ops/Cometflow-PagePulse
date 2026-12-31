// Cloudflare Pages Function: GET /api/check?url=
import { getHeader } from "./_check-lib.js";
export async function onRequest(context) {
  return new Response("ok");
}
