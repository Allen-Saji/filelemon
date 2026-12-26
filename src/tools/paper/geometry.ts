import type { PDFDocumentProxy } from "pdfjs-dist";
export const papers: Record<string, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
};
export type Box = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };
export type Entry = Box & { text?: string; tick?: boolean };
export type Sheet = { width: number; height: number; rotation: number };
export const mm = 72 / 25.4;
export function target(
  sheet: Sheet,
  dimensions: number[],
  orientation: string,
) {
  const wide =
    orientation === "Match original"
      ? sheet.width > sheet.height
      : orientation === "Landscape";
  const [a, b] = [...dimensions].sort((x, y) => x - y);
  return { width: (wide ? b : a) * mm, height: (wide ? a : b) * mm };
}
export async function measure(
  doc: PDFDocumentProxy,
  n: number,
): Promise<Sheet> {
  const { width, height, rotation } = (await doc.getPage(n)).getViewport({
    scale: 1,
  });
  return { width, height, rotation };
}
export function rect(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}
export function coords(e: PointerEvent, c: HTMLCanvasElement): Point {
  const r = c.getBoundingClientRect();
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  return {
    x: clamp((e.clientX - r.left) / r.width),
    y: clamp((e.clientY - r.top) / r.height),
  };
}
export function checkSize(sheet: Sheet, paper: string) {
  if (!paper) return true;
  const [a, b] = papers[paper];
  return (
    Math.abs(Math.min(sheet.width, sheet.height) / mm - a) <= 1 &&
    Math.abs(Math.max(sheet.width, sheet.height) / mm - b) <= 1
  );
}
