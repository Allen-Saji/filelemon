import { fitImage } from "../compress-image/encode";
export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function encode(c: HTMLCanvasElement, quality: number, png = false) {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) =>
        b
          ? resolve(b)
          : reject(
              new Error("Cannot encode this image. Try smaller dimensions."),
            ),
      png ? "image/png" : "image/jpeg",
      quality,
    ),
  );
}
// Preserve the compressed scan. Set both density fields in the JFIF marker.
async function density(blob: Blob, dpi: number) {
  const bytes = new Uint8Array(await blob.slice(0, 18).arrayBuffer());
  const jfif =
    bytes[2] === 255 &&
    bytes[3] === 224 &&
    String.fromCharCode(...bytes.slice(6, 10)) === "JFIF";
  const hi = dpi >> 8,
    lo = dpi & 255;
  const header = new Uint8Array([
    255,
    216,
    255,
    224,
    0,
    16,
    74,
    70,
    73,
    70,
    0,
    1,
    1,
    1,
    hi,
    lo,
    hi,
    lo,
    0,
    0,
  ]);
  return new Blob(
    jfif ? [header.slice(0, 18), blob.slice(18)] : [header, blob.slice(2)],
    { type: "image/jpeg" },
  );
}
function addComments(blob: Blob, min: number, max: number) {
  let remaining = Math.max(4, min - blob.size);
  if (remaining > 100000 || blob.size + remaining > max)
    throw new Error("Try a smaller minimum or a larger source.");
  const bytes = new Uint8Array(remaining);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  while (remaining) {
    const length = remaining > 65537 ? 65530 : remaining;
    view.setUint16(offset, 0xfffe);
    view.setUint16(offset + 2, length - 2);
    offset += length;
    remaining -= length;
  }
  return new Blob([blob.slice(0, 20), bytes, blob.slice(20)], {
    type: blob.type,
  });
}
export async function exportImage(
  c: HTMLCanvasElement,
  dpi: number,
  min: number,
  max: number,
  pad: boolean,
  flexible: boolean,
  png: boolean,
) {
  let width = c.width,
    height = c.height;
  if (png)
    return { blob: await encode(c, 1, true), width, height, padded: false };
  const jpg = (source: HTMLCanvasElement, q: number) =>
    encode(source, q).then((b) => density(b, dpi));
  let blob = await jpg(c, max === Infinity && !min ? 0.95 : 1);
  if (blob.size > max && flexible) {
    const result = await fitImage(width, height, max, (w, h) => {
      const copy = canvas(w, h);
      copy.getContext("2d")!.drawImage(c, 0, 0, w, h);
      return (q) => jpg(copy, q);
    });
    ({ blob, width, height } = result);
  } else if (blob.size > max) {
    let low = 0.08,
      high = 1;
    for (let i = 0; i < 8; i++) {
      const q = (low + high) / 2;
      const candidate = await jpg(c, q);
      if (candidate.size <= max) {
        low = q;
        blob = candidate;
      } else high = q;
    }
  }
  if (blob.size > max)
    throw new Error(
      "Cannot fit these dimensions. Raise the maximum KB or reduce the width.",
    );
  const padded = blob.size < min;
  if (padded && !pad)
    throw new Error(
      "The JPG is only " +
        blob.size +
        " bytes. Lower the minimum, increase dimensions or allow JPG comments.",
    );
  return {
    blob: padded ? addComments(blob, min, max) : blob,
    width,
    height,
    padded,
  };
}
