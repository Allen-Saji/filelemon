export const ibps = {
  slug: "ibps-rrb-xiv-2025",
  name: "IBPS RRB XIV (2025)",
  group: "Applications",
  icon: 11,
  title: "IBPS RRB XIV 2025 photo and signature checker",
  description:
    "Check four images against the archived 2025 notice and save a named ZIP.",
  guide: "Left thumb impression handwritten declaration JPG",
  source:
    "https://www.ibps.in/wp-content/uploads/CRP-RRBs-XIV_Final_AD_1.9.25.pdf#page=53",
  verified: "2026-12-29",
};

export const slots = [
  {
    title: "Photograph",
    name: "photo",
    min: 20,
    max: 50,
    width: 200,
    height: 230,
    hint: "Use a recent colour portrait. Live capture is a separate step.",
  },
  {
    title: "Signature",
    name: "signature",
    min: 10,
    max: 20,
    width: 140,
    height: 60,
    hint: "Sign in black ink on white paper. Avoid block capitals.",
  },
  {
    title: "Left thumb impression",
    name: "left-thumb",
    min: 20,
    max: 50,
    width: 240,
    height: 240,
    hint: "Use blue or black ink on white paper. See the notice for alternatives.",
  },
  {
    title: "Handwritten declaration",
    name: "declaration",
    min: 50,
    max: 100,
    width: 800,
    height: 400,
    hint: "Use the wording in Annexure III. Write in English in black ink on white paper, without block capitals.",
  },
];
export type Slot = (typeof slots)[number];
