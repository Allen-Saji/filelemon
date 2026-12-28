import { test, expect, type Page } from "@playwright/test";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const policy = readFileSync("public/_headers", "utf8")
  .split("\n")[1]
  .split(": ")
  .slice(1)
  .join(": ");
test.beforeEach(async ({ page, baseURL }) => {
  await page.route("**/*", async (route) => {
    if (!route.request().url().startsWith(baseURL!)) return route.abort();
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    return route.fulfill({
      response,
      headers: { ...response.headers(), "content-security-policy": policy },
    });
  });
});
async function sample(form = false) {
  const doc = await PDFDocument.create();
  doc.setTitle("Private title");
  const first = doc.addPage([400, 600]);
  first.drawText("Confidential", {
    size: 22,
    x: 55,
    y: 430,
    color: rgb(0.1, 0.1, 0.1),
  });
  if (form) {
    const field = doc.getForm().createTextField("Full name");
    field.addToPage(first, { x: 40, y: 240, width: 260, height: 40 });
    doc
      .getForm()
      .createCheckBox("Confirm")
      .addToPage(first, { x: 40, y: 180, width: 20, height: 20 });
    const ddl = doc.getForm().createDropdown("City");
    ddl.setOptions(["Mumbai", "Delhi"]);
    ddl.addToPage(first, { x: 40, y: 110, width: 100, height: 40 });
  }
  const second = doc.addPage([400, 600]);
  second.setRotation(degrees(90));
  second.drawText("Second page");
  return Buffer.from(await doc.save());
}
async function open(page: Page, slug: string, data?: Buffer) {
  await page.goto("/" + slug + "/");
  await page.locator("#source").setInputFiles({
    name: "form.pdf",
    mimeType: "application/pdf",
    buffer: data || (await sample()),
  });
  await expect(page.locator("#run")).toBeEnabled();
}
async function download(page: Page) {
  await page.locator("#run").click();
  await expect(page.locator("#save")).toBeVisible({ timeout: 8000 });
  const pending = page.waitForEvent("download");
  await page.locator("#save").click();
  return readFileSync(await (await pending).path());
}
async function marks(page: Page) {
  const doc = await PDFDocument.load(await download(page));
  return doc
    .getPages()
    .map((p) => p.node.normalizedEntries().XObject.keys().length);
}
test("protect and unlock through the supplied password only", async ({
  page,
}) => {
  const password = randomUUID();
  await open(page, "protect-pdf");
  await page.locator("#password").fill(password);
  await page.locator("#confirm").fill("different");
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("do not match");
  await page.locator("#confirm").fill(password);
  const protectedFile = await download(page);
  await expect(PDFDocument.load(protectedFile)).rejects.toThrow(/encrypted/i);
  await expect(page.locator("#password")).toHaveValue("");
  await open(page, "unlock-pdf", protectedFile);
  await page.locator("#password").fill("not the password");
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("Unable to unlock");
  await expect(page.locator("#save")).toBeHidden();
  await page.locator("#password").fill(password);
  const plain = await download(page);
  expect((await PDFDocument.load(plain)).getPageCount()).toBe(2);
  await open(page, "extract-text-from-pdf", plain);
  expect((await download(page)).toString()).toContain("Confidential");
});
test("resize preserves text, fits rotated pages and accepts custom dimensions", async ({
  page,
}) => {
  await open(page, "resize-pdf");
  await page.locator("#orientation").selectOption("Match original");
  const a4 = await download(page);
  const pdf = await PDFDocument.load(a4);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28, 1);
  expect(pdf.getPage(1).getWidth()).toBeCloseTo(841.89, 1);
  await page.locator("#paper").selectOption("Custom");
  await page.locator("#w").fill("100");
  await page.locator("#h").fill("150");
  expect(
    (await PDFDocument.load(await download(page))).getPage(0).getHeight(),
  ).toBeCloseTo((150 * 72) / 25.4);
  await open(page, "extract-text-from-pdf", a4);
  const result = (await download(page)).toString();
  expect(result).toContain("Confidential");
  expect(result).toContain("Second page");
});
test("draw, type and upload signatures on specific pages", async ({ page }) => {
  await open(page, "sign-pdf");
  const ink = page.locator("#ink");
  await ink.scrollIntoViewIfNeeded();
  const box = (await ink.boundingBox())!;
  await page.mouse.move(box.x + 12, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 42, { steps: 6 });
  await page.mouse.up();
  expect(await marks(page)).toEqual([1, 0]);
  await page.locator("#style").selectOption("Type");
  await page.locator("#name").fill("Example");
  await page.locator("#forward").click();
  await expect(page.locator("#counter")).toHaveText("2 / 2");
  expect(await marks(page)).toEqual([0, 1]);
  await page.locator("#style").selectOption("Upload");
  await page.locator("#image").setInputFiles("public/lemon-prints.webp");
  await page.locator("#every").check();
  expect(await marks(page)).toEqual([1, 1]);
});
test("watermark all pages or place a logo on one page", async ({ page }) => {
  await open(page, "watermark-pdf");
  await page.locator("#words").fill("Sample");
  expect(await marks(page)).toEqual([1, 1]);
  await page.locator("#style").selectOption("Upload");
  await page.locator("#image").setInputFiles("public/lemon-prints.webp");
  await page.locator("#every").uncheck();
  await page.locator("#view").click();
  expect(await marks(page)).toEqual([1, 0]);
});
test("KYC copy requires a recipient and supports changing the purpose", async ({
  page,
}) => {
  await open(page, "kyc-watermark");
  await page.locator("#run").click();
  await expect(page.locator("#save")).toBeHidden();
  await page.locator("#recipient").fill("Sample organisation");
  await page.locator("#purpose").fill("Verification only");
  expect(await marks(page)).toEqual([1, 1]);
  await page.locator("#date").fill("2026-01-01");
  await expect(page.locator("#save")).toBeHidden();
});
test("native form edits and added date, checkmark and text", async ({
  page,
}) => {
  await open(page, "fill-pdf", await sample(true));
  await page.getByLabel("Full name").fill("Test name");
  await page.getByLabel("Confirm").check();
  await page.getByLabel("City").selectOption("Delhi");
  await page.locator("#value").fill("Notes");
  for (const kind of ["Text", "Date", "Checkmark"]) {
    await page.locator("#entry").selectOption(kind);
    await page.locator("#view").click();
  }
  await expect(page.locator("#count")).toContainText("3 on this page");
  const file = await PDFDocument.load(await download(page));
  expect(file.getForm().getTextField("Full name").getText()).toBe("Test name");
  expect(file.getForm().getCheckBox("Confirm").isChecked()).toBe(true);
  expect(file.getForm().getDropdown("City").getSelected()).toEqual(["Delhi"]);
  expect(file.getPage(0).node.normalizedEntries().XObject.keys().length).toBe(
    1,
  );
});
test("redaction removes original text, metadata and form fields, including on untouched pages", async ({
  page,
}) => {
  await open(page, "redact-pdf", await sample(true));
  const view = page.locator("#view");
  async function cover() {
    await view.scrollIntoViewIfNeeded();
    const b = (await view.boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.05, b.y + b.height * 0.15);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.85, b.y + b.height * 0.36, {
      steps: 4,
    });
    await page.mouse.up();
    await expect(page.locator("#count")).toContainText("1 on");
  }
  await cover();
  await page.locator("#undo").click();
  await expect(page.locator("#count")).toContainText("0 on");
  await cover();
  await page.locator("#review").check();
  const data = await download(page);
  const copy = await PDFDocument.load(data);
  expect(copy.getTitle()).toBeUndefined();
  expect(copy.getForm().getFields()).toHaveLength(0);
  expect(copy.getPageCount()).toBe(2);
  await open(page, "extract-text-from-pdf", data);
  expect(
    await page
      .locator("#view")
      .evaluate(
        (c: HTMLCanvasElement) =>
          c.getContext("2d")!.getImageData(c.width * 0.2, c.height * 0.22, 1, 1)
            .data[0],
      ),
  ).toBeLessThan(5);
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("No selectable text");
  await expect(page.locator("#save")).toBeHidden();
});
test("size checker reports all failures and clears outdated results", async ({
  page,
}) => {
  await open(page, "pdf-size-checker");
  await page.locator("#max-kb").fill("1");
  await page.locator("#max-pages").fill("1");
  await page.locator("#paper").selectOption("A4");
  await page.locator("#run").click();
  for (const message of ["KB limit", "Too many", "outside A4"])
    await expect(page.locator("#feedback")).toContainText(message);
  await expect(page.locator("#dimensions p")).toHaveCount(2);
  await page.locator("#max-kb").fill("200");
  await page.locator("#max-pages").fill("2");
  await page.locator("#paper").selectOption("");
  await page.locator("#run").click();
  await expect(page.locator("#feedback")).toContainText("Passes");
});
test("text extraction respects ranges and clears output", async ({ page }) => {
  await open(page, "extract-text-from-pdf");
  await page.locator("#range").fill("2");
  expect((await download(page)).toString().trim()).toBe("Second page");
  await page.locator("#clear").click();
  await expect(page.locator("#plain")).toHaveValue("");
});

