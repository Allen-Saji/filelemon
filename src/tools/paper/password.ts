import PasswordWorker from "./password.worker?worker";
import { openPdf } from "../pdf/media";

export async function passwordCopy(
  file: File,
  password: string,
  protect: boolean,
  signal: AbortSignal,
) {
  if (
    !password.trim() ||
    password.includes("\0") ||
    new TextEncoder().encode(password).length > 127
  )
    throw new Error("Use a nonblank password up to 127 UTF-8 bytes.");
  if (!protect) {
    // Require a document that prompts for an opening password.
    const check = new AbortController();
    const stop = () => check.abort();
    signal.addEventListener("abort", stop, { once: true });
    try {
      const doc = await openPdf(file, check.signal).catch((e) => {
        if ((e as Error).message.includes("needs a password")) return null;
        throw e;
      });
      if (doc) throw new Error("This file already opens without a password.");
    } finally {
      stop();
      signal.removeEventListener("abort", stop);
    }
  }
  signal.throwIfAborted();
  return new Promise<Blob>((resolve, reject) => {
    const worker = new PasswordWorker();
    const done = () => {
      worker.terminate();
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    };
    const fail = () => {
      done();
      reject(
        new Error(
          protect
            ? "Could not protect the document. Choose an unlocked PDF."
            : "Unable to unlock this PDF. Check the password and file.",
        ),
      );
    };
    const abort = () => {
      done();
      reject(signal.reason);
    };
    const timeout = setTimeout(fail, 60000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      if (!data.result) return fail();
      done();
      resolve(new Blob([data.result], { type: "application/pdf" }));
    };
    worker.postMessage({ file, password, protect });
  });
}
