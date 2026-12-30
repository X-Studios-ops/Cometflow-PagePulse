// Cloudflare Pages Function: POST /api/ai-ask
// Calls a provider's AI API on the server side so browser CORS does not block it.
// The API key is sent in each request and used once for that call.
// The key is never stored, never logged, never cached, and never written to KV or any file.
const PROVIDERS = {
  openai: {
    url: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
    build: (key, prompt) => ({
      url: "https://api.openai.com/v1/chat/completions",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: { model: "gpt-4o-mini", max_tokens: 120, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content,
  },
  anthropic: {
    url: "https://api.anthropic.com/v1/messages",
    model: "claude-3-5-haiku-latest",
    build: (key, prompt) => ({
      url: "https://api.anthropic.com/v1/messages",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: { model: "claude-3-5-haiku-latest", max_tokens: 120, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => data && data.content && data.content[0] && data.content[0].text,
  },
  gemini: {
    url: null,
    model: "gemini-2.0-flash",
    build: (key, prompt) => ({
      url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" + encodeURIComponent(key),
      headers: { "Content-Type": "application/json" },
      body: { contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 120 } },
    }),
    read: (data) => data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts.map((p) => p.text || "").join(""),
  },
  kimi: {
    url: "https://api.moonshot.ai/v1/chat/completions",
    model: "moonshot-v1-8k",
    build: (key, prompt) => ({
      url: "https://api.moonshot.ai/v1/chat/completions",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: { model: "moonshot-v1-8k", max_tokens: 120, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content,
  },
  meta: {
    url: "https://api.llama.com/v1/chat/completions",
    model: "Llama-3.3-8B-Instruct",
    build: (key, prompt) => ({
      url: "https://api.llama.com/v1/chat/completions",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: { model: "Llama-3.3-8B-Instruct", max_tokens: 120, messages: [{ role: "user", content: prompt }] },
    }),
    read: (data) => (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || (data && data.completion_message && data.completion_message.content && data.completion_message.content.text),
  },
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
  });
}

function reasonForStatus(status, apiMessage) {
  const msg = apiMessage ? String(apiMessage).replace(/\s+/g, " ").trim().slice(0, 160) : "";
  if (status === 401 || status === 403) return "The key was rejected by the provider." + (msg ? " " + msg : "");
  if (status === 429) return "Quota or rate limit reached." + (msg ? " " + msg : "");
  if (status) return "The provider request failed (HTTP " + status + ")." + (msg ? " " + msg : "");
  return "The provider request failed.";
}

export async function onRequest(context) {
  const { request } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (request.method !== "POST") return json({ ok: false, reason: "Method not allowed." }, 405);

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, reason: "Invalid JSON body." }, 400); }
  const provider = String((body && body.provider) || "").toLowerCase().trim();
  const key = String((body && body.key) || "").trim();
  const prompt = String((body && body.prompt) || "").trim().slice(0, 2000);
  if (!PROVIDERS[provider]) return json({ ok: false, reason: "Unknown provider." }, 400);
  if (!key) return json({ ok: false, reason: "No key provided." }, 400);
  if (!prompt) return json({ ok: false, reason: "No prompt provided." }, 400);

  const spec = PROVIDERS[provider].build(key, prompt);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let res;
  try {
    res = await fetch(spec.url, { method: "POST", headers: spec.headers, body: JSON.stringify(spec.body), signal: controller.signal });
  } catch (e) {
    clearTimeout(timer);
    return json({ ok: false, reason: "The provider request timed out or failed." }, 200);
  }
  clearTimeout(timer);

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
    return json({ ok: false, reason: reasonForStatus(res.status, apiMessage) }, 200);
  }

  const answer = PROVIDERS[provider].read(data);
  if (!answer || !String(answer).trim()) {
    return json({ ok: false, reason: "The provider returned an empty answer." }, 200);
  }
  return json({ ok: true, text: String(answer).trim().slice(0, 800) }, 200);
}