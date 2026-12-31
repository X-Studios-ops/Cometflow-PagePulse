/* Score badge: returns a small SVG badge a site owner can embed.
   The score is computed on the server from a real fetch of the given URL,
   so it cannot be faked via query parameters. */
function isPrivateHost(hostname) {
  const h = (hostname || "").toLowerCase();
  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "[::1]") return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = +ipv4[1], b = +ipv4[2], c = +ipv4[3], d = +ipv4[4];
    if ([a, b, c, d].some((n) => n > 255)) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (h.includes(":")) {
    if (h === "::1") return true;
    if (/^f[cd]/i.test(h.replace(/^\[/, ""))) return true;
    if (/^fe[89ab]/i.test(h.replace(/^\[/, ""))) return true;
    return false;
  }
  return false;
}
function validateUrl(raw) {
  if (!raw) return null;
  let v = String(raw).trim();
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  let u;
  try { u = new URL(v); } catch (e) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  if (!u.hostname) return null;
  if (isPrivateHost(u.hostname)) return null;
  return u;
}
function gradeFor(score) {
  if (score >= 95) return "A+";
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "F";
}
function getHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : null;
}
function escAttr(s) { return String(s).replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const target = validateUrl(url.searchParams.get("url"));
  if (!target) {
    return new Response("Invalid or blocked URL.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }

  let score = 50;
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 12000);
    let res;
    try {
      res = await fetch(target.toString(), { method: "GET", signal: controller.signal, redirect: "manual" });
    } finally {
      clearTimeout(t);
    }
    if (res && res.status >= 200 && res.status < 400) {
      let html = "";
      try { html = (await res.text()).slice(0, 300000); } catch (e) { html = ""; }
      const headers = res.headers;
      const checks = [];
      checks.push(finalUrlIsHttps(target, res));
      checks.push(!!getHeader(headers, "strict-transport-security"));
      checks.push(!!getHeader(headers, "content-security-policy"));
      checks.push(!!getHeader(headers, "x-content-type-options"));
      checks.push(/<title[^>]*>/i.test(html));
      checks.push(/<meta[^>]*name\s*=\s*["']description["']/i.test(html));
      checks.push(/<meta[^>]*name\s*=\s*["']viewport["']/i.test(html));
      checks.push(/<link[^>]*rel\s*=\s*["'][^"']*icon/i.test(html));
      checks.push(/<h1\b/i.test(html));
      const passed = checks.filter(Boolean).length;
      score = Math.round((passed / checks.length) * 100);
    }
  } catch (e) {
    score = 0;
  }

  score = Math.max(0, Math.min(100, score));
  const grade = gradeFor(score);
  const accent = score >= 90 ? "#c6ff3d" : score >= 50 ? "#ffb347" : "#ff5c5c";
  const label = "Cometflow SiteSage score";
  const value = score + "/100 " + grade;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="88" viewBox="0 0 320 88" role="img" aria-label="${escAttr(label)}: ${escAttr(value)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#171b26"/><stop offset="1" stop-color="#090b11"/></linearGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${accent}" stop-opacity="0.95"/><stop offset="0.5" stop-color="${accent}" stop-opacity="0.3"/><stop offset="1" stop-color="#4fe3ff" stop-opacity="0.85"/></linearGradient>
    <radialGradient id="glow" cx="0.86" cy="0" r="1"><stop offset="0" stop-color="${accent}" stop-opacity="0.22"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
  </defs>
  <g><rect width="320" height="88" fill="url(#bg)"/><rect width="320" height="88" fill="url(#glow)"/></g>
  <rect x="1" y="1" width="318" height="86" rx="19" fill="none" stroke="url(#rim)" stroke-width="1.5"/>
  <text x="84" y="31" font-family="Inter, 'Segoe UI', Arial, sans-serif" font-size="10.5" font-weight="600" letter-spacing="1.6" fill="#93a0ba">SITESAGE SCORE</text>
  <text x="84" y="64" font-family="'Space Grotesk', Inter, Arial, sans-serif" font-size="30" font-weight="700" fill="#f4f6fb">${score}<tspan dx="4" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="500" fill="#8a93a6">/ 100</tspan></text>
  <rect x="242" y="22" width="62" height="44" rx="14" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-opacity="0.55"/>
  <text x="273" y="37" text-anchor="middle" font-family="Inter, 'Segoe UI', Arial, sans-serif" font-size="7.5" font-weight="600" letter-spacing="1.2" fill="${accent}" fill-opacity="0.85">GRADE</text>
  <text x="273" y="57" text-anchor="middle" font-family="'Space Grotesk', Inter, Arial, sans-serif" font-size="22" font-weight="700" fill="${accent}">${grade}</text>
</svg>`;

  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function finalUrlIsHttps(target, res) {
  try {
    const fu = res.url ? new URL(res.url) : target;
    return fu.protocol === "https:";
  } catch (e) {
    return target.protocol === "https:";
  }
}
