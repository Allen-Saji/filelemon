export const MAX_SIDE = 8192;
export const MAX_PIXELS = 16_000_000;

export function checkDimensions(width: number, height: number) {
  if (!width || !height) throw new Error("The image dimensions could not be read. Export a fresh copy and try again.");
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new Error(`This image is ${width} x ${height} pixels. Resize it to 16 megapixels or less, with neither side above 8,192 pixels, then try again.`);
  }
}
