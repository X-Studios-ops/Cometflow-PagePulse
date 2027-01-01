// Cloudflare Pages Function: POST /api/discord-test
// Body: { "webhookUrl": "https://discord.com/api/webhooks/..." }
// Sends one short test message to the user's own Discord Webhook.
// The webhook URL is never stored or logged on our side.

import { json, upstreamFetch, networkMessage } from "./_byok.js";
import { validateUrl, isPublicHost } from "./_check-lib.js";

function preflight() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body = null;
  try { body = await request.json(); } catch (e) { body = null; }
  const raw = body && body.webhookUrl ? String(body.webhookUrl).trim() : "";
  if (!raw) return json({ error: "Enter your Discord webhook URL first." }, 400);

  const u = validateUrl(raw);
  if (!u) return json({ error: "Enter a valid https Discord webhook URL." }, 400);
  if (u.protocol !== "https:") return json({ error: "The webhook URL must use https." }, 400);
  const hostOk = u.hostname === "discord.com" || u.hostname === "discordapp.com";
  if (!hostOk) return json({ error: "That is not a Discord webhook URL. It must start with https://discord.com/api/webhooks/." }, 400);
  if (!u.pathname.startsWith("/api/webhooks/")) return json({ error: "That does not look like a Discord Webhook URL." }, 400);
  if (!(await isPublicHost(u.hostname))) return json({ error: "Invalid or blocked webhook URL." }, 400);

  try {
    const res = await upstreamFetch(u.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Cometflow SiteSage test alert: your Discord webhook is connected." }),
    });
    if (!res.ok) {
      const msg = (res.data && (res.data.message || res.data.error)) || "";
      return json({ error: msg ? "Discord returned an error: " + msg : "Discord rejected the webhook (" + res.status + ")." }, res.status >= 500 ? 502 : 400);
    }
    return json({ ok: true, status: res.status, message: "Test alert sent to Discord." }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Discord") }, 502);
  }
}
