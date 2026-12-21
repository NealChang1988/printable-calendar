# Printable Calendar

Static site for printable calendars, planners, and lists. All pages are calculated in the browser. No login and no uploaded form data.

## Commands

```bash
npm ci
npm run lint
npm run typecheck
npm test
SITE_URL=https://printable-calendar-preview.nealchang1988.workers.dev npm run build
npm audit --omit=dev
```

`npm run build` writes `dist/`. Optional `GA4_ID` loads Google Analytics only when a real measurement ID is provided.

## Cloudflare Worker

`wrangler.jsonc` serves `./dist` through `src/worker.js`. Set `NOINDEX=true` on the preview Worker so responses include `X-Robots-Tag: noindex`. `robots.txt` still allows crawling. Do not deploy from this repository task.

## Local preview

```bash
SITE_URL=http://127.0.0.1:4173 npm run build
npm run serve
```
