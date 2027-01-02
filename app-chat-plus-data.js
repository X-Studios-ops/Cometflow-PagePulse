/* SiteSage AI chat extras data (Pass F11): integration facts, icons and page links. */
(function () {
  "use strict";

  function lsGet(key) { try { return localStorage.getItem(key) || ""; } catch (e) { return ""; } }

  /* ---------- Integrations picker data ---------- */
  var INTEGRATIONS = [
    {
      id: "gsc", name: "Google Search Console", page: "/search-console",
      does: "shows real search visibility from your verified Search Console sites.",
      data: "clicks, impressions, average position, top queries and top pages for the last 28 days.",
      how: "click Connect and sign in with Google through Composio.",
      connected: function () { return !!lsGet("pp_composio_account_GOOGLE_SEARCH_CONSOLE"); }
    },
    {
      id: "ga", name: "Google Analytics (GA4)", page: "/analytics",
      does: "shows real traffic and sources from your GA4 properties.",
      data: "active users, sessions, views, top pages and top referring sites for the last 28 days.",
      how: "click Connect and sign in with Google through Composio.",
      connected: function () { return !!lsGet("pp_composio_account_GOOGLE_ANALYTICS"); }
    },
    {
      id: "github", name: "GitHub", page: "/github",
      does: "inspects your repository health.",
      data: "default branch, last commit, open issues, open pull requests, latest release, languages, license and README.",
      how: "sign in with GitHub through Composio, or paste a personal access token on the GitHub page.",
      connected: function () { return !!(lsGet("pp_github_token") || lsGet("pp_composio_account_GITHUB")); }
    },
    {
      id: "bing", name: "Bing Webmaster Tools", page: "/bing-webmaster",
      does: "shows how Bing sees and crawls your site.",
      data: "your verified Bing sites, indexed pages, crawled pages and crawl errors.",
      how: "paste your Bing Webmaster API key on the Bing page.",
      connected: function () { return !!lsGet("pp_bing_api_key"); }
    },
    {
      id: "cloudflare", name: "Cloudflare", page: "/cloudflare",
      does: "shows your Cloudflare zone status.",
      data: "zones, zone status, plan and nameservers.",
      how: "paste your Cloudflare API token on the Cloudflare page.",
      connected: function () { return !!lsGet("pp_cloudflare_token"); }
    },
    {
      id: "vercel", name: "Vercel", page: "/vercel",
      does: "shows your Vercel projects and deployments.",
      data: "projects, framework and latest deployment.",
      how: "paste your Vercel token on the Vercel page.",
      connected: function () { return !!lsGet("pp_vercel_token"); }
    },
    {
      id: "netlify", name: "Netlify", page: "/netlify",
      does: "shows your Netlify sites and deploys.",
      data: "sites, state and last publish time.",
      how: "paste your Netlify token on the Netlify page.",
      connected: function () { return !!lsGet("pp_netlify_token"); }
    },
    {
      id: "wordpress", name: "WordPress", page: "/wordpress",
      does: "checks your WordPress site through its REST API.",
      data: "site name, post count and REST API health; signed-in mode uses your application password.",
      how: "enter your WordPress site URL, and optionally your username and application password, on the WordPress page.",
      connected: function () { return !!lsGet("pp_wp_site"); }
    },
    {
      id: "brightlocal", name: "BrightLocal", page: "/brightlocal",
      does: "shows your local SEO locations. It is a paid tool.",
      data: "locations with name, city and country.",
      how: "paste your own BrightLocal API key on the BrightLocal page.",
      connected: function () { return !!lsGet("pp_brightlocal_key"); }
    },
    {
      id: "localfalcon", name: "Local Falcon", page: "/localfalcon",
      does: "checks your Local Falcon account. It is a paid tool.",
      data: "account name, email, plan and credits.",
      how: "paste your own Local Falcon API key on the Local Falcon page.",
      connected: function () { return !!lsGet("pp_localfalcon_key"); }
    },
    {
      id: "slack", name: "Slack alerts", page: "/slack",
      does: "sends site alerts to your Slack channel. It sends alerts only, not site data.",
      data: "no site data; it sends one test alert to your Slack webhook.",
      how: "paste your own Slack Incoming Webhook URL on the Slack page and send a test alert.",
      connected: function () { return !!lsGet("pp_slack_webhook"); }
    },
    {
      id: "discord", name: "Discord alerts", page: "/discord",
      does: "sends site alerts to your Discord channel. It sends alerts only, not site data.",
      data: "no site data; it sends one test alert to your Discord webhook.",
      how: "paste your own Discord webhook URL on the Discord page and send a test alert.",
      connected: function () { return !!lsGet("pp_discord_webhook"); }
    },
    {
      id: "alerts", name: "Email alerts", page: "/alerts",
      does: "will send site alerts by email. It is not available yet (coming soon).",
      data: "no data yet; the feature is coming soon.",
      how: "nothing to connect yet; it is coming soon.",
      connected: function () { return false; }
    },
    {
      id: "telegram", name: "Telegram", page: "/telegram",
      does: "checks your Telegram bot and can send one test message to a chat.",
      data: "bot name, username and bot ID, plus a test message send.",
      how: "paste your Telegram bot token from BotFather on the Telegram page; add a chat ID to send a test message.",
      connected: function () { return !!lsGet("pp_telegram_token"); }
    },
    {
      id: "trello", name: "Trello", page: "/trello",
      does: "checks your Trello account and member details.",
      data: "member name and username.",
      how: "paste your Trello API key and token on the Trello page.",
      connected: function () { return !!(lsGet("pp_trello_key") && lsGet("pp_trello_token")); }
    },
    {
      id: "asana", name: "Asana", page: "/asana",
      does: "checks your Asana account and workspaces.",
      data: "user name, email and workspaces.",
      how: "paste your Asana personal access token on the Asana page.",
      connected: function () { return !!lsGet("pp_asana_token"); }
    },
    {
      id: "clickup", name: "ClickUp", page: "/clickup",
      does: "checks your ClickUp account.",
      data: "user name and email.",
      how: "paste your ClickUp personal API token on the ClickUp page.",
      connected: function () { return !!lsGet("pp_clickup_token"); }
    }
  ];

  var INT_ICONS = {
    gsc: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l4.5 4.5"/><path d="M8 12.5l1.7-2.3 1.5 1.8 1.4-2.6 1.1 3"/>',
    ga: '<path d="M6 18v-6"/><path d="M12 18V6"/><path d="M18 18v-7"/>',
    github: '<circle cx="8" cy="6" r="2"/><circle cx="8" cy="18" r="2"/><circle cx="16" cy="10" r="2"/><path d="M8 8v8"/><path d="M16 12c0 2.4-3 2.4-6 2.4"/>',
    bing: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l4.5 4.5"/><path d="M10 8v5.5l3.5 1.4"/>',
    cloudflare: '<path d="M7 18h10a3.5 3.5 0 0 0 .5-6.97A5 5 0 0 0 8.5 9.5 3.5 3.5 0 0 0 7 18z"/>',
    vercel: '<path d="M5 19L12 7l7 12z"/>',
    netlify: '<path d="M12 3l9 9-9 9-9-9z"/><path d="M12 9v6M9 12h6"/>',
    wordpress: '<circle cx="12" cy="12" r="9"/><path d="M7.5 9l2.3 7 2.2-5 2.3 5 2.2-7"/>',
    brightlocal: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/>',
    localfalcon: '<path d="M5 19L12 7l7 12z"/><circle cx="12" cy="14" r="2"/>',
    slack: '<path d="M9 5a1 1 0 1 0 0-2 1 1 0 1 0 0 2zM15 5a1 1 0 1 0 0-2 1 1 0 1 0 0 2zM5 9a1 1 0 1 0-2 0 1 1 0 0 0 2 0zM5 15a1 1 0 1 0-2 0 1 1 0 0 0 2 0z"/><path d="M9 8h4v2H9zM14 9v4h-2V9zM9 14h4v2H9zM7 9v4h2V9z"/>',
    discord: '<path d="M7 8c1.5-1.3 3.2-2 5-2s3.5.7 5 2"/><path d="M7 8l-1.5 8c1.5 1.3 3.2 2 5 2s3.5-.7 5-2L17 8"/><circle cx="9.5" cy="13" r="1"/><circle cx="14.5" cy="13" r="1"/>',
    alerts: '<path d="M12 3l7 4v5c0 4-2.8 6.8-7 8-4.2-1.2-7-4-7-8V7z"/><path d="M9 12l2 2 4-4"/>',
    telegram: '<path d="M21 4L3 11l6 2 2 6 4-4 5 4z"/><path d="M9 13l12-9"/>',
    trello: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 8v8M15 8v5"/>',
    asana: '<circle cx="12" cy="7" r="2.5"/><circle cx="7" cy="16.5" r="2.5"/><circle cx="17" cy="16.5" r="2.5"/>',
    clickup: '<path d="M4 14l8-8 8 8"/><path d="M8 19l4-4 4 4"/>'
  };

  window.SiteSageChatPlusData = { INTEGRATIONS: INTEGRATIONS, INT_ICONS: INT_ICONS };
})();
