// Both the worker and the main-thread fallback use the same byte-limit search.
export async function fitImage(
  width: number,
  height: number,
  limit: number,
  render: (width: number, height: number) => (quality: number) => Promise<Blob>
): Promise<Blob> {
  let scale = Math.min(1, 4096 / Math.max(width, height));
  for (;;) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const encode = render(w, h);
    const smallest = await encode(0.55);
    if (smallest.size <= limit) {
      let best = smallest;
      let low = 0.55;
      let high = 0.94;
      for (let i = 0; i < 5; i++) {
        const quality = i === 0 ? high : (low + high) / 2;
        const candidate = await encode(quality);
        if (candidate.size <= limit) {
          best = candidate;
          low = quality;
          if (quality === high) break;
        } else {
          high = quality;
        }
      }
      return best;
    }
    if (w === 1 && h === 1) throw new Error("Try a larger size limit.");
    scale *= Math.min(0.8, Math.sqrt(limit / smallest.size));
  }
}

export async function imageType(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return "image/png";
  throw new Error("Choose a JPG or PNG image.");
}

export async function decodeImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("This image could not be opened. Try another JPG or PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function compressOnPage(file: File, limit: number, isCurrent: () => boolean) {
  const image = await decodeImage(file);
  const canvas = document.createElement("canvas");
  try {
    return await fitImage(image.naturalWidth, image.naturalHeight, limit, (w, h) => {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Your browser could not open the image editor.");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(image, 0, 0, w, h);
      return async quality => {
        if (!isCurrent()) throw new Error("Cancelled.");
        return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
          blob?.type === "image/jpeg" ? resolve(blob) : reject(new Error("Could not create the JPG.")),
          "image/jpeg", quality));
      };
    });
  } finally {
    canvas.width = canvas.height = 1;
  }
}
