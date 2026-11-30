import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  workers: 2,
  use: { baseURL: "http://127.0.0.1:4394", channel: process.env.CHROME_CHANNEL },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4394 --ignore-lock",
    url: "http://127.0.0.1:4394/compress-image/",
    reuseExistingServer: false
  }
});
