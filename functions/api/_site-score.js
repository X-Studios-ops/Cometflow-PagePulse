// Site-check score for the badge endpoint.
// This mirrors buildSiteChecks() and computeScore(null, siteData) in app-checks.js
// and app-core.js, so the badge score uses the same site-check logic as the report
// when Lighthouse data is not available.
export function scoreSiteData(data, psiData) {
  if (!data && !psiData) return { score: null, grade: null, lighthouseAvailable: false };
  if (!data) data = {};
  const cats = {
    performance: { p: 0, t: 0, s: 0 },
    accessibility: { p: 0, t: 0, s: 0 },
    "best-practices": { p: 0, t: 0, s: 0 },
    seo: { p: 0, t: 0, s: 0 },
  };
  function add(cat, weight, ok) {
    if (ok === null || ok === undefined) return;
    const c = cats[cat];
    c.t += weight;
    c.s += ok ? weight : -weight;
    if (ok) c.p += weight;
  }

  // Performance
  const resp = data.response || {};
  const respKnown = !!data.response;
  add("performance", 2, respKnown && resp.status != null ? resp.status < 400 : null);
  add("performance", 3, respKnown && resp.ttfbMs != null ? resp.ttfbMs < 1000 : null);
  const red = data.redirect || {};
  const redKnown = !!data.redirect;
  add("performance", 2, redKnown && red.loop != null ? !red.loop : null);
  const mobile = data.mobile || {};
  const mobileKnown = !!data.mobile;
  add("performance", 3, mobileKnown && mobile.viewportPresent != null ? !!mobile.viewportPresent : null);
  if (mobileKnown && mobile.viewportPresent) {
    add("performance", 2, !!mobile.sane);
  }
  const img = data.images || {};
  const imgKnown = !!data.images && img.missingAlt != null;
  add("performance", 4, imgKnown ? img.missingAlt === 0 : null);
  const caching = data.caching || {};
  const cachingKnown = !!data.caching;
  add("performance", 3, cachingKnown ? !!caching.cacheControl : null);
  add("performance", 3, cachingKnown ? !!caching.contentEncoding : null);

  // Accessibility
  const lv = data.langValidity || {};
  const lvKnown = !!data.langValidity;
  if (lvKnown && lv.present && lv.valid != null) {
    add("accessibility", 2, !!lv.valid);
  }

  // Best Practices
  const https = data.https || {};
  const httpsKnown = !!data.https;
  add("best-practices", 5, httpsKnown && https.finalIsHttps != null ? !!https.finalIsHttps : null);
  add("best-practices", 3, httpsKnown && https.httpRedirectsToHttps != null ? !!https.httpRedirectsToHttps : null);
  const headers = data.securityHeaders || {};
  const headersKnown = !!data.securityHeaders;
  const headerList = [
    ["hsts", 2],
    ["csp", 2],
    ["xContentTypeOptions", 1],
    ["xFrameOptions", 1],
    ["referrerPolicy", 1],
  ];
  headerList.forEach(([key, weight]) => {
    const info = headers[key];
    const known = headersKnown && info && typeof info.present === "boolean";
    add("best-practices", weight, known ? info.present : null);
  });
  const hq = data.hstsQuality || {};
  const hqKnown = !!data.hstsQuality;
  if (hqKnown && hq.present) {
    add("best-practices", 2, !!hq.longEnough);
    add("best-practices", 1, !!hq.includeSubDomains);
    add("best-practices", 1, !!hq.preload);
  } else if (hqKnown) {
    add("best-practices", 2, false);
  }
  const ck = data.cookies || {};
  const ckKnown = !!data.cookies && ck.total != null;
  const unsafe = ck.unsafe || [];
  add("best-practices", 2, ckKnown ? unsafe.length === 0 : null);
  if (data.mixedContent) {
    const mc = data.mixedContent;
    const isHttps = !!(data.https && data.https.finalIsHttps);
    const mcKnown = isHttps && mc.count != null;
    add("best-practices", 2, mcKnown ? mc.count === 0 : null);
  }
  const cert = data.certificate || {};
  if (cert.checked) {
    add("best-practices", 2, cert.daysUntilExpiry != null ? cert.daysUntilExpiry > 30 : null);
    add("best-practices", 1, cert.issuer != null ? !!cert.issuer : null);
    add("best-practices", 1, cert.tlsVersion != null ? !!cert.tlsVersion : null);
  }

  // SEO
  const s = data.seo || {};
  const seoKnown = !!data.seo;
  let titleOk = false;
  if (s.title) {
    const len = s.title.length;
    titleOk = len >= 30 && len <= 60;
  }
  add("seo", 4, seoKnown ? titleOk : null);
  let descOk = false;
  if (s.description) {
    const len = s.description.length;
    descOk = len >= 120 && len <= 160;
  }
  add("seo", 3, seoKnown ? descOk : null);
  const h1Count = s.h1Count != null ? s.h1Count : null;
  const h1Ok = seoKnown ? (h1Count != null ? h1Count === 1 : false) : null;
  add("seo", 3, h1Ok);
  (s.headingIssues || []).forEach(() => add("seo", 1, false));
  add("seo", 3, seoKnown ? !!s.canonical : null);
  add("seo", 1, seoKnown ? !!s.lang : null);
  const idx = data.indexability || {};
  const noindex = (seoKnown || idx.noindex != null) ? (!!s.noindex || !!idx.noindex) : null;
  add("seo", 3, noindex == null ? null : !noindex);
  const sm = data.sitemap || {};
  const smKnown = !!data.sitemap;
  add("seo", 2, smKnown ? !!sm.present : null);
  const fav = data.favicon || {};
  const favKnown = !!data.favicon;
  add("seo", 1, favKnown ? !!fav.present : null);
  const rb = data.robots || {};
  const rbKnown = !!data.robots;
  add("seo", 1, rbKnown ? !!rb.present : null);
  if (rbKnown && rb.present) {
    add("seo", 2, !rb.blocksPage);
  }
  const og = data.openGraph || {};
  const ogKnown = !!data.openGraph;
  add("seo", 1, ogKnown ? !!og.title : null);
  add("seo", 1, ogKnown ? !!og.description : null);
  add("seo", 2, ogKnown ? !!og.image : null);
  const sd = data.structuredData || {};
  const sdKnown = !!data.structuredData && sd.count != null;
  if (sdKnown) {
    add("seo", 3, sd.count > 0 && !sd.failed);
  }
  const cc = data.canonicalConsistency || {};
  const ccKnown = !!data.canonicalConsistency;
  if (ccKnown && cc.present && cc.matchesFinal != null) {
    add("seo", 2, !!cc.matchesFinal);
  }
  const dup = s.duplicates || {};
  const dupKnown = !!(data && data.seo && s.duplicates);
  const dupDefs = [
    dup.titleCount,
    dup.metaDescriptionCount,
    dup.canonicalCount,
    dup.h1Count != null ? dup.h1Count : s.h1Count,
  ];
  dupDefs.forEach((count) => {
    const known = dupKnown && count != null;
    add("seo", 1, known ? count <= 1 : null);
  });
  const totalLinks = data.totalLinks != null ? data.totalLinks : null;
  const checkedLinks = data.checkedLinks != null ? data.checkedLinks : null;
  const brokenCount = (data.brokenLinks || []).length;
  if (totalLinks === 0) {
    add("seo", 3, true);
  } else if (totalLinks != null && checkedLinks !== 0) {
    add("seo", 3, brokenCount === 0);
  }

  // Lighthouse category scores + signed site-check weights, same as
  // computeScore(psiData, siteData) in app-core.js. Categories without a
  // Lighthouse score fall back to the site-check percentage.
  const lhCats = (psiData && psiData.lighthouseResult && psiData.lighthouseResult.categories) || {};
  const lh = {};
  Object.keys(cats).forEach((key) => {
    const cat = lhCats[key];
    lh[key] = cat && typeof cat.score === "number" && isFinite(cat.score) ? Math.round(cat.score * 100) : null;
  });
  let lighthouseAvailable = false;
  const finals = Object.keys(cats)
    .map((key) => {
      const c = cats[key];
      const base = lh[key];
      if (base != null) {
        lighthouseAvailable = true;
        return Math.max(0, Math.min(100, base + c.s));
      }
      return c.t > 0 ? Math.round((100 * c.p) / c.t) : null;
    })
    .filter((n) => n != null);
  const score = finals.length ? Math.round(finals.reduce((a, b) => a + b, 0) / finals.length) : null;
  return { score: score, grade: score == null ? null : gradeFor(score), lighthouseAvailable: lighthouseAvailable };
}

export function gradeFor(score) {
  if (score >= 95) return "A+";
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "F";
}
