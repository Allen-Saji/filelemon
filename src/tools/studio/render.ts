import { checkDimensions } from "../compress-image/limits";
import { canvas } from "./output";
import { clean } from "./effects";

export const field = (id: string) =>
  document.getElementById(id) as HTMLInputElement;
export const value = (id: string) => field(id)?.value || "";
export const num = (id: string) => Number(value(id));

export function render(image: HTMLImageElement, key: string, point: number[]) {
  const sw = image.naturalWidth,
    sh = image.naturalHeight;
  const dpi = num("dpi") || 96;
  const unit =
    ({ in: dpi, cm: dpi / 2.54, mm: dpi / 25.4 } as Record<string, number>)[
      value("unit")
    ] || 1;
  let w = num("width") * unit,
    h = num("height") * unit;
  if (!w && !h && field("width")) throw new Error("Enter a width or height.");
  if (!w) w = h ? (h * sw) / sh : sw;
  if (!h) h = (w * sh) / sw;
  const crop = key === "crop-image" || value("frame") === "crop";
  const zoom = crop ? num("Zoom") / 100 : 1;
  if (key === "crop-image") {
    const scale = Math.min(sw / w, sh / h) / zoom;
    w *= scale;
    h *= scale;
  }
  w = Math.round(w);
  h = Math.round(h);
  const strip =
    key === "name-date-photo" ? Math.max(30, Math.round(w * 0.16)) : 0;
  checkDimensions(w, h + strip);
  const c = canvas(w, h + strip);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, w, h + strip);
  const scale = (crop ? Math.max : Math.min)(w / sw, h / sh) * zoom;
  const x = (w - sw * scale) * (crop ? num("Horizontal") / 100 : 0.5);
  const y = (h - sh * scale) * (crop ? num("Vertical") / 100 : 0.5);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x, y, sw * scale, sh * scale);
  if (strip) {
    ctx.fillStyle = "#181818";
    ctx.textAlign = "center";
    ctx.font = "bold " + Math.floor(strip * 0.36) + "px sans-serif";
    ctx.fillText(value("person"), w / 2, h + strip * 0.42, w * 0.95);
    ctx.fillText(value("date"), w / 2, h + strip * 0.87, w * 0.95);
  }
  if (field("tolerance")) clean(ctx, num("tolerance"), value("colour"), point);
  if (key !== "photo-sheet") return c;
  const a4 = value("paper") === "A4";
  const pw = Math.round(dpi * (a4 ? 210 / 25.4 : 4)),
    ph = Math.round(dpi * (a4 ? 297 / 25.4 : 6));
  checkDimensions(pw, ph);
  const gap = Math.max(2, Math.round(dpi * 0.08));
  const cols = Math.floor((pw - gap) / (w + gap)),
    rows = Math.floor((ph - gap) / (h + gap));
  if (!cols || !rows || cols * rows > 200)
    throw new Error(
      "Choose a photo size that fits 1 to 200 copies on this paper.",
    );
  const sheet = canvas(pw, ph),
    out = sheet.getContext("2d")!;
  out.fillStyle = "white";
  out.fillRect(0, 0, pw, ph);
  out.strokeStyle = "#999";
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const left =
        Math.round((pw - cols * (w + gap) + gap) / 2) + i * (w + gap);
      const top = Math.round((ph - rows * (h + gap) + gap) / 2) + j * (h + gap);
      out.strokeRect(left - 1, top - 1, w + 2, h + 2);
      out.drawImage(c, left, top);
    }
  return sheet;
}
