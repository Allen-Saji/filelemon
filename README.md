# FileLemon

FileLemon compresses JPG and PNG images in the browser. Pick a preset or enter a maximum size in KB, inspect the preview, and download the result. Files that already fit keep their original bytes. Larger images are saved as JPGs, with transparency filled in white. One KB is 1,000 bytes.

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

Each tool gets a page under `src/pages/` and its own browser code under `src/tools/`. The image compressor checks the encoded file size after each pass. It uses an inline worker when supported and falls back to a local canvas. Fonts and artwork ship with the site.

## Supported images and hosting

Use a single still JPG or PNG up to 50 MB, 16 megapixels and 8,192 pixels per side. Files with unusually long headers may require re-export. The result lists the pixel dimensions. Original-file downloads retain embedded metadata.

Serve only the static output over HTTPS. The included `public/_headers` defines the production response headers for hosts supporting that file. On other hosts, configure equivalent HTTP response headers. Keep blob images and workers enabled for local processing. Verify the policy on the actual host before launch.

## Browser tests

Run `npx playwright install chromium` once and then `npm test`. To use an installed Google Chrome, run `CHROME_CHANNEL=chrome npm test`.
