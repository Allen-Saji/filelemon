import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

const route = "/application-file-checker/";
async function sample(page: Page) {
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 180;
    c.getContext("2d")!.fillRect(20, 30, 90, 10);
    return c.toDataURL().split(",")[1];
  });
  return {
    name: "renamed.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(data, "base64"),
  };
}

test("checks bytes, fixes a signature, verifies download and invalidates stale results", async ({
  page,
}) => {
  await page.goto(route);
  const file = await sample(page);
  await page.getByLabel("Required format").selectOption("JPG");
  await page.getByLabel("Width (px)").fill("140");
  await page.getByLabel("Height (px)").fill("60");
  await page.getByLabel("DPI", { exact: true }).fill("200");
  await page.getByLabel("Max KB").fill("20");
  await page.locator("[type=file]").setInputFiles(file);
  await expect(page.locator("ul")).toContainText("Format: PNG");
  await expect(page.locator(".status")).toHaveAttribute("data-state", "fail");
  await page.locator(".fix").click();
  await expect(page.locator(".result")).toContainText(
    "Copy matches - 140 x 60 px, 200 DPI",
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Download corrected JPG").click(),
  ]);
  await page.locator("[type=file]").setInputFiles(await download.path());
  await expect(page.locator(".status")).toHaveAttribute("data-state", "pass");
  await page.getByLabel("Max KB").fill("0.001");
  await expect(page.locator(".status")).toHaveAttribute("data-state", "fail");
  await expect(page.locator("article a[download][href]")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
});

test("multiple independent rules, inclusive limits and PDF parsing", async ({
  page,
}) => {
  await page.goto(route);
  const file = await sample(page);
  const cards = page.locator("article");
  const first = cards.first();
  await first.locator("[type=file]").setInputFiles(file);
  await expect(first.locator(".status")).toContainText("Enter requirements");
  for (const name of ["min", "max"])
    await first
      .locator("[name=" + name + "]")
      .fill(String(file.buffer.length / 1000));
  await expect(first.locator(".status")).toHaveAttribute("data-state", "pass");
  await page.locator("#add").click();
  const second = cards.nth(1);
  await second.locator("select").selectOption("PDF");
  const doc = await PDFDocument.create();
  doc.addPage();
  await second.locator("[type=file]").setInputFiles({
    name: "copy.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await expect(second.locator(".status")).toHaveAttribute("data-state", "pass");
  await expect(second.locator("ul")).toContainText("Pages: 1");
  await first.locator("[name=min]").fill("999");
  await expect(first.locator(".status")).toContainText("exceeds");
  await expect(second.locator(".status")).toHaveAttribute("data-state", "pass");
  await second.locator(".remove").click();
  await expect(cards).toHaveCount(1);
});

test("unreadable files and missing DPI never pass", async ({ page }) => {
  await page.goto(route);
  await page.locator("[name=dpi]").fill("300");
  const input = page.locator("[type=file]");
  const file = await sample(page);
  await input.setInputFiles({ ...file, buffer: Buffer.from("fake") });
  await expect(page.locator(".status")).toContainText("Renaming");
  const data = file.buffer;
  const pos = data.indexOf("pHYs");
  if (pos > 0)
    file.buffer = Buffer.concat([
      data.subarray(0, pos - 4),
      data.subarray(pos + 17),
    ]);
  await input.setInputFiles(file);
  await expect(page.locator("ul")).toContainText("DPI: unverified");
  await expect(page.locator(".status")).toHaveAttribute("data-state", "fail");
});

test("PNG correction sets both density axes and clears on rule changes", async ({
  page,
}) => {
  await page.goto(route);
  await page.locator("select").selectOption("PNG");
  await page.locator("[name=dpi]").fill("300");
  await page.locator("[type=file]").setInputFiles(await sample(page));
  await page.getByText("Create corrected PNG").click();
  await expect(page.locator(".result")).toContainText("Copy matches");
  await expect(page.locator(".result img")).toHaveJSProperty(
    "naturalWidth",
    320,
  );
  await page.locator("[name=dpi]").fill("200");
  await expect(page.locator("article a[download][href]")).toHaveCount(0);
});

import { unzipSync } from "fflate";
import { readFile } from "node:fs/promises";

test("IBPS kit exports four checked JPGs and rejects stale or duplicate entries", async ({
  page,
}) => {
  await page.goto("/ibps-rrb-xiv-2025/");
  const cards = page.locator("article");
  await expect(cards).toHaveCount(4);
  const file = await sample(page);
  for (const card of await cards.all()) {
    await card.locator("[type=file]").setInputFiles(file);
    await card.locator("[type=checkbox]").check();
    await card.locator(".fix").click();
    await expect(card.locator(".result")).toContainText("Copy matches");
  }
  const name = cards.first().locator("[name=basename]");
  await name.fill("signature");
  await expect(page.locator("#zip")).toBeDisabled();
  await name.fill("../portrait");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#zip").click(),
  ]);
  const files = unzipSync(await readFile(await download.path()));
  expect(Object.keys(files).sort()).toEqual([
    "___portrait.jpg",
    "declaration.jpg",
    "left-thumb.jpg",
    "signature.jpg",
  ]);
  expect(files["signature.jpg"].length).toBe(10000);
  for (const bytes of Object.values(files))
    expect([...bytes.slice(0, 2)]).toEqual([255, 216]);
  await cards.first().locator(".remove").click();
  await expect(page.locator("#zip")).toBeDisabled();
  await expect(page.locator("#progress")).toHaveText("3 of 4 files ready.");
  await expect(cards).toHaveCount(4);
});

