/**
 * PEC Program Learning Outcomes.
 * Set A — PEC Manual of Accreditation 2019 (12 graduate attributes), batches up to 2024.
 * Set B — batch 2025 onwards (11 PLOs, aligned with IEA Graduate Attributes v4, 2021).
 *
 * simie stores every PLO reference in set B numbering and converts for display.
 */

export type PloSet = "A" | "B";

export interface Plo {
  n: number;
  title: string;
}

export const PLO_SET_B: Plo[] = [
  { n: 1, title: "Engineering Knowledge" },
  { n: 2, title: "Problem Analysis" },
  { n: 3, title: "Design/Development of Solutions" },
  { n: 4, title: "Investigation" },
  { n: 5, title: "Tool Usage" },
  { n: 6, title: "The Engineer and the World" },
  { n: 7, title: "Ethics" },
  { n: 8, title: "Individual and Collaborative Team Work" },
  { n: 9, title: "Communication" },
  { n: 10, title: "Project Management and Finance" },
  { n: 11, title: "Lifelong Learning" },
];

export const PLO_SET_A: Plo[] = [
  { n: 1, title: "Engineering Knowledge" },
  { n: 2, title: "Problem Analysis" },
  { n: 3, title: "Design/Development of Solutions" },
  { n: 4, title: "Investigation" },
  { n: 5, title: "Modern Tool Usage" },
  { n: 6, title: "The Engineer and Society" },
  { n: 7, title: "Environment and Sustainability" },
  { n: 8, title: "Ethics" },
  { n: 9, title: "Individual and Team Work" },
  { n: 10, title: "Communication" },
  { n: 11, title: "Project Management" },
  { n: 12, title: "Lifelong Learning" },
];

/** Set B number → the set A number(s) it corresponds to. */
const B_TO_A: Record<number, number[]> = {
  1: [1], 2: [2], 3: [3], 4: [4], 5: [5], 6: [6, 7], 7: [8], 8: [9], 9: [10], 10: [11], 11: [12],
};

export const ploSetForBatch = (batchYear: number): PloSet => (batchYear >= 2025 ? "B" : "A");

export const plosFor = (set: PloSet) => (set === "B" ? PLO_SET_B : PLO_SET_A);

/** Converts set-B PLO numbers into the numbering of the student's set. */
export const toSet = (plosB: number[], set: PloSet): number[] => {
  if (set === "B") return [...new Set(plosB)].sort((a, b) => a - b);
  return [...new Set(plosB.flatMap((n) => B_TO_A[n] ?? []))].sort((a, b) => a - b);
};

/** Converts a PLO number from the student's set back into set-B numbering. */
export const fromSet = (n: number, set: PloSet): number => {
  if (set === "B") return n;
  const hit = Object.entries(B_TO_A).find(([, a]) => a.includes(n));
  return hit ? Number(hit[0]) : n;
};

export const ploLabel = (n: number, set: PloSet) => {
  const p = plosFor(set).find((x) => x.n === n);
  return p ? `PLO ${p.n} · ${p.title}` : `PLO ${n}`;
};
