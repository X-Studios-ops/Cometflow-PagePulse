/* Score badge: returns a small SVG badge a site owner can embed. */
export async function onRequest(context) {
  const url = new URL(context.request.url);
  let score = parseInt(url.searchParams.get("score") || "", 10);
  const gradeParam = (url.searchParams.get("grade") || "").trim().toUpperCase().slice(0, 2);
  if (!isFinite(score)) score = 0;
  score = Math.max(0, Math.min(100, score));

  let grade = gradeParam;
  if (!/^[A-F][+]?$/.test(grade)) {
    if (score >= 95) grade = "A+";
    else if (score >= 90) grade = "A";
    else if (score >= 80) grade = "B";
    else if (score >= 65) grade = "C";
    else if (score >= 50) grade = "D";
    else grade = "F";
  }

  const accent = score >= 90 ? "#c6ff3d" : score >= 50 ? "#ffb347" : "#ff5c5c";
  const label = "Cometflow SiteSage score";
  const value = score + "/100 " + grade;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="88" viewBox="0 0 320 88" role="img" aria-label="${label}: ${value}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#171b26"/>
      <stop offset="1" stop-color="#090b11"/>
    </linearGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.95"/>
      <stop offset="0.5" stop-color="${accent}" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#4fe3ff" stop-opacity="0.85"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.86" cy="0" r="1">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.22"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="tile" x1="16" y1="16" x2="72" y2="72" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f6faff"/>
      <stop offset="1" stop-color="#d9e8ff"/>
    </linearGradient>
    <linearGradient id="bmSwoosh" x1="8" y1="98" x2="112" y2="24" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#2b6bff"/>
      <stop offset="0.55" stop-color="#2aa8ff"/>
      <stop offset="1" stop-color="#35d2ff"/>
    </linearGradient>
    <clipPath id="clip"><rect width="320" height="88" rx="20"/></clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="320" height="88" fill="url(#bg)"/>
    <rect width="320" height="88" fill="url(#glow)"/>
  </g>
  <rect x="1" y="1" width="318" height="86" rx="19" fill="none" stroke="url(#rim)" stroke-width="1.5"/>

  <rect x="16" y="16" width="56" height="56" rx="16" fill="url(#tile)"/>
  <g transform="translate(18.8 22.2) scale(0.42)" fill="none">
    <path d="M5 77 L27 80 L9 83 Z" fill="#2f86ff"/>
    <path d="M2 85 L29 86 L8 90 Z" fill="#2a9bff"/>
    <path d="M8 93 L31 89 L13 97 Z" fill="#33b8ff"/>
    <rect x="24" y="12" width="80" height="62" rx="11" fill="#0a1638"/>
    <circle cx="37" cy="24" r="4" fill="#28d3e8"/>
    <circle cx="49" cy="24" r="4" fill="#7c4dff"/>
    <circle cx="61" cy="24" r="4" fill="#c7d3ea"/>
    <rect x="31" y="32" width="66" height="35" rx="4" fill="#eef2f9"/>
    <rect x="37" y="55" width="7" height="8" rx="2" fill="#22c7ef"/>
    <rect x="47" y="49" width="7" height="14" rx="2" fill="#1f6fe0"/>
    <rect x="57" y="43" width="7" height="20" rx="2" fill="#1f6fe0"/>
    <path d="M68 50 L77 59 L94 40" stroke="#0a1638" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M68 50 L77 59 L94 40" stroke="#22d3ee" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M8 84 C28 99 70 100 92 78 C104 66 110 48 112 26 C116 52 108 78 88 92 C64 106 28 100 8 84 Z" fill="url(#bmSwoosh)"/>
    <path d="M109 2 C110 10 112 12 119 14 C112 16 110 18 109 27 C108 18 106 16 99 14 C106 12 108 10 109 2 Z" fill="#2bb6ff"/>
  </g>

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
