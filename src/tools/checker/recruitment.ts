import { slots } from "./ibps";
import type { Preset, Slot } from "./presets";

const shared = {
  group: "Applications",
  icon: 11,
  verified: "2026-12-30",
  cycle: "2026 notice",
};

const certificate: Slot = {
  title: "Class 10 or equivalent certificate",
  name: "class-10",
  format: "PDF",
  max: 500,
  a4: true,
  hint: "Use A4 for every page. Make sure the text is readable.",
};

function bank(
  slug: string,
  name: string,
  role: string,
  source: string,
  annexure: string,
  clause?: string,
): Preset {
  const files: Slot[] = slots.map((file) =>
    file.name !== "declaration"
      ? file
      : {
          ...file,
          hint:
            "Copy the wording from " +
            annexure +
            " in English, using black ink on white paper. " +
            (clause
              ? "Use your own handwriting and avoid block capitals."
              : "Include your name and date of birth."),
        },
  );
  if (clause) files.push(certificate);
  return {
    ...shared,
    slug,
    name,
    title: name + " photo, signature and document checker",
    guide: role + " left thumb impression handwritten declaration",
    description: clause
      ? "Check four JPGs and your Class 10 certificate PDF."
      : "Prepare your photo, signature, thumb impression and declaration.",
    notice: name + " " + annexure,
    source,
    instructions:
      "Capture a live photo separately during registration. Scan at 200 DPI or higher. The pixel dimensions below are preferred." +
      (clause
        ? " Check " + clause + " for a possible extra certificate."
        : " Use the declaration in this recruitment notice."),
    files,
    extras: clause
      ? [
          {
            ...certificate,
            title: clause + " certificate",
            name: "additional-certificate",
            hint: "Only include this A4 PDF if " + clause + " applies to you.",
          },
        ]
      : undefined,
  };
}

export const recruitment: Preset[] = [
  bank(
    "sbi-po-2026",
    "SBI PO (2026)",
    "State Bank of India Probationary Officer",
    "https://sbi.bank.in/documents/77530/57941334/18062026_1_Detailed_Adv.2026.pdf/1f1a9532-8a2f-6e59-08a0-616d62a497b1?download=true&t=1781759726353&version=1.0",
    "Annexure II",
  ),
  bank(
    "sbi-clerk-2026",
    "SBI Clerk (2026)",
    "State Bank of India Junior Associates",
    "https://sbi.bank.in/webfiles/uploads/files_2627/08/JA_2026_Backlog_Detailed_Advt_ENG.pdf",
    "Annexure II",
  ),
  bank(
    "ibps-po-xvi-2026",
    "IBPS PO XVI (2026)",
    "Probationary Officer Management Trainee",
    "https://www.ibps.in/wp-content/uploads/Detailed-Notification_CRP-PO-XVI_Final_V1_30.06.2026.pdf",
    "Annexure III",
    "Clause J (ix)",
  ),
  bank(
    "ibps-clerk-xvi-2026",
    "IBPS Clerk XVI (2026)",
    "CSA Customer Service Associate",
    "https://www.ibps.in/wp-content/uploads/Notification_CRP_CSA_XVI-Final.pdf#page=55",
    "Annexure IV",
    "Clause K (ix)",
  ),
  {
    ...shared,
    slug: "rrb-ntpc-graduate-2025",
    name: "Railway RRB NTPC Graduate (2025)",
    cycle: "Archived CEN 06/2025",
    title: "RRB NTPC Graduate 2025 signature checker",
    description: "Check the signature scan and optional caste certificate.",
    guide: "Railway Recruitment Board CEN 06/2025 graduate JPG DPI",
    source:
      "https://www.rrbcdg.gov.in/uploads/2025/06-NTPCG/062025NTPCG-ApplicationFAQs.pdf#page=16",
    notice: "RRB NTPC Graduate application FAQ",
    instructions:
      "Take the live photo in the application. Sign in joined handwriting with black ink on white paper. Centre it in the 35 x 20 mm box. Check the scan settings yourself. DPI metadata alone cannot establish scan quality.",
    files: [
      {
        title: "Signature",
        name: "signature",
        min: 30,
        max: 49,
        minimum: { width: 140, height: 60, dpi: 100 },
        hint: "At least 140 x 60 px. Scan at 100 DPI or higher. If the density is missing, export a scan with DPI metadata.",
      },
    ],
    extras: [
      {
        title: "Caste certificate",
        name: "caste-certificate",
        format: "PDF",
        max: 400,
        hint: "Include this only if requested by the form.",
      },
    ],
  },
];
