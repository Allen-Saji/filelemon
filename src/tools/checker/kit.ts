const zip = document.querySelector<HTMLButtonElement>("#zip")!;
const progress = document.querySelector("#progress")!;
const entries = new Map<HTMLElement, File>();
let version = 0;

export function named(file: File, base: string, format: string) {
  const stem =
    (base.trim() || file.name.replace(/\.[^.]+$/, ""))
      .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, "_")
      .trim()
      .slice(0, 80) || "file";
  return new File([file], stem + "." + format.toLowerCase(), {
    type: file.type,
  });
}

export function update(root: HTMLElement, file?: File) {
  version++;
  if (file) entries.set(root, file);
  else entries.delete(root);
  const count = document.querySelectorAll("#files article").length;
  const files = [...entries.values()];
  const duplicate =
    new Set(files.map((f) => f.name.toLowerCase())).size !== files.length;
  const large = files.reduce((sum, f) => sum + f.size, 0) > 100_000_000;
  progress.textContent = duplicate
    ? "Choose a different download name for each file."
    : large
      ? "Over 100 MB. Save the files individually."
      : files.length + " of " + count + " files ready.";
  zip.disabled = duplicate || large || !count || count !== files.length;
}

zip.onclick = async () => {
  const current = version;
  zip.disabled = true;
  progress.textContent = "Preparing ZIP...";
  try {
    const { zipSync } = await import("fflate");
    const contents: Record<string, Uint8Array> = Object.create(null);
    for (const file of [...entries.values()]) {
      contents[file.name] = new Uint8Array(await file.arrayBuffer());
      if (version !== current) return;
    }
    if (version !== current) return;
    const bytes = zipSync(contents, { level: 0 });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([new Uint8Array(bytes)], { type: "application/zip" }),
    );
    a.download =
      (document.querySelector<HTMLElement>("#files")!.dataset.preset ||
        "application-files") + ".zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    progress.textContent = entries.size + " files in " + a.download;
  } catch {
    if (current === version)
      progress.textContent = "Could not create ZIP. Save each file separately.";
  } finally {
    if (version === current) zip.disabled = false;
  }
};
