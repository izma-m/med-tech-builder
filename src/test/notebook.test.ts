import { beforeEach, describe, expect, it } from "vitest";
import { computeAttainment, createEntry, evidencedPlos, missingRequired, RUBRIC, weightedScore } from "@/notebook/model";
import { notebook } from "@/notebook/store";
import { fromSet, ploSetForBatch, toSet } from "@/data/plos";
import { DEVICES, findDevice, searchCategories } from "@/data/devices";

const full = (score: number) => Object.fromEntries(RUBRIC.map((c) => [c.id, score]));

describe("PLO sets", () => {
  it("picks the set from the batch year", () => {
    expect(ploSetForBatch(2024)).toBe("A");
    expect(ploSetForBatch(2025)).toBe("B");
  });
  it("maps set B numbers to set A", () => {
    expect(toSet([6], "A")).toEqual([6, 7]); // engineer & world covers society + sustainability
    expect(toSet([7, 11], "A")).toEqual([8, 12]);
    expect(toSet([3, 1, 3], "B")).toEqual([1, 3]);
  });
  it("maps set A numbers back to set B", () => {
    expect(fromSet(7, "A")).toBe(6);
    expect(fromSet(12, "A")).toBe(11);
    expect(fromSet(4, "B")).toBe(4);
  });
});

describe("entry model", () => {
  it("lists required sections that are empty", () => {
    const e = createEntry();
    expect(missingRequired(e).map((s) => s.key)).toEqual(["objective", "apparatus", "procedure", "observations", "results", "conclusion"]);
  });
  it("computes the weighted score", () => {
    expect(weightedScore(full(4))).toBe(100);
    expect(weightedScore(full(2))).toBe(50);
    expect(weightedScore({})).toBe(0);
  });
  it("collects PLO evidence from sections, entry type and the CLO", () => {
    const e = createEntry({ type: "oel", clo: { statement: "", domain: "", level: "", plos: [8] } });
    e.sections.safety = "Leakage current below 10 µA";
    expect(evidencedPlos(e)).toEqual([3, 6, 7, 8]);
  });
  it("only counts submitted entries towards attainment", () => {
    const draft = createEntry({ scores: full(4) });
    const done = createEntry({ status: "submitted", scores: full(2) });
    done.sections.procedure = "Did it";
    const a = computeAttainment([draft, done]);
    expect(a.find((x) => x.plo === 4)).toEqual({ plo: 4, attainment: 50, evidence: 1 });
    expect(a.find((x) => x.plo === 7)).toEqual({ plo: 7, attainment: null, evidence: 0 });
  });
});

describe("notebook store", () => {
  beforeEach(() => notebook._reset());

  it("creates, updates and submits new versions", () => {
    const e = notebook.create({ title: "ECG amp" });
    notebook.update(e.id, { scores: full(3) });
    const v1 = notebook.submit(e.id)!;
    expect(v1.status).toBe("submitted");
    expect(v1.version).toBe(1);
    notebook.update(e.id, { scores: full(4) });
    const v2 = notebook.submit(e.id)!;
    expect(v2.version).toBe(2);
    expect(v2.history.map((h) => weightedScore(h.scores))).toEqual([75, 100]);
  });

  it("removes entries", () => {
    const e = notebook.create();
    notebook.remove(e.id);
    expect(notebook.get(e.id)).toBeUndefined();
  });
});

describe("devices", () => {
  it("gives every device one unique slug", () => {
    const slugs = DEVICES.map((d) => d.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
  it("resolves prototype aliases", () => {
    expect(findDevice("esu")?.slug).toBe("electrosurgical-unit");
    expect(findDevice("tens")?.slug).toBe("tens-unit");
  });
  it("searches by device and category", () => {
    expect(searchCategories("oxim").flatMap((c) => c.items.map((d) => d.slug))).toEqual(["pulse-oximeter"]);
    expect(searchCategories("life support")[0].items).toHaveLength(3);
  });
});
