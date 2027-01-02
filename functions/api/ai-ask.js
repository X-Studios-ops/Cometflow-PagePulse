// Cloudflare Pages Function: POST /api/ai-ask
// Calls a provider's AI API on the server side so browser CORS does not block it.
// The API key is sent in each request and used once for that call.
// The key is never stored, never logged, never cached, and never written to KV or any file.
// The model name comes from the user. There are no default models here.

const PROVIDERS = {
  openai: {
    build: (key, prompt, model) => ({
      url: "https://api.openai.com/v1/chat/completions",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: { model, max_tokens: 2048, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content,
  },
  anthropic: {
    build: (key, prompt, model) => ({
      url: "https://api.anthropic.com/v1/messages",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: { model, max_tokens: 2048, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => data && data.content && data.content[0] && data.content[0].text,
  },
  gemini: {
    build: (key, prompt, model) => ({
      url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key),
      headers: { "Content-Type": "application/json" },
      body: { contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 2048 } },
    }),
    read: (data) => data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts.map((p) => p.text || "").join(""),
  },
  moonshot: {
    build: (key, prompt, model) => ({
      url: "https://api.moonshot.ai/v1/chat/completions",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: { model, max_tokens: 2048, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content,
  },
  meta: {
    build: (key, prompt, model) => ({
      url: "https://api.llama.com/v1/chat/completions",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: { model, max_tokens: 2048, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || (data && data.completion_message && data.completion_message.content && data.completion_message.content.text),
  },
  openrouter: {
    build: (key, prompt, model) => ({
      url: "https://openrouter.ai/api/v1/chat/completions",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: { model, max_tokens: 2048, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content,
  },
};

// The page uses "moonshot" for Kimi. Accept "kimi" too, and the same for other aliases.
const ALIASES = { kimi: "moonshot", llama: "meta", chatgpt: "openai", claude: "anthropic" };

// Parse one data URL into base64 image data. Returns null if it is not a supported image.
function parseImage(value) {
  const m = String(value || "").match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  let mime = m[1].toLowerCase();
  if (mime === "image/jpg") mime = "image/jpeg";
  return { mime, data: m[2].replace(/\s+/g, "") };
}

// Add image parts to the provider request body when the user attached images.
function applyImages(provider, body, prompt, images) {
  if (!images.length) return;
  if (provider === "gemini") {
    const parts = [{ text: prompt }];
    images.forEach((img) => parts.push({ inlineData: { mimeType: img.mime, data: img.data } }));
    body.contents = [{ parts }];
    return;
  }
  if (provider === "anthropic") {
    const content = [{ type: "text", text: prompt }];
    images.forEach((img) => content.push({ type: "image", source: { type: "base64", media_type: img.mime, data: img.data } }));
    body.messages = [{ role: "user", content }];
    return;
  }
  const blocks = [{ type: "text", text: prompt }];
  images.forEach((img) => blocks.push({ type: "image_url", image_url: { url: "data:" + img.mime + ";base64," + img.data } }));
  body.messages = [{ role: "user", content: blocks }];
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
  });
}

function isAllowedOrigin(value) {
  if (!value) return false;
  let u;
  try { u = new URL(value); } catch (e) { return false; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if (host === "cometflow-sitesage.pages.dev" || host.endsWith(".cometflow-sitesage.pages.dev")) return true;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") return true;
  return false;
}

function reasonForStatus(status, apiMessage) {
  const msg = apiMessage ? String(apiMessage).replace(/\s+/g, " ").trim().slice(0, 160) : "";
  if (status === 401 || status === 403) return "The key was rejected by the provider.";
  if (status === 429) return "Quota or rate limit reached.";
  if (status) return "The provider request failed (HTTP " + status + ").";
  return "The provider request failed.";
}

export async function onRequest(context) {
  const { request } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "POST") return json({ ok: false, reason: "Method not allowed." }, 405);

  const requestSource = request.headers.get("origin") || request.headers.get("referer") || "";
  if (!isAllowedOrigin(requestSource)) {
    return json({ ok: false, reason: "This request can only be sent from the SiteSage website." }, 403);
  }

  const cl = request.headers.get("content-length");
  if (cl && parseInt(cl, 10) > 2500000) return json({ ok: false, reason: "Request too large." }, 413);
  let rawBody;
  try { rawBody = await request.text(); } catch (e) { return json({ ok: false, reason: "Invalid request body." }, 400); }
  if (rawBody.length > 2500000) return json({ ok: false, reason: "Request too large." }, 413);
  let body;
  try { body = rawBody ? JSON.parse(rawBody) : null; } catch (e) { return json({ ok: false, reason: "Invalid JSON body." }, 400); }
  let provider = String((body && body.provider) || "").toLowerCase().trim();
  if (ALIASES[provider]) provider = ALIASES[provider];
  const key = String((body && body.key) || "").trim();
  const model = String((body && body.model) || "").trim().slice(0, 120);
  const prompt = String((body && body.prompt) || "").trim().slice(0, 30000);
  if (!PROVIDERS[provider]) return json({ ok: false, reason: "Unknown provider." }, 400);
  if (!key) return json({ ok: false, reason: "No key provided." }, 400);
  if (!model) return json({ ok: false, reason: "No model name provided." }, 400);
  if (!prompt) return json({ ok: false, reason: "No prompt provided." }, 400);

  const spec = PROVIDERS[provider].build(key, prompt, model);
  const images = [];
  const rawImages = Array.isArray(body && body.images) ? body.images.slice(0, 4) : [];
  rawImages.forEach((item) => {
    if (images.length >= 3) return;
    const img = parseImage(item);
    if (img && img.data.length <= 1400000) images.push(img);
  });
  applyImages(provider, spec.body, prompt, images);
  const RETRY_STATUSES = [502, 503, 504, 529];
  const MAX_RETRIES = 2;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  let res = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 50000);
    try {
      res = await fetch(spec.url, { method: "POST", headers: spec.headers, body: JSON.stringify(spec.body), signal: controller.signal });
    } catch (e) {
      clearTimeout(timer);
      return json({ ok: false, reason: "The provider request timed out or failed." }, 200);
    }
    clearTimeout(timer);
    if (RETRY_STATUSES.includes(res.status) && attempt < MAX_RETRIES) {
      console.error("AI provider " + provider + " returned HTTP " + res.status + "; retry " + (attempt + 1) + " of " + MAX_RETRIES + ".");
      try { await res.text(); } catch (e) {}
      await wait(800 * (attempt + 1));
      continue;
    }
    break;
  }

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }

  if (!res.ok) {
    let apiMessage = "";
    if (data && data.error) {
      apiMessage = typeof data.error === "string" ? data.error : (data.error.message || "");
    } else if (data && data.message) {
      apiMessage = data.message;
    }
    if (RETRY_STATUSES.includes(res.status)) {
      console.error("AI provider " + provider + " still returned HTTP " + res.status + " after " + (MAX_RETRIES + 1) + " attempts." + (apiMessage ? " Provider message: " + String(apiMessage).replace(/\s+/g, " ").slice(0, 200) : ""));
      return json({ ok: false, reason: "This AI model is busy right now. Please try again in a moment." }, 200);
    }
    return json({ ok: false, reason: reasonForStatus(res.status, apiMessage) }, 200);
  }

  const answer = PROVIDERS[provider].read(data);
  if (!answer || !String(answer).trim()) {
    return json({ ok: false, reason: "The provider returned an empty answer." }, 200);
  }
  return json({ ok: true, text: String(answer).trim().slice(0, 14000) }, 200);
}
