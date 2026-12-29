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
