import {
  PDFDocument,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
  PDFOptionList,
} from "pdf-lib";

export async function fieldsFor(
  file: File,
  container: HTMLElement,
  signal: AbortSignal,
) {
  const doc = await PDFDocument.load(await file.arrayBuffer());
  signal.throwIfAborted();
  const edits: ((pdf: PDFDocument) => void)[] = [];
  for (const field of doc.getForm().getFields()) {
    if (field.isReadOnly()) continue;
    const name = field.getName();
    const label = document.createElement("label");
    label.textContent = name;
    if (field instanceof PDFTextField && !field.isPassword()) {
      const input = document.createElement(
        field.isMultiline() ? "textarea" : "input",
      );
      const before = field.getText() || "";
      input.value = before;
      if (field.getMaxLength()) input.maxLength = field.getMaxLength()!;
      edits.push((pdf) => {
        if (input.value !== before)
          pdf.getForm().getTextField(name).setText(input.value);
      });
      label.append(input);
    } else if (field instanceof PDFCheckBox) {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = field.isChecked();
      label.className = "check";
      label.prepend(input);
      edits.push((pdf) => {
        const box = pdf.getForm().getCheckBox(name);
        if (input.checked !== box.isChecked())
          input.checked ? box.check() : box.uncheck();
      });
    } else if (
      field instanceof PDFDropdown ||
      field instanceof PDFRadioGroup ||
      field instanceof PDFOptionList
    ) {
      const select = document.createElement("select");
      const initial =
        field instanceof PDFRadioGroup
          ? [field.getSelected()]
          : field.getSelected();
      if (!(field instanceof PDFRadioGroup))
        select.multiple = field.isMultiselect();
      if (!select.multiple) select.add(new Option("Choose an option", ""));
      for (const choice of field.getOptions())
        select.add(new Option(choice, choice, false, initial.includes(choice)));
      label.append(select);
      let dirty = false;
      select.onchange = () => {
        dirty = true;
      };
      edits.push((pdf) => {
        if (!dirty) return;
        const next = pdf.getForm().getField(name);
        const values = Array.from(
          select.selectedOptions,
          (o) => o.value,
        ).filter(Boolean);
        if (next instanceof PDFRadioGroup)
          values.length ? next.select(values[0]) : next.clear();
        if (next instanceof PDFDropdown || next instanceof PDFOptionList)
          values.length ? next.select(values) : next.clear();
      });
    } else continue;
    container.append(label);
  }
  return (pdf: PDFDocument) => {
    for (const apply of edits) apply(pdf);
  };
}
