export function clean(
  ctx: CanvasRenderingContext2D,
  tolerance: number,
  fill: string,
  point: number[],
) {
  const { width: w, height: h } = ctx.canvas;
  const frame = ctx.getImageData(0, 0, w, h);
  const pixels = frame.data;
  if (!fill) {
    for (let i = 0; i < pixels.length; i += 4) {
      const ink = 255 - Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
      pixels[i + 3] *= Math.min(1, Math.max(0, (ink - tolerance) / 32));
    }
  } else {
    const queue = new Uint32Array(w * h);
    const seen = new Uint8Array(w * h);
    const start = Math.floor(point[1] * h) * w + Math.floor(point[0] * w);
    const [r, g, b] = pixels.slice(start * 4, start * 4 + 3);
    const rgb = parseInt(fill.slice(1), 16);
    let end = 0;
    function visit(n: number) {
      if (seen[n]) return;
      seen[n] = 1;
      const i = n * 4;
      if (
        Math.max(
          Math.abs(r - pixels[i]),
          Math.abs(g - pixels[i + 1]),
          Math.abs(b - pixels[i + 2]),
        ) > tolerance
      )
        return;
      queue[end++] = n;
      pixels[i] = rgb >> 16;
      pixels[i + 1] = (rgb >> 8) & 255;
      pixels[i + 2] = rgb & 255;
    }
    visit(start);
    for (let k = 0; k < end; k++) {
      const n = queue[k];
      if (n % w) visit(n - 1);
      if (n % w < w - 1) visit(n + 1);
      if (n >= w) visit(n - w);
      if (n < w * (h - 1)) visit(n + w);
    }
  }
  ctx.putImageData(frame, 0, 0);
}
