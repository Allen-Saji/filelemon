import { PDFDocument, degrees } from "pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { render, bytes } from "../pdf/media";
import { fit } from "../pdf/layout";
import { target, type Entry } from "./geometry";
import { overlay, type Mark } from "./marks";

type Options = {
  file: File;
  doc: PDFDocumentProxy;
  key: string;
  page: number;
  all: boolean;
  mark?: Mark;
  entries: Map<number, Entry[]>;
  dimensions: number[];
  orientation: string;
  apply?: (pdf: PDFDocument) => void;
};
export const edge = 2000;
export async function edit(o: Options, progress: (msg: string) => void) {
  const redact = o.key === "redact-pdf",
    resize = o.key === "resize-pdf";
  const original = redact
    ? undefined
    : await PDFDocument.load(await o.file.arrayBuffer(), {
        updateMetadata: false,
      });
  const out = redact || resize ? await PDFDocument.create() : original!;
  o.apply?.(out);
  let total = 0;
  for (let n = 1; n <= o.doc.numPages; n++) {
    progress("Preparing page " + n + " of " + o.doc.numPages);
    const entries = o.entries.get(n) || [];
    const mark = o.all || n === o.page ? o.mark : undefined;
    if (!redact && !resize && !entries.length && !mark) continue;
    const view = (await o.doc.getPage(n)).getViewport({ scale: 1 });
    const { width, height, rotation } = view;
    if (redact) {
      // Never copy PDF objects. Paint opaque pixels before encoding the only image on each page.
      const c = await render(o.doc, n, edge);
      if (entries.length)
        c.getContext("2d")!.drawImage(
          overlay(c.width, c.height, entries),
          0,
          0,
        );
      const data = await bytes(c, 0.94);
      c.width = 0;
      total += data.length;
      if (total > 100000000)
        throw new Error(
          "Output exceeds 100 MB. Split this file into smaller parts first.",
        );
      const img = await out.embedJpg(data);
      out
        .addPage([width, height])
        .drawImage(img, { x: 0, y: 0, width, height });
    } else if (resize) {
      const size = target(view, o.dimensions, o.orientation);
      const page = out.addPage([size.width, size.height]);
      const src = original!.getPage(n - 1);
      if (!src.node.Contents()) continue;
      const [left, bottom, right, top] = view.viewBox;
      const img = await out.embedPage(src, { left, bottom, right, top });
      const fitBox = fit(width, height, size.width, size.height);
      const { width: w, height: h } = fitBox;
      const x = (size.width - w) / 2,
        y = (size.height - h) / 2;
      page.drawPage(img, {
        x: x + ([180, 270].includes(rotation) ? w : 0),
        y: y + ([90, 180].includes(rotation) ? h : 0),
        width: rotation % 180 ? h : w,
        height: rotation % 180 ? w : h,
        rotate: degrees(-rotation),
      });
    } else {
      const k = edge / Math.max(width, height);
      const graphic = overlay(width * k, height * k, entries, mark);
      const img = await out.embedPng(await bytes(graphic));
      graphic.width = 0;
      const [x, y] = view.convertToPdfPoint(0, height);
      const [x2, y2] = view.convertToPdfPoint(width, 0);
      const ratio = Math.hypot(x2 - x, y2 - y) / Math.hypot(width, height);
      out.getPage(n - 1).drawImage(img, {
        x,
        y,
        width: width * ratio,
        height: height * ratio,
        rotate: degrees(rotation),
      });
    }
  }
  progress("Saving PDF...");
  return new Blob(
    [new Uint8Array(await out.save({ updateFieldAppearances: !!o.apply }))],
    { type: "application/pdf" },
  );
}
