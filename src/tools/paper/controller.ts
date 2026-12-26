import type { PDFDocumentProxy } from "pdfjs-dist";
import { openPdf, photo, ranges, render } from "../pdf/media";
import { fit } from "../pdf/layout";
import {
  checkSize,
  coords,
  measure,
  mm,
  papers,
  rect,
  target,
  type Entry,
  type Point,
  type Sheet,
} from "./geometry";
import { drawInk, label, overlay, type Mark } from "./marks";

const form = document.querySelector<HTMLFormElement>("[data-paper]")!;
const key = form.dataset.paper!;
const resize = key === "resize-pdf",
  protect = key === "protect-pdf",
  unlock = key === "unlock-pdf",
  check = key === "pdf-size-checker",
  text = key === "extract-text-from-pdf",
  fill = key === "fill-pdf",
  redact = key === "redact-pdf",
  sign = key === "sign-pdf",
  water = key === "watermark-pdf",
  kyc = key === "kyc-watermark";
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const val = (id: string) => field(id)?.value || "";
const num = (id: string) => Number(val(id));
const source = field("source"),
  info = field("file-info"),
  reader = field("reader"),
  run = field("run"),
  feedback = field("feedback");
const save = document.querySelector<HTMLAnchorElement>("#save")!;
const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ink = document.querySelector<HTMLCanvasElement>("#ink");
const entries = new Map<number, Entry[]>();
let session = new AbortController();
let busy = false,
  file: File | undefined,
  doc: PDFDocumentProxy | undefined,
  page = 1,
  view: HTMLCanvasElement | undefined,
  sheet: Sheet | undefined;
let image: HTMLCanvasElement | undefined,
  drawn = false,
  anchor: Point | undefined;
let apply: Awaited<ReturnType<typeof import("./forms").fieldsFor>> | undefined;
const dimensions = () => papers[val("paper")] || [num("w"), num("h")];
const date = () => val("date").split("-").reverse().join("/");
function zoomOut() {
  if (!field("zoom")) return;
  field("viewport").classList.remove("large");
  field("zoom").textContent = "Zoom in";
}
if (field("zoom"))
  field("zoom").onclick = () => {
    const large = field("viewport").classList.toggle("large");
    field("zoom").textContent = large ? "Zoom out" : "Zoom in";
  };
