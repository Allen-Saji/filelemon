import { compare, correct, inspect, type Facts, type Rules } from "./check";

const list = document.querySelector("#files")!;
const template = document.querySelector<HTMLTemplateElement>("#slot")!;
const add = document.querySelector<HTMLButtonElement>("#add")!;

function addFile() {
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
  let facts: Facts | undefined;
  let job = new AbortController();
  let download = "";
  let revision = 0;

  function clearResult() {
    revision++;
    fix.onclick = null;
    fix.hidden = true;
    if (download) URL.revokeObjectURL(download);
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
    const rules: Rules = { format: format.value };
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
      li.textContent = prefix + row.text;
      if (row.ok === false) li.className = "fail";
      find("ul").append(li);
    }
    const checked = rows.filter((row) => row.ok !== undefined);
    const failed = checked.filter((row) => !row.ok).length;
    if (!checked.length) return message("Enter requirements to compare");
    if (!failed) return message("Matches all entered requirements", "pass");
    message(
      failed + " of " + checked.length + " checks need attention",
      "fail",
    );
    if (facts.format === "PDF") {
      if (rules.format && !pdf)
        link(links, "/pdf-to-jpg/", "Convert PDF to JPG");
      if (facts.size / 1000 > (rules.max ?? Infinity))
        link(links, "/compress-pdf/", "Compress PDF");
    } else if (pdf) link(links, "/jpg-to-pdf/", "Make a PDF");
    else {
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
      fix.onclick = () => void makeCopy(file, rules, dpi);
    }
  }

  async function makeCopy(file: File, rules: Rules, dpi: number) {
    const current = revision;
    fix.disabled = true;
    result.textContent = "Creating and checking copy...";
    try {
      const copy = await correct(file, rules, dpi);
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
      link(result, download, "Download corrected " + actual.format).download =
        copy.name;
    } catch (error) {
      if (current === revision) {
        const explanation = (error as Error).message;
        result.textContent = explanation.includes("allow JPG comments")
          ? "The JPG falls below the minimum size. Try a more detailed original."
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
      const info = await inspect(file, signal);
      if (signal.aborted) return;
      facts = info;
      refresh();
    } catch (e) {
      if (signal.aborted) return;
      error = (e as Error).message;
      message(error, "fail");
    }
  };
  find(".settings").oninput = () => {
    refresh();
    if (error) message(error, "fail");
  };
  find(".remove").onclick = () => {
    job.abort();
    clearResult();
    root.remove();
    if (!list.childElementCount) addFile();
    add.focus();
  };
  return format;
}

addFile();
add.onclick = () => addFile().focus();
