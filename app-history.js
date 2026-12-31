/* Saved scans in this browser: one report per checked URL, plus the History menu. */
(function () {
  "use strict";

  var STORE_KEY = "pp_saved_scans_v1";
  var MAX_SCANS = 20;

  function normalizeHistoryUrl(raw) {
    try {
      var url = new URL(raw);
      url.protocol = url.protocol.toLowerCase();
      url.hostname = url.hostname.toLowerCase();
      if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\\/+$/, "");
      else url.pathname = "";
      return url.toString();
    } catch (e) { return null; }
  }

  function readStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return { last: null, scans: {} };
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.scans ||
          typeof parsed.scans !== "object" || Array.isArray(parsed.scans)) return { last: null, scans: {} };
      var scans = {};
      Object.keys(parsed.scans).forEach(function (key) {
        var entry = parsed.scans[key];
        if (!entry || typeof entry !== "object" || !entry.result || !entry.url) return;
        var normalized = normalizeHistoryUrl(entry.url);
        if (!normalized) return;
        scans[normalized] = { url: normalized, savedAt: Number(entry.savedAt) || Number(entry.result.savedAt) || 0, result: entry.result };
      });
      var last = normalizeHistoryUrl(parsed.last || "");
      return { last: last && scans[last] ? last : null, scans: scans };
    } catch (e) { return { last: null, scans: {} }; }
  }

  function writeStore(store) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
      return true;
    } catch (e) {
      return false;
    }
  }

  function notifyChanged() {
    try {
      document.dispatchEvent(new CustomEvent("pp-history-changed"));
    } catch (e) {}
  }

  function scoreFor(entry) {
    try {
      if (!entry || !entry.result) return null;
      var r = entry.result;
      var score = (typeof computeScore === "function") ? computeScore(r.psiData || null, r.siteData || null) : null;
      return score && score.overall != null ? score.overall : null;
    } catch (e) {
      return null;
    }
  }

  function gradeFor(score) {
    if (score == null) return "";
    try {
      if (typeof gradeInfo === "function") return gradeInfo(score).grade;
    } catch (e) {}
    return "";
  }

  function list() {
    var store = readStore();
    var out = [];
    Object.keys(store.scans).forEach(function (key) {
      var entry = store.scans[key];
      if (entry && entry.url && entry.result) out.push(entry);
    });
    out.sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
    return out;
  }

  function dropOldest(store, keepKey) {
    var keys = Object.keys(store.scans).filter(function (k) { return k !== keepKey; });
    keys.sort(function (a, b) { return ((store.scans[a] && store.scans[a].savedAt) || 0) - ((store.scans[b] && store.scans[b].savedAt) || 0); });
    while (keys.length) {
      var k = keys.shift();
      delete store.scans[k];
      // Stop once the new scan fits.
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
        return true;
      } catch (e) {}
    }
    return false;
  }

  function saveScan(result) {
    if (!result || !result.url) return;
    var normalized = normalizeHistoryUrl(result.url);
    if (!normalized) return;
    result.url = normalized;
    result.savedAt = Date.now();
    var store = readStore();
    store.scans[normalized] = { url: normalized, savedAt: result.savedAt, result: result };
    store.last = normalized;
    var keys = Object.keys(store.scans);
    if (keys.length > MAX_SCANS) {
      keys.sort(function (a, b) { return store.scans[a].savedAt - store.scans[b].savedAt; });
      while (keys.length > MAX_SCANS) delete store.scans[keys.shift()];
    }
    if (!writeStore(store) && (!dropOldest(store, normalized) || !writeStore(store))) {
      if (typeof showToast === "function") showToast("Could not save this scan on this device.");
      return;
    }
    notifyChanged();
  }

  function updateSavedScan(result) {
    if (!result || !result.url) return;
    var normalized = normalizeHistoryUrl(result.url);
    if (!normalized) return;
    var store = readStore();
    if (!store.scans[normalized]) return;
    store.scans[normalized].result = result;
    store.scans[normalized].savedAt = Number(result.savedAt) || store.scans[normalized].savedAt;
    writeStore(store);
    notifyChanged();
  }

  function get(url) {
    var normalized = normalizeHistoryUrl(url);
    return normalized ? (readStore().scans[normalized] || null) : null;
  }

  function open(url) {
    var normalized = normalizeHistoryUrl(url);
    if (!normalized) return false;
    var store = readStore();
    var entry = store.scans[normalized];
    if (!entry || !entry.result || typeof renderReportUI !== "function") return false;
    var r = Object.assign({}, entry.result, { fromSaved: true, savedAt: entry.savedAt });
    if (urlInput) urlInput.value = r.url || normalized;
    renderReportUI(r);
    store.last = normalized;
    writeStore(store);
    var resultsEl = document.getElementById("results");
    if (resultsEl && resultsEl.scrollIntoView) {
      var top = resultsEl.getBoundingClientRect().top + window.scrollY - 78;
      try { window.scrollTo({ top: Math.max(0, top), behavior: "smooth" }); }
      catch (e) { window.scrollTo(0, Math.max(0, top)); }
    }
    return true;
  }

  function remove(url) {
    var normalized = normalizeHistoryUrl(url);
    if (!normalized) return;
    var store = readStore();
    if (!store.scans[normalized]) return;
    delete store.scans[normalized];
    if (store.last === normalized) store.last = null;
    writeStore(store);
    notifyChanged();
  }

  function clear() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
    notifyChanged();
  }

  function init() {
    var store = readStore();
    if (!store.last) return;
    var entry = store.scans[store.last];
    if (!entry || !entry.result) return;
    if (typeof renderReportUI !== "function") return;
    var r = entry.result;
    r.fromSaved = true;
    if (urlInput) urlInput.value = r.url || store.last;
    renderReportUI(r);
  }

  window.ppHistory = {
    list: list,
    get: get,
    saveScan: saveScan,
    updateSavedScan: updateSavedScan,
    open: open,
    remove: remove,
    clear: clear,
    scoreFor: scoreFor,
    gradeFor: gradeFor
  };

  // app-ui.js calls these global names from the check flow.
  window.saveScan = saveScan;
  window.updateSavedScan = updateSavedScan;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
