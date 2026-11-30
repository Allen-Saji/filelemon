import InlineWorker from "./worker?worker&inline";
import { compressOnPage, decodeImage, imageType } from "./encode";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = byId<HTMLInputElement>("file");
const presets = byId<HTMLFieldSetElement>("presets");
const custom = byId<HTMLInputElement>("custom");
const customRow = byId("custom-row");
const drop = byId("drop");
const progress = byId("status");
const result = byId("result");
const preview = byId<HTMLImageElement>("preview");
const download = byId<HTMLAnchorElement>("download");
let selected: File | undefined;
let revision = 0;
let cancelWorker: (() => void) | undefined;
let outputUrl = "";
let timer: number | undefined;

function invalidate() {
  revision++;
  clearTimeout(timer);
  cancelWorker?.();
  cancelWorker = undefined;
  result.hidden = true;
  drop.hidden = false;
  download.removeAttribute("href");
  preview.removeAttribute("src");
  if (outputUrl) URL.revokeObjectURL(outputUrl);
  outputUrl = "";
}

function onWorker(file: File, limit: number): Promise<Blob | undefined> {
  if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") return Promise.resolve(undefined);
  return new Promise(resolve => {
    let worker: Worker;
    try { worker = new InlineWorker(); } catch { resolve(undefined); return; }
    const finish = (blob?: Blob) => {
      worker.terminate();
      cancelWorker = undefined;
      resolve(blob);
    };
    cancelWorker = () => finish();
    worker.onmessage = event => finish(event.data.blob);
    worker.onerror = () => finish();
    worker.postMessage({ file, limit });
  });
}

function size(bytes: number) {
  return bytes >= 1000000 ? (bytes / 1000000).toFixed(2) + " MB" : (bytes / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 }) + " KB";
}

async function processFile() {
  const current = revision;
  const file = selected;
  if (!file) return;
  const chosen = presets.querySelector<HTMLInputElement>("input:checked")!.value;
  const kb = chosen === "custom" ? custom.valueAsNumber : Number(chosen);
  if (!Number.isSafeInteger(kb) || kb < 1 || kb > 50000) {
    progress.textContent = "Enter a whole number from 1 to 50,000 KB.";
    return;
  }
  const limit = kb * 1000;
  progress.textContent = "Preparing " + file.name + "...";
  try {
    if (file.size > 50000000) throw new Error("Choose an image smaller than 50 MB.");
    const type = await imageType(file);
    if (current !== revision) return;
    const original = file.size <= limit;
    let output: Blob;
    if (original) {
      await decodeImage(file);
      output = file.slice(0, file.size, type);
    } else {
      const workerBlob = await onWorker(file, limit);
      if (current !== revision) return;
      output = workerBlob?.type === "image/jpeg" ? workerBlob : await compressOnPage(file, limit, () => current === revision);
    }
    if (current !== revision) return;
    outputUrl = URL.createObjectURL(output);
    preview.src = download.href = outputUrl;
    download.download = original ? file.name : (file.name.replace(/\.[^.]+$/, "") || "image") + "-compressed.jpg";
    download.textContent = original ? "Save original" : "Download JPG";
    byId("change").textContent = original ? "Your image already fits." : "Your image is ready.";
    byId("sizes").textContent = original ? size(file.size) + " / original file" : size(file.size) + " to " + size(output.size);
    drop.hidden = true;
    result.hidden = false;
    progress.textContent = file.name + " fits within " + kb + " KB.";
  } catch (error) {
    if (current === revision) progress.textContent = error instanceof Error ? error.message : "Try another JPG or PNG.";
  }
}

function update(delay = 0) {
  invalidate();
  if (selected) {
    progress.textContent = "Checking target size...";
    timer = window.setTimeout(processFile, delay);
  }
}
function select(file?: File) {
  if (!file) return;
  selected = file;
  update();
}
byId("replace").addEventListener("click", () => input.click());
input.addEventListener("change", () => { select(input.files?.[0]); input.value = ""; });
presets.addEventListener("change", event => {
  if (!(event.target instanceof HTMLInputElement) || event.target.type !== "radio") return;
  customRow.hidden = event.target.value !== "custom";
  if (!customRow.hidden) custom.focus();
  update();
});
custom.addEventListener("input", () => update(200));
drop.addEventListener("dragover", event => { event.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", event => {
  event.preventDefault();
  drop.classList.remove("over");
  select(event.dataTransfer?.files[0]);
});
