import { processImage } from "./process";

import { inspectImage } from "./inspect";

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
let job: AbortController | undefined;
let outputUrl = "";
let timer: number | undefined;

function invalidate() {
  revision++;
  clearTimeout(timer);
  job?.abort();
  job = undefined;
  byId("cancel").hidden = true;
  result.hidden = true;
  drop.hidden = false;
  download.removeAttribute("href");
  preview.removeAttribute("src");
  if (outputUrl) URL.revokeObjectURL(outputUrl);
  outputUrl = "";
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
  const active = new AbortController();
  job = active;
  byId("cancel").hidden = false;
  const deadline = window.setTimeout(() => {
    if (current !== revision) return;
    invalidate();
    progress.textContent = "Processing took too long. Choose a smaller copy or reduce its dimensions and try again.";
  }, 30000);
  try {
    const info = await inspectImage(file);
    const original = file.size <= limit;
    const { blob: output } = await processImage(file, info, limit, active.signal);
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
  } finally {
    clearTimeout(deadline);
    if (current === revision) { byId("cancel").hidden = true; job = undefined; }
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
byId("cancel").addEventListener("click", () => {
  invalidate();
  selected = undefined;
  progress.textContent = "Cancelled. Choose an image to start again.";
  input.focus();
});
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
