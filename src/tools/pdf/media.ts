import type { PDFDocumentProxy } from "pdfjs-dist";
import { inspectImage } from "../compress-image/inspect";
import { decodeImage } from "../compress-image/encode";

export type Item = {
  file: File;
  thumb: HTMLCanvasElement;
  doc?: PDFDocumentProxy;
  page: number;
  turn: number;
};
export function surface(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}
export function bytes(c: HTMLCanvasElement, quality?: number) {
  return new Promise<Uint8Array>((resolve, reject) =>
    c.toBlob(
      (b) => {
        if (!b)
          return reject(
            new Error("Could not encode a page. Try a lower resolution."),
          );
        b.arrayBuffer().then((a) => resolve(new Uint8Array(a)), reject);
      },
      quality === undefined ? "image/png" : "image/jpeg",
      quality,
    ),
  );
}
export async function photo(file: File, edge: number, transparent = false) {
  const info = await inspectImage(file);
  if (!["image/jpeg", "image/png", "image/webp"].includes(info.type))
    throw new Error("Choose a still JPG, PNG or WebP image.");
  const img = await decodeImage(file);
  const scale = Math.min(1, edge / Math.max(img.width, img.height));
  const c = surface(img.width * scale, img.height * scale);
  const ctx = c.getContext("2d")!;
  if (!transparent) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export async function openPdf(file: File, signal: AbortSignal) {
  const [{ getDocument, GlobalWorkerOptions }, { default: worker }] =
    await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
  signal.throwIfAborted();
  GlobalWorkerOptions.workerSrc = worker;
  const root = location.origin + "/pdf-assets/";
  const task = getDocument({
    data: await file.arrayBuffer(),
    standardFontDataUrl: root + "standard_fonts/",
    cMapUrl: root + "cmaps/",
    iccUrl: root + "iccs/",
    wasmUrl: root + "wasm/",
    maxImageSize: 32000000,
    stopAtErrors: true,
  });
  const close = () => {
    void task.destroy().catch(() => {});
  };
  if (signal.aborted) close();
  else signal.addEventListener("abort", close, { once: true });
  try {
    return await task.promise;
  } catch (e) {
    close();
    if ((e as Error).name === "PasswordException")
      throw new Error("This PDF needs a password. Choose an unlocked copy.");
    throw new Error(
      "Cannot read this PDF. Check the file or export a new copy.",
    );
  }
}
export async function render(
  doc: PDFDocumentProxy,
  n: number,
  edge: number,
  turn = 0,
  dpi = Infinity,
) {
  const page = await doc.getPage(n);
  const natural = page.getViewport({ scale: 1 });
  const scale = Math.min(
    edge / Math.max(natural.width, natural.height),
    dpi / 72,
  );
  const viewport = page.getViewport({
    scale,
    rotation: (page.rotate + turn) % 360,
  });
  const c = surface(viewport.width, viewport.height);
  try {
    await page.render({ canvas: c, viewport, background: "white" }).promise;
  } finally {
    page.cleanup();
  }
  return c;
}
export function ranges(input: string, count: number) {
  if (!input.trim()) return Array.from({ length: count }, (_, i) => i + 1);
  const result = new Set<number>();
  for (const part of input.split(",")) {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!match)
      throw new Error("Enter page numbers or ranges, for example 1, 3-5.");
    const first = Number(match[1]),
      last = Number(match[2] || first);
    if (first < 1 || last > count || first > last)
      throw new Error(
        "Choose pages from 1 to " + count + " in ascending ranges.",
      );
    for (let n = first; n <= last; n++) result.add(n);
  }
  return [...result];
}
