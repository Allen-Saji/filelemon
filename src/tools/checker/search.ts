import { presets } from "./presets";

export const examDirectory = {
  slug: "india-exams",
  name: "Indian exams",
  description: "Find photo, signature and document requirements by exam and year.",
};

const aliases: Record<string, string> = {
  "civil services": "upsc",
  "combined graduate level": "ssc",
  "kerala public service commission": "kerala psc",
  "thulasi": "kerala psc",
  "railway": "ntpc",
  "goaps": "gate",
  "jeemain": "jee",
  "neetug": "neet",
  "ssccgl": "ssc",
};

const exams = presets.map(({ slug, name, description, cycle }) => ({
  slug, name, description: cycle + ". " + description,
  terms: slug.split("-"),
}));
const identifiers = new Set([
  "sbi", "ibps", "rrb", "ntpc", "upsc", "psc", "gate", "cuet", "ssc", "jee", "neet",
]);

// Require an exam identifier. File types and sizes alone never select a preset.
export function searchExams(phrase: string) {
  const query = phrase.replace(/([a-z])(20\d{2})\b/g, "$1 $2");
  const words = new Set(query.split(/\W+/));
  for (const [alias, replacement] of Object.entries(aliases)) {
    if (new RegExp("\\b" + alias + "\\b").test(query))
      replacement.split(" ").forEach(word => words.add(word));
  }
  if (![...words].some(word => identifiers.has(word)))
    return words.has("exam") || words.has("exams") ? [examDirectory] : [];

  const terms = [...words].filter(word =>
    identifiers.has(word) || /^(po|clerk|20\d{2})$/.test(word),
  );
  const matches = exams.filter(exam => terms.every(t => exam.terms.includes(t)));
  return matches.length ? matches : [examDirectory];
}