test("custom kit preserves original bytes and invalidates on rule change", async ({
  page,
}) => {
  await page.goto(route);
  const file = await sample(page);
  await page.locator("select").selectOption("PNG");
  await page.locator("[type=file]").setInputFiles(file);
  await page.locator("[name=basename]").fill("my-photo");
  await expect(page.locator("a[download]")).toHaveAttribute(
    "download",
    "my-photo.png",
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#zip").click(),
  ]);
  const files = unzipSync(await readFile(await download.path()));
  expect(Buffer.from(files["my-photo.png"])).toEqual(file.buffer);
  await page.locator("[name=max]").fill("0.001");
  await expect(page.locator("#zip")).toBeDisabled();
});

test("SSC only requests a signature and preserves its dimensions", async ({
  page,
}) => {
  await page.goto("/ssc-cgl-2026/");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator("aside")).toContainText("Capture your photo");
  await page.getByLabel("Choose Signature").setInputFiles(await sample(page));
  await page.locator("[type=checkbox]").check();
  await page.locator(".fix").click();
  await expect(page.locator(".result")).toContainText("320 x 180 px");
  await expect(page.locator("#zip")).toBeEnabled();
});

test("JEE validates Class 10 PDF boundaries and optional documents", async ({
  page,
}) => {
  await page.goto("/jee-main-2026/");
  const cards = page.locator("article");
  await expect(cards).toHaveCount(3);
  const doc = await PDFDocument.create();
  doc.addPage();
  const bytes = Buffer.from(await doc.save());
  const file = cards.nth(2).locator("[type=file]");
  for (const size of [49999, 50000, 300000, 300001]) {
    await file.setInputFiles({
      name: "class10.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.concat([bytes, Buffer.alloc(size - bytes.length, 32)]),
    });
    await expect(cards.nth(2).locator(".status")).toHaveAttribute(
      "data-state",
      size < 50000 || size > 300000 ? "fail" : "pass",
    );
  }
  for (const card of [cards.first(), cards.nth(1)]) {
    await card.locator("[type=file]").setInputFiles(await sample(page));
    await card.locator("[type=checkbox]").check();
    await card.locator(".fix").click();
  }
  await file.setInputFiles({
    name: "class10.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([bytes, Buffer.alloc(51000, 32)]),
  });
  await expect(page.locator("#zip")).toBeEnabled();
  await page.locator('[data-extra="identity"]').click();
  await expect(page.locator("#zip")).toBeDisabled();
  await expect(cards).toHaveCount(4);
  await page.getByText("Remove document").click();
  await expect(page.locator("#zip")).toBeEnabled();
});

