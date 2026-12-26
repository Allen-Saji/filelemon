import { openPdf, photo, render, surface, type Item } from "./media";
import { A4, cardBox, stamp, stampBox } from "./layout";

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const val = (id: string) => field(id)?.value || "";
const num = (id: string) => Number(val(id));
const form = document.querySelector<HTMLFormElement>("#studio")!;
const key = form.dataset.key!;
const cards = field("items"),
  feedback = field("feedback"),
  run = field("run"),
  clear = field("clear"),
  source = field("source");
const summary = field("summary");
const layout = document.querySelector<HTMLCanvasElement>("#layout")!;
const save = document.querySelector<HTMLAnchorElement>("#save")!;
const pageSelect = document.querySelector<HTMLSelectElement>("#page")!;
const id = key === "id-card-to-pdf",
  organize = key === "organize-pdf",
  attest = key === "self-attest-pdf",
  merge = key === "merge-pdf";
const images = id || key === "jpg-to-pdf";
const items: Item[] = [];
let session = new AbortController();
let busy = false;
let signature: HTMLCanvasElement | undefined;
let pageView: HTMLCanvasElement | undefined;
let dragged = -1;
const browse = field("browse");
if (attest) {
  const mobile = matchMedia("(max-width:740px)");
  const placePreview = () => {
    if (mobile.matches) field("mobile-preview").append(layout);
    else cards.after(layout);
  };
  mobile.addEventListener("change", placePreview);
  placePreview();
}

