// Read a bounded prefix, including metadata before the JPEG frame or PNG pixels.
const HEADER_BYTES = 1024 * 1024;
const MAX_PIXELS = 16_000_000;
const MAX_SIDE = 8192;
const damaged = "The image header is incomplete or unreadable. Open the original and export a new JPG or PNG.";
const longHeader = "This image has too much header data to check safely. Export a copy without extra metadata.";

function dimensions(type: "image/jpeg" | "image/png", width: number, height: number) {
  if (!width || !height) throw new Error(damaged);
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new Error(`This image is ${width} x ${height} pixels. Resize it to 16 megapixels or less, with neither side above 8,192 pixels, then try again.`);
  }
  return { type, width, height };
}

export async function inspectImage(file: Blob) {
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
      if (tag === "acTL") throw new Error("This PNG is animated. Export one frame as a still PNG or JPG and choose that image.");
      if (tag === "IDAT") return info;
      pos += length + 12;
    }
    throw incomplete();
  }

  if (bytes[0] !== 255 || bytes[1] !== 216) {
    throw new Error("This file is not a JPG or PNG. Export a JPG or PNG copy from your photo app, then choose it here.");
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
