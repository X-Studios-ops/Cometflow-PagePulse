/* ============================================================
   Brand mentions section
   Separate from the scored checks. Never changes the score.
   ============================================================ */
const mentionsEl = $("#brandMentions");
let mentionsToken = 0;

async function runMentions(url, name) {
  let path = "/api/mentions?url=" + encodeURIComponent(url);
  if (name) path += "&name=" + encodeURIComponent(name);
  const res = await fetch(path);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok) throw new Error((data && data.error) || ("Mentions request failed (" + res.status + ")"));
  return data;
}

function mentionSiteRow(site) {
  const href = /^https?:\/\//i.test(site.url || "") ? site.url : "#";
  const title = site.title || site.domain || site.url || "Untitled";
  return `<li><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a><span class="mentions-domain">${esc(site.domain || "")}</span></li>`;
}

function renderMentions(data, error) {
  if (!mentionsEl) return;

  if (error) {
    const reason = (error && error.message) ? error.message : "unknown error";
    mentionsEl.innerHTML = `<p class="panel-sub mentions-na"><strong>Not checked.</strong> ${esc(reason)}</p>`;
    return;
  }
  if (!data || data.status !== "ok") {
    const reason = (data && data.reason) ? data.reason : "Bing search is not available today.";
    mentionsEl.innerHTML = `<p class="panel-sub mentions-na"><strong>Not checked.</strong> ${esc(reason)}</p>`;
    return;
  }

  const brand = data.brand || "";
  const domain = data.domain || "";
  const count = typeof data.count === "number" ? data.count : 0;
  const sites = Array.isArray(data.sites) ? data.sites : [];
  const note = "Found with Bing web search" + (typeof data.scannedResults === "number" ? " (first " + data.scannedResults + " results)" : "") + ". Pages on " + domain + " and its subdomains are not counted. This is not part of the score.";

  if (count === 0) {
    mentionsEl.innerHTML = `
      <div class="mentions-count-row">
        <div class="mentions-count-num">0</div>
        <div class="mentions-count-sub">other websites found on Bing that mention <strong>"${esc(brand)}"</strong>.</div>
      </div>
      <p class="panel-sub mentions-note">${esc(note)}</p>
    `;
    return;
  }

  const list = sites.map(mentionSiteRow).join("");
  const more = count > sites.length ? `<p class="panel-sub">Showing first ${sites.length} of ${count} websites found.</p>` : "";
  mentionsEl.innerHTML = `
    <div class="mentions-count-row">
      <div class="mentions-count-num">${esc(String(count))}</div>
      <div class="mentions-count-sub">other websites mention <strong>"${esc(brand)}"</strong> on Bing.</div>
    </div>
    ${more}
    <ul class="mentions-list">${list}</ul>
    <p class="panel-sub mentions-note">${esc(note)}</p>
  `;
}

function mentionResult(data, error) {
  return data || {
    status: "unavailable",
    checked: false,
    brand: null,
    domain: null,
    count: null,
    sites: [],
    reason: error ? (error.message || "Mentions check failed.") : "Bing search did not return data.",
  };
}

function attachMentions(result, data, error) {
  result.mentions = mentionResult(data, error);
  renderMentions(data, error);
}

function waitForResult(token, prevResult, url, data, error) {
  const started = Date.now();
  const timer = setInterval(() => {
    if (token !== mentionsToken) { clearInterval(timer); return; }
    if (lastResult && lastResult !== prevResult && lastResult.url === url) {
      clearInterval(timer);
      attachMentions(lastResult, data, error);
      return;
    }
    if (Date.now() - started > 180000) clearInterval(timer);
  }, 100);
}

document.addEventListener("submit", (event) => {
  if (event.target !== form) return;
  const url = normalizeUrl(urlInput.value);
  if (!url) return;
  const token = ++mentionsToken;
  const prevResult = lastResult;
  if (mentionsEl) mentionsEl.innerHTML = `<p class="panel-sub">Checking brand mentions on Bing…</p>`;
  runMentions(url, "")
    .then((data) => ({ data: data, error: null }))
    .catch((error) => ({ data: null, error: error }))
    .then((res) => {
      if (token !== mentionsToken) return;
      waitForResult(token, prevResult, url, res.data, res.error);
    });
});

function mentionTextLines(m) {
  const lines = ["Brand mentions (not part of score):"];
  if (m && m.status === "ok") {
    lines.push("Websites found on Bing: " + m.count + (m.brand ? " (site name: " + m.brand + ")" : ""));
    if (m.count > 0) {
      (m.sites || []).forEach((s, i) => {
        lines.push((i + 1) + ". " + s.domain + " — " + s.title + " — " + s.url);
      });
      if (m.count > (m.sites || []).length) lines.push("Showing first " + (m.sites || []).length + " of " + m.count + " websites found.");
    } else {
      lines.push("No other websites found that mention this name.");
    }
    lines.push("Source: " + (m.source || "Bing web search") + ". Pages on " + (m.domain || "the checked site") + " and its subdomains are not counted.");
  } else {
    lines.push("Not checked: " + ((m && m.reason) || "Bing search is not available today."));
  }
  return lines;
}

function patchMentionsReport() {
  if (typeof buildReportText === "function" && !buildReportText.__mentionsPatched) {
    const origText = buildReportText;
    const patched = function () {
      let text = origText.apply(this, arguments);
      if (typeof text !== "string" || !text) return text;
      const m = (lastResult && lastResult.mentions) || null;
      const block = mentionTextLines(m).join("\n");
      const idx = text.lastIndexOf("\nTop fixes:");
      if (idx >= 0) {
        const before = text.slice(0, idx).replace(/\n+$/, "");
        return before + "\n\n" + block + "\n\n" + text.slice(idx + 1);
      }
      return text + "\n\n" + block;
    };
    patched.__mentionsPatched = true;
    window.buildReportText = patched;
  }

  if (typeof buildReportPayload === "function" && !buildReportPayload.__mentionsPatched) {
    const origPayload = buildReportPayload;
    const patched = function () {
      const out = origPayload.apply(this, arguments);
      if (out) {
        const m = lastResult && lastResult.mentions;
        out.brandMentions = m ? (m.status === "ok" ? {
          status: "ok",
          brand: m.brand,
          domain: m.domain,
          count: m.count,
          source: m.source,
          scannedResults: m.scannedResults,
          sites: (m.sites || []).map((s) => ({ domain: s.domain, title: s.title, url: s.url })),
          notPartOfScore: true,
        } : {
          status: "unavailable",
          reason: m.reason || "Bing search is not available today.",
          notPartOfScore: true,
        }) : null;
      }
      return out;
    };
    patched.__mentionsPatched = true;
    window.buildReportPayload = patched;
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", patchMentionsReport);
} else {
  patchMentionsReport();
}