function placement() {
  return { x: num("Horizontal"), y: num("Vertical"), size: num("Size") };
}
function mark() {
  return stamp(signature, val("declaration"), val("date"));
}
function layoutPreview() {
  layout.hidden = true;
  if (!items.length) return;
  if (id && items.length === 2) {
    layout.width = Math.round(A4[0]);
    layout.height = Math.round(A4[1]);
    const ctx = layout.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, layout.width, layout.height);
    items.forEach(({ thumb }, i) => {
      const box = cardBox(
        thumb.width,
        thumb.height,
        Math.min(180, num("width")),
        i,
      );
      ctx.drawImage(
        thumb,
        box.x,
        layout.height - box.y - box.height,
        box.width,
        box.height,
      );
    });
  } else if (attest && pageView) {
    layout.width = pageView.width;
    layout.height = pageView.height;
    const ctx = layout.getContext("2d")!;
    ctx.drawImage(pageView, 0, 0);
    const box = stampBox(layout.width, layout.height, placement());
    ctx.drawImage(mark(), box.x, box.y, box.width, box.height);
  } else return;
  layout.hidden = false;
}
function invalidate() {
  if (save.href) URL.revokeObjectURL(save.href);
  save.removeAttribute("href");
  save.hidden = true;
  feedback.textContent = "";
}
function controls() {
  clear.hidden = !items.length && !busy && !signature;
  run.disabled =
    busy ||
    !items.length ||
    ((merge || id) && items.length < 2) ||
    (attest && (!signature || !pageView));
  if (browse) {
    field("prev").disabled = busy || items[0]?.page === 1;
    field("next").disabled = busy || items[0]?.page === items[0]?.doc?.numPages;
  }
  for (const input of form.querySelectorAll<HTMLInputElement>(
    "input,select,[data-kb],.tile button",
  )) {
    input.disabled = busy;
  }
}
function reset() {
  session.abort();
  session = new AbortController();
  items.length = 0;
  signature = undefined;
  pageView = undefined;
  busy = false;
  dragged = -1;
  if (attest) {
    field("declaration").value = "Self-attested";
    field("signature").value = "";
    pageSelect.replaceChildren(new Option("1", "1"));
  }
  layout.width = 1;
  invalidate();
  display();
}
async function task(action: (signal: AbortSignal) => Promise<void>) {
  if (busy) return;
  busy = true;
  invalidate();
  controls();
  const { signal } = session;
  try {
    await action(signal);
  } catch (error) {
    if (!signal.aborted)
      feedback.textContent =
        (error as Error).message ||
        "Unable to process this file. Try a smaller copy.";
  } finally {
    if (!signal.aborted) {
      busy = false;
      controls();
    }
  }
}
function move(from: number, to: number) {
  if (busy || from < 0 || from >= items.length || to < 0 || to >= items.length)
    return;
  items.splice(to, 0, items.splice(from, 1)[0]);
  invalidate();
  display();
}
function tile(item: Item, i: number) {
  const el = document.createElement("div");
  el.className = "tile";
  if (browse) el.classList.add("single");
  const caption = document.createElement("strong");
  caption.textContent = organize
    ? "Page " + item.page
    : (id ? (i ? "Back / " : "Front / ") : "") +
      item.file.name +
      (item.doc ? " / " + item.doc.numPages + " pages" : "");
  const { thumb, turn } = item;
  const c = surface(
    turn % 180 ? thumb.height : thumb.width,
    turn % 180 ? thumb.width : thumb.height,
  );
  const ctx = c.getContext("2d")!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(thumb, -thumb.width / 2, -thumb.height / 2);
  el.append(c, caption);
  if (!source.multiple && !organize) return el;
  el.draggable = true;
  el.ondragstart = (e) => {
    dragged = i;
    e.dataTransfer!.setData("text/plain", String(i));
  };
  el.ondragend = () => {
    dragged = -1;
  };
  el.ondragover = (e) => {
    if (dragged >= 0) {
      e.preventDefault();
      el.classList.add("over");
    }
  };
  el.ondragleave = () => el.classList.remove("over");
  el.ondrop = (e) => {
    if (dragged < 0) return;
    e.preventDefault();
    e.stopPropagation();
    move(dragged, i);
    dragged = -1;
  };
  const buttons = document.createElement("div");
  buttons.className = "actions";
  function button(text: string, action: () => void) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.onclick = () => {
      if (!busy) action();
    };
    buttons.append(b);
  }
  if (i) button("Earlier", () => move(i, i - 1));
  if (i + 1 < items.length) button("Later", () => move(i, i + 1));
  if (organize) {
    button("Rotate", () => {
      item.turn = (turn + 90) % 360;
      invalidate();
      display();
    });
    button("Copy", () => {
      invalidate();
      if (items.length === 100) {
        feedback.textContent = "Up to 100 pages per PDF.";
        return;
      }
      items.splice(i + 1, 0, { ...item });
      display();
    });
  }
  button("Remove", () => {
    invalidate();

    items.splice(i, 1);
    if (!items.length) reset();
    else display();
  });
  el.append(buttons);
  return el;
}
function display() {
  const count = items.reduce(
    (n, item) => n + (organize ? 1 : item.doc?.numPages || 1),
    0,
  );
  summary.hidden = !items.length;
  summary.textContent = id
    ? items.length + " of 2 sides"
    : count +
      " page" +
      (count === 1 ? "" : "s") +
      (merge || images || organize
        ? ""
        : " / " + items[0]?.file.size + " bytes");
  cards.replaceChildren(...(attest ? [] : items.map(tile)));
  if (browse) {
    const current = items[0]?.page || 1;
    browse.hidden = count < 2;
    field("current").textContent = current + " / " + count;
  }
  layoutPreview();
  controls();
}
async function loadFiles(list: File[]) {
  if (!list.length) return;
  if (busy) {
    feedback.textContent = "Finish the current step before adding more files.";
    return;
  }
  if (!source.multiple && list.length !== 1) {
    invalidate();
    feedback.textContent = "Choose one PDF at a time.";
    return;
  }
  if (!source.multiple && items.length) reset();
  await task(async (signal) => {
    const files = [...items.map((item) => item.file), ...list];
    if (files.length > (id ? 2 : 20))
      throw new Error(
        id ? "Use one front and one back photo." : "Choose up to 20 files.",
      );
    if (files.reduce((s, f) => s + f.size, 0) > 50000000)
      throw new Error("Choose files totalling 50 MB or less.");
    const added: Item[] = [];
    let count = items.reduce((n, item) => n + (item.doc?.numPages || 1), 0);
    const pending = new AbortController();
    signal.addEventListener("abort", () => pending.abort(), { once: true });
    try {
      for (const file of list) {
        feedback.textContent = "Reading " + file.name;
        if (images) {
          const thumb = await photo(file, id ? 720 : 240);
          signal.throwIfAborted();
          added.push({ file, thumb, page: 1, turn: 0 });
        } else {
          const doc = await openPdf(file, pending.signal);
          count += doc.numPages;
          if (!doc.numPages || count > 100)
            throw new Error("Choose PDFs with 1 to 100 pages in total.");
          for (let page = 1; page <= (organize ? doc.numPages : 1); page++) {
            signal.throwIfAborted();
            if (organize)
              feedback.textContent =
                "Previewing page " + page + " of " + doc.numPages;
            const thumb = await render(
              doc,
              page,
              attest ? 1200 : browse ? 820 : 240,
            );
            added.push({ file, doc, thumb, page, turn: 0 });
          }
          // Merge uses the original files at export. Release each preview worker before opening the next.
          if (merge) await doc.loadingTask.destroy();
        }
        signal.throwIfAborted();
      }
    } catch (error) {
      pending.abort();
      throw error;
    }
    items.push(...added);
    if (attest) {
      pageView = items[0].thumb;
      pageSelect.replaceChildren(
        ...Array.from(
          { length: count },
          (_, i) => new Option(String(i + 1), String(i + 1)),
        ),
      );
    }
    feedback.textContent = "";
    display();
  });
}

