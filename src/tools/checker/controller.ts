import {
  withinBounds,
  compare,
  correct,
  inspect,
  type Facts,
  type Rules,
} from "./check";

import { named, update } from "./kit";
import { presets, type Slot } from "./presets";

const list = document.querySelector("#files")!;
const template = document.querySelector<HTMLTemplateElement>("#slot")!;
const add = document.querySelector<HTMLButtonElement>("#add")!;

function addFile(slot?: Slot, extra?: HTMLButtonElement) {
  const root = template.content.firstElementChild!.cloneNode(
    true,
  ) as HTMLElement;
  list.append(root);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!;
  const picker = find<HTMLInputElement>('[type="file"]');
  const format = find<HTMLSelectElement>("select");
  const status = find(".status");
  const result = find(".result");
  const fix = find<HTMLButtonElement>(".fix");
  const repair = find(".repair");
  const links = find(".links");
  const inputs = [
    ...root.querySelectorAll<HTMLInputElement>('[type="number"]'),
  ];
  const base = find<HTMLInputElement>("[name=basename]");
  const pad = find<HTMLInputElement>("[type=checkbox]");
  const save = document.createElement("a");
  find(".links").after(save);
  let ready: File | undefined;
  let extension = "";
  function rename() {
    if (!ready) return;
    const output = named(ready, base.value, extension);
    save.download = output.name;
    save.textContent =
      (download ? "Download corrected " + extension + " - " : "Download ") +
      output.name;
    update(root, output);
  }
  function publish(file: File, format: string, corrected = false) {
    ready = file;
    extension = format;
    save.href = download || URL.createObjectURL(file);
    save.hidden = false;
    rename();
    if (corrected) fix.hidden = true;
  }
  let suggested = !!slot?.alternatives;
  if (slot) {
    find("h2").textContent = slot.title;
    find(".custom").hidden = true;
    find(".hint").hidden = false;
    format.value = slot.format ?? "JPG";
    const bounds = slot.bounds;
    const dimensions = bounds
      ? " Width " +
        bounds.width.join(" to ") +
        " px, height " +
        bounds.height.join(" to ") +
        " px. Ratio " +
        bounds.ratio.join(" to ") +
        "."
      : slot.width
        ? (slot.exact ? " Required " : " Preferred ") +
          slot.width +
          " x " +
          slot.height +
          " px."
        : "";
    const label = suggested ? " suggested target" : "";
    const size =
      slot.min === undefined
        ? "up to " + slot.max
        : slot.min + " to " + slot.max;
    find(".hint").textContent =
      format.value +
      label +
      ", " +
      size +
      " KB." +
      dimensions +
      " " +
      slot.hint;
    base.readOnly = !!slot.fixedName;
    if (suggested)
      find("small").textContent =
        "1 KB = 1,000 bytes. Check the portal if your file is outside the suggested range.";
    base.value = slot.name;
    find<HTMLInputElement>("[name=min]").value = String(slot.min ?? "");
    find<HTMLInputElement>("[name=max]").value = String(slot.max);
    if (slot.alternatives) {
      const range = document.createElement("select");
      const label = document.createElement("label");
      label.textContent = "Hand impression size range";
      const choices = [{ ...slot, label: "Overlap" }, ...slot.alternatives];
      for (const choice of choices)
        range.add(
          new Option(
            choice.label + " (" + choice.min + " to " + choice.max + " KB)",
          ),
        );
      label.append(range);
      find(".hint").after(label);
      range.oninput = () => {
        const choice = choices[range.selectedIndex];
        suggested = range.selectedIndex === 0;
        find<HTMLInputElement>("[name=min]").value = String(choice.min);
        find<HTMLInputElement>("[name=max]").value = String(choice.max);
      };
    }
    picker.setAttribute("aria-label", "Choose " + slot.title);
    find(".remove").textContent = extra ? "Remove document" : "Clear file";
  }
  let facts: Facts | undefined;
  let job = new AbortController();
  let download = "";
  let revision = 0;

  function clearResult() {
    revision++;
    fix.onclick = null;
    fix.hidden = true;
    ready = undefined;
    update(root);
    if (save.href) URL.revokeObjectURL(save.href);
    save.removeAttribute("href");
    save.hidden = true;
    download = "";
    result.replaceChildren();
    fix.disabled = false;
  }

  function message(text: string, state = "") {
    status.textContent = text;
    status.dataset.state = state;
  }

  function link(parent: Element, href: string, text: string) {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = text;
    parent.append(a);
    return a;
  }

  function refresh() {
    clearResult();
    repair.hidden = true;
    links.replaceChildren();
    find("ul").replaceChildren();
    const pdf = format.value === "PDF";
    find(".pixels").hidden = pdf;
    const rules: Rules = {
      format: format.value,
      bounds: slot?.bounds,
      minimum: slot?.minimum,
      a4: slot?.a4,
    };
    if (slot?.exact) {
      rules.width = slot.width;
      rules.height = slot.height;
    }
    for (const input of inputs) {
      if (pdf && input.closest(".pixels")) continue;
      if (!input.validity.valid) {
        message(
          input.parentElement!.textContent!.trim() +
            " - " +
            input.validationMessage,
          "fail",
        );
        return;
      }
      if (input.value)
        Object.assign(rules, { [input.name]: input.valueAsNumber });
    }
    if ((rules.min ?? 0) > (rules.max ?? Infinity)) {
      message("Minimum KB exceeds maximum KB.", "fail");
      return;
    }
    const file = picker.files?.[0];
    if (!facts || !file) {
      message(file ? "Checking file..." : "Waiting for a file");
      return;
    }
    const rows = compare(facts, rules);
    for (const row of rows) {
      const li = document.createElement("li");
      const prefix =
        row.ok === undefined ? "" : row.ok ? "Pass - " : "Check - ";
      li.textContent =
        prefix +
        (suggested && row.text.startsWith("Size:")
          ? row.text.replace("(required ", "(suggested ")
          : row.text);
      if (row.ok === false) li.className = "fail";
      find("ul").append(li);
    }
    const checked = rows.filter((row) => row.ok !== undefined);
    const failed = checked.filter((row) => !row.ok).length;
    if (!checked.length) return message("Enter requirements to compare");
    if (!failed) {
      publish(file, facts.format);
      return message(
        suggested
          ? "Matches the suggested target"
          : slot
            ? slot.minimum || slot.a4
              ? "File checks passed"
              : slot.bounds || slot.exact
                ? "Format, size and dimensions match"
                : "Format and size match"
            : "Matches all entered requirements",
        "pass",
      );
    }
    message(
      failed + " of " + checked.length + " checks need attention",
      "fail",
    );
    if (facts.format === "PDF") {
      if (rules.a4 && facts.wrongPage)
        link(links, "/resize-pdf/", "Resize PDF to A4");
      if (rules.format && !pdf)
        link(links, "/pdf-to-jpg/", "Convert PDF to JPG");
      if (facts.size / 1000 > (rules.max ?? Infinity))
        link(links, "/compress-pdf/", "Compress PDF");
    } else if (pdf) link(links, "/jpg-to-pdf/", "Make a PDF");
    else {
      if (rules.minimum) {
        const { width, height, dpi } = rules.minimum;
        if (
          facts.width < width ||
          facts.height < height ||
          !facts.dpi?.every((d) => d >= dpi)
        ) {
          links.textContent =
            "Rescan at a higher resolution and keep the DPI metadata. Enlarging the file cannot recover detail.";
          return;
        }
      }
      find(".padding").hidden = !rules.min || rules.format === "PNG";
      const png = rules.format === "PNG";
      fix.textContent = "Create corrected " + (png ? "PNG" : "JPG");
      find(".repair p").textContent =
        "Keep the whole image. " +
        (png
          ? "Margins stay transparent."
          : "Margins and transparent areas turn white.") +
        " Missing DPI defaults to 300 for export.";
      repair.hidden = false;
      fix.hidden = false;
      const sourceDpi = facts.dpi?.[0];
      const dpi =
        rules.dpi ?? (sourceDpi && sourceDpi <= 65535 ? sourceDpi : 300);
      const output = { ...rules };
      if (slot?.minimum) {
        output.width = facts.width;
        output.height = facts.height;
      } else if (slot?.bounds) {
        const { width, height } = facts;
        [output.width, output.height] = withinBounds(width, height, slot.bounds)
          ? [width, height]
          : slot.bounds.fit;
      } else if (slot?.width) {
        output.width = slot.width;
        output.height = slot.height;
      }
      const preferred = slot?.width && !slot.exact;
      fix.onclick = () => void makeCopy(file, output, preferred ? 200 : dpi);
      if (preferred)
        find(".repair p").textContent =
          "Fit to the preferred dimensions at 200 DPI with white margins.";
      else if (slot && output.width)
        find(".repair p").textContent =
          "Fit to " +
          output.width +
          " x " +
          output.height +
          " px with white margins. Review the preview before uploading.";
    }
  }

  async function makeCopy(file: File, rules: Rules, dpi: number) {
    const current = revision;
    fix.disabled = true;
    result.textContent = "Creating and checking copy...";
    try {
      const copy = await correct(file, rules, dpi, pad.checked);
      if (current !== revision) return;
      const actual = await inspect(copy, job.signal);
      if (current !== revision) return;
      if (compare(actual, rules).some((row) => row.ok === false))
        throw new Error(
          "The copy is " +
            actual.size / 1000 +
            " KB. Try another source or check the size limits.",
        );
      download = URL.createObjectURL(copy);
      const preview = new Image();
      preview.alt = "Corrected image preview";
      preview.src = download;
      result.textContent =
        "Copy matches - " +
        actual.width +
        " x " +
        actual.height +
        " px, " +
        dpi +
        " DPI, " +
        actual.size / 1000 +
        " KB";
      result.append(preview);
      publish(copy, actual.format, true);
    } catch (error) {
      if (current === revision) {
        const explanation = (error as Error).message;
        result.textContent = explanation.includes("allow JPG comments")
          ? "The JPG falls below the minimum size. Try a more detailed original or enable JPG comment padding."
          : explanation;
      }
    } finally {
      if (current === revision) fix.disabled = false;
    }
  }

  let error = "";
  picker.onchange = async () => {
    job.abort();
    job = new AbortController();
    const { signal } = job;
    facts = undefined;
    error = "";
    const file = picker.files?.[0];
    find(".filename").textContent = file?.name ?? "";
    find(".pick strong").textContent = file ? "Replace file" : "Choose file";
    refresh();
    if (!file) return;
    try {
      const info = await inspect(
        file,
        signal,
        !!slot?.a4 && file.size <= slot.max * 1000,
      );
      if (signal.aborted) return;
      facts = info;
      refresh();
    } catch (e) {
      if (signal.aborted) return;
      error = (e as Error).message;
      message(error, "fail");
    }
  };
  pad.oninput = refresh;
  find(".settings").oninput = (event) => {
    if (event.target === base) return rename();
    refresh();
    if (error) message(error, "fail");
  };
  find(".remove").onclick = () => {
    job.abort();
    clearResult();
    if (extra) {
      root.remove();
      update(root);
      extra.hidden = false;
      extra.focus();
      return;
    }
    if (slot) {
      picker.value = "";
      picker.dispatchEvent(new Event("change"));
      picker.focus();
      return;
    }
    root.remove();
    update(root);
    if (!list.childElementCount) addFile();
    add.focus();
  };
  refresh();
  return slot ? picker : format;
}

const preset = presets.find((p) => p.slug === list.getAttribute("data-preset"));
if (preset) {
  for (const slot of preset.files) addFile(slot);
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-extra]",
  )) {
    const slot = preset.extras?.find((s) => s.name === button.dataset.extra);
    if (slot)
      button.onclick = () => {
        button.hidden = true;
        addFile(slot, button).focus();
      };
  }
} else addFile();
add.onclick = () => addFile().focus();
