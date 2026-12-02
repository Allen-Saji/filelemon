import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const headers = Object.fromEntries(readFileSync("public/_headers", "utf8").trim().split(/\n\s*\n/)[0].split("\n").slice(1).map(line => {
  const at = line.indexOf(":");
  return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
}));

async function openTool(page: Page) {
  // Astro preview serves assets directly. Exercise the policy shipped for the static host.
  await page.route("**/compress-image/", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
  });
  await page.goto("/compress-image/");
  await page.waitForLoadState("networkidle");
}

async function picture(page: Page, width = 800, height = 600, noise = true) {
  const data = await page.evaluate(({ width, height, noise }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    if (noise) {
      const ctx = canvas.getContext("2d")!;
      const pixels = ctx.createImageData(width, height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] = (i * 13) % 251;
        pixels.data[i + 1] = (i * 37) % 239;
        pixels.data[i + 3] = 255;
      }
      ctx.putImageData(pixels, 0, 0);
    }
    return canvas.toDataURL().split(",")[1];
  }, { width, height, noise });
  return { name: "photo.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

test("download analytics requires a user click on a ready result", async ({ page, context, baseURL }) => {
  // Serve the build locally under the origin that enables analytics. Capture every event locally.
  const site = "https://filelemon.com";
  const events: string[] = [];
  await context.route("https://**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin === "https://metrics.filelemon.com") {
      events.push(url.pathname.slice(1));
      await route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": site } });
    } else if (url.origin === site) {
      const response = await route.fetch({ url: new URL(url.pathname, baseURL).href, maxRedirects: 0 });
      await route.fulfill({ response });
    } else {
      await route.abort();
    }
  });
  await page.goto(site + "/compress-image/");
  await expect.poll(() => events).toContain("page_view");
  const download = page.locator("#download");
  await expect(download).toBeHidden();
  await download.dispatchEvent("click");
  await page.locator("#file").setInputFiles(await picture(page, 2, 1, false));
  await expect(download).toBeVisible();
  await download.dispatchEvent("click");
  const saved = page.waitForEvent("download");
  await download.focus();
  await download.press("Enter");
  expect((await saved).suggestedFilename()).toBe("photo.png");
  await page.locator("#clear").click();
  await download.dispatchEvent("click");
  await page.waitForLoadState("networkidle");
  expect(events.sort()).toEqual(["already_fits", "download_clicked", "image_selected", "page_view", "visit"]);
});

test("local download meets the target and reports dimensions at 1 KB", async ({ page, context }) => {
  await openTool(page);
  const image = await picture(page);
  await context.setOffline(true);
  await page.getByText("Custom", { exact: true }).click();
  await page.locator("#custom").fill("1");
  await page.locator("#file").setInputFiles(image);
  await expect(page.locator("#quality-note")).toBeVisible();
  await expect(page.locator("#dimensions")).toContainText(/\d+ x \d+ pixels/);
  await page.getByRole("button", { name: "View actual size" }).click();
  await expect(page.locator("#preview-box")).toHaveClass("actual");
  const event = page.waitForEvent("download");
  await page.locator("#download").click();
  const saved = await event;
  expect(saved.suggestedFilename()).toBe("photo-compressed.jpg");
  const jpeg = readFileSync((await saved.path())!);
  expect(jpeg.length).toBeLessThanOrEqual(1000);
  expect(jpeg.subarray(0, 2)).toEqual(Buffer.from([255, 216]));
  await page.locator("#clear").click();
  await expect(page.locator("#file")).toBeFocused();
  await expect(page.locator("#preview")).not.toHaveAttribute("src", /./);
});

test("invalid targets and file limits show actionable errors and recover", async ({ page }) => {
  await openTool(page);
  await page.getByText("Custom", { exact: true }).click();
  for (const value of ["", "0.5", "-1", "50001"]) {
    await page.locator("#custom").fill(value);
    await expect(page.getByRole("alert")).toContainText("whole number");
    await expect(page.locator("#custom")).toHaveAttribute("aria-invalid", "true");
  }
  await page.getByText("50 KB", { exact: true }).click();
  await page.locator("#file").setInputFiles({ name: "empty.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) });
  await expect(page.getByRole("alert")).toContainText("file is empty");
  await page.locator("#file").setInputFiles(await picture(page, 8300, 1, false));
  await expect(page.getByRole("alert")).toContainText("8,192 pixels");
  await page.locator("#file").setInputFiles({ ...await picture(page, 2, 1, false), name: "misnamed.jpg" });
  await expect(page.locator("#download")).toHaveAttribute("download", "misnamed.png");
  await expect(page.locator("#metadata-note")).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
});

test("worker failure offers recovery without decoding the file a second time", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Worker", { value: class {
      onmessage?: (event: { data: { failed: boolean } }) => void;
      postMessage() { queueMicrotask(() => this.onmessage?.({ data: { failed: true } })); }
      terminate() {}
    } });
  });
  await openTool(page);
  await page.locator("#file").setInputFiles(await picture(page));
  await expect(page.getByRole("alert")).toContainText("re-export");
  await expect(page.locator("#result")).toBeHidden();
});

