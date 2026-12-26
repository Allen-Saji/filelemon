import type { APIRoute } from "astro";
import { catalog as images } from "../tools/studio/catalog";
import { pdfTools } from "../tools/pdf/catalog";
const catalog = [...images, ...pdfTools];
export const GET: APIRoute = ({ site }) =>
  new Response(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      ["/", ...catalog.map((tool) => "/" + tool.slug + "/")]
        .map((path) => "<url><loc>" + new URL(path, site).href + "</loc></url>")
        .join("") +
      "</urlset>",
    { headers: { "Content-Type": "application/xml" } },
  );
