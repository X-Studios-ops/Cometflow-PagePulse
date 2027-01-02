// Cloudflare Pages Function: /api/telegram-info
// GET  with header X-Telegram-Token -> calls Telegram getMe and returns the bot name and username.
// POST with headers X-Telegram-Token and X-Telegram-Chat, body { "text": "..." } -> sends one test message.
// The bot token is used for one upstream call only. It is never stored or logged on our side.

import { json, cleanKey, upstreamFetch, networkMessage } from "./_byok.js";
import { isPublicHost } from "./_check-lib.js";

function preflight() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Telegram-Token, X-Telegram-Chat",
    },
  });
}

function telegramError(status, data) {
  const desc = (data && data.description) || "";
  const low = desc.toLowerCase();
  if (status === 401 || status === 403 || status === 404 || /unauthorized|not found|invalid token|token.*invalid/i.test(low)) {
    return "The Telegram bot token was rejected (status " + status + "). Check that the token is correct and copied from BotFather.";
  }
  if (status === 400 && /chat not found|chat_id|bot was blocked/i.test(low)) {
    return "Telegram could not send to that chat (status " + status + "): " + desc + ". Check the chat ID and start the bot first.";
  }
  if (status === 429) return "Telegram rate limit reached (status 429). Try again later.";
  if (status >= 500) return "Telegram is having a problem right now (status " + status + "). Try again later.";
  if (desc) return "Telegram returned an error (status " + status + "): " + desc;
  return "Telegram returned an error (status " + status + ").";
}

export async function onRequest(context) {
  const { request } = context;
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = cleanKey(request.headers.get("X-Telegram-Token"));
  if (!token) return json({ error: "Enter your Telegram bot token first." }, 400);

  const host = "api.telegram.org";
  if (!(await isPublicHost(host))) return json({ error: "Could not reach Telegram." }, 502);

  const base = "https://api.telegram.org/bot" + encodeURIComponent(token);

  if (request.method === "POST") {
    const chat = cleanKey(request.headers.get("X-Telegram-Chat"));
    if (!chat) return json({ error: "Enter your Telegram chat ID first." }, 400);
    let body = null;
    try { body = await request.json(); } catch (e) { body = null; }
    const text = (body && typeof body.text === "string" && body.text.trim())
      ? body.text.trim().slice(0, 200)
      : "Cometflow SiteSage test message: your Telegram bot is connected.";
    try {
      const res = await upstreamFetch(base + "/sendMessage", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: text }),
      });
      const data = res.data;
      if (!res.ok || !data || data.ok !== true) {
        return json({ error: telegramError(res.status, data) }, res.ok ? 502 : res.status);
      }
      return json({ ok: true, message: "Test message sent to Telegram." }, 200);
    } catch (e) {
      return json({ error: networkMessage(e && e.kind, "Telegram") }, 502);
    }
  }

  try {
    const res = await upstreamFetch(base + "/getMe", {
      method: "GET",
      headers: { "Accept": "application/json" },
    });
    const data = res.data;
    if (!res.ok || !data || data.ok !== true) {
      return json({ error: telegramError(res.status, data) }, res.ok ? 502 : res.status);
    }
    const bot = data.result || {};
    const name = [bot.first_name, bot.last_name].filter(Boolean).join(" ").trim();
    return json({
      id: bot.id != null ? bot.id : null,
      name: name || bot.username || "",
      username: bot.username || "",
    }, 200);
  } catch (e) {
    return json({ error: networkMessage(e && e.kind, "Telegram") }, 502);
  }
}
