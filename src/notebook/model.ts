/**
 * The standard lab notebook entry, following the structure shared by PEC-OBE lab manuals:
 * header → CLO block → objective … conclusion → references → self-assessment rubric.
 * All PLO numbers here use set B numbering (see data/plos.ts).
 */

export type EntryType = "regular" | "oel" | "cep" | "project";
export type EntryStatus = "draft" | "submitted";
export type Visibility = "private" | "link" | "community" | "public";
export type CloDomain = "" | "cognitive" | "psychomotor" | "affective";

export const ENTRY_TYPES: { id: EntryType; label: string; hint: string }[] = [
  { id: "regular", label: "Regular lab", hint: "One lab session from your course" },
  { id: "oel", label: "Open-ended lab", hint: "You define part of the problem and method" },
  { id: "cep", label: "Complex engineering problem", hint: "No single right answer; several constraints" },
  { id: "project", label: "Project log", hint: "Work that spans several sessions" },
];

export const VISIBILITY: { id: Visibility; label: string; hint: string }[] = [
  { id: "private", label: "Private", hint: "Only you" },
  { id: "link", label: "Link only", hint: "Anyone you send the link to" },
  { id: "community", label: "Community", hint: "Signed-in simie students" },
  { id: "public", label: "Public", hint: "Everyone, shown on your profile" },
];

export const CLO_LEVELS: Record<Exclude<CloDomain, "">, string[]> = {
  cognitive: ["C1 Remember", "C2 Understand", "C3 Apply", "C4 Analyze", "C5 Evaluate", "C6 Create"],
  psychomotor: [
    "P1 Perception", "P2 Set", "P3 Guided Response", "P4 Mechanism",
    "P5 Complex Overt Response", "P6 Adaptation", "P7 Origination",
  ],
  affective: ["A1 Receiving", "A2 Responding", "A3 Valuing", "A4 Organization", "A5 Internalizing"],
};

export type SectionKey =
  | "objective" | "apparatus" | "theory" | "procedure" | "observations" | "calculations"
  | "results" | "discussion" | "safety" | "application" | "conclusion" | "references";

export interface SectionDef {
  key: SectionKey;
  title: string;
  prompt: string;
  required: boolean;
  /** PLOs (set B) this section provides evidence for */
  plos: number[];
}

export const SECTIONS: SectionDef[] = [
  { key: "objective", title: "Objective", prompt: "What does this session set out to do?", required: true, plos: [1] },
  { key: "apparatus", title: "Apparatus and components", prompt: "Equipment, components and their values.", required: true, plos: [5] },
  { key: "theory", title: "Theory", prompt: "Background, block diagram, key equations.", required: false, plos: [1] },
  { key: "procedure", title: "Procedure", prompt: "Numbered steps, in your own words, past tense.", required: true, plos: [4] },
  { key: "observations", title: "Observations and data", prompt: "Readings, waveforms and anything you noticed.", required: true, plos: [4] },
  { key: "calculations", title: "Calculations", prompt: "Gain, cut-off frequency, percentage error…", required: false, plos: [2] },
  { key: "results", title: "Results", prompt: "What did you find?", required: true, plos: [4] },
  { key: "discussion", title: "Discussion and error analysis", prompt: "Why do the results differ from theory?", required: false, plos: [2] },
  { key: "safety", title: "Safety, ethics and society", prompt: "Patient safety, standards, sustainability.", required: false, plos: [6, 7] },
  { key: "application", title: "Real-life application", prompt: "Where is this used in a hospital or clinic?", required: false, plos: [6] },
  { key: "conclusion", title: "Conclusion", prompt: "What did you learn?", required: true, plos: [9] },
  { key: "references", title: "References", prompt: "Lab manual, textbook, datasheets, papers.", required: false, plos: [11] },
];

/** Standard self-assessment rubric: each criterion scored 0–4, weights sum to 100. */
export interface Criterion {
  id: string;
  title: string;
  weight: number;
  plo: number;
  levels: [string, string, string, string, string];
}

export const RUBRIC: Criterion[] = [
  {
    id: "equipment", title: "Use of equipment and tools", weight: 20, plo: 5,
    levels: ["Could not set up", "Set up with lots of help", "Set up with some help", "Set up correctly", "Set up and explained choices"],
  },
  {
    id: "procedure", title: "Following the procedure", weight: 20, plo: 4,
    levels: ["Not followed", "Slightly followed", "Partly followed", "Mostly followed", "Fully followed and adapted"],
  },
  {
    id: "data", title: "Recording observations and data", weight: 20, plo: 4,
    levels: ["Nothing recorded", "Few readings", "Some readings, gaps", "Complete readings", "Complete, clear and checked"],
  },
  {
    id: "analysis", title: "Calculations and analysis", weight: 20, plo: 2,
    levels: ["None", "Attempted, mostly wrong", "Partly correct", "Correct", "Correct, with error analysis"],
  },
  {
    id: "communication", title: "Results and conclusion", weight: 20, plo: 9,
    levels: ["Missing", "Unclear", "Partly clear", "Clear", "Clear and linked to theory"],
  },
];

