import InlineWorker from "./worker?worker&inline";
import { compressOnPage, decodeImage } from "./encode";
import type { inspectImage } from "./inspect";

type ImageInfo = Awaited<ReturnType<typeof inspectImage>>;
type Output = { blob: Blob; width: number; height: number };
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

function inWorker(file: File, limit: number, signal: AbortSignal): Promise<Output | undefined> {
  if (typeof Worker !== "function" || typeof OffscreenCanvas !== "function") return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try { worker = new InlineWorker(); }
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
      if (data.unsupported) resolve(undefined);
      else if (data.result?.blob?.type === "image/jpeg" && data.result.blob.size <= limit) resolve(data.result);
      else reject(new Error(processingFailure));
    };
    try { worker.postMessage({ file, limit }); } catch { fail(); }
  });
}

export async function processImage(file: File, info: ImageInfo, limit: number, signal: AbortSignal): Promise<Output> {
  signal.throwIfAborted();
  if (file.size <= limit) return onPage(signal, async () => {
    const image = await decodeImage(file);
    signal.throwIfAborted();
    return { blob: file.slice(0, file.size, info.type), width: image.naturalWidth, height: image.naturalHeight };
  });
  const result = await inWorker(file, limit, signal);
  if (result) return result;
  return onPage(signal, () => compressOnPage(file, limit, signal));
}
