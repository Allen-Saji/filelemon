import { inspectImage } from "../compress-image/inspect";
import { checkDimensions } from "../compress-image/limits";
import { openPdf } from "../pdf/media";
import { canvas, exportImage } from "../studio/output";
import { density, pngDensity } from "./density";

export type ImageBounds = {
  width: [number, number];
  height: [number, number];
  ratio: [number, number];
  fit: [number, number];
};

export function withinBounds(
  width: number,
  height: number,
  bounds: ImageBounds,
) {
  return (
    width >= bounds.width[0] &&
    width <= bounds.width[1] &&
    height >= bounds.height[0] &&
    height <= bounds.height[1] &&
    width / height >= bounds.ratio[0] &&
    width / height <= bounds.ratio[1]
  );
}

export type ImageMinimum = { width: number; height: number; dpi: number };

export type Rules = {
  minimum?: ImageMinimum;
  a4?: boolean;
  bounds?: ImageBounds;
  format: string;
  min?: number;
  max?: number;
  width?: number;
  height?: number;
  dpi?: number;
};

export async function inspect(
  file: File,
  signal: AbortSignal,
  checkA4 = false,
) {
  if (!file.size || file.size > 50_000_000)
    throw new Error("Choose a nonempty file up to 50 MB.");
  const header = await file.slice(0, 1024 * 1024).arrayBuffer();
  const signature = new DataView(header);
  if (
    file.size >= 5 &&
    signature.getUint32(0) === 0x25504446 &&
    signature.getUint8(4) === 45
  ) {
    const lifetime = new AbortController();
    const doc = await openPdf(file, AbortSignal.any([signal, lifetime.signal]));
    try {
      const pages = doc.numPages;
      let wrongPage: number | undefined;
      if (checkA4) {
        for (let n = 1; n <= pages; n++) {
          signal.throwIfAborted();
          const page = await doc.getPage(n);
          const { width, height } = page.getViewport({ scale: 25.4 / 72 });
          // Allow PDF writers to round A4 dimensions to whole points.
          if (
            Math.abs(Math.min(width, height) - 210) > 0.5 ||
            Math.abs(Math.max(width, height) - 297) > 0.5
          ) {
            wrongPage = n;
            break;
          }
        }
      }
      return { format: "PDF", size: file.size, pages, wrongPage } as const;
    } finally {
      lifetime.abort();
    }
  }
  if (
    file.size < 4 ||
    (signature.getUint16(0) !== 0xffd8 && signature.getUint32(0) !== 0x89504e47)
  )
    throw new Error(
      "Choose a JPG, still PNG or PDF. Renaming a file does not convert it.",
    );
  const info = await inspectImage(file);
  if (info.type !== "image/jpeg" && info.type !== "image/png")
    throw new Error("Choose a still JPG or PNG.");
  signal.throwIfAborted();
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("Cannot decode this image. Export a fresh copy.");
  });
  const { width, height } = image;
  image.close();
  return {
    format: info.type === "image/jpeg" ? "JPG" : "PNG",
    size: file.size,
    width,
    height,
    dpi: density(header),
  } as const;
}

export type Facts = Awaited<ReturnType<typeof inspect>>;

export function compare(f: Facts, r: Rules) {
  const rows: { text: string; ok?: boolean }[] = [];
  function row(label: string, actual: string, target?: string, ok?: boolean) {
    rows.push({
      text:
        label + ": " + actual + (target ? " (required " + target + ")" : ""),
      ok,
    });
  }
  row(
    "Format",
    f.format,
    r.format,
    r.format ? f.format === r.format : undefined,
  );
  const kb = f.size / 1000;
  const limit =
    r.min !== undefined && r.max !== undefined
      ? r.min + " to " + r.max
      : r.max !== undefined
        ? "up to " + r.max
        : r.min !== undefined
          ? "at least " + r.min
          : "";
  row(
    "Size",
    kb + " KB",
    limit && limit + " KB",
    limit ? kb >= (r.min ?? 0) && kb <= (r.max ?? Infinity) : undefined,
  );
  if (f.format === "PDF") row("Pages", String(f.pages));
  if (r.a4 && f.format === "PDF" && kb <= (r.max ?? Infinity))
    row(
      "Paper",
      f.wrongPage ? "Check page " + f.wrongPage : "A4",
      "A4 on every page",
      !f.wrongPage,
    );
  for (const key of ["width", "height", "dpi"] as const) {
    if (r.bounds && key !== "dpi" && f.format !== "PDF") {
      const [min, max] = r.bounds[key];
      row(
        key === "width" ? "Width" : "Height",
        f[key] + " px",
        min + " to " + max + " px",
        f[key] >= min && f[key] <= max,
      );
      continue;
    }
    const target = r[key];
    if (f.format === "PDF" && !target) continue;
    const label = { width: "Width", height: "Height", dpi: "DPI" }[key];
    const values = key === "dpi" ? f.dpi : [f[key]];
    const unit = key === "dpi" ? "" : " px";
    const actual =
      f.format === "PDF"
        ? "unavailable for PDFs"
        : values
          ? values.join(" x ") + unit
          : "unverified";
    if (r.minimum && f.format !== "PDF") {
      const floor = r.minimum[key];
      row(
        label,
        actual,
        "at least " + floor + unit,
        !!values && values.every((v) => v !== undefined && v >= floor),
      );
      continue;
    }
    row(
      label,
      actual,
      (target && String(target) + unit) || undefined,
      target ? !!values && values.every((v) => v === target) : undefined,
    );
  }
  if (r.bounds && f.format !== "PDF") {
    const ratio = f.width / f.height;
    const [min, max] = r.bounds.ratio;
    row(
      "Aspect ratio",
      String(Number(ratio.toFixed(5))),
      min + " to " + max,
      ratio >= min && ratio <= max,
    );
  }
  return rows;
}

export async function correct(file: File, r: Rules, dpi: number, pad = false) {
  const image = await createImageBitmap(file);
  try {
    const w =
      r.width ??
      Math.max(
        1,
        Math.round((image.width * (r.height ?? image.height)) / image.height),
      );
    const h =
      r.height ?? Math.max(1, Math.round((image.height * w) / image.width));
    checkDimensions(w, h);
    const c = canvas(w, h);
    const png = r.format === "PNG";
    const ctx = c.getContext("2d")!;
    if (!png) {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, w, h);
    }
    const scale = Math.min(w / image.width, h / image.height);
    const dw = image.width * scale,
      dh = image.height * scale;
    ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const { blob } = await exportImage(
      c,
      dpi,
      Math.round((r.min ?? 0) * 1000),
      Math.round((r.max ?? Infinity) * 1000),
      pad,
      !r.width && !r.height,
      png,
    );
    if (png)
      return new File(
        [await pngDensity(blob, dpi)],
        file.name.replace(/\.[^.]+$/, "") + "-fixed.png",
        { type: "image/png" },
      );
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + "-fixed.jpg", {
      type: "image/jpeg",
    });
  } finally {
    image.close();
  }
}