if (browse) {
  for (const [name, delta] of [
    ["prev", -1],
    ["next", 1],
  ] as const) {
    field(name).onclick = () =>
      task(async (signal) => {
        const item = items[0],
          page = item.page + delta;
        const thumb = await render(item.doc!, page, 820);
        signal.throwIfAborted();
        item.page = page;
        item.thumb = thumb;
        display();
      });
  }
}
clear.onclick = reset;
source.onchange = () => {
  const list = Array.from(source.files || []);
  source.value = "";
  void loadFiles(list);
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  e.preventDefault();
  if (e.target === field("signature")) return;
  void loadFiles(Array.from(e.dataTransfer?.files || []));
};
function changed() {
  invalidate();
  layoutPreview();
  for (const button of form.querySelectorAll<HTMLButtonElement>("[data-kb]"))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.kb === val("limit")),
    );
}
form.oninput = (e) => {
  if (e.target !== source) changed();
};
for (const button of form.querySelectorAll<HTMLButtonElement>("[data-kb]"))
  button.onclick = () => {
    field("limit").value = button.dataset.kb!;
    changed();
  };
if (attest) {
  const today = new Date();
  field("date").value = new Date(
    today.getTime() - today.getTimezoneOffset() * 60000,
  )
    .toISOString()
    .slice(0, 10);
  const picker = field("signature");
  picker.onchange = () =>
    task(async (signal) => {
      signature = undefined;
      layoutPreview();
      const file = picker.files?.[0];
      if (!file) return;
      const image = await photo(file, 1000, true);
      signal.throwIfAborted();
      signature = image;
      layoutPreview();
    });
  pageSelect.onchange = () =>
    task(async (signal) => {
      if (!items.length) return;
      pageView = undefined;
      layoutPreview();
      const next = await render(items[0].doc!, num("page"), 1200);
      signal.throwIfAborted();
      pageView = next;
      layoutPreview();
    });
}
form.onsubmit = (e) => {
  e.preventDefault();
  if (run.disabled) return;
  if (attest && !val("declaration").trim()) {
    invalidate();
    feedback.textContent = "Enter a declaration.";
    return;
  }
  void task(async (signal) => {
    const progress = (message: string) => {
      signal.throwIfAborted();
      feedback.textContent = message;
    };
    progress("Preparing download...");
    const { generate } = await import("./export");
    signal.throwIfAborted();
    const result = await generate(
      items.slice(),
      {
        key,
        range: val("ranges"),
        limit: num("limit") * 1000,
        scan: field("scan")?.checked,
        mm: num("width"),
        paper: val("paper"),
        dpi: num("dpi"),
        zip: val("mode") === "zip",
        page: num("page"),
        every: field("every")?.checked,
        placement: placement(),
        mark: attest ? mark() : undefined,
      },
      progress,
    );
    signal.throwIfAborted();
    const ext =
      result.blob.type === "application/zip"
        ? "zip"
        : result.blob.type === "image/jpeg"
          ? "jpg"
          : "pdf";
    save.download = key + "." + ext;
    save.textContent = "Download " + ext.toUpperCase();
    save.href = URL.createObjectURL(result.blob);
    save.hidden = false;
    feedback.textContent =
      result.blob.size.toLocaleString("en-IN") +
      " bytes. " +
      ("note" in result ? result.note : "");
  }).then(() => {
    if (matchMedia("(max-width:740px)").matches && feedback.textContent)
      feedback.scrollIntoView({ block: "center" });
  });
};
