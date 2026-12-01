import { checkDimensions } from "./limits";

export async function prepareSvg(file: Blob) {
  if (file.size > 1024 * 1024) throw new Error("This vector is too complex to preview. Export it as a PNG and try again.");
  const doc = new DOMParser().parseFromString(await file.text(), "image/svg+xml");
  const svg = doc.documentElement;
  if (svg.localName !== "svg" || svg.namespaceURI !== "http://www.w3.org/2000/svg")
    throw new Error("This SVG is unreadable. Export a self-contained SVG or PNG.");
  if (svg.querySelector("script, foreignObject, image, feImage, animate, animateTransform, animateMotion, set"))
    throw new Error("This SVG contains embedded or interactive content. Export a flat SVG or PNG.");
  const box = (svg.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const validBox = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
  function length(name: string, fallback: number) {
    const value = svg.getAttribute(name);
    if (!value || value.endsWith("%")) return fallback;
    const match = value.match(/^\s*(\d*\.?\d+)(px|in|cm|mm|pt|pc)?\s*$/i);
    if (!match) throw new Error("Use pixel dimensions or a viewBox in this SVG, or export it as PNG.");
    const factor: Record<string, number> = { px: 1, in: 96, cm: 96/2.54, mm: 96/25.4, pt: 96/72, pc: 16 };
    return Number(match[1]) * factor[(match[2] || "px").toLowerCase()];
  }
  const width = Math.ceil(length("width", validBox ? box[2] : 300));
  const height = Math.ceil(length("height", validBox ? box[3] : 150));
  checkDimensions(width, height);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
  return { type: "svg" as const, width, height, blob };
}
