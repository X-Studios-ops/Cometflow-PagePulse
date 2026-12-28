# Cometflow PagePulse

A free website checker by X Studios Ops. Enter a URL and get a clear report across performance, SEO, accessibility, best practices, security headers, sitemap, favicon, Open Graph and broken links. Manual review is a paid option.

## Stack

- HTML, CSS, vanilla JavaScript
- Cloudflare Pages Functions (`functions/api/check.js`)
- No database, no login, no build step

## Files

- `index.html` — page markup
- `style.css` — styles (mobile-first, dark mode)
- `app.js` — client logic (PageSpeed + site check)
- `functions/api/check.js` — serverless site checker
- `README.md` — this file

## Placeholders to fill in

In `app.js` (top of file):

```js
const PSI_API_KEY = "YOUR_PSI_API_KEY";   // Google PageSpeed Insights API key
const CONTACT_LINK = "mailto:cometflowspaceofficial@gmail.com"; // manual review contact
```

- Get a PageSpeed Insights API key from Google Cloud Console (enable "PageSpeed Insights API"). Restrict the key to your domain and that API.
- `CONTACT_LINK` can be a mailto or a contact form URL.

## Run locally

No build step. Serve the folder with any static server, e.g.:

```sh
npx wrangler pages dev .   # runs Pages + Functions locally
```

Or a plain static server for the front end only (the `/api/check` endpoint will not work without Pages Functions):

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
5. Deploy. Pages Functions in `functions/` are deployed automatically.

## What I need from Pratyush

- A Google PageSpeed Insights API key (restricted to the production domain and the PageSpeed Insights API), to replace `YOUR_PSI_API_KEY` in `app.js`.
- Cloudflare Pages deploy access (or a deploy key) to publish the site. If you cannot provide access, the repo is ready and the steps above will publish it.

## Privacy

URLs and results are not stored. Checks run on demand.

## Credit

By Pratyush Ranjan Roul
