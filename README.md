# Cometflow PagePulse

A free website checker by X Studios Ops. Enter a URL and get a clear report across performance, SEO, accessibility, best practices, security headers, HTTPS, mobile, on-page SEO, images, and broken links. Manual review is a paid option.

## Stack

- HTML, CSS, vanilla JavaScript
- Cloudflare Pages Functions (`functions/api/check.js`, `functions/api/psi.js`)
- No database, no login, no build step

## Files

- `index.html` — page markup
- `style.css` — styles (mobile-first, dark mode)
- `app.js` — client logic (PageSpeed proxy + site check)
- `functions/api/check.js` — serverless site checker
- `functions/api/psi.js` — PageSpeed Insights proxy (key from env)
- `README.md` — this file

## What /api/check returns

- Response: HTTP status, TTFB, HTML size, content type
- Redirect chain: number of hops, chain, loop detection
- HTTPS/SSL: final URL is HTTPS, HTTP redirects to HTTPS, certificate valid
- Security headers: HSTS, CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy
- Caching & compression: Cache-Control, Content-Encoding
- sitemap.xml and favicon presence
- robots.txt presence and whether it blocks the page
- Open Graph title, description, image
- Mobile: viewport meta present and sane
- On-page SEO: title (length), meta description (length), single h1, heading order, canonical, lang, robots noindex
- Images: total count and missing alt text
- Mixed content (HTTP resources on HTTPS page)
- Broken links on the given page only

## Placeholders to fill in

In `app.js` (top of file):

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

## What I need from Pratyush

- A Google PageSpeed Insights API key, saved as the `PSI_API_KEY` environment variable in Cloudflare Pages (not in the code).
- Cloudflare Pages deploy access (or a deploy key) to publish the site. If you cannot provide access, the repo is ready and the steps above will publish it.

## Privacy

URLs and results are not stored. Checks run on demand.

## Credit

By Pratyush Ranjan Roul
