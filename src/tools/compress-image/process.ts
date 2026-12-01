import ExtendedWorker from "./extended.worker?worker";
import InlineWorker from "./worker?worker&inline";
import { compressOnPage, decodeImage } from "./encode";
import type { inspectImage } from "./inspect";

type ImageInfo = Awaited<ReturnType<typeof inspectImage>>;
type Output = { blob: Blob; width: number; height: number; sourceWidth?: number; sourceHeight?: number };
const processingFailure = "Your browser could not finish processing this image. Try a smaller copy or re-export the original as JPG.";
// A native decode or canvas callback already in flight can outlive cancellation.
let pageQueue: Promise<void> = Promise.resolve();

function onPage<T>(signal: AbortSignal, operation: () => Promise<T>) {
  const next = pageQueue.then(() => {
    signal.throwIfAborted();
    return operation();
  });
  pageQueue = next.then(() => {}, () => {});
  return next;
}

function inWorker(file: File, limit: number, signal: AbortSignal, extended = false): Promise<Output | undefined> {
  if (typeof Worker !== "function" || (!extended && typeof OffscreenCanvas !== "function")) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try { worker = extended ? new ExtendedWorker() : new InlineWorker(); }
    catch { reject(new Error("The image worker could not start. Reload the page or try another browser.")); return; }
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => { cleanup(); reject(signal.reason); };
    signal.addEventListener("abort", abort, { once: true });
    const fail = () => { cleanup(); reject(new Error(processingFailure)); };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      cleanup();
      if (data.advice) reject(new Error(data.advice));
      else if (data.unsupported) resolve(undefined);
      else if (data.result?.blob?.type === "image/jpeg" && data.result.blob.size <= limit) resolve(data.result);
      else reject(new Error(processingFailure));
    };
    try { worker.postMessage({ file, limit }); } catch { fail(); }
  });
}

export async function processImage(file: File, info: ImageInfo, limit: number, signal: AbortSignal): Promise<Output> {
  signal.throwIfAborted();
  if (info.type === "extended") {
    const output = await inWorker(file, limit, signal, true);
    if (!output) throw new Error("This format needs a browser with worker support. Update your browser or export the image as JPG.");
    return output;
  }
  if (info.type === "svg") return onPage(signal, () => compressOnPage(info.blob, limit, signal));
  if ((info.type === "image/jpeg" || info.type === "image/png") && file.size <= limit) return onPage(signal, async () => {
    const image = await decodeImage(file);
    signal.throwIfAborted();
    return { blob: file.slice(0, file.size, info.type), width: image.naturalWidth, height: image.naturalHeight };
  });
  const result = await inWorker(file, limit, signal);
  if (result) return result;
  return onPage(signal, () => compressOnPage(file, limit, signal));
}
