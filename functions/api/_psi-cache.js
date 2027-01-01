// Shared cache for successful PageSpeed Insights payloads.
// Uses the Cloudflare Cache API (caches.default). Failures, busy replies,
// partial JSON and timeouts are never cached. Keyed on the normalised URL,
// the strategy and the PSI category set, with a 2 hour TTL.

export const PSI_CACHE_TTL_SECONDS = 7200;
export const PSI_CATEGORIES = ["performance", "seo", "accessibility", "best-practices"];

function cacheStore() {
  try {
    if (typeof caches !== "undefined" && caches && caches.default) return caches.default;
  } catch (e) {}
  return null;
}

export function normalizePsiUrl(target) {
  const u = new URL(target.toString());
  u.hash = "";
  return u.toString();
}

export function psiCacheKey(requestUrl, target, strategy) {
  let origin = "https://cometflow-sitesage.pages.dev";
  try {
    origin = new URL(requestUrl).origin;
  } catch (e) {}
  const keyUrl = new URL("/__psi-cache/v1", origin);
  keyUrl.searchParams.set("url", normalizePsiUrl(target));
  keyUrl.searchParams.set("strategy", strategy);
  keyUrl.searchParams.set("categories", PSI_CATEGORIES.join(","));
  return new Request(keyUrl.toString(), { method: "GET" });
}

// True only for a successful PSI payload with real Lighthouse category scores.
export function hasRealLighthouse(data) {
  if (!data || typeof data !== "object" || data.error) return false;
  const lh = data.lighthouseResult;
  if (!lh || typeof lh !== "object") return false;
  if (lh.runtimeError && lh.runtimeError.code) return false;
  const cats = lh.categories;
  if (!cats || typeof cats !== "object") return false;
  let found = 0;
  for (const name of PSI_CATEGORIES) {
    const cat = cats[name];
    if (!cat) continue;
    if (typeof cat.score !== "number" || !isFinite(cat.score)) return false;
    found += 1;
  }
  return found > 0;
}

export async function readPsiCache(key) {
  const cache = cacheStore();
  if (!cache) return null;
  try {
    const hit = await cache.match(key);
    if (!hit) return null;
    const data = await hit.json();
    if (!hasRealLighthouse(data)) return null;
    return data;
  } catch (e) {
    return null;
  }
}

export async function writePsiCache(key, data) {
  if (!hasRealLighthouse(data)) return;
  const cache = cacheStore();
  if (!cache) return;
  try {
    const headers = new Headers();
    headers.set("Content-Type", "application/json; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=" + PSI_CACHE_TTL_SECONDS);
    await cache.put(key, new Response(JSON.stringify(data), { status: 200, headers: headers }));
  } catch (e) {}
}
