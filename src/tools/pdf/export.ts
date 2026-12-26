import { PDFDocument, PageSizes, degrees } from "pdf-lib";
import { bytes, photo, ranges, render, type Item } from "./media";
import { cardBox, fit, stampBox, type Placement } from "./layout";

type Options = {
  key: string;
  limit: number;
  scan: boolean;
  paper: string;
  mm: number;
  range: string;
  dpi: number;
  zip: boolean;
  mark?: HTMLCanvasElement;
  placement: Placement;
  page: number;
  every: boolean;
};
type Progress = (text: string) => void;
const pdf = (data: Uint8Array) =>
  new Blob([new Uint8Array(data)], { type: "application/pdf" });
const load = async (file: File) =>
  PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
const save = (doc: PDFDocument) => doc.save({ updateFieldAppearances: false });
async function pack(files: Record<string, Uint8Array>) {
  const { zipSync } = await import("fflate");
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
    type: "application/zip",
  });
}

async function photos(items: Item[], opt: Options, progress: Progress) {
  const out = await PDFDocument.create();
  const card = opt.key === "id-card-to-pdf";
  const sheet = card ? out.addPage(PageSizes.A4) : undefined;
  for (const [i, item] of items.entries()) {
    progress("Adding photo " + (i + 1) + " of " + items.length);
    const c = await photo(item.file, 3200);
    const img = await out.embedJpg(await bytes(c, 0.94));
    const page =
      sheet ||
      out.addPage(
        opt.paper === "Match image"
          ? [img.width * 0.75, img.height * 0.75]
          : opt.paper === "Letter"
            ? PageSizes.Letter
            : PageSizes.A4,
      );
    const { width: w, height: h } = page.getSize();
    const margin = opt.paper === "Match image" ? 0 : 36;
    const size = fit(img.width, img.height, w - margin, h - margin);
    const box = card
      ? cardBox(img.width, img.height, opt.mm, i)
      : { ...size, x: (w - size.width) / 2, y: (h - size.height) / 2 };
    page.drawImage(img, box);
    c.width = 0;
  }
  return pdf(await save(out));
}

async function compress(item: Item, opt: Options, progress: Progress) {
  const { file, doc } = item;
  if (file.size <= opt.limit)
    return {
      blob: file,
      note: "Original already fits. Metadata is unchanged.",
    };
  const compact = await save(await load(file));
  if (compact.length <= opt.limit)
    return {
      blob: pdf(compact),
      note: "Repacked without converting pages to images.",
    };
  if (!opt.scan)
    throw new Error(
      "Still over the limit. Raise the maximum or allow scan mode to convert pages to images.",
    );
  for (const [edge, q] of [
    [2300, 0.88],
    [1700, 0.77],
    [1300, 0.65],
    [1000, 0.52],
    [760, 0.4],
    [560, 0.33],
  ]) {
    const out = await PDFDocument.create();
    let total = 0;
    for (let n = 1; n <= doc!.numPages; n++) {
      progress(
        "Scan mode / " + edge + " px / page " + n + " of " + doc!.numPages,
      );
      const view = (await doc!.getPage(n)).getViewport({ scale: 1 });
      const c = await render(doc!, n, edge);
      const data = await bytes(c, q);
      c.width = 0;
      total += data.length;
      if (total > opt.limit) break;
      const img = await out.embedJpg(data);
      const { width, height } = view;
      out
        .addPage([width, height])
        .drawImage(img, { x: 0, y: 0, width, height });
    }
    if (total > opt.limit) continue;
    const result = await save(out);
    if (result.length <= opt.limit)
      return {
        blob: pdf(result),
        note:
          "Scan mode / " + edge + " px. Inspect small text before submitting.",
      };
  }
  throw new Error(
    "Could not meet this limit. Choose a larger size or split the PDF first.",
  );
}

async function extract(item: Item, opt: Options, progress: Progress) {
  const asJpg = opt.key === "pdf-to-jpg";
  const selected = ranges(opt.range, item.doc!.numPages);
  const source = asJpg ? undefined : await load(item.file);
  if (source && !opt.zip) {
    const out = await PDFDocument.create();
    for (const p of await out.copyPages(
      source,
      selected.map((n) => n - 1),
    ))
      out.addPage(p);
    return pdf(await save(out));
  }
  const files: Record<string, Uint8Array> = {};
  let total = 0;
  for (const [i, n] of selected.entries()) {
    progress("Exporting " + (i + 1) + " of " + selected.length);
    let data: Uint8Array;
    if (asJpg) {
      const c = await render(item.doc!, n, 4096, 0, opt.dpi);
      data = await bytes(c, 0.92);
      c.width = 0;
      if (selected.length === 1)
        return new Blob([new Uint8Array(data)], { type: "image/jpeg" });
    } else {
      const out = await PDFDocument.create();
      out.addPage((await out.copyPages(source!, [n - 1]))[0]);
      data = await save(out);
    }
    total += data.length;
    if (total > 100000000)
      throw new Error("ZIP exceeds 100 MB. Select fewer pages.");
    files["page-" + String(n).padStart(3, "0") + (asJpg ? ".jpg" : ".pdf")] =
      data;
  }
  return pack(files);
}

async function attest(item: Item, opt: Options, progress: Progress) {
  const out = await load(item.file);
  const img = await out.embedPng(await bytes(opt.mark!));
  for (const [i, page] of out.getPages().entries()) {
    if (!opt.every && i + 1 !== opt.page) continue;
    progress("Marking page " + (i + 1));
    // Convert the visible bottom-left corner through the crop box and page rotation.
    const view = (await item.doc!.getPage(i + 1)).getViewport({ scale: 1 });
    const box = stampBox(view.width, view.height, opt.placement);
    const [x, y] = view.convertToPdfPoint(box.x, box.y + box.height);
    const [right, top] = view.convertToPdfPoint(box.x + box.width, box.y);
    const factor =
      Math.hypot(right - x, top - y) / Math.hypot(box.width, box.height);
    page.drawImage(img, {
      x,
      y,
      width: box.width * factor,
      height: box.height * factor,
      rotate: degrees(view.rotation),
    });
  }
  return pdf(await save(out));
}

export async function generate(
  items: Item[],
  opt: Options,
  progress: Progress,
) {
  const first = items[0];
  switch (opt.key) {
    case "compress-pdf":
      return compress(first, opt, progress);
    case "jpg-to-pdf":
    case "id-card-to-pdf":
      return { blob: await photos(items, opt, progress) };
    case "split-pdf":
    case "pdf-to-jpg":
      return { blob: await extract(first, opt, progress) };
    case "self-attest-pdf":
      return { blob: await attest(first, opt, progress) };
  }
  const out = await PDFDocument.create();
  if (opt.key === "merge-pdf") {
    for (const item of items) {
      progress("Merging " + item.file.name);
      const src = await load(item.file);
      for (const page of await out.copyPages(src, src.getPageIndices()))
        out.addPage(page);
    }
  } else {
    const src = await load(first.file);
    // Copy only the retained pages. One copier lets duplicates share large image streams.
    const copies = await out.copyPages(
      src,
      items.map((item) => item.page - 1),
    );
    for (const [i, item] of items.entries()) {
      const page = copies[i];
      page.setRotation(degrees((page.getRotation().angle + item.turn) % 360));
      out.addPage(page);
    }
  }
  return { blob: pdf(await save(out)) };
}
