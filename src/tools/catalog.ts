import { examDirectory } from "./checker/search";
import { presets } from "./checker/presets";
import { catalog as images } from "./studio/catalog";
import { pdfTools } from "./pdf/catalog";

export const checker = {
  slug: "application-file-checker",
  group: "Applications",
  icon: 11,
  name: "Application file checker",
  title: "Check application files before upload",
  description: "Check format, size, pixels and DPI against your form.",
  guide: "Photo signature document JPG PNG PDF KB dimensions upload requirements",
};

export const catalog = [...images, ...pdfTools, checker];
export { examDirectory };
export const pages = [...catalog, examDirectory, ...presets];

export const applicationTools = new Set([
  checker.slug, "passport-photo", "resize-signature", "id-card-to-pdf",
  "fill-pdf", "self-attest-pdf", "thumb-impression", "handwritten-declaration",
]);
