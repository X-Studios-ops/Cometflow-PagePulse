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
