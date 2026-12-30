import { recruitment } from "./recruitment";
import type { ImageBounds, ImageMinimum } from "./check";
import { ibps, slots } from "./ibps";

export interface Slot {
  title: string;
  name: string;
  format?: "JPG" | "PDF";
  min?: number;
  max: number;
  width?: number;
  height?: number;
  exact?: boolean;
  a4?: boolean;
  minimum?: ImageMinimum;
  fixedName?: boolean;
  bounds?: ImageBounds;
  hint: string;
  alternatives?: { min: number; max: number; label: string }[];
}

export interface Preset {
  slug: string;
  name: string;
  group: string;
  icon: number;
  title: string;
  description: string;
  guide: string;
  source: string;
  verified: string;
  notice: string;
  guideLink?: { url: string; label: string };
  cycle: string;
  instructions: string;
  files: Slot[];
  extras?: Slot[];
}

const common = {
  cycle: "2026 notice",
  group: "Applications",
  icon: 11,
  verified: "2026-12-29",
};
const photo: Slot = {
  name: "photo",
  title: "Passport photograph",
  min: 10,
  max: 200,
  hint: "Use a recent colour photo on white. Show your ears and leave your face uncovered. Your face should fill about 80% of the frame.",
};
const signature: Slot = {
  name: "signature",
  title: "Signature",
  min: 10,
  max: 100,
  hint: "Check that every stroke is legible.",
};
function pdf(name: string, title: string, hint: string): Slot {
  return { name, title, format: "PDF", min: 50, max: 300, hint };
}
const id: Slot = {
  name: "identity",
  title: "Identity proof",
  min: 10,
  max: 200,
  hint: "For identity verification without Aadhaar or DigiLocker.",
};
const disability = pdf(
  "disability",
  "Disability certificate",
  "Use the applicable disability or UDID certificate.",
);
export const presets: Preset[] = [
  ...recruitment,
  {
    ...common,
    slug: "upsc-cse-2026",
    name: "UPSC CSE (2026)",
    title: "UPSC CSE 2026 photo and signature size checker",
    description: "Check JPG sizes and save photo.jpg and signature.jpg.",
    guide: "Civil Services Preliminary CAF photo signature filename",
    source:
      "https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf#page=18",
    notice: "UPSC CSE 2026 notice",
    guideLink: {
      url: "https://upsconline.nic.in/ngrp/assets/PDF/instruction-photo-signature-upload-upsc.pdf",
      label: "UPSC upload guide",
    },
    instructions:
      "Capture a live photo in the application too. Downloads use the names in the upload guide. Check the images against the portal before submitting.",
    files: [
      {
        ...photo,
        min: 20,
        fixedName: true,
        hint: "Face the camera with both ears visible. Your face should fill at least 75% of the photo.",
      },
      {
        ...signature,
        min: 20,
        fixedName: true,
        hint: "Sign three times in black ink, one below the other on white paper. Check the portal for dimensions. The guide says 350 to 500 pixels without specifying an axis, so this check covers format and size only.",
      },
    ],
  },
  {
    ...common,
    slug: "kerala-psc-otr",
    name: "Kerala PSC registration",
    cycle: "One-time registration",
    title: "Kerala PSC Thulasi photo and signature size checker",
    description:
      "Fit your registration photo and signature to the required pixels and 30 KB limit.",
    guide: "Kerala Public Service Commission OTR 150 x 200 150 x 100 JPG",
    source:
      "https://www.keralapsc.gov.in/sites/default/files/inline-files/document_243_-2-74.pdf#page=43",
    notice: "Kerala PSC general conditions, section 7",
    guideLink: {
      url: "/name-date-photo/",
      label: "Add a name and date before checking",
    },
    instructions:
      "For a new profile, use a photo taken within the last six months. Check the name and date yourself. The tool checks pixels, format and file size.",
    files: [
      {
        title: "Photograph",
        name: "photo",
        max: 30,
        width: 150,
        height: 200,
        exact: true,
        hint: "Print your name and the date the photo was taken at the bottom. Use a light background.",
      },
      {
        title: "Signature",
        name: "signature",
        max: 30,
        width: 150,
        height: 100,
        exact: true,
        hint: "Keep every stroke visible and check the result at actual size.",
      },
    ],
  },
  {
    ...common,
    slug: "gate-2026",
    name: "GATE (2026)",
    title: "GATE 2026 photo and signature dimension checker",
    description: "Check pixel ranges, aspect ratios and JPG sizes for GATE.",
    guide: "GATE engineering GOAPS signature photo ratio dimensions",
    source: "https://gate2026.iitg.ac.in/photograph-and-signature.html",
    notice: "IIT Guwahati GATE 2026 specifications",
    instructions:
      "The aspect ratio is width divided by height. Check face and ink coverage yourself after any resize. Margins can make the subject too small.",
    files: [
      {
        ...photo,
        min: 5,
        max: 600,
        bounds: {
          width: [200, 530],
          height: [260, 690],
          ratio: [0.66, 0.89],
          fit: [420, 540],
        },
        hint: "Use a colour photo on white. Your face should cover 60 to 70% of the image.",
      },
      {
        ...signature,
        min: 3,
        max: 300,
        bounds: {
          width: [250, 580],
          height: [80, 180],
          ratio: [2.75, 3.75],
          fit: [540, 160],
        },
        hint: "Use black or dark blue ink. The signature should occupy 70 to 80% of the image.",
      },
    ],
  },
  {
    ...common,
    slug: "cuet-ug-2026",
    name: "CUET UG (2026)",
    title: "CUET UG 2026 photo, signature and document checker",
    description:
      "Check CUET photos and signatures with optional ID and disability documents.",
    guide:
      "Common University Entrance Test undergraduate NTA UDID identity proof",
    source:
      "https://cdnbbsr.s3waas.gov.in/s3d1a21da7bca4abff8b0b61b87597de73/uploads/2026/01/202601031633478370.pdf#page=10",
    notice: "CUET UG 2026 bulletin, PDF page 10",
    instructions:
      "Capture a live photo separately in the application. Add the identity document if you verify without Aadhaar or DigiLocker. Include a disability certificate if applicable.",
    files: [photo, { ...signature, max: 50 }],
    extras: [id, disability],
  },
  {
    ...common,
    slug: "ssc-cgl-2026",
    name: "SSC CGL (2026)",
    title: "SSC CGL 2026 signature size checker (10 to 20 KB)",
    description: "Check a scanned signature against the 10 to 20 KB JPG limit.",
    guide: "SSC Combined Graduate Level signature JPEG size",
    source:
      "https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf#page=18",
    notice: "SSC CGL 2026 notice, section 9",
    instructions:
      "Capture your photo in the SSC application. This checker covers the signature only. The notice gives an approximate print size, so check the proportions yourself.",
    files: [
      {
        ...signature,
        max: 20,
        hint: "Aim for about 6 cm wide by 2 cm high. Avoid a tiny or blurred signature.",
      },
    ],
  },
  {
    ...common,
    slug: "jee-main-2026",
    name: "JEE Main (2026)",
    title: "JEE Main 2026 photo, signature and Class 10 PDF checker",
    description: "Check your photo, signature and Class 10 document together.",
    guide: "JEE Main Class X marksheet identity proof disability certificate",
    source:
      "https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2025/11/202511021649722475.pdf#page=10",
    notice: "JEE Main 2026 bulletin, PDF page 10",
    instructions:
      "Take the live photo separately in the application. Add identity proof or a disability certificate below if your form asks for it.",
    files: [
      photo,
      signature,
      pdf(
        "class-10",
        "Class 10 document",
        "Use the certificate or marksheet from Class 10 or its equivalent.",
      ),
    ],
    extras: [id, disability],
  },
  {
    ...common,
    slug: "neet-ug-2026",
    name: "NEET UG (2026)",
    title: "NEET UG 2026 photo, signature and PDF size checker",
    description:
      "Check your photo, signature, hand impressions and supporting PDFs.",
    guide:
      "NEET UG Class X certificate marksheet fingerprints thumb impressions address proof",
    source:
      "https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/02/202602231394640855.pdf#page=21",
    notice: "NEET UG 2026 bulletin, PDF pages 21 and 22",
    instructions:
      "Take the live photo in the portal. Check your form for additional documents, including any scribe paperwork. The bulletin lists two different limits for hand impressions. Confirm the range in your portal.",
    files: [
      {
        ...photo,
        hint: "Use a recent colour or black and white photo against white. Show your ears and leave your face uncovered. Your face should fill about 80% of the frame.",
      },
      signature,
      {
        name: "hand-impressions",
        title: "Finger and thumb impressions",
        min: 50,
        max: 200,
        alternatives: [
          { min: 10, max: 200, label: "Page 21" },
          { min: 50, max: 300, label: "Page 22" },
        ],
        hint: "Include both hands. Page 21 gives 10 to 200 KB and page 22 gives 50 to 300 KB. The suggested target fits both.",
      },
      pdf(
        "class-10-certificate",
        "Class 10 certificate",
        "Use the Class 10 or equivalent certificate.",
      ),
      pdf(
        "class-10-marksheet",
        "Class 10 marksheet",
        "Use the separate marksheet or equivalent.",
      ),
      pdf(
        "address",
        "Address proof",
        "Include your present and permanent addresses.",
      ),
    ],
    extras: [
      id,
      disability,
      pdf("category", "Category certificate", "Include this if applicable."),
      pdf(
        "conversion",
        "CGPA conversion certificate",
        "For Class 10 grades reported as CGPA.",
      ),
      pdf(
        "nationality",
        "Nationality document",
        "Check the notice for applicable NRI, OCI or foreign national documents.",
      ),
    ],
  },
  {
    ...ibps,
    cycle: "Archived 2025 notice",
    notice: "IBPS Annexure III",
    instructions:
      "Pixel sizes are preferred. Scan at 200 DPI or higher. The portal also requires live photo capture. Certificates and other documents are separate.",
    files: slots,
  },
];