test("NEET identifies the conflicting ranges and rechecks the selected one", async ({
  page,
}) => {
  await page.goto("/neet-ug-2026/");
  const cards = page.locator("article");
  await expect(cards).toHaveCount(6);
  const hand = cards.nth(2);
  await hand.locator("[type=file]").setInputFiles(await sample(page));
  await expect(hand.locator("ul")).toContainText("suggested 50 to 200 KB");
  await page
    .getByLabel("Hand impression size range")
    .selectOption({ index: 1 });
  await expect(hand.locator("ul")).toContainText("required 10 to 200 KB");
  await page
    .getByLabel("Hand impression size range")
    .selectOption({ index: 2 });
  await expect(hand.locator("ul")).toContainText("required 50 to 300 KB");
});

async function jpg(page: Page, width: number, height: number, size: number) {
  const data = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      return canvas.toDataURL("image/jpeg").split(",")[1];
    },
    [width, height],
  );
  const raw = Buffer.from(data, "base64");
  return {
    name: "input.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.concat([raw, Buffer.alloc(size - raw.length)]),
  };
}

test("UPSC assigns the official filenames to originals and corrected files", async ({
  page,
}) => {
  await page.goto("/upsc-cse-2026/");
  const cards = page.locator("article");
  await cards
    .first()
    .locator("[type=file]")
    .setInputFiles(await jpg(page, 400, 400, 20000));
  await cards
    .last()
    .locator("[type=file]")
    .setInputFiles(await sample(page));
  await cards.last().locator("[type=checkbox]").check();
  await cards.last().locator(".fix").click();
  await expect(cards.last().locator("[name=basename]")).toHaveJSProperty(
    "readOnly",
    true,
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#zip").click(),
  ]);
  const files = unzipSync(await readFile(await download.path()));
  expect(Object.keys(files).sort()).toEqual(["photo.jpg", "signature.jpg"]);
});

test("Kerala PSC enforces exact dimensions and inclusive maximum without a minimum", async ({
  page,
}) => {
  await page.goto("/kerala-psc-otr/");
  for (const [i, h] of [200, 100].entries()) {
    const card = page.locator("article").nth(i);
    const input = card.locator("[type=file]");
    await input.setInputFiles(await jpg(page, 151, h, 30000));
    await expect(card.locator("ul")).toContainText("Check - Width");
    await card.locator(".fix").click();
    await expect(card.locator(".result")).toContainText("150 x " + h + " px");
    await input.setInputFiles(await jpg(page, 150, h, 30001));
    await expect(card.locator("ul")).toContainText("Check - Size");
    await input.setInputFiles(await jpg(page, 150, h, 30000));
    await expect(card.locator(".status")).toHaveAttribute("data-state", "pass");
  }
  await expect(page.locator("#zip")).toBeEnabled();
});

test("GATE checks both pixel ranges and width divided by height", async ({
  page,
}) => {
  await page.goto("/gate-2026/");
  for (const [index, width, height, valid] of [
    [0, 200, 260, true],
    [0, 530, 690, true],
    [0, 199, 260, false],
    [0, 330, 500, true],
    [0, 329, 500, false],
    [0, 445, 500, true],
    [0, 446, 500, false],
    [1, 250, 80, true],
    [1, 580, 180, true],
    [1, 275, 100, true],
    [1, 375, 100, true],
    [1, 376, 100, false],
  ] as const) {
    const card = page.locator("article").nth(index);
    await card
      .locator("[type=file]")
      .setInputFiles(await jpg(page, width, height, 15000));
    await expect(card.locator(".status")).toHaveAttribute(
      "data-state",
      valid ? "pass" : "fail",
    );
  }
  const signature = page.locator("article").last();
  await signature.locator(".fix").click();
  await expect(signature.locator(".result")).toContainText("below the minimum");
  await expect(signature.locator("a[download][href]")).toHaveCount(0);
  await signature.locator("[type=checkbox]").check();
  await signature.locator(".fix").click();
  await expect(signature.locator(".result")).toContainText("540 x 160 px");
});