function invalidate() {
  if (save.href) URL.revokeObjectURL(save.href);
  save.hidden = true;
  save.removeAttribute("href");
  feedback.textContent = "";
  if (text) {
    field("plain").value = "";
    field("result").hidden = true;
  }
  if (check) field("dimensions").replaceChildren();
}
function controls() {
  for (const el of form.querySelectorAll<HTMLInputElement>(
    "input,select,button,textarea",
  ))
    el.disabled = busy;
  field("clear").disabled = false;
  run.disabled = busy || !file || (!doc && !unlock && !protect);
  field("back").disabled = busy || page === 1;
  field("forward").disabled = busy || page === doc?.numPages;
  if (field("undo"))
    field("undo").disabled = busy || !entries.get(page)?.length;
  if (resize)
    for (const id of ["w", "h"])
      field(id).disabled = busy || val("paper") !== "Custom";
}
function reset() {
  session.abort();
  session = new AbortController();
  zoomOut();
  busy = false;
  file = undefined;
  doc = undefined;
  apply = undefined;
  sheet = undefined;
  view = undefined;
  page = 1;
  info.hidden = true;
  reader.hidden = true;
  canvas.width = 1;
  entries.clear();
  anchor = undefined;
  if (fill) field("fields").replaceChildren();
  form.reset();
  image = undefined;
  drawn = false;
  if (ink) ink.getContext("2d")!.clearRect(0, 0, ink.width, ink.height);
  if (field("date")) {
    const now = new Date();
    field("date").value = new Date(
      now.getTime() - now.getTimezoneOffset() * 60000,
    )
      .toISOString()
      .slice(0, 10);
  }
  changed();
}
async function task(fn: (signal: AbortSignal) => Promise<void>) {
  if (busy) return;
  const { signal } = session;
  busy = true;
  controls();
  invalidate();
  try {
    await fn(signal);
  } catch (e) {
    if (!signal.aborted) {
      const message = (e as Error).message || "Try a smaller PDF.";
      feedback.textContent = /WinAnsi/.test(message)
        ? "This field font cannot display that character. Add the text by tapping the page instead."
        : message;
    }
  } finally {
    if (!signal.aborted) {
      busy = false;
      controls();
      if (feedback.textContent && matchMedia("(max-width:740px)").matches)
        feedback.scrollIntoView({ block: "center" });
    }
  }
}
function getMark(): Mark | undefined {
  if (!(sign || water || kyc)) return;
  let graphic: HTMLCanvasElement | undefined;
  if (kyc) {
    if (val("recipient").trim() && val("purpose").trim() && date())
      graphic = label(
        [
          "For " + val("recipient").trim() + " only",
          val("purpose").trim(),
          date(),
        ],
        false,
      );
  } else if (val("style") === "Draw")
    graphic = drawn ? ink || undefined : undefined;
  else if (val("style") === "Upload") graphic = image;
  else {
    const words = val(sign ? "name" : "words").trim();
    if (words) graphic = label([words], sign);
  }
  if (!graphic) return;
  return {
    image: graphic,
    angle: num("angle"),
    opacity: sign ? 1 : num("opacity") / 100,
    size: num("size"),
    x: num("x"),
    y: num("y"),
  };
}
function paint(draft?: Entry) {
  if (!view || !sheet) return;
  const ctx = canvas.getContext("2d")!;
  if (resize) {
    const size = target(sheet, dimensions(), val("orientation"));
    if (!size.width || !size.height) return;
    const pageSize = fit(size.width, size.height, 1100, 1100);
    canvas.width = Math.max(1, pageSize.width);
    canvas.height = Math.max(1, pageSize.height);
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const { width, height } = fit(
      view.width,
      view.height,
      canvas.width,
      canvas.height,
    );
    ctx.drawImage(
      view,
      (canvas.width - width) / 2,
      (canvas.height - height) / 2,
      width,
      height,
    );
    return;
  }
  canvas.width = view.width;
  canvas.height = view.height;
  ctx.drawImage(view, 0, 0);
  const marks = entries.get(page) || [];
  if (field("count"))
    field("count").textContent = marks.length + " on this page";
  if (marks.length || draft || sign || water || kyc) {
    const layer = overlay(
      canvas.width,
      canvas.height,
      draft ? [...marks, draft] : marks,
      getMark(),
    );
    ctx.drawImage(layer, 0, 0);
    layer.width = 0;
  }
}
function changed() {
  invalidate();
  if (resize) field("custom").hidden = val("paper") !== "Custom";
  if (sign) {
    field("draw").hidden = val("style") !== "Draw";
    field("typed").hidden = val("style") !== "Type";
  }
  if (water) field("wording").hidden = val("style") !== "Text";
  if (water || sign) field("upload").hidden = val("style") !== "Upload";
  if (fill) {
    field("free").hidden = val("entry") !== "Text";
    field("when").hidden = val("entry") !== "Date";
  }
  controls();
  paint();
}
async function show(n: number, signal: AbortSignal) {
  const next = await measure(doc!, n);
  signal.throwIfAborted();
  const pixels = await render(doc!, n, redact ? 2000 : 1200);
  signal.throwIfAborted();
  page = n;
  sheet = next;
  view = pixels;
  reader.hidden = false;
  field("counter").textContent = page + " / " + doc!.numPages;
  paint();
}
async function select(f: File) {
  if (busy) return;
  if (file) reset();
  void task(async (signal) => {
    if (!f.size || f.size > 50000000)
      throw new Error("Choose a nonempty PDF up to 50 MB.");
    if (!(await f.slice(0, 1024).text()).includes("%PDF-"))
      throw new Error("Choose a valid PDF file.");
    signal.throwIfAborted();
    file = f;
    info.hidden = false;
    field("summary").textContent =
      f.name + " / " + f.size.toLocaleString("en-IN") + " bytes";
    if (unlock || protect) return;
    feedback.textContent = "Reading PDF...";
    try {
      const loaded = await openPdf(f, signal);
      signal.throwIfAborted();
      if (!loaded.numPages || loaded.numPages > 100)
        throw new Error("Choose a document with 1 to 100 pages.");
      doc = loaded;
      field("summary").textContent += " / " + doc.numPages + " pages";
      if (fill) {
        const { fieldsFor } = await import("./forms");
        signal.throwIfAborted();
        const edit = await fieldsFor(f, field("fields"), signal);
        signal.throwIfAborted();
        apply = edit;
      }
      await show(1, signal);
      feedback.textContent = "";
    } catch (e) {
      if (!signal.aborted) {
        reset();
        feedback.textContent = (e as Error).message;
      }
      return;
    }
  });
}
field("clear").onclick = reset;
source.onchange = () => {
  const f = source.files?.[0];
  source.value = "";
  if (f) void select(f);
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  if (e.target === field("image")) return;
  e.preventDefault();
  if (e.dataTransfer?.files.length === 1) void select(e.dataTransfer.files[0]);
  else feedback.textContent = "Drop one PDF at a time.";
};
form.oninput = (e) => {
  if (e.target !== source) changed();
};
field("replace").onclick = () => source.click();
for (const [id, delta] of [
  ["back", -1],
  ["forward", 1],
] as const)
  field(id).onclick = () => task((signal) => show(page + delta, signal));
