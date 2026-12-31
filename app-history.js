/* Saved scans in this browser: one report per checked URL, plus the History menu. */
(function () {
  "use strict";

  var STORE_KEY = "pp_saved_scans_v1";
  var MAX_SCANS = 20;

  function readStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return { last: null, scans: {} };
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return { last: null, scans: {} };
      if (!parsed.scans || typeof parsed.scans !== "object") parsed.scans = {};
      return parsed;
    } catch (e) {
      return { last: null, scans: {} };
    }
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
    var store = readStore();
    store.scans[result.url] = { url: result.url, savedAt: Date.now(), result: result };
    store.last = result.url;
    var keys = Object.keys(store.scans);
    if (keys.length > MAX_SCANS) {
      keys.sort(function (a, b) { return ((store.scans[a] && store.scans[a].savedAt) || 0) - ((store.scans[b] && store.scans[b].savedAt) || 0); });
      while (keys.length > MAX_SCANS) {
        var old = keys.shift();
        if (old !== result.url) delete store.scans[old];
      }
    }
    if (!writeStore(store)) {
      if (!dropOldest(store, result.url) || !writeStore(store)) {
        if (typeof showToast === "function") showToast("Could not save this scan on this device.");
        return;
      }
    }
    notifyChanged();
  }

  function updateSavedScan(result) {
    if (!result || !result.url) return;
    var store = readStore();
    if (!store.scans[result.url]) return;
    store.scans[result.url].result = result;
    writeStore(store);
  }

  function open(url) {
    var store = readStore();
    var entry = store.scans[url];
    if (!entry || !entry.result) return false;
    if (typeof renderReportUI !== "function") return false;
    var r = entry.result;
    r.fromSaved = true;
    if (urlInput) urlInput.value = r.url || url;
    renderReportUI(r);
    store.last = url;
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
    var store = readStore();
    if (!store.scans[url]) return;
    delete store.scans[url];
    if (store.last === url) store.last = null;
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
