/* Site checks model: measured rows with verdicts, weights and categories. */
function checkRow(label, value, ok, extra, opts) {
  const o = opts || {};
  let status;
  if (o.na || ok === null || ok === undefined) status = "na";
  else status = ok ? "pass" : "fail";
  return {
    label: label,
    value: value,
    extra: extra || "",
    status: status,
    weight: status === "na" ? 0 : (o.weight || 0),
    category: status === "na" ? null : (o.category || null),
    id: o.id || "",
  };
}

function infoRow(label, value, extra) {
  return { label: label, value: value, extra: extra || "", status: "info", weight: 0, category: null, id: "" };
}

function buildSiteChecks(data) {
  if (!data) return null;
  const groups = [];

  const respRows = [];
  const resp = data.response || {};
  const respKnown = !!(data && data.response);
  const statusVal = resp.status != null ? String(resp.status) : "Not checked";
  respRows.push(checkRow("HTTP status", statusVal, respKnown && resp.status != null ? resp.status < 400 : null, resp.contentType || "", { category: "performance", weight: 2, id: "http-status" }));
  respRows.push(checkRow("TTFB", resp.ttfbMs != null ? resp.ttfbMs + " ms" : "Not checked", respKnown && resp.ttfbMs != null ? resp.ttfbMs < 1000 : null, "Time to first byte", { category: "performance", weight: 3, id: "ttfb" }));
  respRows.push(infoRow("HTML size", resp.htmlSizeKb != null ? resp.htmlSizeKb + " KB" : "Not checked", ""));
  const red = data.redirect || {};
  const redKnown = !!(data && data.redirect);
  respRows.push(infoRow("Redirect hops", red.hops != null ? String(red.hops) : "Not checked", (red.chain || []).join(" → ")));
  respRows.push(checkRow("Redirect loop", redKnown && red.loop != null ? (red.loop ? "Detected" : "None") : "Not checked", redKnown && red.loop != null ? !red.loop : null, "", { category: "performance", weight: 2, id: "redirect-loop" }));
  groups.push({ title: "Response & redirects", rows: respRows });

  const httpsRows = [];
  const h = data.https || {};
  const httpsKnown = !!(data && data.https);
  httpsRows.push(checkRow("Final URL is HTTPS", h.finalIsHttps ? "Yes" : "No", httpsKnown && h.finalIsHttps != null ? !!h.finalIsHttps : null, data.finalUrl || "", { category: "best-practices", weight: 5, id: "https-final" }));
  httpsRows.push(checkRow("HTTP redirects to HTTPS", h.httpRedirectsToHttps ? "Yes" : "No", httpsKnown && h.httpRedirectsToHttps != null ? !!h.httpRedirectsToHttps : null, "", { category: "best-practices", weight: 3, id: "https-redirect" }));
  const certReason = (data.certificate && data.certificate.reason) || "Certificate validity is not exposed by the runtime fetch API.";
  httpsRows.push(checkRow("Certificate valid", "Not checked", null, certReason, { na: true, id: "cert-valid" }));
  groups.push({ title: "HTTPS / SSL", rows: httpsRows });

  const m = data.mobile || {};
  const mobileKnown = !!(data && data.mobile);
  const mobileRows = [];
  mobileRows.push(checkRow("Viewport meta", mobileKnown ? (m.viewportPresent ? "Present" : "Missing") : "Not checked", mobileKnown && m.viewportPresent != null ? !!m.viewportPresent : null, m.viewportContent || "", { category: "performance", weight: 3, id: "viewport" }));
  if (mobileKnown && m.viewportPresent) {
    mobileRows.push(checkRow("Viewport sane", m.sane ? "Yes" : "No", m.sane != null ? !!m.sane : null, "width=device-width expected", { category: "performance", weight: 2, id: "viewport-sane" }));
  } else {
    mobileRows.push(checkRow("Viewport sane", "Not checked", null, mobileKnown ? "No viewport meta to check." : "Mobile check was not run.", { na: true, id: "viewport-sane" }));
  }
  groups.push({ title: "Mobile", rows: mobileRows });

  const s = data.seo || {};
  const seoKnown = !!(data && data.seo);
  const seoRows = [];
  const titleText = s.title || "";
  const titleLen = s.title ? titleText.length : 0;
  let titleOk = false;
  let titleVal = "Missing";
  if (s.title) {
    titleOk = titleLen >= 30 && titleLen <= 60;
    titleVal = titleLen + " chars" + (titleLen < 30 ? " (too short)" : titleLen > 60 ? " (too long)" : "");
  }
  seoRows.push(checkRow("Title", seoKnown ? titleVal : "Not checked", seoKnown ? titleOk : null, s.title || "", { category: "seo", weight: 4, id: "title" }));
  const descText = s.description || "";
  const descLen = s.description ? descText.length : 0;
  let descOk = false;
  let descVal = "Missing";
  if (s.description) {
    descOk = descLen >= 120 && descLen <= 160;
    descVal = descLen + " chars" + (descLen < 120 ? " (too short)" : descLen > 160 ? " (too long)" : "");
  }
  seoRows.push(checkRow("Meta description", seoKnown ? descVal : "Not checked", seoKnown ? descOk : null, "", { category: "seo", weight: 3, id: "meta-description" }));
  const h1Count = s.h1Count != null ? s.h1Count : null;
  const h1Ok = seoKnown ? (h1Count != null ? h1Count === 1 : false) : null;
  seoRows.push(checkRow("Single h1", !seoKnown ? "Not checked" : (h1Count == null ? "Not measured" : (h1Count === 1 ? "1" : h1Count + " found")), h1Ok, "", { category: "seo", weight: 3, id: "single-h1" }));
  (s.headingIssues || []).forEach((iss, i) => {
    seoRows.push(checkRow("Heading issue", iss, false, "", { category: "seo", weight: 1, id: "heading-issue-" + i }));
  });
  seoRows.push(checkRow("Canonical", seoKnown ? (s.canonical ? "Present" : "Missing") : "Not checked", seoKnown ? !!s.canonical : null, s.canonical || "", { category: "seo", weight: 3, id: "canonical" }));
  seoRows.push(checkRow("Lang attribute", seoKnown ? (s.lang ? "Present" : "Missing") : "Not checked", seoKnown ? !!s.lang : null, s.lang || "", { category: "seo", weight: 1, id: "lang-attr" }));
  const idx = data.indexability || {};
  const noindex = (seoKnown || idx.noindex != null) ? (!!s.noindex || !!idx.noindex) : null;
  const noindexExtra = [idx.metaRobots ? "meta robots: " + idx.metaRobots : "", idx.xRobotsTag ? "X-Robots-Tag: " + idx.xRobotsTag : ""].filter(Boolean).join("; ");
  seoRows.push(checkRow("Noindex", noindex == null ? "Not checked" : (noindex ? "Yes (noindex)" : "No"), noindex == null ? null : !noindex, noindexExtra, { category: "seo", weight: 3, id: "noindex" }));
  groups.push({ title: "On-page SEO", rows: seoRows });

  const im = data.images || {};
  const imgKnown = !!(data && data.images) && im.missingAlt != null;
  const imgRows = [];
  imgRows.push(infoRow("Total images", im.total != null ? String(im.total) : "Not checked", ""));
  const missingAlt = im.missingAlt != null ? im.missingAlt : null;
  imgRows.push(checkRow("Missing alt text", !imgKnown ? "Not checked" : (missingAlt === 0 ? "None missing" : missingAlt + " of " + (im.total || 0)), imgKnown ? missingAlt === 0 : null, imgKnown ? (im.total || 0) + " images checked" : "Images were not measured.", { category: "performance", weight: 4, id: "images-alt" }));
  groups.push({ title: "Images", rows: imgRows });

  const headers = data.securityHeaders || {};
  const headersKnown = !!(data && data.securityHeaders);
  const secRows = [];
  const headerList = [
    ["HSTS", headers.hsts, 2],
    ["CSP", headers.csp, 2],
    ["X-Content-Type-Options", headers.xContentTypeOptions, 1],
    ["X-Frame-Options", headers.xFrameOptions, 1],
    ["Referrer-Policy", headers.referrerPolicy, 1],
  ];
  headerList.forEach(([name, info, weight]) => {
    const known = headersKnown && info && typeof info.present === "boolean";
    const ok = known ? info.present : null;
    secRows.push(checkRow(name, known ? (ok ? "Present" : "Missing") : "Not checked", ok, ok && info.value ? info.value : "", { category: "best-practices", weight: weight, id: "header-" + name.toLowerCase() }));
  });
  groups.push({ title: "Security headers", rows: secRows });

  const c = data.caching || {};
  const cachingKnown = !!(data && data.caching);
  const cacheRows = [];
  cacheRows.push(checkRow("Cache-Control", cachingKnown ? (c.cacheControl ? "Present" : "Missing") : "Not checked", cachingKnown ? !!c.cacheControl : null, c.cacheControl || "", { category: "performance", weight: 3, id: "cache-control" }));
  cacheRows.push(checkRow("Content-Encoding", cachingKnown ? (c.contentEncoding ? "Present" : "Missing") : "Not checked", cachingKnown ? !!c.contentEncoding : null, c.contentEncoding || "", { category: "performance", weight: 3, id: "content-encoding" }));
  groups.push({ title: "Caching & compression", rows: cacheRows });

  const fileRows = [];
  const sm = data.sitemap || {};
  const smKnown = !!(data && data.sitemap);
  fileRows.push(checkRow("sitemap.xml", smKnown ? (sm.present ? "Present" : "Missing") : "Not checked", smKnown ? !!sm.present : null, sm.url || "", { category: "seo", weight: 2, id: "sitemap" }));
  const fav = data.favicon || {};
  const favKnown = !!(data && data.favicon);
  fileRows.push(checkRow("Favicon", favKnown ? (fav.present ? "Present" : "Missing") : "Not checked", favKnown ? !!fav.present : null, fav.url || "", { category: "seo", weight: 1, id: "favicon" }));
  const rb = data.robots || {};
  const rbKnown = !!(data && data.robots);
  fileRows.push(checkRow("robots.txt", rbKnown ? (rb.present ? "Present" : "Missing") : "Not checked", rbKnown ? !!rb.present : null, rb.url || "", { category: "seo", weight: 1, id: "robots" }));
  if (rbKnown && rb.present) {
    fileRows.push(checkRow("robots.txt blocks page", rb.blocksPage ? "Yes (blocks)" : "No", !rb.blocksPage, "", { category: "seo", weight: 2, id: "robots-blocks" }));
  } else {
    fileRows.push(checkRow("robots.txt blocks page", "Not checked", null, rbKnown ? "robots.txt is missing." : "robots.txt was not checked.", { na: true, id: "robots-blocks" }));
  }
  groups.push({ title: "Site files", rows: fileRows });

  const og = data.openGraph || {};
  const ogKnown = !!(data && data.openGraph);
  const ogRows = [];
  ogRows.push(checkRow("Open Graph title", ogKnown ? (og.title ? "Present" : "Missing") : "Not checked", ogKnown ? !!og.title : null, og.title || "", { category: "seo", weight: 1, id: "og-title" }));
  ogRows.push(checkRow("Open Graph description", ogKnown ? (og.description ? "Present" : "Missing") : "Not checked", ogKnown ? !!og.description : null, og.description || "", { category: "seo", weight: 1, id: "og-description" }));
  ogRows.push(checkRow("Open Graph image", ogKnown ? (og.image ? "Present" : "Missing") : "Not checked", ogKnown ? !!og.image : null, og.image || "", { category: "seo", weight: 2, id: "og-image" }));
  groups.push({ title: "Open Graph", rows: ogRows });

  const sd = data.structuredData || {};
  const sdRows = [];
  const sdKnown = !!(data && data.structuredData) && sd.count != null;
  sdRows.push(infoRow("JSON-LD blocks", sdKnown ? String(sd.count) : "Not checked", (sd.types || []).join(", ")));
  if (sdKnown) {
    const sdOk = sd.count > 0 && !sd.failed;
    const sdVal = sd.count === 0 ? "None found" : (sd.failed ? sd.failed + " invalid of " + sd.count : sd.count + " valid");
    sdRows.push(checkRow("Structured data", sdVal, sdOk, (sd.types || []).join(", "), { category: "seo", weight: 3, id: "structured-data" }));
    (sd.blocks || []).forEach((b) => {
      if (!b.ok) sdRows.push(infoRow("JSON-LD parse error", b.error || "invalid", ""));
    });
  } else {
    sdRows.push(checkRow("Structured data", "Not checked", null, "Structured data was not measured.", { na: true, id: "structured-data" }));
  }
  groups.push({ title: "Structured data", rows: sdRows });

  const ts = data.techSignals || {};
  const tsRows = [];
  tsRows.push(infoRow("Server", ts.server || "Not sent", ""));
  tsRows.push(infoRow("CDN headers", (ts.cdn && ts.cdn.length) ? (ts.cdn.length + " found") : "None", (ts.cdn || []).map((x) => x.header).join(", ")));
  tsRows.push(infoRow("Analytics / tags", (ts.analytics && ts.analytics.length) ? ts.analytics.join(", ") : "None found", ""));
  tsRows.push(infoRow("Generator", ts.generator || "Not set", ""));
  tsRows.push(infoRow("Framework hints", (ts.frameworkHints && ts.frameworkHints.length) ? ts.frameworkHints.join(", ") : "None", "hints only"));
  tsRows.push(checkRow("HTTP protocol", "Not checked", null, ts.protocolNote || "HTTP protocol version is not exposed by the response.", { na: true, id: "http-protocol" }));
  groups.push({ title: "Tech signals", rows: tsRows });

  const hq = data.hstsQuality || {};
  const hqKnown = !!(data && data.hstsQuality);
  const hstsRows = [];
  if (hqKnown && hq.present) {
    const maxAge = hq.maxAge;
    const ageVal = maxAge != null ? maxAge + " s" + (hq.longEnough ? "" : " (too short)") : "Missing max-age";
    hstsRows.push(checkRow("HSTS max-age", ageVal, !!hq.longEnough, hq.longEnough ? "long enough (>= 6 months)" : "too short", { category: "best-practices", weight: 2, id: "hsts-max-age" }));
    hstsRows.push(checkRow("includeSubDomains", hq.includeSubDomains ? "Yes" : "No", !!hq.includeSubDomains, "", { category: "best-practices", weight: 1, id: "hsts-subdomains" }));
    hstsRows.push(checkRow("preload", hq.preload ? "Yes" : "No", !!hq.preload, "", { category: "best-practices", weight: 1, id: "hsts-preload" }));
  } else if (hqKnown) {
    hstsRows.push(checkRow("HSTS max-age", "Not present", false, "", { category: "best-practices", weight: 2, id: "hsts-max-age" }));
    hstsRows.push(checkRow("includeSubDomains", "Not checked", null, "No HSTS header.", { na: true, id: "hsts-subdomains" }));
    hstsRows.push(checkRow("preload", "Not checked", null, "No HSTS header.", { na: true, id: "hsts-preload" }));
  } else {
    hstsRows.push(checkRow("HSTS max-age", "Not checked", null, "HSTS was not measured.", { na: true, id: "hsts-max-age" }));
    hstsRows.push(checkRow("includeSubDomains", "Not checked", null, "HSTS was not measured.", { na: true, id: "hsts-subdomains" }));
    hstsRows.push(checkRow("preload", "Not checked", null, "HSTS was not measured.", { na: true, id: "hsts-preload" }));
  }
  groups.push({ title: "HSTS quality", rows: hstsRows });

  const ck = data.cookies || {};
  const ckKnown = !!(data && data.cookies) && ck.total != null;
  const ckRows = [];
  ckRows.push(infoRow("Set-Cookie count", ckKnown ? String(ck.total) : "Not checked", ""));
  const unsafe = ck.unsafe || [];
  ckRows.push(checkRow("Unsafe cookies", ckKnown ? (unsafe.length ? unsafe.length + " unsafe" : "None") : "Not checked", ckKnown ? unsafe.length === 0 : null, unsafe.map((x) => x.name + " (Secure=" + x.secure + ", SameSite=" + x.sameSite + ")").join(", "), { category: "best-practices", weight: 2, id: "cookies" }));
  groups.push({ title: "Cookie safety", rows: ckRows });

  const cc = data.canonicalConsistency || {};
  const ccKnown = !!(data && data.canonicalConsistency);
  const ccRows = [];
  ccRows.push(infoRow("Canonical present", ccKnown ? (cc.present ? "Yes" : "No") : "Not checked", cc.canonical || ""));
  if (ccKnown && cc.present && cc.matchesFinal != null) {
    ccRows.push(checkRow("Canonical matches final URL", cc.matchesFinal ? "Yes" : "No", !!cc.matchesFinal, "canonical: " + (cc.canonical || "") + " | final: " + (cc.finalUrl || ""), { category: "seo", weight: 2, id: "canonical-match" }));
  } else {
    ccRows.push(checkRow("Canonical matches final URL", "Not checked", null, cc.reason || (ccKnown ? "No canonical link found." : "Canonical consistency was not checked."), { na: true, id: "canonical-match" }));
  }
  groups.push({ title: "Canonical & trailing slash", rows: ccRows });

  const lv = data.langValidity || {};
  const lvKnown = !!(data && data.langValidity);
  const langRows = [];
  if (lvKnown && lv.present && lv.valid != null) {
    langRows.push(checkRow("Lang value", lv.value, !!lv.valid, lv.valid ? "looks valid" : "looks invalid", { category: "accessibility", weight: 2, id: "lang-valid" }));
  } else {
    langRows.push(checkRow("Lang value", "Not checked", null, lvKnown && lv.present ? "Language validity was not measured." : (lvKnown ? "No lang attribute." : "Language was not checked."), { na: true, id: "lang-valid" }));
  }
  groups.push({ title: "Language", rows: langRows });

  const dup = s.duplicates || {};
  const dupKnown = !!(data && data.seo && s.duplicates);
  const dupRows = [];
  const dupDefs = [
    ["title tags", dup.titleCount, 1],
    ["meta description tags", dup.metaDescriptionCount, 1],
    ["canonical tags", dup.canonicalCount, 1],
    ["h1 tags", dup.h1Count != null ? dup.h1Count : s.h1Count, 1],
  ];
  dupDefs.forEach(([label, count, weight]) => {
    const known = dupKnown && count != null;
    const ok = known ? count <= 1 : null;
    dupRows.push(checkRow(label, known ? String(count) : "Not checked", ok, known ? (count === 1 ? "1 tag" : count + " tags") : "", { category: "seo", weight: weight, id: "dup-" + label.replace(/\s+/g, "-") }));
  });
  groups.push({ title: "Duplicate tags", rows: dupRows });

  const cert = data.certificate || {};
  const certRows = [];
  if (cert.checked) {
    certRows.push(checkRow("Certificate details", "Checked", true, "", { na: true, id: "cert-details" }));
    certRows.push(checkRow("Days until expiry", cert.daysUntilExpiry != null ? String(cert.daysUntilExpiry) : "Not checked", cert.daysUntilExpiry != null ? cert.daysUntilExpiry > 30 : null, "", { category: "best-practices", weight: 2, id: "cert-expiry" }));
    certRows.push(checkRow("Issuer", cert.issuer || "Not checked", cert.issuer != null ? !!cert.issuer : null, "", { category: "best-practices", weight: 1, id: "cert-issuer" }));
    certRows.push(checkRow("TLS version", cert.tlsVersion || "Not checked", cert.tlsVersion != null ? !!cert.tlsVersion : null, "", { category: "best-practices", weight: 1, id: "cert-tls" }));
  } else {
    certRows.push(checkRow("Certificate details", "Not checked", null, cert.reason || "Certificate details are not exposed by the runtime fetch API.", { na: true, id: "cert-details" }));
    certRows.push(infoRow("Days until expiry", "Not checked", ""));
    certRows.push(infoRow("Issuer", "Not checked", ""));
    certRows.push(infoRow("TLS version", "Not checked", ""));
  }
  groups.push({ title: "HTTPS certificate", rows: certRows });

  const mc = data.mixedContent;
  if (mc) {
    const mcRows = [];
    const isHttps = !!(data.https && data.https.finalIsHttps);
    const mcKnown = isHttps && mc.count != null;
    mcRows.push(checkRow("Mixed content items", mcKnown ? (mc.count === 0 ? "None" : mc.count + " found") : "Not checked", mcKnown ? mc.count === 0 : null, mcKnown ? (mc.examples || []).join(", ") : "Page is not served over HTTPS.", { category: "best-practices", weight: 2, id: "mixed-content" }));
    groups.push({ title: "Mixed content", rows: mcRows });
  }

  const brokenRows = [];
  const lc = (data && data.linksCheck) ? data.linksCheck : null;
  if (lc) {
    if (lc.ok === false) {
      brokenRows.push(checkRow("Broken links", "Not checked", null, "Broken links: could not check this site right now.", { na: true, id: "broken-links" }));
    } else {
      const checkedL = Number(lc.checked) || 0;
      const brokenL = Number(lc.broken) || 0;
      const hasInternalBroken = (lc.byImpact && Array.isArray(lc.byImpact.high) && lc.byImpact.high.length > 0);
      const w = hasInternalBroken ? 4 : (brokenL > 0 ? 2 : 3);
      if (checkedL === 0) {
        brokenRows.push(checkRow("Broken links", "Not checked", null, "No links could be checked.", { na: true, id: "broken-links" }));
      } else {
        brokenRows.push(checkRow("Broken links", brokenL === 0 ? "None" : brokenL + " broken", brokenL === 0, "Checked " + checkedL + " of " + (lc.links ? lc.links.length : checkedL) + " links" + (lc.firstFix ? " · " + lc.firstFix : ""), { category: "seo", weight: w, id: "broken-links" }));
      }
    }
  } else {
    const totalLinks = data.totalLinks != null ? data.totalLinks : null;
    const checkedLinks = data.checkedLinks != null ? data.checkedLinks : null;
    const brokenCount = (data.brokenLinks || []).length;
    if (totalLinks === 0) {
      brokenRows.push(checkRow("Broken links", "None", true, "No links on the page.", { category: "seo", weight: 3, id: "broken-links" }));
    } else if (totalLinks == null || checkedLinks === 0) {
      brokenRows.push(checkRow("Broken links", "Not checked", null, totalLinks == null ? "Link check was not run." : "No links could be checked (request limit).", { na: true, id: "broken-links" }));
    } else {
      brokenRows.push(checkRow("Broken links", brokenCount === 0 ? "None" : brokenCount + " broken", brokenCount === 0, "Checked " + checkedLinks + " of " + totalLinks + " links", { category: "seo", weight: 3, id: "broken-links" }));
    }
  }
  groups.push({ title: "Broken links", rows: brokenRows });

  if (data.brokenLinks && data.brokenLinks.length) {
    const detailRows = [];
    data.brokenLinks.forEach((b) => {
      detailRows.push(infoRow(b.url, String(b.status || b.error || "error"), ""));
    });
    groups.push({ title: "Broken link details", rows: detailRows });
  }

  return groups;
}

function flattenSiteChecks(groups) {
  const out = [];
  (groups || []).forEach((g) => {
    (g.rows || []).forEach((r) => {
      if (r.status === "pass" || r.status === "fail") out.push(r);
    });
  });
  return out;
}
