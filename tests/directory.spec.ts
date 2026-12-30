import { test, expect } from "@playwright/test";
import { presets } from "../src/tools/checker/presets";

test("default listings and generic searches exclude exam pages", async ({ page }) => {
  await page.goto("/");
  const visible = page.locator(".card:visible");
  const query = page.getByRole("searchbox");
  const examLinks = page.locator(
    [...presets.map(p => p.slug), "india-exams"].map(s => `a[href="/${s}/"]`).join(","),
  );
  for (const [label, count] of [["All tools", 34], ["Applications", 8]] as const) {
    await page.getByRole("button", { name: label }).click();
    await expect(visible).toHaveCount(count);
    await expect(page.locator('a[href="/application-file-checker/"]')).toBeVisible();
    await expect(examLinks).toHaveCount(0);
    for (const term of ["photo", "signature", "application", "PDF"]) {
      await query.fill(term);
      await expect(visible.first()).toBeVisible();
      await expect(examLinks).toHaveCount(0);
    }
    await query.fill("SSC CGL signature size");
    await expect(visible).toHaveCount(1);
    await expect(visible).toHaveAttribute("href", "/ssc-cgl-2026/");
    await query.clear();
    await expect(visible).toHaveCount(count);
    await expect(examLinks).toHaveCount(0);
  }
});

test("specific exam searches respect the exam, role and year", async ({ page }) => {
  await page.goto("/");
  const query = page.getByRole("searchbox");
  const visible = page.locator(".card:visible");
  for (const [term, slug] of [
    ...presets.map(p => [p.name, p.slug]),
    ["NEET photo size", "neet-ug-2026"],
    ["railway rrb signature", "rrb-ntpc-graduate-2025"],
    ["Indian exams", "india-exams"],
    ["SSC CGL 2027", "india-exams"],
    ["JEE Main photo", "jee-main-2026"],
  ]) {
    await query.fill(term);
    await expect(visible).toHaveCount(1);
    await expect(visible).toHaveAttribute("href", "/" + slug + "/");
  }
  await query.fill("rrb");
  await expect(visible).toHaveCount(2);
  await query.fill("IBPS RRB");
  await visible.click();
  await expect(page).toHaveURL(/\/ibps-rrb-xiv-2025\/$/);
});

test("static links connect the custom checker, directory and all exam pages", async ({ request }) => {
  const checker = await (await request.get("/application-file-checker/")).text();
  expect(checker).toContain('href="/india-exams/"');
  const hub = await (await request.get("/india-exams/")).text();
  for (const { slug } of presets) {
    const href = `href="/${slug}/"`;
    expect(checker).not.toContain(href);
    expect(hub.split(href)).toHaveLength(2);
  }
});
