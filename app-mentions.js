/* ============================================================
   Brand mentions section
   Separate from the scored checks. Never changes the score.
   ============================================================ */
const mentionsEl = $("#brandMentions");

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
