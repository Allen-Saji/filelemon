import { surface } from "../pdf/media";
import { fit } from "../pdf/layout";
import { coords, type Entry, type Point } from "./geometry";
export function drawInk(c: HTMLCanvasElement, changed: () => void) {
  let start: Point | undefined;
  const ctx = c.getContext("2d")!;
  ctx.strokeStyle = "#152b4c";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  c.onpointerdown = (e) => {
    start = coords(e, c);
    c.setPointerCapture(e.pointerId);
  };
  c.onpointermove = (e) => {
    if (!start || !c.hasPointerCapture(e.pointerId)) return;
    const next = coords(e, c);
    ctx.beginPath();
    ctx.moveTo(start.x * c.width, start.y * c.height);
    ctx.lineTo(next.x * c.width, next.y * c.height);
    ctx.stroke();
    start = next;
    changed();
  };
  c.onlostpointercapture = () => {
    start = undefined;
  };
}
export function label(lines: string[], signature: boolean) {
  const c = surface(1400, signature ? 300 : lines.length * 160);
  const ctx = c.getContext("2d")!;
  const font = signature ? "italic 190px cursive" : "bold 120px sans-serif";
  ctx.font = font;
  const longest = Math.max(...lines.map((line) => ctx.measureText(line).width));
  c.width = Math.min(1400, Math.ceil(longest) + 60);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = font;
  ctx.fillStyle = signature ? "#183459" : "#253342";
  lines.forEach((line, i) =>
    ctx.fillText(
      line,
      c.width / 2,
      ((i + 0.5) * c.height) / lines.length,
      c.width - 36,
    ),
  );
  return c;
}
export type Mark = {
  image: HTMLCanvasElement;
  angle: number;
  opacity: number;
  size: number;
  x: number;
  y: number;
};
export function overlay(
  width: number,
  height: number,
  entries: Entry[],
  mark?: Mark,
) {
  const c = surface(width, height),
    ctx = c.getContext("2d")!;
  if (mark) {
    const { image, angle, opacity, size, x, y } = mark;
    const theta = (angle * Math.PI) / 180,
      cos = Math.abs(Math.cos(theta)),
      sin = Math.abs(Math.sin(theta));
    const w = image.width * cos + image.height * sin,
      h = image.height * cos + image.width * sin;
    const fitted = fit(w, h, (width * size) / 100, height * 0.98);
    const scale = fitted.width / w;
    const center = (v: number, full: number, extent: number) =>
      Math.max(extent / 2, Math.min(full - extent / 2, (full * v) / 100));
    ctx.save();
    ctx.translate(
      center(x, width, fitted.width),
      center(y, height, fitted.height),
    );
    ctx.rotate(theta);
    ctx.scale(scale, scale);
    ctx.globalAlpha = opacity;
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    ctx.restore();
  }
  for (const entry of entries) {
    const x = entry.x * width,
      y = entry.y * height,
      w = entry.w * width,
      h = entry.h * height;
    ctx.fillStyle = "#172940";
    ctx.textBaseline = "top";
    if (entry.tick) {
      ctx.lineWidth = Math.max(2, h / 8);
      ctx.strokeStyle = "#172940";
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.5);
      ctx.lineTo(x + w * 0.35, y + h * 0.85);
      ctx.lineTo(x + w, y);
      ctx.stroke();
    } else if (entry.text) {
      ctx.font = h * 0.8 + "px sans-serif";
      ctx.fillText(entry.text, x, y, w);
    } else {
      ctx.fillStyle = "black";
      ctx.fillRect(
        Math.floor(x),
        Math.floor(y),
        Math.ceil(x + w) - Math.floor(x),
        Math.ceil(y + h) - Math.floor(y),
      );
    }
  }
  return c;
}
