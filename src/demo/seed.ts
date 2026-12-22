import { notebook } from "@/notebook/store";
import { emptySections, type NotebookEntry } from "@/notebook/model";
import { settings } from "@/lib/settings";

/** Demo build only (VITE_DEMO=1): routing in memory, sample data, faster prompts. */
export const IS_DEMO = import.meta.env.VITE_DEMO === "1";

const SEEDED = "simie.demo.seeded";

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const submitted = (init: Partial<NotebookEntry>, scores: number[], ago: number) => {
  const ids = ["equipment", "procedure", "data", "analysis", "communication"];
  const e = notebook.create(init);
  notebook.update(e.id, { scores: Object.fromEntries(ids.map((id, i) => [id, scores[i]])) });
  const done = notebook.submit(e.id)!;
  const when = daysAgo(ago).toISOString();
  notebook.update(e.id, {
    createdAt: when,
    submittedAt: when,
    history: done.history.map((h) => ({ ...h, submittedAt: when })),
  });
};

export const seedDemo = () => {
  try {
    if (localStorage.getItem(SEEDED) || notebook.list().length) return;
    localStorage.setItem(SEEDED, "1");
  } catch {
    return;
  }

  settings.set({ name: "Demo Student", batchYear: 2025, university: "Your university" });

  submitted(
    {
      title: "Non-inverting amplifier: gain versus R_f",
      type: "regular",
      header: { course: "BME-202 Electronics for Biomedical Engineers", labNo: "2", date: ymd(daysAgo(9)), instructor: "" },
      clo: { statement: "Construct an op-amp amplifier and measure its gain.", domain: "psychomotor", level: "P3 Guided Response", plos: [5] },
      source: { kind: "circuit", ref: "custom", name: "Custom signal chain", summary: "4 components; non-inverting gain A_v = 11.0." },
      readings: [
        { label: "R_f", value: "100", unit: "kΩ" },
        { label: "R_in", value: "10", unit: "kΩ" },
        { label: "Measured gain", value: "10.8", unit: "V/V" },
      ],
      sections: {
        ...emptySections(),
        objective: "To build a non-inverting amplifier and compare its measured gain with 1 + R_f/R_in.",
        apparatus: "simie circuit builder: ECG electrode, op-amp, two resistors, ground.",
        procedure: "1. Placed the electrode, op-amp, resistors and ground.\n2. Set R_in to 10 kΩ and varied R_f from 10 to 100 kΩ.\n3. Ran Simulate Output for each value and noted the peak output.",
        observations: "Output amplitude rose linearly with R_f. At R_f = 100 kΩ the output peak was 10.8 times the input.",
        calculations: "A_v = 1 + 100/10 = 11.0. Error = (11.0 − 10.8)/11.0 = 1.8 %.",
        results: "Measured gain 10.8 against a theoretical 11.0.",
        discussion: "The small shortfall comes from the op-amp's finite open-loop gain and resistor tolerance.",
        conclusion: "The non-inverting gain follows 1 + R_f/R_in closely; resistor choice sets the gain.",
      },
      visibility: "public",
    },
    [3, 4, 3, 3, 3],
    9,
  );

  submitted(
    {
      title: "Patient monitor: apnea and hypoxia",
      type: "regular",
      header: { course: "BME-301 Biomedical Instrumentation", labNo: "3", date: ymd(daysAgo(3)), instructor: "" },
      source: { kind: "simulation", ref: "patient-monitor", name: "Patient Monitor", summary: "Ran the Normal, Apnea, Hypoxia scenarios for about 6 min." },
      readings: [
        { label: "SpO₂ (hypoxia)", value: "82", unit: "%" },
        { label: "Respiratory rate (apnea)", value: "0", unit: "/min" },
        { label: "EtCO₂ (apnea)", value: "0", unit: "mmHg" },
      ],
      sections: {
        ...emptySections(),
        objective: "To observe how a multi-parameter monitor shows apnea and hypoxia.",
        apparatus: "simie Patient Monitor simulation: ECG, respiration, SpO₂ pleth, capnography, invasive BP.",
        procedure: "1. Recorded the normal traces.\n2. Switched to Apnea and watched the respiration and CO₂ channels.\n3. Switched to Hypoxia and noted the SpO₂ value and pleth amplitude.",
        observations: "Apnea: respiration and CO₂ went flat and the alarm fired. Hypoxia: SpO₂ fell to 82 % and the pleth wave shrank.",
        results: "Capnography showed apnea immediately; SpO₂ stayed normal for the whole apnea run.",
        safety: "Alarm limits must be set per patient; a missed apnea alarm is a serious incident.",
        application: "ICU and post-operative recovery monitoring.",
        conclusion: "Capnography detects breathing stopping faster than pulse oximetry.",
      },
    },
    [4, 3, 3, 2, 3],
    3,
  );

  notebook.create({
    title: "ECG instrumentation amplifier",
    type: "project",
    header: { course: "BME-301 Biomedical Instrumentation", labNo: "4", date: ymd(new Date()), instructor: "" },
    source: { kind: "circuit", ref: "ecg-ina", name: "ECG Instrumentation Amplifier", summary: "8 components; non-inverting gain A_v = 11.0." },
    sections: {
      ...emptySections(),
      apparatus: "simie circuit builder: ECG electrodes (RA, LA), op-amp, R_gain, R_f, ground.",
      procedure: "1. Loaded the ECG Instrumentation Amplifier preset.\n2. Ran Simulate Output.",
    },
  });
};

export const resetDemo = () => {
  try {
    ["simie.notebook.v1", "simie.settings.v1", SEEDED].forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
  window.location.reload();
};
