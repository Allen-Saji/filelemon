import { surface } from "./media";

export const A4: [number, number] = [595.28, 841.89];
export function fit(w: number, h: number, width: number, height: number) {
  const ratio = Math.min(width / w, height / h);
  return { width: w * ratio, height: h * ratio };
}
export function cardBox(w: number, h: number, mm: number, index: number) {
  const size = fit(w, h, (mm * 72) / 25.4, A4[1] / 2 - 60);
  return {
    ...size,
    x: (A4[0] - size.width) / 2,
    y: A4[1] * (index ? 0.25 : 0.75) - size.height / 2,
  };
}
export type Placement = { x: number; y: number; size: number };
export function stampBox(w: number, h: number, p: Placement) {
  const size = fit(800, 340, (w * p.size) / 100, h * 0.9);
  return {
    ...size,
    x: ((w - size.width) * p.x) / 100,
    y: ((h - size.height) * p.y) / 100,
  };
}
export function stamp(
  signature: HTMLCanvasElement | undefined,
  label: string,
  date: string,
) {
  const c = surface(800, 340),
    ctx = c.getContext("2d")!;
  if (signature) {
    const size = fit(signature.width, signature.height, 780, 194);
    ctx.drawImage(
      signature,
      (800 - size.width) / 2,
      100 - size.height / 2,
      size.width,
      size.height,
    );
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#102342";
  ctx.font = "bold 55px sans-serif";
  ctx.fillText(label, 400, 262, 780);
  ctx.font = "46px sans-serif";
  ctx.fillText(date.split("-").reverse().join("/"), 400, 322, 780);
  return c;
}
