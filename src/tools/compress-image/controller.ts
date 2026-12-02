import { track } from "./analytics";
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
const errorBox = byId("problem");
const zoom = byId<HTMLButtonElement>("zoom");
const previewBox = byId("preview-box");
let selected: File | undefined;
let revision = 0;
let job: AbortController | undefined;
let outputUrl = "";
let timer: number | undefined;

track("page_view");

function invalidate() {
  revision++;
  clearTimeout(timer);
  job?.abort();
  job = undefined;
  byId("cancel").hidden = true;
  zoom.setAttribute("aria-pressed", "false");
  zoom.textContent = "View actual size";
  previewBox.classList.remove("actual");
  errorBox.hidden = true;
  custom.removeAttribute("aria-invalid");
  progress.textContent = "";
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

function showProblem(title: string, advice: string) {
  progress.textContent = "";
  byId("problem-title").textContent = title;
  byId("problem-advice").textContent = advice;
  errorBox.hidden = false;
}

async function processFile() {
  const current = revision;
  const file = selected;
  const chosen = presets.querySelector<HTMLInputElement>("input:checked")!.value;
  const kb = chosen === "custom" ? custom.valueAsNumber : Number(chosen);
  if (!Number.isSafeInteger(kb) || kb < 1 || kb > 50000) {
    custom.setAttribute("aria-invalid", "true");
    track("target_error");
    showProblem("Check the maximum file size", "Enter a whole number from 1 to 50,000 KB, or choose a preset above.");
    return;
  }
  if (!file) return;
  const limit = kb * 1000;
  progress.textContent = "Preparing " + file.name + "...";
  const active = new AbortController();
  job = active;
  byId("cancel").hidden = false;
  const expire = () => {
    if (current !== revision) return;
    invalidate();
    track("timeout");
    showProblem("Processing timed out", "Choose a smaller copy or reduce its dimensions in your photo app, then try again.");
  };
  let deadline = window.setTimeout(expire, 30_000);
  try {
    const info = await inspectImage(file);
    const original = (info.type === "image/png" || info.type === "image/jpeg") && file.size <= limit;
    if (current !== revision) return;
    if (info.type === "extended") {
      progress.textContent = "Opening this format. The first use downloads an image decoder to your device.";
      clearTimeout(deadline);
      deadline = window.setTimeout(expire, 120_000);
    }
    const { blob: output, width, height, sourceWidth, sourceHeight } = await processImage(file, info, limit, active.signal);
    if (current !== revision) return;
    outputUrl = URL.createObjectURL(output);
    preview.src = download.href = outputUrl;
    const stem = file.name.replace(/\.[^.]+$/, "").replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069/\\]/g, "").trim() || "image";
    const extension = original && info.type === "image/png" ? ".png" : ".jpg";
    download.download = stem + (original ? "" : "-compressed") + extension;
    download.textContent = original ? "Save original" : "Download JPG";
    byId("change").textContent = original ? "Your image already fits." : "Your image is ready.";
    byId("sizes").textContent = original ? size(file.size) + " / original file" : size(file.size) + " to " + size(output.size);
    byId("dimensions").textContent = width + " x " + height + " pixels";
    const tiny = !original && (Math.min(width, height) < 64 ||
      Math.max(width, height) < (info.type === "extended" ? Math.max(sourceWidth ?? width, sourceHeight ?? height) : Math.max(info.width, info.height)) / 4);
    byId("quality-note").hidden = !tiny;
    byId("metadata-note").hidden = !original;
    byId("still-note").hidden = info.type !== "extended";
    const moveFocus = document.activeElement === input || document.activeElement === byId("cancel");
    drop.hidden = true;
    result.hidden = false;
    track(original ? "already_fits" : "compressed");
    if (moveFocus) download.focus();
    progress.textContent = file.name + " fits within " + kb + " KB.";
  } catch (error) {
    if (current === revision) {
      const advice = error instanceof Error && !(error instanceof DOMException)
        ? error.message : "Choose the file again. If it still fails, export a fresh JPG or PNG copy.";
      track("file_error");
      showProblem("Could not prepare this image", advice);
    }
  } finally {
    clearTimeout(deadline);
    if (current === revision) { byId("cancel").hidden = true; job = undefined; }
  }
}

function update(delay = 0) {
  invalidate();
  if (selected) {
    progress.textContent = "Checking target size...";
  }
  timer = window.setTimeout(processFile, delay);
}
function select(file?: File) {
  if (!file) return;
  track("image_selected");
  selected = file;
  update();
}
function clearFile(message: string) {
  invalidate();
  selected = undefined;
  progress.textContent = message;
  input.focus();
}
download.addEventListener("click", event => {
  if (event.isTrusted && outputUrl && !result.hidden && download.href === outputUrl) {
    track("download_clicked");
  }
});
byId("cancel").addEventListener("click", () => {
  track("cancelled");
  clearFile("Cancelled. Choose an image to start again.");
});
byId("clear").addEventListener("click", () => clearFile("Image cleared from this page."));
zoom.addEventListener("click", () => {
  const actual = previewBox.classList.toggle("actual");
  zoom.setAttribute("aria-pressed", String(actual));
  zoom.textContent = actual ? "Fit preview" : "View actual size";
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
document.addEventListener("dragover", event => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  drop.classList.toggle("over", event.target instanceof Node && drop.contains(event.target));
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
document.addEventListener("drop", event => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  drop.classList.remove("over");
  if (event.dataTransfer.files.length !== 1 ||
      event.dataTransfer.items[0]?.webkitGetAsEntry?.()?.isDirectory) {
    clearFile("");
    track("multiple_files");
    showProblem("Choose one image", "Pick one image file. Folders and batches cannot be processed here.");
    return;
  }
  select(event.dataTransfer.files[0]);
});
