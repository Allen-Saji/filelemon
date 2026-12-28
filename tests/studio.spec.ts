import { test, expect } from "@playwright/test";
import { catalog as images } from "../src/tools/studio/catalog";
import {pdfTools} from "../src/tools/pdf/catalog";
const catalog=[...images,...pdfTools];
import { unzipSync } from "fflate";

test("directory search and categories link directly to each tool", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".card")).toHaveCount(catalog.length);
  await page.locator("#query").fill("resize to 20 KB");
  await expect(page.locator('a.card[href="/compress-image/"]')).toBeVisible();
  for (const [query, path] of [
    ["signature background remover", "remove-signature-background"],
    ["image resizer", "resize-image"],
    ["bulk image resizer", "batch-resize"],
    ["resize photo to 50kb", "compress-image"],
  ]) {
    await page.locator("#query").fill(query);
    await expect(page.locator('a.card[href="/' + path + '/"]')).toBeVisible();
  }
  await page.locator("#query").fill("");
  await page.getByRole("button", { name: "Signatures" }).click();
  await expect(page.locator(".card:visible")).toHaveCount(4);
});

test("every tool has a unique static landing page and canonical", async ({
  page,
  request,
}) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const titles = new Set();
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/", ...catalog.map((t) => "/" + t.slug + "/")]) {
    await page.goto(path);
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute("href");
    expect(new URL(canonical!).pathname).toBe(path);
    expect(sitemap).toContain("<loc>" + canonical + "</loc>");
    titles.add(await page.title());
    await expect(page.locator("h1")).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
  }
  expect(titles.size).toBe(catalog.length + 1);
});

for (const t of images.slice(1))
  test(t.slug + " exports a readable result", async ({ page }) => {
    await page.goto("/" + t.slug + "/");
    const src = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 600;
      c.height = 800;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fafafa";
      ctx.fillRect(0, 0, 600, 800);
      ctx.fillStyle = "navy";
      ctx.fillRect(90, 120, 400, 420);
      return c.toDataURL().split(",")[1];
    });
    const sample = {
      name: "sample.png",
      mimeType: "image/png",
      buffer: Buffer.from(src, "base64"),
    };
    const batch = t.slug === "batch-resize";
    await page
      .locator("#source")
      .setInputFiles(batch ? [sample, sample] : sample);
    await expect(page.locator("#run")).toBeEnabled();
    if (await page.locator("#pad").count()) await page.locator("#pad").check();
    if (t.slug === "name-date-photo") {
      await page.locator("#person").fill("Test");
      await page.locator("#date").fill("01/01/2026");
    }
    if (t.slug === "photo-background")
      await page.locator("#colour").selectOption("#449adf");
    await page.locator("#run").click();
    await expect(page.locator("#save")).toBeVisible();
    const out = await page
      .locator("#save")
      .evaluate(async (a: HTMLAnchorElement) => {
        const blob = await (await fetch(a.href)).blob();
        if (blob.type === "application/zip")
          return { zip: Array.from(new Uint8Array(await blob.arrayBuffer())) };
        const bmp = await createImageBitmap(blob);
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.drawImage(bmp, 0, 0);
        return {
          w: bmp.width,
          h: bmp.height,
          size: blob.size,
          pixel: Array.from(ctx.getImageData(0, 0, 1, 1).data),
          dpi: new DataView(await blob.arrayBuffer()).getUint16(14),
        };
      });
    if (batch) {
      expect(Object.keys(unzipSync(new Uint8Array(out.zip!)))).toHaveLength(2);
      return;
    }
    const sizes: Record<string, number[]> = {
      "passport-photo": [413, 531],
      "photo-sheet": [2480, 3508],
      "crop-image": [600, 600],
      "resize-signature": [140, 60],
      "thumb-impression": [240, 240],
      "handwritten-declaration": [800, 400],
      "name-date-photo": [600, 896],
    };
    if (sizes[t.slug]) expect([out.w, out.h]).toEqual(sizes[t.slug]);
    if (t.slug === "remove-signature-background") expect(out.pixel![3]).toBe(0);
    if (t.slug === "photo-background") expect(out.pixel![0]).toBeLessThan(80);
    if (t.slug === "change-dpi") expect(out.dpi).toBe(300);
    if (t.slug === "resize-signature") {
      expect(out.size).toBeGreaterThanOrEqual(10000);
      expect(out.size).toBeLessThanOrEqual(20000);
    }
    if (await page.locator("#dpi").count()) {
      await page.locator("#dpi").fill("175");
      await expect(page.locator("#save")).toBeHidden();
    }
  });

test("mobile size errors recover, presets work and download stays visible under production CSP", async ({
  page,
}) => {
  const { readFileSync } = await import("node:fs");
  const csp = readFileSync("public/_headers", "utf8")
    .split("\n")[1]
    .split(": ")
    .slice(1)
    .join(": ");
  await page.route("**/passport-photo/", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "content-security-policy": csp },
    });
  });
  await page.setViewportSize({ width: 375, height: 720 });
  await page.goto("/passport-photo/");
  await page.locator("#source").setInputFiles("public/lemon-prints.webp");
  await page.getByText("2 x 2 in", { exact: true }).click();
  await page.locator("#min").fill("30");
  await page.locator("#max").fill("20");
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("Minimum KB");
  await page.locator("#min").fill("");
  await page.locator("#max").fill("");
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("600 x 600");
  await expect(page.locator("#save")).toBeInViewport();
  const download = page.waitForEvent("download");
  await page.locator("#save").click();
  expect((await download).suggestedFilename()).toBe("passport-photo.jpg");
});

test("photo sheet downloads retain paper dimensions and 300 DPI on both axes", async ({
  page,
}) => {
  const { readFileSync } = await import("node:fs");
  await page.goto("/photo-sheet/");
  await page.locator("#source").setInputFiles("public/lemon-prints.webp");
  for (const [paper, width, height] of [
    ["A4", 2480, 3508],
    ["4x6", 1200, 1800],
  ] as const) {
    await page.locator("#paper").selectOption(paper);
    await expect(page.locator("#save")).toBeHidden();
    await page.locator("#run").click();
    const pending = page.waitForEvent("download");
    await page.locator("#save").click();
    const jpeg = readFileSync(await (await pending).path());
    expect(jpeg.toString("ascii", 6, 10)).toBe("JFIF");
    expect(jpeg[13]).toBe(1); // Dots per inch
    expect(jpeg.readUInt16BE(14)).toBe(300);
    expect(jpeg.readUInt16BE(16)).toBe(300);
    const dimensions = await page.evaluate(async (data) => {
      const blob = await (await fetch("data:image/jpeg;base64," + data)).blob();
      const image = await createImageBitmap(blob);
      return [image.width, image.height];
    }, jpeg.toString("base64"));
    expect(dimensions).toEqual([width, height]);
  }
});
