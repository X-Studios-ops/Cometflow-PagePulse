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
  const label = "SiteSage score";
  const value = score + "/100 " + grade;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="56" viewBox="0 0 250 56" role="img" aria-label="${label}: ${value}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#12141a"/>
      <stop offset="1" stop-color="#0a0b0f"/>
    </linearGradient>
  </defs>
  <rect x="0.5" y="0.5" width="249" height="55" rx="12" fill="url(#bg)" stroke="${accent}" stroke-opacity="0.55"/>
  <rect x="8" y="8" width="40" height="40" rx="10" fill="${accent}"/>
  <path d="M19 30 l6 -9 l4 6 l4 -3 l4 6 z" fill="#0a0b0f" opacity="0.85"/>
  <circle cx="38" cy="19" r="3" fill="#0a0b0f"/>
  <text x="58" y="24" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12" fill="#8a93a6" letter-spacing="0.06em">SITESAGE SCORE</text>
  <text x="58" y="43" font-family="Space Grotesk, Inter, Arial, sans-serif" font-size="18" font-weight="700" fill="#f2f4f8">${score}<tspan fill="#8a93a6" font-size="13" font-weight="500"> / 100</tspan> <tspan fill="${accent}" font-size="15">${grade}</tspan></text>
</svg>`;

  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
