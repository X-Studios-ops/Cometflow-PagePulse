/* Shared helpers for the integrations page. */
const $ = (sel) => document.querySelector(sel);
const GITHUB_TOKEN_STORAGE = "pp_github_token";

function esc(s) {
  if (s == null) return "";
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove("show"), 2200);
}

(function initTheme() {
  const themeToggle = $("#themeToggle");
  if (!themeToggle) return;
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const label = themeToggle.querySelector(".toggle-label");
    const icon = themeToggle.querySelector(".toggle-icon");
    if (label) label.textContent = theme === "dark" ? "Light" : "Dark";
    if (icon) icon.textContent = theme === "dark" ? "☀" : "☾";
    try { localStorage.setItem("theme", theme); } catch (e) {}
  }
  applyTheme(document.documentElement.getAttribute("data-theme") || "dark");
  themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    applyTheme(cur === "dark" ? "light" : "dark");
  });
})();

(function initTabs() {
  const tabs = Array.prototype.slice.call(document.querySelectorAll(".int-tabs a"));
  if (!tabs.length) return;
  function update() {
    const y = window.scrollY + 140;
    let current = null;
    tabs.forEach((a) => {
      const sec = document.querySelector(a.getAttribute("href"));
      if (sec && sec.getBoundingClientRect().top + window.scrollY <= y) current = a;
    });
    tabs.forEach((a) => a.classList.toggle("active", a === current));
  }
  window.addEventListener("scroll", update, { passive: true });
  update();
})();

/* Pass F15: add group-1 communication app tiles to /integrations. */
(function injectCommsTiles() {
  const grid = document.querySelector(".int-grid");
  if (!grid) return;
  if (grid.querySelector('a[href="gmail.html"]')) return;
  const tiles = [
    '<a class="int-tile int-tile--gmail" href="gmail.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="24" height="16" rx="2" /><path d="M4 10l12 8 12-8" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Gmail</span><span class="int-tile-desc">Gmail data through Composio, using the Google account already connected. Coming soon if not enabled yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--outlook" href="outlook.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="24" height="16" rx="2" /><path d="M4 12h24M16 12v12" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Outlook</span><span class="int-tile-desc">Outlook mail and calendar. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--notion" href="notion.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="20" height="20" rx="3" /><path d="M10 22V10l12 12V10" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Notion</span><span class="int-tile-desc">Notion pages and databases. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--jira" href="jira.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4l12 12-12 12L4 16z" /><path d="M16 10v12M10 16h12" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Jira</span><span class="int-tile-desc">Jira issues and projects. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--linear" href="linear.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h20M6 16h14M6 24h8" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Linear</span><span class="int-tile-desc">Linear issues and projects. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>'
  ];
  grid.insertAdjacentHTML("beforeend", tiles.join(""));
})();

/* Pass F16: add group-2 communication app tiles to /integrations. */
(function injectCommsTiles2() {
  const grid = document.querySelector(".int-grid");
  if (!grid) return;
  if (grid.querySelector('a[href="todoist.html"]')) return;
  const tiles = [
    '<a class="int-tile int-tile--todoist" href="todoist.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="20" height="20" rx="4" /><path d="M11 16l3 3 7-7" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Todoist</span><span class="int-tile-desc">Todoist tasks and projects. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--airtable" href="airtable.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 6l10 4-10 4L6 10z" /><path d="M6 14l10 4 10-4" /><path d="M6 18v4l10 4 10-4v-4" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Airtable</span><span class="int-tile-desc">Airtable bases and records. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--monday" href="monday.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="8" width="4" height="16" rx="1" /><rect x="14" y="12" width="4" height="12" rx="1" /><rect x="22" y="6" width="4" height="18" rx="1" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Monday</span><span class="int-tile-desc">Monday boards and items. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--zapier" href="zapier.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 4L8 18h7l-1 10 10-14h-7l1-10z" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Zapier</span><span class="int-tile-desc">Zapier zaps and task runs. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>',
    '<a class="int-tile int-tile--make" href="make.html"><span class="int-tile-icon" aria-hidden="true"><svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="3" /><circle cx="22" cy="10" r="3" /><circle cx="16" cy="22" r="3" /><path d="M12.5 12l2 6M19.5 12l-2 6M13 10h6" /></svg></span><span class="int-tile-body"><span class="int-tile-name">Make</span><span class="int-tile-desc">Make scenarios and runs. Coming soon. No key needed yet.</span></span><span class="int-tile-arrow" aria-hidden="true">→</span></a>'
  ];
  grid.insertAdjacentHTML("beforeend", tiles.join(""));
})();
