import { defineConfig } from "astro/config";

export default defineConfig({
  site: process.env.SITE_URL || "https://filelemon.com",
  trailingSlash: "always",
  devToolbar: { enabled: false }
});