test("CUET accepts 50 KB signatures and keeps supporting documents optional", async ({
  page,
}) => {
  await page.goto("/cuet-ug-2026/");
  const cards = page.locator("article");
  await expect(cards).toHaveCount(2);
  await cards
    .first()
    .locator("[type=file]")
    .setInputFiles(await jpg(page, 400, 500, 10000));
  const input = cards.nth(1).locator("[type=file]");
  await input.setInputFiles(await jpg(page, 400, 150, 50001));
  await expect(cards.nth(1).locator("ul")).toContainText("Check - Size");
  await input.setInputFiles(await jpg(page, 400, 150, 50000));
  await expect(page.locator("#zip")).toBeEnabled();
  await page.locator('[data-extra="disability"]').click();
  await expect(cards.last().locator(".hint")).toContainText(
    "PDF, 50 to 300 KB",
  );
  await expect(page.locator("#zip")).toBeDisabled();
});

for (const [slug, annexure, clause] of [
  ["sbi-po-2026", "II", ""],
  ["sbi-clerk-2026", "II", ""],
  ["ibps-po-xvi-2026", "III", "J"],
  ["ibps-clerk-xvi-2026", "IV", "K"],
]) {
  test(
    slug + " uses the right declaration and certificate requirements",
    async ({ page }) => {
      await page.goto("/" + slug + "/");
      const cards = page.locator("article");
      await expect(cards).toHaveCount(clause ? 5 : 4);
      await expect(cards.nth(3).locator(".hint")).toContainText(
        "Annexure " + annexure + " in English",
      );
      for (const [i, kb] of [20, 10, 20, 50].entries()) {
        await cards
          .nth(i)
          .locator("[type=file]")
          .setInputFiles(await jpg(page, 300, 180, kb * 1000));
        await expect(cards.nth(i).locator(".status")).toHaveAttribute(
          "data-state",
          "pass",
        );
      }
      if (clause) {
        await expect(page.locator("#zip")).toBeDisabled();
        const input = cards.nth(4).locator("[type=file]");
        const doc = await PDFDocument.create();
        doc.addPage([595, 842]);
        const second = doc.addPage([612, 792]);
        const upload = async () =>
          input.setInputFiles({
            name: "class10.pdf",
            mimeType: "application/pdf",
            buffer: Buffer.from(await doc.save()),
          });
        await upload();
        await expect(cards.nth(4).locator("ul")).toContainText("Check page 2");
        await expect(
          cards.nth(4).locator('a[href="/resize-pdf/"]'),
        ).toBeVisible();
        second.setSize(842, 595);
        await upload();
        await expect(cards.nth(4).locator(".status")).toHaveAttribute(
          "data-state",
          "pass",
        );
        await page
          .getByText("+ Clause " + clause + " (ix) certificate")
          .click();
        await expect(page.locator("#zip")).toBeDisabled();
        await cards.last().locator(".remove").click();
      } else {
        await expect(cards.nth(3).locator(".hint")).toContainText(
          "date of birth",
        );
      }
      await expect(page.locator("#zip")).toBeEnabled();
    },
  );
}

test("Railway NTPC checks signature minima, both DPI axes and the 49 KB ceiling", async ({
  page,
}) => {
  await page.goto("/rrb-ntpc-graduate-2025/");
  const input = page.locator("[type=file]");
  const jpeg = await jpg(page, 140, 60, 30000);
  await input.setInputFiles(jpeg);
  await expect(page.locator(".status")).toHaveAttribute("data-state", "fail");
  await expect(page.locator(".fix")).toBeHidden();
  for (const [w, h, size, y, pass] of [
    [140, 60, 30000, 100, true],
    [139, 60, 30000, 100, false],
    [140, 59, 30000, 100, false],
    [140, 60, 30000, 99, false],
    [140, 60, 29999, 100, false],
    [280, 120, 49000, 200, true],
    [280, 120, 49001, 200, false],
  ] as const) {
    const file = await jpg(page, w, h, size);
    const offset = file.buffer.indexOf("JFIF");
    expect(offset).toBe(6);
    file.buffer[offset + 7] = 1;
    file.buffer.writeUInt16BE(100, offset + 8);
    file.buffer.writeUInt16BE(y, offset + 10);
    await input.setInputFiles(file);
    await expect(page.locator(".status")).toHaveAttribute(
      "data-state",
      pass ? "pass" : "fail",
    );
  }
});