export interface Reading {
  label: string;
  value: string;
  unit: string;
}

export interface EntrySource {
  kind: "simulation" | "circuit";
  /** device slug or circuit id */
  ref: string;
  name: string;
  /** one-line summary of what happened, shown on the entry */
  summary: string;
  durationSec?: number;
}

export interface EntryVersion {
  version: number;
  submittedAt: string;
  sections: Record<SectionKey, string>;
  scores: Record<string, number>;
}

export interface NotebookEntry {
  id: string;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  version: number;
  status: EntryStatus;
  type: EntryType;
  visibility: Visibility;
  title: string;
  header: { course: string; labNo: string; date: string; instructor: string };
  clo: { statement: string; domain: CloDomain; level: string; plos: number[] };
  sections: Record<SectionKey, string>;
  readings: Reading[];
  source?: EntrySource;
  /** criterion id → 0..4; empty until the student self-assesses */
  scores: Record<string, number>;
  history: EntryVersion[];
}

export const emptySections = (): Record<SectionKey, string> =>
  Object.fromEntries(SECTIONS.map((s) => [s.key, ""])) as Record<SectionKey, string>;

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Today's date in the student's own time zone, as YYYY-MM-DD. */
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const createEntry = (init: Partial<NotebookEntry> = {}): NotebookEntry => {
  const now = new Date().toISOString();
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    version: 0,
    status: "draft",
    type: "regular",
    visibility: "private",
    title: "Untitled lab entry",
    header: { course: "", labNo: "", date: localDate(), instructor: "" },
    clo: { statement: "", domain: "", level: "", plos: [] },
    sections: emptySections(),
    readings: [],
    scores: {},
    history: [],
    ...init,
  };
};

/** Required sections still empty — shown as margin notes and blocking submit. */
export const missingRequired = (e: NotebookEntry) =>
  SECTIONS.filter((s) => s.required && !e.sections[s.key].trim());

export const isAssessed = (e: NotebookEntry) => RUBRIC.every((c) => typeof e.scores[c.id] === "number");

/** Weighted CLO score, 0–100, from the self-assessment rubric. */
export const weightedScore = (scores: Record<string, number>) => {
  const total = RUBRIC.reduce((sum, c) => sum + ((scores[c.id] ?? 0) / 4) * c.weight, 0);
  return Math.round(total);
};

/** PLOs (set B) this entry gives evidence for: filled sections + rubric + the student's CLO mapping. */
export const evidencedPlos = (e: NotebookEntry) => {
  const set = new Set<number>(e.clo.plos);
  SECTIONS.forEach((s) => {
    if (e.sections[s.key].trim()) s.plos.forEach((p) => set.add(p));
  });
  RUBRIC.forEach((c) => {
    if (typeof e.scores[c.id] === "number") set.add(c.plo);
  });
  if (e.type === "oel" || e.type === "cep") set.add(3);
  if (e.type === "project") set.add(10);
  return [...set].sort((a, b) => a - b);
};

export interface PloAttainment {
  plo: number;
  /** average rubric percentage for this PLO across submitted entries, or null if never assessed */
  attainment: number | null;
  /** number of submitted entries that give evidence for this PLO */
  evidence: number;
}

/** Attainment per PLO (set B numbering), from submitted entries only. */
export const computeAttainment = (entries: NotebookEntry[]): PloAttainment[] => {
  const submitted = entries.filter((e) => e.status === "submitted");
  const result: PloAttainment[] = [];
  for (let plo = 1; plo <= 11; plo++) {
    const criteria = RUBRIC.filter((c) => c.plo === plo);
    const pcts: number[] = [];
    if (criteria.length) {
      submitted.forEach((e) => {
        criteria.forEach((c) => {
          if (typeof e.scores[c.id] === "number") pcts.push((e.scores[c.id] / 4) * 100);
        });
      });
    }
    result.push({
      plo,
      attainment: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
      evidence: submitted.filter((e) => evidencedPlos(e).includes(plo)).length,
    });
  }
  return result;
};
