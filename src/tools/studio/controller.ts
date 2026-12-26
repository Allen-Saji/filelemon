import { inspectImage } from "../compress-image/inspect";
import { processImage } from "../compress-image/process";
import { decodeImage } from "../compress-image/encode";
import { field, num, render, value } from "./render";
import { exportImage } from "./output";

const form = document.querySelector<HTMLFormElement>("#studio")!;
const key = form.dataset.key!;
const preview = document.querySelector<HTMLCanvasElement>("#preview")!;
const save = document.querySelector<HTMLAnchorElement>("#save")!;
const feedback = field("feedback");
const source = field("source");
const actual = field("actual");
actual.onclick = () => {
  const full = preview.parentElement!.classList.toggle("full");
  actual.textContent = full ? "Fit preview" : "View actual size";
};
const clear = field("clear-source");
const run = field("run");
const initial = field("details").textContent;
let files: File[] = [];
let image: HTMLImageElement | undefined;
let point = [0, 0];
let revision = 0;
let job = new AbortController();
function reset() {
  revision++;
  job.abort();
  job = new AbortController();
  if (save.href) URL.revokeObjectURL(save.href);
  save.removeAttribute("href");
  save.hidden = true;
  feedback.textContent = "";
  run.disabled = !image;
}
function show(c: HTMLCanvasElement | HTMLImageElement) {
  preview.width = c.width;
  preview.height = c.height;
  preview.getContext("2d")!.drawImage(c, 0, 0);
  preview.parentElement!.hidden = false;
  actual.hidden = false;
}
function refresh() {
  reset();
  if (field("position"))
    field("position").hidden =
      key !== "crop-image" && value("frame") !== "crop";
  if (!image) return;
  try {
    const c = render(image, key, point);
    show(c);
    feedback.textContent =
      c.width +
      " x " +
      c.height +
      " px" +
      (files.length > 1 ? " (first image)" : "");
  } catch (e) {
    feedback.textContent = (e as Error).message;
    run.disabled = true;
  }
}
async function read(file: File, signal: AbortSignal) {
  const info = await inspectImage(file);
  signal.throwIfAborted();
  if (info.type === "extended") {
    const timer = setTimeout(() => {
      if (job.signal === signal)
        job.abort(new Error("Decoder timed out. Try a smaller file."));
    }, 120000);
    try {
      return await decodeImage(
        (await processImage(file, info, 50000000, signal)).blob,
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return decodeImage(info.type === "svg" ? info.blob : file);
}
async function select(list: File[]) {
  image = undefined;
  files = [];
  point = [0, 0];
  reset();
  actual.hidden = true;
  preview.parentElement!.classList.remove("full");
  actual.textContent = "View actual size";
  preview.width = 1;
  preview.parentElement!.hidden = true;
  field("details").textContent = initial;
  clear.hidden = !list.length;
  if (!list.length) return;
  if (list.length > (source.multiple ? 20 : 1)) {
    feedback.textContent = source.multiple
      ? "Select up to 20 files."
      : "Choose one file at a time.";
    return;
  }
  const id = revision;
  feedback.textContent = "Reading image...";
  try {
    const first = await read(list[0], job.signal);
    if (id !== revision) return;
    image = first;
    files = list;
    field("details").textContent =
      (files.length > 1 ? files.length + " files. First image: " : "") +
      files[0].name +
      " (" +
      first.width +
      " x " +
      first.height +
      " px)";
    refresh();
  } catch (e) {
    if (id === revision) feedback.textContent = (e as Error).message;
  }
}
document
  .querySelectorAll<HTMLButtonElement>(".quick button")
  .forEach((button) => {
    button.onclick = () => {
      const label = button.textContent!;
      if (label.includes("DPI")) field("dpi").value = label.split(" ")[0];
      else {
        const [width, height] = label.split(/:| x /);
        field("width").value = width;
        field("height").value = height.split(" ")[0];
        if (field("unit")) field("unit").value = label.split(" ").pop()!;
      }
      if (image || clear.hidden) refresh();
    };
  });
clear.onclick = () => select([]);
source.onchange = () => {
  const list = Array.from(source.files || []);
  source.value = "";
  if (list.length) select(list);
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files.length) select(Array.from(e.dataTransfer.files));
};
form.addEventListener("input", (e) => {
  if (e.target !== source && (image || clear.hidden)) refresh();
});
if (field("colour"))
  preview.onclick = (e) => {
    point = [
      e.offsetX / preview.clientWidth,
      e.offsetY / preview.clientHeight,
    ].map((n) => Math.min(0.99999, Math.max(0, n)));
    refresh();
  };
form.onsubmit = async (e) => {
  e.preventDefault();
  if (!image || run.disabled) return;
  reset();
  const id = revision;
  run.disabled = true;
  const batch = key === "batch-resize";
  const png = key === "remove-signature-background";
  const min = num("min") * 1000,
    max = num("max") * 1000 || Infinity;
  const zip: Record<string, Uint8Array> = {};
  let total = 0;
  try {
    if (min > max) throw new Error("Minimum KB must not exceed maximum KB.");
    for (const [index, file] of files.entries()) {
      feedback.textContent =
        "Processing " + (index + 1) + " of " + files.length + "...";
      const img = index ? await read(file, job.signal) : image;
      if (id !== revision) return;
      const c = render(img, key, point);
      const out = await exportImage(
        c,
        num("dpi") || 96,
        min,
        max,
        field("pad")?.checked,
        key === "compress-image-kb-range",
        png,
      );
      if (id !== revision) return;
      if (batch) {
        total += out.blob.size;
        if (total > 100000000)
          throw new Error("ZIP exceeds 100 MB. Choose fewer files.");
        zip[
          index +
            1 +
            "-" +
            file.name.replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]/gi, "_") +
            ".jpg"
        ] = new Uint8Array(await out.blob.arrayBuffer());
        if (id !== revision) return;
      }
      if (!index) {
        const result = await decodeImage(out.blob);
        if (id !== revision) return;
        show(result);
        if (!batch) {
          save.href = URL.createObjectURL(out.blob);
          save.download = key + (png ? ".png" : ".jpg");
          feedback.textContent =
            out.width +
            " x " +
            out.height +
            " px / " +
            out.blob.size +
            " bytes" +
            (out.padded ? " (includes JPG comments)" : "");
        }
      }
    }
    if (batch) {
      const { zipSync } = await import("fflate");
      if (id !== revision) return;
      save.href = URL.createObjectURL(
        new Blob([new Uint8Array(zipSync(zip, { level: 0 }))], {
          type: "application/zip",
        }),
      );
      save.download = "filelemon.zip";
      feedback.textContent =
        files.length + " JPGs ready. Showing the first image.";
    }
    save.textContent = "Download " + (batch ? "ZIP" : png ? "PNG" : "JPG");
    save.hidden = false;
  } catch (e) {
    if (id === revision) feedback.textContent = (e as Error).message;
  } finally {
    if (id === revision) {
      run.disabled = false;
      if (matchMedia("(max-width: 740px)").matches)
        feedback.scrollIntoView({ block: "center" });
    }
  }
};
