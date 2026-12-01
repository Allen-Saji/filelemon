import { prepareSvg } from "./svg";
import { checkDimensions } from "./limits";

// Read a bounded prefix, including metadata before the JPEG frame or PNG pixels.
const HEADER_BYTES = 1024 * 1024;
const damaged = "The image header is incomplete or unreadable. Open the original and export a new JPG or PNG.";
const longHeader = "This image has too much header data to check safely. Export a copy without extra metadata.";

function dimensions(type: "image/jpeg" | "image/png" | "image/webp" | "image/bmp", width: number, height: number) {
  checkDimensions(width, height);
  return { type, width, height };
}

export async function inspectImage(file: File) {
  if (!file.size) throw new Error("This file is empty. Choose the original image or download it again.");
  if (file.size > 50_000_000) throw new Error("This file exceeds 50 MB. Choose a copy that is 50 MB or smaller.");
  const bytes = new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer());
  const view = new DataView(bytes.buffer);
  const incomplete = () => new Error(file.size > bytes.length ? longHeader : damaged);

  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) {
    if (bytes.length < 33 || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) throw new Error(damaged);
    const info = dimensions("image/png", view.getUint32(16), view.getUint32(20));
    for (let pos = 33; pos + 8 <= bytes.length;) {
      const length = view.getUint32(pos);
      const tag = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
      if (pos + 12 + length > file.size) throw new Error(damaged);
      if (tag === "acTL") return { type: "extended" as const };
      if (tag === "IDAT") return info;
      pos += length + 12;
    }
    throw incomplete();
  }

  if (bytes[0] !== 255 || bytes[1] !== 216) {
    // These still formats can use the native encoder without downloading the extended decoder.
    if (bytes[0] === 0x42 && bytes[1] === 0x4d && bytes.length >= 26) {
      const dib = view.getUint32(14, true);
      if (dib === 12) return dimensions("image/bmp", view.getUint16(18, true), view.getUint16(20, true));
      if (dib >= 40) return dimensions("image/bmp", view.getUint32(18, true), Math.abs(view.getInt32(22, true)));
    }
    const code = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
    if (bytes.length >= 30 && code(0) === "RIFF" && code(8) === "WEBP") {
      const kind = code(12);
      if (kind === "VP8 ") return dimensions("image/webp", view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      if (kind === "VP8L") {
        const packed = view.getUint32(21, true);
        return dimensions("image/webp", 1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff));
      }
      // Let the bounded decoder inspect extended WebP containers and their frames.
    }
    const prefix = new TextDecoder().decode(bytes.subarray(0, 2048)).trimStart();
    if ((prefix.startsWith("<") && /<svg(?:\s|>)/i.test(prefix)) || file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) return prepareSvg(file);
    return { type: "extended" as const };
  }
  for (let pos = 2; pos < bytes.length;) {
    if (bytes[pos] !== 255) throw new Error(damaged);
    while (bytes[pos] === 255) pos++;
    if (pos + 3 > bytes.length) throw incomplete();
    const marker = bytes[pos++];
    const length = view.getUint16(pos);
    if (length < 2 || pos + length > file.size || marker === 0xda || marker === 0xd9) throw new Error(damaged);
    if (marker >= 0xc0 && marker <= 0xc2) {
      if (length < 8 || pos + 8 > bytes.length) throw new Error(damaged);
      return dimensions("image/jpeg", view.getUint16(pos + 5), view.getUint16(pos + 3));
    }
    pos += length;
  }
  throw incomplete();
}
