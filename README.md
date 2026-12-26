# FileLemon

FileLemon prepares photos and signatures in your browser. Browse the tools at `/` or open a tool directly.

- Resize or crop images, convert to JPG, set print density and prepare photo sheets.
- Prepare signatures, thumb impressions and declarations. Use the dimensions and file limits in your application notice. Sample values are editable.
- Remove light paper from signatures or replace a connected area of plain colour in a photo.
- Resize up to 20 images at once and download a ZIP. Combined JPG output is limited to 100 MB.

The editors create still copies. Check the preview before submitting. Optional JPG comments can increase file size to meet a minimum without improving image quality.

## Image compressor

Open `/compress-image/` for a maximum KB limit. Pick a preset or enter a maximum size in KB, inspect the preview, and download the result. Still JPGs and PNGs that already fit keep their original bytes. Other formats are converted to still JPGs. Larger images are saved as JPGs, with transparency filled in white. One KB is 1,000 bytes.

## Run locally

Use the Node version in `.nvmrc`.

```sh
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

Open `/compress-image/` or the home page. The static production build is in `dist/`. Set `SITE_URL` before building to change the canonical origin and sitemap links.

## Source layout

The static route `src/pages/[tool].astro` builds the editor pages from `src/tools/studio/catalog.ts`. The directory and sitemap use the same catalog. The original compressor has a separate page and controller. The image compressor checks the encoded file size after each pass. It uses an inline worker when supported and falls back to a local canvas. Fonts and artwork ship with the site.

## Supported images and hosting

JPG, PNG, WebP, BMP, flat SVG and a lazily loaded ImageMagick WASM worker cover common photo, animation, icon, scan, camera and layered formats. The extended decoder uses the first available image and requires network access on first use. Each input supports up to 50 MB, 16 megapixels and 8,192 pixels per side. Files with unusually long headers may require re-export. The result lists the pixel dimensions. Original-file downloads retain embedded metadata.

Serve only the static output over HTTPS. The included `public/_headers` defines the production response headers for hosts supporting that file. On other hosts, configure equivalent HTTP response headers. Keep blob images and workers enabled for local processing. Verify the policy on the actual host before launch.

## Browser tests

Run `npx playwright install chromium` once and then `npm test`. To use an installed Google Chrome, run `CHROME_CHANNEL=chrome npm test`.

## Cloudflare hosting and usage counts

The public site runs on Workers Static Assets at <https://filelemon.com/>. With an authorized Cloudflare CLI session, run `npm run deploy:site` to publish the static build. The canonical origin is https://filelemon.com. The www hostname redirects to the apex.

Only the standalone compressor sends usage counts. The separate `filelemon-metrics` Worker runs `cloudflare/collector.mjs` with a D1 binding named `DB` and a `SITE_ORIGIN` variable equal to the site's HTTPS origin. The metrics hostname is https://metrics.filelemon.com. PREVIOUS_SITE_ORIGIN also permits the original Workers hostname during migration. Apply `cloudflare/analytics.sql` to the `filelemon-analytics` database. The collector accepts fixed event names with empty POST bodies. The database stores only UTC date, event name and count.

Open the database's Studio in Cloudflare and select `totals` for lifetime counts or `daily_counts` for the daily breakdown. A visit starts in a browser tab when there is no previous action or after 30 minutes of inactivity. A reload counts another page view. Download clicks count requests to save a file. A completed compression counts each successful run, including a changed size target. Blocked or offline analytics may undercount activity.