if (field("image"))
  field("image").onchange = () =>
    task(async (signal) => {
      image = undefined;
      paint();
      const f = field("image").files?.[0];
      if (!f) return;
      const next = await photo(f, 1500, true);
      signal.throwIfAborted();
      image = next;
      paint();
    });
if (ink) {
  drawInk(ink, () => {
    if (!busy) {
      drawn = true;
      changed();
    }
  });
  field("erase").onclick = () => {
    ink.getContext("2d")!.clearRect(0, 0, ink.width, ink.height);
    drawn = false;
    changed();
  };
}
function add(entry: Entry) {
  const items = entries.get(page) || [];
  entries.set(page, [...items, entry]);
  if (redact) field("review").checked = false;
  changed();
}
if (field("undo"))
  field("undo").onclick = () => {
    entries.get(page)?.pop();
    if (redact) field("review").checked = false;
    changed();
  };
canvas.onpointerdown = (e) => {
  if (busy || !sheet || !e.isPrimary) return;
  const p = coords(e, canvas);
  if (redact) {
    if (e.button !== 0) return;
    anchor = p;
    canvas.setPointerCapture(e.pointerId);
  } else if (sign || water || kyc) {
    field("x").value = String(Math.round(p.x * 100));
    field("y").value = String(Math.round(p.y * 100));
    changed();
  } else if (fill) {
    const tick = val("entry") === "Checkmark";
    const content = val("entry") === "Date" ? date() : val("value").trim();
    if (!tick && !content) {
      feedback.textContent = "Enter the text or date first.";
      return;
    }
    const size = num("font");
    const ctx = canvas.getContext("2d")!;
    ctx.font = size + "px sans-serif";
    const w = Math.min(
      1,
      (tick ? size : ctx.measureText(content).width + 3) / sheet.width,
    );
    const h = Math.min(1, (size * 1.25) / sheet.height);
    add({
      x: Math.min(1 - w, p.x),
      y: Math.min(1 - h, p.y),
      w,
      h,
      text: content,
      tick,
    });
  }
};
canvas.onpointermove = (e) => {
  if (anchor && e.isPrimary) paint(rect(anchor, coords(e, canvas)));
};
canvas.onpointerup = (e) => {
  if (!anchor || !e.isPrimary) return;
  const box = rect(anchor, coords(e, canvas));
  anchor = undefined;
  if (box.w * canvas.width >= 2 && box.h * canvas.height >= 2) add(box);
  else paint();
};
canvas.onpointercancel = () => {
  anchor = undefined;
  paint();
};

