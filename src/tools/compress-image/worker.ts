import { fitImage } from "./encode";

self.onmessage = async ({ data }: MessageEvent<{ file: File; limit: number }>) => {
  let bitmap: ImageBitmap | undefined;
  try {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function" ||
        typeof OffscreenCanvas.prototype.convertToBlob !== "function") {
      self.postMessage({ unsupported: true });
      return;
    }
    bitmap = await createImageBitmap(data.file);
    const source = bitmap;
    const canvas = new OffscreenCanvas(1, 1);
    const result = await fitImage(source.width, source.height, data.limit, (w, h) => {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable.");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(source, 0, 0, w, h);
      return quality => canvas.convertToBlob({ type: "image/jpeg", quality });
    });
    self.postMessage({ result });
  } catch {
    self.postMessage({ failed: true });
  } finally {
    bitmap?.close();
  }
};
