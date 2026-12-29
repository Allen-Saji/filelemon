type Density = [number, number];

function pair(x: number, y: number, factor: number): Density | undefined {
  if (x && y && Number.isFinite(x + y) && factor)
    return [Math.round(x * factor), Math.round(y * factor)];
}

// Only read the primary image directory. Thumbnail resolution is unrelated.
function exif(v: DataView) {
  const little = v.getUint16(0) === 0x4949;
  if (!little && v.getUint16(0) !== 0x4d4d) return;
  const short = (p: number) => v.getUint16(p, little);
  const long = (p: number) => v.getUint32(p, little);
  if (short(2) !== 42) return;
  const start = long(4);
  const count = short(start);
  let x = 0,
    y = 0,
    unit = 2;
  for (let i = 0; i < count; i++) {
    const p = start + 2 + i * 12;
    const tag = short(p);
    if (long(p + 4) !== 1) continue;
    if (tag === 296 && short(p + 2) === 3) unit = short(p + 8);
    if ((tag === 282 || tag === 283) && short(p + 2) === 5) {
      const offset = long(p + 8);
      const value = long(offset) / long(offset + 4);
      if (tag === 282) x = value;
      else y = value;
    }
  }
  return pair(x, y, unit === 2 ? 1 : unit === 3 ? 2.54 : 0);
}

export function density(buffer: ArrayBuffer): Density | undefined {
  const v = new DataView(buffer);
  let found: Density | undefined;
  try {
    if (v.getUint32(0) === 0x89504e47) {
      for (let p = 8; p + 12 <= v.byteLength; p += 12 + v.getUint32(p)) {
        const tag = v.getUint32(p + 4);
        if (tag === 0x49444154) break; // IDAT
        if (
          tag === 0x70485973 &&
          v.getUint32(p) === 9 &&
          v.getUint8(p + 16) === 1
        )
          return pair(v.getUint32(p + 8), v.getUint32(p + 12), 0.0254);
      }
      return;
    }
    for (let p = 2; p + 4 <= v.byteLength && v.getUint8(p) === 255;) {
      while (v.getUint8(p) === 255) p++;
      const marker = v.getUint8(p++);
      const length = v.getUint16(p);
      if (marker === 0xda || length < 2 || p + length > v.byteLength) break;
      let value: Density | undefined;
      if (marker === 224 && length >= 16 && v.getUint32(p + 2) === 0x4a464946) {
        const unit = v.getUint8(p + 9);
        value = pair(
          v.getUint16(p + 10),
          v.getUint16(p + 12),
          unit === 1 ? 1 : unit === 2 ? 2.54 : 0,
        );
      }
      if (marker === 225 && length >= 16 && v.getUint32(p + 2) === 0x45786966)
        value = exif(new DataView(buffer, p + 8, length - 8));
      if (value && found && String(value) !== String(found)) return;
      found = value ?? found;
      p += length;
    }
  } catch {
    return; // Truncated metadata cannot verify a DPI requirement.
  }
  return found;
}

// Canvas encoders may add their own pHYs. Replace it before the first IDAT.
export async function pngDensity(blob: Blob, dpi: number) {
  const bytes = await blob.arrayBuffer();
  const source = new DataView(bytes);
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  view.setUint32(4, 0x70485973);
  view.setUint32(8, Math.round(dpi / 0.0254));
  view.setUint32(12, Math.round(dpi / 0.0254));
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(17, ~crc);
  for (let p = 33; p + 12 <= source.byteLength; p += 12 + source.getUint32(p)) {
    const tag = source.getUint32(p + 4);
    if (tag === 0x70485973 || tag === 0x49444154) {
      const end = tag === 0x70485973 ? p + 12 + source.getUint32(p) : p;
      return new Blob([blob.slice(0, p), chunk, blob.slice(end)], {
        type: "image/png",
      });
    }
  }
  throw new Error("Could not write PNG density.");
}