async function checkDocument(signal: AbortSignal) {
  const lines: string[] = [];
  const paper = val("paper");
  let mismatch = 0;
  for (let i = 1; i <= doc!.numPages; i++) {
    const size = await measure(doc!, i);
    signal.throwIfAborted();
    const ok = checkSize(size, paper);
    if (!ok) mismatch++;
    const name = Object.keys(papers).find((p) => checkSize(size, p));
    lines.push(
      "Page " +
        i +
        " / " +
        (size.width / mm).toFixed(1) +
        " x " +
        (size.height / mm).toFixed(1) +
        " mm" +
        (name ? " / " + name : "") +
        (ok ? "" : " / size mismatch"),
    );
  }
  for (const line of lines) {
    const p = document.createElement("p");
    p.textContent = line;
    field("dimensions").append(p);
  }
  const issues = [];
  if (num("max-kb") && file!.size > 1000 * num("max-kb"))
    issues.push("File exceeds the KB limit.");
  if (num("max-pages") && doc!.numPages > num("max-pages"))
    issues.push("Too many pages.");
  if (mismatch) issues.push(mismatch + " pages outside " + paper + ".");
  feedback.textContent =
    issues.join("\n") ||
    (paper || val("max-kb") || val("max-pages")
      ? "Passes the selected checks."
      : "Dimensions are shown below the preview.");
}
async function extract(signal: AbortSignal) {
  const pages = ranges(val("range"), doc!.numPages);
  const result: string[] = [];
  const empty: number[] = [];
  for (const n of pages) {
    signal.throwIfAborted();
    const data = await (await doc!.getPage(n)).getTextContent();
    signal.throwIfAborted();
    let line = "";
    for (const item of data.items)
      if ("str" in item) line += item.str + (item.hasEOL ? "\n" : "");
    if (!line.trim()) empty.push(n);
    result.push(line.trim());
  }
  const output = result.join("\n\n");
  if (!output.trim())
    throw new Error("No selectable text found. Image-only scans need OCR.");
  field("result").hidden = false;
  field("plain").value = output;
  if (empty.length)
    feedback.textContent =
      "No selectable text on pages " + empty.join(", ") + ".";
  return new Blob([output], { type: "text/plain;charset=utf-8" });
}
if (text)
  field("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(val("plain"));
      feedback.textContent = "Copied text.";
    } catch {
      field("plain").select();
      feedback.textContent = "Text selected. Use your device's Copy command.";
    }
  };
form.onsubmit = (e) => {
  e.preventDefault();
  if (!file || busy) return;
  const input = file;
  void task(async (signal) => {
    if (check) return checkDocument(signal);
    let output: Blob;
    if (protect || unlock) {
      const password = val("password");
      feedback.textContent = protect
        ? "Protecting your copy..."
        : "Opening your copy...";
      if (protect && password !== val("confirm"))
        throw new Error("The passwords do not match.");
      const { passwordCopy } = await import("./password");
      output = await passwordCopy(input, password, protect, signal);
      signal.throwIfAborted();
      field("password").value = "";
      if (protect) field("confirm").value = "";
    } else if (text) output = await extract(signal);
    else {
      const mark = getMark();
      if ((sign || water || kyc) && !mark)
        throw new Error("Complete the signature or watermark before saving.");
      if (redact && ![...entries.values()].some((list) => list.length))
        throw new Error("Draw at least one rectangle on the page.");
      const { edit } = await import("./export");
      signal.throwIfAborted();
      output = await edit(
        {
          file: input,
          doc: doc!,
          key,
          page,
          all: field("every")?.checked,
          mark,
          entries,
          dimensions: dimensions(),
          orientation: val("orientation"),
          apply: fill ? apply : undefined,
        },
        (msg) => {
          signal.throwIfAborted();
          feedback.textContent = msg;
        },
      );
    }
    signal.throwIfAborted();
    save.href = URL.createObjectURL(output);
    save.download = key + (text ? ".txt" : ".pdf");
    save.textContent = text ? "Download TXT" : "Download PDF";
    if (!text || !feedback.textContent)
      feedback.textContent =
        "Ready / " + output.size.toLocaleString("en-IN") + " bytes";
    save.hidden = false;
  });
};
reset();
