import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import { unzipSync } from "fflate";
import { pdfTools } from "../src/tools/pdf/catalog";

const csp = readFileSync("public/_headers", "utf8")
  .split("\n")[1]
  .split(": ")
  .slice(1)
  .join(": ");
const picture = {
  name: "photo.webp",
  mimeType: "image/webp",
  buffer: readFileSync("public/lemon-prints.webp"),
};
async function sample(widths = [200, 300, 400], padding = 0) {
  const doc = await PDFDocument.create();
  for (const width of widths) {
    const p = doc.addPage([width, 500]);
    p.drawText("Page " + width, {
      x: 40,
      y: 300,
      size: 20,
      color: rgb(0, 0, 0.5),
    });
    if (width === 300) p.setRotation(degrees(90));
  }
  return {
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([
      Buffer.from(await doc.save()),
      Buffer.alloc(padding, 32),
    ]),
  };
}
test.beforeEach(async ({ page }) => {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "content-security-policy": csp },
    });
  });
});
async function open(page: Page, slug: string) {
  await page.goto("/" + slug + "/");
  await page.locator("#source").setInputFiles(await sample());
  await expect(page.locator("#summary")).toBeVisible();
}
async function output(page: Page) {
  await page.locator("#run").click();
  const save = page.locator("#save");
  await expect(save).toBeVisible();
  const pending = page.waitForEvent("download");
  await save.click();
  return readFileSync(await (await pending).path());
}
async function read(page: Page) {
  return PDFDocument.load(await output(page));
}
test("PDF filter, static tool links and lazy loading", async ({ page }) => {
  const assets: string[] = [];
  page.on("request", (r) => assets.push(r.url()));
  await page.goto("/resize-image/");
  await page.goto("/");
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  await expect(page.locator(".card:visible")).toHaveCount(pdfTools.length);
  for (const t of pdfTools)
    await expect(page.locator('a.card[href="/' + t.slug + '/"]')).toBeVisible();
  for (const [term, path] of [
    ["PDF to JPG", "pdf-to-jpg"],
    ["JPEG to PDF", "jpg-to-pdf"],
    ["compress pdf 1mb", "compress-pdf"],
  ]) {
    await page.locator("#query").fill(term);
    await expect(page.locator(".card:visible")).toHaveCount(1);
    await expect(page.locator(".card:visible")).toHaveAttribute(
      "href",
      "/" + path + "/",
    );
  }
  await page.goto("/compress-pdf/");
  expect(assets.some((a) => /\/(pdf\.|export\.|pdf-assets\/)/.test(a))).toBe(
    false,
  );
});
test("merge in changed order and preserve page rotation", async ({ page }) => {
  await open(page, "merge-pdf");
  await page.locator("#source").setInputFiles(await sample([600]));
  await page.getByText("Earlier", { exact: true }).click();
  const pages = (await read(page)).getPages();
  expect(pages.map((p) => p.getWidth())).toEqual([600, 200, 300, 400]);
  expect(pages[2].getRotation().angle).toBe(90);
});
test("split custom ranges, reject invalid pages and export individual files", async ({
  page,
}) => {
  await open(page, "split-pdf");
  await page.locator("#next").click();
  await expect(page.locator("#current")).toHaveText("2 / 3");
  await page.locator("#ranges").fill("1-4");
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("1 to 3");
  await page.locator("#ranges").fill("3,1");
  expect((await read(page)).getPages().map((p) => p.getWidth())).toEqual([
    400, 200,
  ]);
  await page.locator("#mode").selectOption("zip");
  await expect(page.locator("#save")).toBeHidden();
  const files = unzipSync(await output(page));
  expect(Object.keys(files)).toHaveLength(2);
  expect((await PDFDocument.load(files["page-003.pdf"])).getPageCount()).toBe(
    1,
  );
});
test("organize pages, including independent duplicate rotations", async ({
  page,
}) => {
  await open(page, "organize-pdf");
  const tiles = page.locator(".tile");
  await tiles.first().getByText("Copy").click();
  await tiles.nth(1).getByText("Rotate").click();
  await tiles.nth(2).getByText("Remove").click();
  if (test.info().project.use.hasTouch) {
    await tiles.last().getByText("Earlier").tap();
    await tiles.nth(1).getByText("Earlier").tap();
  } else {
    await tiles.last().dragTo(tiles.first());
  }
  const pages = (await read(page)).getPages();
  expect(pages.map((p) => [p.getWidth(), p.getRotation().angle])).toEqual([
    [400, 0],
    [200, 0],
    [200, 90],
  ]);
});
test("PDF to JPG produces a single JPG or multiple JPGs", async ({ page }) => {
  await open(page, "pdf-to-jpg");
  await page.locator("#ranges").fill("2");
  const data = await output(page);
  expect(data.readUInt16BE()).toBe(0xffd8);
  await page.locator("#ranges").fill("1-3");
  const files = unzipSync(await output(page));
  expect(Object.keys(files)).toHaveLength(3);
  expect(files["page-002.jpg"]).toEqual(new Uint8Array(data));
});
test("compressor honors size, opt-in and impossible limits", async ({
  page,
}) => {
  await page.goto("/compress-pdf/");
  const source = await sample([200, 300, 400], 10000);
  await page.locator("#source").setInputFiles(source);
  expect(await output(page)).toEqual(source.buffer);
  await page.locator("#limit").fill("5");
  expect((await output(page)).length).toBeLessThanOrEqual(5000);
  await page.locator("#limit").fill("1");
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("allow scan mode");
  await page.locator("#scan").check();
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("Could not meet");
  await expect(page.locator("#save")).toBeHidden();
});
test("photos to PDF and scan compression", async ({ page }) => {
  await page.goto("/jpg-to-pdf/");
  const photos = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 1100;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#194364";
    ctx.font = "bold 23px sans-serif";
    for (let i = 0; i < 35; i++)
      ctx.fillText("FileLemon photo test / line " + i, 40, 40 + i * 30);
    return ["image/jpeg", "image/png"].map(
      (type) => c.toDataURL(type).split(",")[1],
    );
  });
  await page
    .locator("#source")
    .setInputFiles(
      photos.map((b, i) => ({
        name: i ? "back.png" : "front.jpg",
        mimeType: i ? "image/png" : "image/jpeg",
        buffer: Buffer.from(b, "base64"),
      })),
    );
  const data = await output(page);
  const doc = await PDFDocument.load(data);
  expect(doc.getPageCount()).toBe(2);
  expect(doc.getPage(0).getWidth()).toBeCloseTo(595.28);
  await page.goto("/compress-pdf/");
  await page.locator("#source").setInputFiles({
    name: "photos.pdf",
    mimeType: "application/pdf",
    buffer: data,
  });
  await page.locator("#scan").check();
  await page.locator("#limit").fill("100");
  const smaller = await output(page);
  expect(smaller.length).toBeLessThanOrEqual(100000);
  expect((await PDFDocument.load(smaller)).getPageCount()).toBe(2);
  await expect(page.locator("#feedback")).toContainText("Scan mode");
});
test("ID front and back share one A4 sheet on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto("/id-card-to-pdf/");
  await page.locator("#source").setInputFiles(picture);
  await expect(page.locator("#summary")).toHaveText("1 of 2 sides");
  await expect(page.locator("#source")).toBeEnabled();
  await expect(page.locator("#run")).toBeDisabled();
  await page.locator("#source").setInputFiles(picture);
  await expect(page.locator("#layout")).toBeVisible();
  const doc = await read(page);
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getPage(0).getHeight()).toBeCloseTo(841.89);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
});
test("attest one rotated page or every page and clear private data", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await open(page, "self-attest-pdf");
  await page.locator("#signature").setInputFiles(picture);
  await expect(page.locator("#run")).toBeEnabled();
  await page.locator("#page").selectOption("2");
  await expect(page.locator("#mobile-preview #layout")).toBeVisible();
  await expect(page.locator("#page")).toBeEnabled();
  const marks = (doc: PDFDocument) =>
    doc.getPages().map((p) => p.node.normalizedEntries().XObject.keys().length);
  expect(marks(await read(page))).toEqual([0, 1, 0]);
  await page.locator("#every").check();
  expect(marks(await read(page))).toEqual([1, 1, 1]);
  await page.locator("#clear").click();
  await expect(page.locator("#save")).toBeHidden();
  await expect(page.locator("#signature")).toHaveValue("");
});
test("reject damaged files and recover", async ({ page }) => {
  await page.goto("/split-pdf/");
  await page.locator("#source").setInputFiles({
    name: "bad.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("broken"),
  });
  await expect(page.locator("#feedback")).toContainText("Cannot read");
  await page.locator("#source").setInputFiles(await sample());
  await expect(page.locator("#run")).toBeEnabled();
});

test("PDF pages expose distinct metadata, working static links and no dependency on JavaScript for discovery", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    const descriptions = new Set<string>();
    for (const t of pdfTools) {
      await page.goto("/" + t.slug + "/");
      const canonical = await page
        .locator('link[rel="canonical"]')
        .getAttribute("href");
      const app = JSON.parse(
        await page.locator('script[type="application/ld+json"]').innerText(),
      );
      expect(app.url).toBe(canonical);
      expect(app.name).toBe(t.title);
      const description = await page
        .locator('meta[name="description"]')
        .getAttribute("content");
      expect(description).toBeTruthy();
      descriptions.add(description!);
      await expect(page.locator(".links a")).toHaveCount(pdfTools.length-1);
      await expect(page.locator(".help")).toContainText(t.guide);
    }
    expect(descriptions.size).toBe(pdfTools.length);
  } finally {
    await context.close();
  }
});