test("a stuck job can be cancelled and times out after 30 seconds", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "Worker", { value: class { postMessage() {} terminate() {} } });
  });
  await openTool(page);
  const image = await picture(page);
  await page.clock.install();
  await page.locator("#file").setInputFiles(image);
  await page.locator("#cancel").click();
  await expect(page.locator("#status")).toContainText("Cancelled");
  await page.locator("#file").setInputFiles(image);
  await expect(page.locator("#cancel")).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole("alert")).toContainText("timed out");
  await expect(page.locator("#download")).toBeHidden();
});

test("missing worker support uses the local fallback", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "Worker", { value: undefined }));
  await openTool(page);
  await page.locator("#file").setInputFiles(await picture(page));
  await expect(page.locator("#download")).toHaveText("Download JPG");
  await expect(page.locator("#download")).toBeVisible();
});

test("dropping multiple files explains how to recover without navigating away", async ({ page }) => {
  await openTool(page);
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["sample"], "one.png"));
    transfer.items.add(new File(["sample"], "two.png"));
    document.body.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
  });
  await expect(page.getByRole("alert")).toContainText("Pick one image file");
  await expect(page).toHaveURL(/compress-image\/$/);
  await page.locator("#file").setInputFiles(await picture(page, 8, 8, false));
  await expect(page.locator("#metadata-note")).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
});

test("a camera JPEG is checked before either preview or compression", async ({ page }) => {
  await openTool(page);
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4800;
    canvas.height = 3400;
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  const file = { name: "camera.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") };
  for (const value of ["1", "50000"]) {
    await page.getByText("Custom", { exact: true }).click();
    await page.locator("#custom").fill(value);
    await page.locator("#file").setInputFiles(file);
    await expect(page.getByRole("alert")).toContainText("4800 x 3400");
    await expect(page.locator("#preview")).not.toHaveAttribute("src", /./);
  }
});

test("additional image formats decode locally and download as JPEG", async ({ page }) => {
  // Generate small ordinary images, then exercise the deployed browser worker under the production CSP.
  const { ImageMagick, initializeImageMagick, MagickColors, MagickFormat } = await import("@imagemagick/magick-wasm");
  await initializeImageMagick(readFileSync(new URL(import.meta.resolve("@imagemagick/magick-wasm/magick.wasm"))));
  const samples = [MagickFormat.WebP, MagickFormat.Gif, MagickFormat.Bmp, MagickFormat.Tiff,
    MagickFormat.Avif, MagickFormat.Jxl, MagickFormat.Ico, MagickFormat.Psd, MagickFormat.Ppm];
  await openTool(page);
  for (const format of samples) {
    const buffer = ImageMagick.read(MagickColors.Red, 32, 24, image => image.write(format, data => Buffer.from(data)));
    await page.locator("#file").setInputFiles({ name: "sample." + format.toLowerCase(), mimeType: "", buffer });
    await expect(page.locator("#status"), format).toContainText("sample." + format.toLowerCase() + " fits");
    const event = page.waitForEvent("download");
    await page.locator("#download").click();
    const downloaded = await event;
    expect(downloaded.suggestedFilename()).toBe("sample-compressed.jpg");
    const saved = readFileSync((await downloaded.path())!);
    expect(saved.subarray(0,2)).toEqual(Buffer.from([255,216]));
    expect(saved.length).toBeLessThanOrEqual(50000);
    await expect(page.locator("#dimensions")).toHaveText("32 x 24 pixels");
  }
});

test("flat SVG becomes a raster download even if already small", async ({ page }) => {
  await openTool(page);
  const buffer = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><rect width="24" height="16" fill="green"/></svg>');
  await page.locator("#file").setInputFiles({ name: "drawing.svg", mimeType: "image/svg+xml", buffer });
  await expect(page.locator("#download")).toHaveAttribute("download", "drawing-compressed.jpg");
  await expect(page.locator("#dimensions")).toHaveText("24 x 16 pixels");
});

test("the canonical tool and its search and sharing metadata work without JavaScript", async ({ browser, request, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/compress-image/");
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(canonical).toBeTruthy();
    await expect(page.getByRole("heading", {level: 1})).toHaveText("Compress an image.");
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", canonical!);
    const app = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
    expect(app.url).toBe(canonical);
    expect(app.offers.price).toBe("0");
    const preview = new URL((await page.locator('meta[property="og:image"]').getAttribute("content"))!);
    const image = await request.get(preview.pathname);
    expect(image.ok()).toBe(true);
    expect(image.headers()["content-type"]).toContain("image/jpeg");
    expect(await (await request.get("/sitemap.xml")).text()).toContain("<loc>" + canonical + "</loc>");
    expect(await (await request.get("/robots.txt")).text()).toContain(new URL("/sitemap.xml", canonical!).href);
    await page.goto("/");
    await expect(page).toHaveURL(/\/compress-image\/$/);
  } finally { await context.close(); }
});