test("preview and exported watermark have visible ink at the chosen opacity", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await open(page, "watermark-pdf");
  // The fixture has white space at the centre of the first page.
  async function darkest() {
    return page.locator("#view").evaluate((c: HTMLCanvasElement) => {
      const pixels = c
        .getContext("2d")!
        .getImageData(
          c.width * 0.3,
          c.height * 0.42,
          c.width * 0.4,
          c.height * 0.16,
        ).data;
      let min = 255;
      for (let i = 0; i < pixels.length; i += 4) min = Math.min(min, pixels[i]);
      return min;
    });
  }
  const preview = await darkest();
  expect(preview).toBeLessThan(200);
  expect(preview).toBeGreaterThan(145);
  const watermarked = await download(page);
  await open(page, "pdf-size-checker", watermarked);
  expect(Math.abs((await darkest()) - preview)).toBeLessThan(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
});
test("private inputs clear on replacement and malformed PDF recovery", async ({
  page,
}) => {
  await open(page, "fill-pdf", await sample(true));
  await page.getByLabel("Full name").fill("Sample entry");
  await page
    .locator("#source")
    .setInputFiles({
      name: "bad.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-not-a-document"),
    });
  await expect(page.locator("#feedback")).toContainText("Cannot read");
  await expect(page.locator("#fields")).toBeEmpty();
  await page
    .locator("#source")
    .setInputFiles({
      name: "again.pdf",
      mimeType: "application/pdf",
      buffer: await sample(),
    });
  await expect(page.locator("#run")).toBeEnabled();
});
