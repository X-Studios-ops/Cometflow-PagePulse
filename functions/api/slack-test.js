// Cloudflare Pages Function: POST /api/slack-test
// Body: { "webhookUrl": "https://hooks.slack.com/services/..." }
// Sends one short test message to the user's own Slack Incoming Webhook.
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
  if (!raw) return json({ error: "Enter your Slack webhook URL first." }, 400);

  const u = validateUrl(raw);
  if (!u) return json({ error: "Enter a valid https Slack webhook URL." }, 400);
  if (u.protocol !== "https:") return json({ error: "The webhook URL must use https." }, 400);
  if (u.hostname !== "hooks.slack.com") return json({ error: "That is not a Slack webhook URL. It must start with https://hooks.slack.com/." }, 400);
  if (!u.pathname.startsWith("/services/")) return json({ error: "That does not look like a Slack Incoming Webhook URL." }, 400);
  if (!(await isPublicHost(u.hostname))) return json({ error: "Invalid or blocked webhook URL." }, 400);

  try {
    const res = await upstreamFetch(u.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Cometflow SiteSage test alert: your Slack webhook is connected." }),
    });
    if (!res.ok) {
      const msg = (res.data && (res.data.error || res.data.message)) || "";
      return json({ error: msg ? "Slack returned an error: " + msg : "Slack rejected the webhook (" + res.status + ")." }, res.status >= 500 ? 502 : 400);
    }
    return json({ ok: true, status: res.status, message: "Test alert sent to Slack." }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Slack") }, 502);
  }
}
