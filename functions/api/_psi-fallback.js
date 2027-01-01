// Fallback sources for /api/psi when PageSpeed Insights is busy, rate limited
// or fails. Order: WebPageTest (optional, needs WPT_API_KEY), then CrUX
// (needs CRUX_API_KEY, or PSI_API_KEY when that key can call CrUX).
// These sources only return real measured numbers. They never invent
// Lighthouse category scores.

const WPT_BUDGET_MS = 25000;
const WPT_POLL_MS = 2000;
const CRUX_ENDPOINT = "https://chromeuxreport.googleapis.com/v1/records:queryRecord";
const CRUX_METRICS = [
  "first_contentful_paint",
  "largest_contentful_paint",
  "cumulative_layout_shift",
  "interaction_to_next_paint",
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, Object.assign({ signal: controller.signal }, options || {}));
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (e) {}
    return { ok: res.ok, status: res.status, body: body };
  } catch (e) {
    return { ok: false, status: 0, body: null };
  } finally {
    clearTimeout(timer);
  }
}

function msText(v) {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return null;
  if (n >= 1000) return (Math.round(n / 100) / 10) + " s";
  return Math.round(n) + " ms";
}

function clsText(v) {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return null;
  return String(Math.round(n * 1000) / 1000);
}

function audit(id, title, displayValue) {
  return { id: id, title: title, displayValue: displayValue };
}

// WebPageTest (lab data). Skipped when WPT_API_KEY is not set.
export async function fetchWebPageTest(target, strategy, key) {
  if (!key) return null;
  const runUrl = "https://www.webpagetest.org/runtest.php?url=" + encodeURIComponent(target.toString()) +
    "&k=" + encodeURIComponent(key) + "&f=json&runs=1&firstViewOnly=1&mobile=" + (strategy === "mobile" ? "1" : "0");
  const run = await fetchJson(runUrl, {}, 15000);
  if (!run.ok || !run.body) return null;
  const testId = run.body.data && run.body.data.testId;
  if (!testId) return null;

  const resultUrl = "https://www.webpagetest.org/jsonResult.php?test=" + encodeURIComponent(testId) +
    "&k=" + encodeURIComponent(key) + "&average=0&standard=0&requests=0&lighthouse=0";
  const deadline = Date.now() + WPT_BUDGET_MS;
  while (Date.now() < deadline) {
    await sleep(WPT_POLL_MS);
    const res = await fetchJson(resultUrl, {}, 15000);
    const code = res.body && res.body.statusCode;
    if (code === 200) return mapWebPageTest(res.body, strategy);
    if (code && code !== 100 && code !== 101) return null;
    if (!res.ok) return null;
  }
  return null;
}

function mapWebPageTest(body, strategy) {
  const d = (body && body.data) || {};
  const fv = (d.median && d.median.firstView) || (d.runs && d.runs[1] && d.runs[1].firstView) || null;
  if (!fv) return null;
  const fcp = fv.firstContentfulPaint != null ? fv.firstContentfulPaint : fv["PerformancePaintTiming.first-contentful-paint"];
  const lcp = fv["chromeUserTiming.LargestContentfulPaint"] != null ? fv["chromeUserTiming.LargestContentfulPaint"] : fv.largestContentfulPaint;
  const cls = fv["chromeUserTiming.CumulativeLayoutShift"] != null ? fv["chromeUserTiming.CumulativeLayoutShift"] : fv.CumulativeLayoutShift;
  const audits = {};
  const add = (id, title, text) => { if (text != null) audits[id] = audit(id, title, text); };
  add("first-contentful-paint", "First Contentful Paint", msText(fcp));
  add("largest-contentful-paint", "Largest Contentful Paint", msText(lcp));
  add("total-blocking-time", "Total Blocking Time", msText(fv.TotalBlockingTime));
  add("cumulative-layout-shift", "Cumulative Layout Shift", clsText(cls));
  add("speed-index", "Speed Index", msText(fv.SpeedIndex));
  if (!Object.keys(audits).length) return null;
  return {
    source: "webpagetest",
    cached: false,
    strategy: strategy,
    lighthouseResult: { audits: audits },
  };
}

// CrUX real user field data. Uses the URL record first, then the origin.
export async function fetchCrux(target, strategy, key) {
  if (!key) return null;
  const endpoint = CRUX_ENDPOINT + "?key=" + encodeURIComponent(key);
  const formFactor = strategy === "desktop" ? "DESKTOP" : "PHONE";
  const post = (pattern) => fetchJson(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({ formFactor: formFactor, metrics: CRUX_METRICS }, pattern)),
  }, 15000);

  let res = await post({ url: target.toString() });
  let scope = "url";
  if (res.status === 404) {
    res = await post({ origin: target.origin });
    scope = "origin";
  }
  if (!res.ok || !res.body) return null;
  return mapCrux(res.body, scope, strategy);
}

function mapCrux(body, scope, strategy) {
  const m = body && body.record && body.record.metrics;
  if (!m) return null;
  const p75 = (name) => (m[name] && m[name].percentiles && m[name].percentiles.p75 != null ? m[name].percentiles.p75 : null);
  const audits = {};
  const add = (id, title, text) => { if (text != null) audits[id] = audit(id, title, text); };
  add("first-contentful-paint", "First Contentful Paint", msText(p75("first_contentful_paint")));
  add("largest-contentful-paint", "Largest Contentful Paint", msText(p75("largest_contentful_paint")));
  add("interaction-to-next-paint", "Interaction to Next Paint", msText(p75("interaction_to_next_paint")));
  add("cumulative-layout-shift", "Cumulative Layout Shift", clsText(p75("cumulative_layout_shift")));
  if (!Object.keys(audits).length) return null;
  return {
    source: "crux",
    cached: false,
    strategy: strategy,
    scope: scope,
    lighthouseResult: { audits: audits },
  };
}

// Try WebPageTest first, then CrUX. Returns null when every fallback fails.
export async function runPsiFallback(env, target, strategy) {
  const wptKey = env && env.WPT_API_KEY;
  if (wptKey) {
    try {
      const wpt = await fetchWebPageTest(target, strategy, wptKey);
      if (wpt) return wpt;
    } catch (e) {}
  }
  const cruxKey = (env && (env.CRUX_API_KEY || env.PSI_API_KEY)) || "";
  if (cruxKey) {
    try {
      const crux = await fetchCrux(target, strategy, cruxKey);
      if (crux) return crux;
    } catch (e) {}
  }
  return null;
}
