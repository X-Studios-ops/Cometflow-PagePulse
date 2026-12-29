# Cometflow PagePulse

A free website checker by X Studios Ops. Enter a URL and get a clear report across performance, SEO, accessibility, best practices, security headers, HTTPS, mobile, on-page SEO, images, and broken links. Manual review is a paid option.

## Stack

- HTML, CSS, vanilla JavaScript
- Cloudflare Pages Functions (`functions/api/check.js`, `functions/api/psi.js`)
- No database, no login, no build step

## Files

- `index.html` — page markup
- `style.css` — styles (mobile-first, dark mode)
- `app-core.js`, `app-report.js`, `app-ui.js`, `app-github.js`, `app-connect-a.js`, `app-connect-b.js` — client logic (split for reliable delivery)
- `functions/api/check.js` — serverless site checker

## Screenshots

![Desktop](screenshots/desktop.jpg)
![Mobile](screenshots/mobile.jpg)

## What /api/check returns

- Response: HTTP status, TTFB, HTML size, content type
- Redirect chain: number of hops, chain, loop detection
- HTTPS/SSL: final URL is HTTPS, HTTP redirects to HTTPS, certificate valid
- HTTPS certificate: days until expiry, issuer, TLS version (shown as "not checked" with reason where the runtime does not expose them)
- HSTS quality: max-age present and long enough, includeSubDomains, preload
- Security headers: HSTS, CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy
- Caching & compression: Cache-Control, Content-Encoding
- sitemap.xml and favicon presence
- robots.txt presence and whether it blocks the page
- Open Graph title, description, image
- Mobile: viewport meta present and sane
- On-page SEO: title (length), meta description (length), single h1, heading order, canonical, lang, robots noindex
- Language: lang attribute value and whether it looks valid
- Canonical & trailing slash: canonical URL matches final URL or not
- Duplicate tags: counts of title, meta description, canonical, h1
- Images: total count and missing alt text
- Mixed content (HTTP resources on HTTPS page)
- Structured data: count of JSON-LD blocks, their @type names, any block that fails JSON.parse
- Tech signals: server header, CDN headers, analytics/tag managers found in HTML, generator meta tag, framework hints, protocol if visible
- Cookie safety: Set-Cookie entries missing Secure or SameSite
- Broken links on the given page only

## Placeholders to fill in

In `app-core.js` (top of file):

```js
const CONTACT_LINK = "mailto:cometflowspaceofficial@gmail.com"; // manual review contact
```

The PageSpeed API key is **not** in the browser. It is read from the Cloudflare Pages environment variable `PSI_API_KEY` (see below). The key no longer needs a browser referrer restriction because it never reaches the browser.

## Run locally

No build step. Serve the folder with Pages Functions:

```sh
npx wrangler pages dev .   # runs Pages + Functions locally
```

To test the PageSpeed proxy locally, set the env var:

```sh
PSI_API_KEY=your_key npx wrangler pages dev .
```

Or a plain static server for the front end only (the `/api/*` endpoints will not work without Pages Functions):

```sh
npx serve .
```

## Deploy to Cloudflare Pages

1. Push this repo to GitHub (public).
2. In Cloudflare dashboard → Workers & Pages → Create application → Pages → Connect to Git.
3. Select the `Cometflow-PagePulse` repository.
4. Build settings:
   - Framework preset: None
   - Build command: (leave empty)
   - Build output directory: `/` (root)
5. Add an environment variable in the Pages project settings:
   - Name: `PSI_API_KEY`
   - Value: your Google PageSpeed Insights API key
   - (Production and Preview as needed)
6. Deploy. Pages Functions in `functions/` are deployed automatically.

## Report features

- Letter grade badge (A+ to F) next to the overall score with a short human sentence.
- Google search result preview and social card preview from the page's own tags.
- Top 3 quick wins strip and failed audits with All / Serious / Minor filters and search.
- Action row: Save as PDF, Copy report, Share, Download JSON.
- Celebration animation on scores of 90 or above (respects reduced motion).

## Setup needed from Pratyush

- A Google PageSpeed Insights API key, saved as the `PSI_API_KEY` environment variable in Cloudflare Pages (not in the code).

## Privacy

URLs and results are not stored. Checks run on demand.

## Credit

By Pratyush Ranjan Roul

## Bring-your-own-key (AI explain)

The "AI explain this report" card lets the user paste their own Google Gemini or OpenRouter API key. The key is stored in the browser's localStorage only. It is never sent to our server, never logged, and never written into functions/. The browser calls the provider endpoint directly. This is a deliberate tradeoff: it keeps the service free and avoids storing secrets, but the key is visible to anyone with access to that browser profile. Treat it as a low-scope key and remove it when done.

Get a free key:
- Gemini: https://aistudio.google.com/apikey
- OpenRouter: https://openrouter.ai/keys

## GitHub connect

The "Connect GitHub" card accepts a personal access token (fine-grained or classic, read-only). It stays in the browser's localStorage only and calls api.github.com directly. To use it:
1. Go to github.com/settings/tokens.
2. Create a fine-grained or classic token with read-only access to your repositories (and organization repositories you can access).
3. Paste it into the card and click "Save token".

The token is never sent to our server. Remove it from the card when finished.

## Fetchable pages

The "Pages Google can fetch" check samples up to 15 URLs from the sitemap and checks status code, robots.txt blocks for Googlebot, noindex meta or X-Robots-Tag, and canonical pointing elsewhere. It reports how many can be fetched. It is not the number already indexed in Google; that requires a connected Google Search Console account (the "Connect Search Console" button is disabled with "coming next").

## Setup Composio (Pass 6)

The "Connect your accounts" card uses Composio for managed OAuth with Google Search Console, Google Analytics (GA4), and GitHub.

1. Create a free account at https://composio.dev and open the dashboard.
2. Copy your project API key.
3. In Cloudflare Pages → your project → Settings → Environment variables, add:
   - Name: `COMPOSIO_API_KEY`
   - Value: your Composio project API key
   - (Production and Preview as needed)
4. In the Composio dashboard, enable the three toolkits if asked: `GOOGLE_SEARCH_CONSOLE`, `GOOGLE_ANALYTICS`, `GITHUB`. Composio-managed OAuth is available for all three, so no OAuth client setup is needed.
5. Make sure the project API key has permission for: Connected accounts (read/write), Session management (read/write), Session tool execution (write), Proxy execute (legacy) (write). The default project key usually has these.
6. Redeploy (push to main or retry deployment) so the env var is available to Pages Functions.

Environment variables that exist:
- `PSI_API_KEY` — Google PageSpeed Insights key (server side).
- `COMPOSIO_API_KEY` — Composio project key (server side, never in browser code).

Notes:
- The browser stores a random id in localStorage (`pp_composio_user_id`) to identify the user to Composio. Connections are tied to that browser.
- Composio stores the OAuth tokens; this app never sees them.
- If a connection expires, the card shows an error and offers reconnect.
