import type { Part } from "./types";
import { formatSI, spiceNum as S } from "./units";
import { acTerm, num, str, two, PARTS_A, type PartDef, type SpiceCtx } from "./parts";
import {
  BJTS, DCLAMP, DIODES, INA_STAGE, JFETS, LED_COLOURS, MOSFETS, OPAMPS, PHOTODIODE, ZENERS,
  inaSubckt, ledModel, opampSubckt,
} from "./models";
import { periodPoints, pwl } from "./biosignals";

const modelName = (spice: string) => spice.split(/\s+/)[1];

const DIODE_BODY = "M-40 0 H-10 M10 0 H40";
const DIODE_TRI = <path d="M-10 -10 L10 0 L-10 10 Z" fill="currentColor" stroke="none" />;

const diodePins = [
  { id: "a", x: -40, y: 0, name: "anode" },
  { id: "k", x: 40, y: 0, name: "cathode" },
];

const transistorPins = (b: string, c: string, e: string) => [
  { id: b, x: -40, y: 0, name: b.toUpperCase() },
  { id: c, x: 20, y: -40, name: c.toUpperCase() },
  { id: e, x: 20, y: 40, name: e.toUpperCase() },
];

const opts = (rec: Record<string, { label: string }>, filter?: (k: string) => boolean) =>
  Object.entries(rec)
    .filter(([k]) => !filter || filter(k))
    .map(([value, m]) => ({ value, label: m.label }));

export const CHANNEL_COLOURS: Record<string, string> = { A: "#3B5142", B: "#4E6E8E", C: "#9A5B3C", D: "#7B5E96" };

const BIO_TYPES = [
  { value: "ecg", label: "ECG (heart)" },
  { value: "ppg", label: "PPG (pulse)" },
  { value: "eeg", label: "EEG (brain, alpha + theta + beta)" },
  { value: "emg", label: "EMG (muscle noise)" },
  { value: "resp", label: "Respiration" },
];

const PARTS_B: PartDef[] = [
  /* ---------------------------------------------------------- SEMICONDUCTORS */
  {
    kind: "diode", name: "Diode", group: "semis", prefix: "D", key: "d",
    blurb: "Lets current flow one way only", tags: "rectifier 1n4148 1n4007 schottky",
    pins: diodePins, box: [-40, -14, 80, 28], textAt: [0, -20],
    defaults: { model: "1N4148" },
    props: [{ key: "model", label: "Part", type: "select", options: opts(DIODES) }],
    symbol: (p) => (
      <>
        <path d={DIODE_BODY} />
        {DIODE_TRI}
        <path d={str(p, "model") === "1N5819" ? "M14 -6 V-10 H10 V10 H6 V6" : "M10 -10 V10"} />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const m = DIODES[str(p, "model")] ?? DIODES["1N4148"];
      c.model(modelName(m.spice), m.spice);
      return [`${c.el("D")} ${c.pin("a")} ${c.pin("k")} ${modelName(m.spice)}`];
    },
  },
  {
    kind: "zener", name: "Zener diode", group: "semis", prefix: "DZ", key: "z",
    blurb: "Holds a fixed voltage in reverse; simple regulator", tags: "regulator reference",
    pins: diodePins, box: [-40, -14, 80, 28], textAt: [0, -20],
    defaults: { model: "1N4733A" },
    props: [{ key: "model", label: "Part", type: "select", options: opts(ZENERS) }],
    symbol: () => (
      <>
        <path d={DIODE_BODY} />
        {DIODE_TRI}
        <path d="M14 -13 L10 -10 V10 L6 13" />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const m = ZENERS[str(p, "model")] ?? ZENERS["1N4733A"];
      c.model(modelName(m.spice), m.spice);
      return [`${c.el("D")} ${c.pin("a")} ${c.pin("k")} ${modelName(m.spice)}`];
    },
  },
  {
    kind: "led", name: "LED", group: "semis", prefix: "LED", key: "e",
    blurb: "Lights up; needs a series resistor", tags: "light emitting indicator infrared",
    pins: diodePins, box: [-40, -26, 80, 40], textAt: [0, 22],
    defaults: { colour: "red" },
    props: [{ key: "colour", label: "Colour", type: "select", options: Object.entries(LED_COLOURS).map(([value, c]) => ({ value, label: c.label })) }],
    symbol: () => (
      <>
        <path d={DIODE_BODY} />
        {DIODE_TRI}
        <path d="M10 -10 V10" />
        <path d="M-1 -13 L8 -22 M3 -22 H8 V-17 M6 -11 L15 -20 M10 -20 H15 V-15" strokeWidth={1.5} />
      </>
    ),
    summary: (p) => LED_COLOURS[str(p, "colour")]?.label.split(" ")[0] ?? "",
    spice: (p, c) => {
      const col = LED_COLOURS[str(p, "colour")] ? str(p, "colour") : "red";
      const text = ledModel(col);
      c.model(modelName(text), text);
      return [`${c.el("D")} ${c.pin("a")} ${c.pin("k")} ${modelName(text)}`];
    },
  },
  {
    kind: "photodiode", name: "Photodiode", group: "semis", prefix: "PD",
    blurb: "Light in, current out; the sensor in a pulse oximeter", tags: "ppg spo2 sensor light bpw34",
    pins: diodePins, box: [-40, -28, 80, 42], textAt: [0, 22],
    defaults: { iph: "10u", mode: "ppg", rate: "72", pi: "2" },
    props: [
      { key: "iph", label: "Photocurrent", type: "si", unit: "A", min: 1e-8, max: 1e-3, log: true },
      { key: "mode", label: "Light", type: "select", options: [{ value: "steady", label: "Steady" }, { value: "ppg", label: "Pulsing with blood flow (PPG)" }] },
      { key: "rate", label: "Pulse rate", type: "number", unit: "bpm", min: 30, max: 200 },
      { key: "pi", label: "Perfusion index", type: "number", unit: "%", hint: "Pulsatile part of the light, typically 0.5–5 %" },
    ],
    symbol: () => (
      <>
        <path d={DIODE_BODY} />
        {DIODE_TRI}
        <path d="M10 -10 V10" />
        <path d="M18 -26 L9 -17 M9 -22 V-17 H14 M24 -20 L15 -11 M15 -16 V-11 H20" strokeWidth={1.5} />
      </>
    ),
    summary: (p) => formatSI(num(p, "iph", 1e-5), "A"),
    spice: (p, c) => {
      c.model("DPHOTO", PHOTODIODE);
      const i = num(p, "iph", 1e-5);
      const lines = [`${c.el("D")} ${c.pin("a")} ${c.pin("k")} DPHOTO`];
      if (str(p, "mode") === "ppg") {
        const pts = periodPoints("ppg", num(p, "rate", 72), i * (num(p, "pi", 2) / 100)).map(([t, v]) => [t, v + i] as [number, number]);
        // ngspice can't repeat a PWL on a current source, so a repeating control voltage
        // drives a 1 A/V transconductance instead (same photocurrent, in amps).
        lines.push(`${c.el("V", "ctl")} ${c.inner("ctl")} 0 DC ${S(i)} ${pwl(pts)}${acTerm(c)}`);
        lines.push(`${c.el("G", "ph")} ${c.pin("k")} ${c.pin("a")} ${c.inner("ctl")} 0 1`);
      } else {
        lines.push(`${c.el("I", "ph")} ${c.pin("k")} ${c.pin("a")} DC ${S(i)}${acTerm(c)}`);
      }
      return lines;
    },
  },
  {
    kind: "npn", name: "NPN transistor", group: "semis", prefix: "Q", key: "q",
    blurb: "BJT: small base current controls a large collector current", tags: "bjt 2n3904 2n2222 bc547 amplifier switch",
    pins: transistorPins("b", "c", "e"), box: [-40, -40, 64, 80], textAt: [34, 4],
    defaults: { model: "2N3904" },
    props: [{ key: "model", label: "Part", type: "select", options: opts(BJTS, (k) => BJTS[k].type === "NPN") }],
    symbol: () => (
      <>
        <circle cx={4} cy={0} r={23} />
        <path d="M-40 0 H-6 M-6 -14 V14 M-6 -6 L20 -22 V-40 M-6 6 L20 22 V40" />
        <path d="M17 20.2 L9 20 L13.1 13.2 Z" fill="currentColor" stroke="none" />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const m = BJTS[str(p, "model")] ?? BJTS["2N3904"];
      c.model(modelName(m.spice), m.spice);
      return [`${c.el("Q")} ${c.pin("c")} ${c.pin("b")} ${c.pin("e")} ${modelName(m.spice)}`];
    },
  },
  {
    kind: "pnp", name: "PNP transistor", group: "semis", prefix: "Q",
    blurb: "BJT that switches the high side", tags: "bjt 2n3906 bc557",
    pins: transistorPins("b", "c", "e"), box: [-40, -40, 64, 80], textAt: [34, 4],
    defaults: { model: "2N3906" },
    props: [{ key: "model", label: "Part", type: "select", options: opts(BJTS, (k) => BJTS[k].type === "PNP") }],
    symbol: () => (
      <>
        <circle cx={4} cy={0} r={23} />
        <path d="M-40 0 H-6 M-6 -14 V14 M-6 -6 L20 -22 V-40 M-6 6 L20 22 V40" />
        <path d="M3 11.5 L6.9 18.5 L11 11.7 Z" fill="currentColor" stroke="none" />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const m = BJTS[str(p, "model")] ?? BJTS["2N3906"];
      c.model(modelName(m.spice), m.spice);
      return [`${c.el("Q")} ${c.pin("c")} ${c.pin("b")} ${c.pin("e")} ${modelName(m.spice)}`];
    },
  },
  {
    kind: "nmos", name: "N-MOSFET", group: "semis", prefix: "M", key: "m",
    blurb: "Voltage-controlled switch; gate draws no DC current", tags: "mosfet 2n7000 irlz44n fet switch",
    pins: transistorPins("g", "d", "s"), box: [-40, -40, 64, 80], textAt: [34, 4],
    defaults: { model: "2N7000" },
    props: [{ key: "model", label: "Part", type: "select", options: opts(MOSFETS, (k) => MOSFETS[k].type === "N") }],
    symbol: () => (
      <>
        <circle cx={6} cy={0} r={23} />
        <path d="M-40 0 H-9 M-9 -13 V13 M-3 -16 V-8 M-3 -4 V4 M-3 8 V16 M-3 -12 H20 V-40 M-3 12 H20 V40 M-3 0 H20 V12" />
        <path d="M-1 0 L6 -4 L6 4 Z" fill="currentColor" stroke="none" />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const m = MOSFETS[str(p, "model")] ?? MOSFETS["2N7000"];
      c.model(modelName(m.spice), m.spice);
      return [`${c.el("M")} ${c.pin("d")} ${c.pin("g")} ${c.pin("s")} ${modelName(m.spice)}`];
    },
  },
  {
    kind: "pmos", name: "P-MOSFET", group: "semis", prefix: "M",
    blurb: "High-side switch; turns on when the gate goes low", tags: "mosfet bs250",
    pins: transistorPins("g", "d", "s"), box: [-40, -40, 64, 80], textAt: [34, 4],
    defaults: { model: "BS250" },
    props: [{ key: "model", label: "Part", type: "select", options: opts(MOSFETS, (k) => MOSFETS[k].type === "P") }],
    symbol: () => (
      <>
        <circle cx={6} cy={0} r={23} />
        <path d="M-40 0 H-9 M-9 -13 V13 M-3 -16 V-8 M-3 -4 V4 M-3 8 V16 M-3 -12 H20 V-40 M-3 12 H20 V40 M-3 0 H20 V12" />
        <path d="M9 0 L2 -4 L2 4 Z" fill="currentColor" stroke="none" />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const m = MOSFETS[str(p, "model")] ?? MOSFETS["BS250"];
      c.model(modelName(m.spice), m.spice);
      return [`${c.el("M")} ${c.pin("d")} ${c.pin("g")} ${c.pin("s")} ${modelName(m.spice)}`];
    },
  },
  {
    kind: "njfet", name: "N-JFET", group: "semis", prefix: "J", key: "j",
    blurb: "Depletion transistor; very high input impedance", tags: "jfet 2n5457 buffer",
    pins: transistorPins("g", "d", "s"), box: [-40, -40, 64, 80], textAt: [34, 4],
    defaults: { model: "2N5457" },
    props: [{ key: "model", label: "Part", type: "select", options: opts(JFETS) }],
    symbol: () => (
      <>
        <circle cx={6} cy={0} r={23} />
        <path d="M-40 0 H-4 M-4 -16 V16 M-4 -10 H20 V-40 M-4 10 H20 V40" />
        <path d="M-5 0 L-12 -4 L-12 4 Z" fill="currentColor" stroke="none" />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const m = JFETS[str(p, "model")] ?? JFETS["2N5457"];
      c.model(modelName(m.spice), m.spice);
      return [`${c.el("J")} ${c.pin("d")} ${c.pin("g")} ${c.pin("s")} ${modelName(m.spice)}`];
    },
  },

  /* ---------------------------------------------------------- ICs */
  {
    kind: "opamp", name: "Op-amp", group: "ics", prefix: "U", key: "o",
    blurb: "High-gain amplifier; connect V+ and V− to a supply", tags: "operational amplifier lm741 tl081 lm358 op07",
    pins: [
      { id: "inn", x: -60, y: -20, name: "−in" },
      { id: "inp", x: -60, y: 20, name: "+in" },
      { id: "out", x: 60, y: 0, name: "out" },
      { id: "vcc", x: 0, y: -40, name: "V+" },
      { id: "vee", x: 0, y: 40, name: "V−" },
    ],
    box: [-60, -40, 120, 80], textAt: [30, -36],
    defaults: { model: "LM741" },
    props: [{ key: "model", label: "Part", type: "select", options: Object.entries(OPAMPS).map(([value, m]) => ({ value, label: m.label })) }],
    symbol: () => (
      <>
        <path d="M-40 -40 L40 0 L-40 40 Z M-60 -20 H-40 M-60 20 H-40 M40 0 H60 M0 -20 V-40 M0 20 V40" />
        <path d="M-34 -20 H-26 M-34 20 H-26 M-30 16 V24" strokeWidth={1.6} />
      </>
    ),
    summary: (p) => str(p, "model"),
    spice: (p, c) => {
      const key = OPAMPS[str(p, "model")] ? str(p, "model") : "LM741";
      c.model("DCLAMP", DCLAMP);
      c.model(`OA_${key}`, opampSubckt(`OA_${key}`, OPAMPS[key]));
      return [`${c.el("X")} ${c.pin("inp")} ${c.pin("inn")} ${c.pin("out")} ${c.pin("vcc")} ${c.pin("vee")} OA_${key}`];
    },
  },
  {
    kind: "ina", name: "Instrumentation amp", group: "ics", prefix: "U",
    blurb: "Amplifies the difference, rejects common-mode noise (AD620-style)", tags: "ina ad620 ecg differential cmrr",
    pins: [
      { id: "inn", x: -60, y: -20, name: "−in" },
      { id: "inp", x: -60, y: 20, name: "+in" },
      { id: "out", x: 80, y: 0, name: "out" },
      { id: "vcc", x: 0, y: -40, name: "V+" },
      { id: "vee", x: 0, y: 40, name: "V−" },
      { id: "ref", x: 20, y: 40, name: "REF" },
    ],
    box: [-60, -50, 140, 100], textAt: [40, -40],
    defaults: { rg: "1k", mismatch: "0.01" },
    props: [
      { key: "rg", label: "Gain resistor Rg", type: "si", unit: "Ω", min: 50, max: 100e3, log: true, hint: "G = 1 + 49.4 kΩ / Rg" },
      { key: "mismatch", label: "Resistor mismatch", type: "si", unit: "%", hint: "Sets the CMRR; 0.01 % is typical for a laser-trimmed part" },
    ],
    symbol: () => (
      <>
        <path d="M-40 -50 L60 0 L-40 50 Z M-60 -20 H-40 M-60 20 H-40 M60 0 H80 M0 -30 V-40 M0 30 V40 M20 20 V40" />
        <path d="M-34 -20 H-26 M-34 20 H-26 M-30 16 V24" strokeWidth={1.6} />
      </>
    ),
    summary: (p) => `INA G=${Number((1 + 49400 / Math.max(num(p, "rg", 1000), 1)).toPrecision(3))}`,
    spice: (p, c) => {
      c.model("DCLAMP", DCLAMP);
      c.model("OA_INA", opampSubckt("OA_INA", INA_STAGE));
      const name = `INA_${c.el("X").replace(/^X_/, "")}`;
      c.model(name, inaSubckt(name, Math.max(num(p, "rg", 1000), 1), num(p, "mismatch", 0.01)));
      return [`${c.el("X")} ${c.pin("inp")} ${c.pin("inn")} ${c.pin("ref")} ${c.pin("out")} ${c.pin("vcc")} ${c.pin("vee")} ${name}`];
    },
  },

  /* ---------------------------------------------------------- BIOMEDICAL */
  {
    kind: "biosignal", name: "Biosignal source", group: "bio", prefix: "BIO", key: "b",
    blurb: "ECG, PPG, EEG, EMG or respiration test signal", tags: "ecg ppg eeg emg heart brain muscle simulator",
    pins: [
      { id: "p", x: -40, y: 0, name: "+" },
      { id: "n", x: 40, y: 0, name: "−" },
    ],
    box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: { type: "ecg", amp: "1m", rate: "72" },
    props: [
      { key: "type", label: "Signal", type: "select", options: BIO_TYPES },
      { key: "amp", label: "Amplitude (peak; rms for EMG)", type: "si", unit: "V", min: 1e-6, max: 0.1, log: true, hint: "Surface ECG ≈ 1 mV, EEG ≈ 50 µV, EMG ≈ 0.1–5 mV" },
      { key: "rate", label: "Rate (beats or breaths per minute)", type: "number", min: 6, max: 220 },
    ],
    symbol: () => <path d="M-40 0 H-18 M18 0 H40 M-18 0 A18 18 0 1 0 18 0 A18 18 0 1 0 -18 0 M-13 2 H-6 L-3 -9 L0 10 L3 -2 H13" />,
    summary: (p) => `${str(p, "type").toUpperCase()} ${formatSI(num(p, "amp", 1e-3), "V")}`,
    spice: (p, c) => {
      const a = num(p, "amp", 1e-3);
      const rate = num(p, "rate", 72);
      const t = str(p, "type");
      const head = (suffix: string, from: string, to: string) => `${c.el("V", suffix)} ${from} ${to}`;
      if (t === "ecg" || t === "ppg")
        return [`${head("", c.pin("p"), c.pin("n"))} DC 0 ${pwl(periodPoints(t, rate, a))}${acTerm(c)}`];
      if (t === "eeg")
        return [
          `${head("a", c.pin("p"), c.inner("x1"))} DC 0 SIN(0 ${S(a * 0.5)} 10)${acTerm(c)}`,
          `${head("t", c.inner("x1"), c.inner("x2"))} DC 0 SIN(0 ${S(a * 0.3)} 6 0 0 40)`,
          `${head("b", c.inner("x2"), c.pin("n"))} DC 0 SIN(0 ${S(a * 0.2)} 21 0 0 110)`,
        ];
      if (t === "emg") return [`${head("", c.pin("p"), c.pin("n"))} DC 0 trnoise(${S(a)} 0.5m 0 0)${acTerm(c)}`];
      return [`${head("", c.pin("p"), c.pin("n"))} DC 0 SIN(0 ${S(a)} ${S(rate / 60)})${acTerm(c)}`];
    },
  },
  {
    kind: "body", name: "Patient + electrodes", group: "bio", prefix: "PT",
    blurb: "Body with ECG, mains pickup and skin-electrode impedance (RA, LA, RL)", tags: "patient electrode ecg leads mains interference cmrr drl leakage",
    pins: [
      { id: "ra", x: 40, y: -40, name: "RA" },
      { id: "la", x: 40, y: 0, name: "LA" },
      { id: "rl", x: 40, y: 40, name: "RL" },
    ],
    box: [-40, -56, 80, 112], textAt: [0, -64],
    defaults: { amp: "1m", hr: "72", mains: "230/50", cpow: "2p", cbody: "200p", rs: "100", rd: "51k", cd: "47n", mismatch: "20", offset: "20m" },
    props: [
      { key: "amp", label: "ECG amplitude (lead I)", type: "si", unit: "V", min: 1e-4, max: 5e-3, log: true },
      { key: "hr", label: "Heart rate", type: "number", unit: "bpm", min: 30, max: 220 },
      { key: "mains", label: "Mains supply", type: "select", options: [{ value: "230/50", label: "230 V 50 Hz (Pakistan, UK, EU)" }, { value: "120/60", label: "120 V 60 Hz (USA)" }] },
      { key: "cpow", label: "Body–mains capacitance", type: "si", unit: "F", hint: "Coupling to nearby wiring, typically 1–5 pF" },
      { key: "cbody", label: "Body–ground capacitance", type: "si", unit: "F", hint: "Typically 100–300 pF" },
      { key: "rs", label: "Electrode Rs", type: "si", unit: "Ω", hint: "Gel and lead resistance" },
      { key: "rd", label: "Electrode Rd", type: "si", unit: "Ω", hint: "Skin–electrode charge-transfer resistance" },
      { key: "cd", label: "Electrode Cd", type: "si", unit: "F", hint: "Skin–electrode double-layer capacitance" },
      { key: "mismatch", label: "LA electrode mismatch", type: "si", unit: "%", hint: "Unequal electrodes turn mains pickup into a differential error" },
      { key: "offset", label: "Electrode DC offset", type: "si", unit: "V", hint: "Half-cell difference; AAMI EC11 requires tolerating ±300 mV" },
    ],
    symbol: () => (
      <>
        <rect x={-36} y={-52} width={64} height={104} rx={10} />
        <circle cx={-6} cy={-30} r={8} />
        <path d="M-6 -22 V12 M-22 -10 L-6 -16 L10 -10 M-6 12 L-16 36 M-6 12 L4 36" strokeWidth={1.6} />
        <path d="M28 -40 H40 M28 0 H40 M28 40 H40" />
        <circle cx={28} cy={-40} r={3.5} fill="currentColor" />
        <circle cx={28} cy={0} r={3.5} fill="currentColor" />
        <circle cx={28} cy={40} r={3.5} fill="currentColor" />
      </>
    ),
    summary: (p) => `${num(p, "hr", 72)} bpm · ${str(p, "mains")}`,
    spice: (p, c) => {
      const [vrms, hz] = str(p, "mains").split("/").map(Number);
      const vpk = (vrms || 230) * Math.SQRT2;
      const mm = 1 + num(p, "mismatch", 20) / 100;
      const rs = num(p, "rs", 100);
      const rd = num(p, "rd", 51e3);
      const cd = num(p, "cd", 47e-9);
      const bd = c.inner("body");
      const electrode = (tag: string, core: string, pin: string, k = 1) => [
        `${c.el("R", `s${tag}`)} ${core} ${c.inner(`${tag}1`)} ${S(rs * k)}`,
        `${c.el("R", `d${tag}`)} ${c.inner(`${tag}1`)} ${pin} ${S(rd * k)}`,
        `${c.el("C", `d${tag}`)} ${c.inner(`${tag}1`)} ${pin} ${S(cd / k)}`,
      ];
      return [
        `${c.el("V", "mains")} ${c.inner("mains")} 0 DC 0 SIN(0 ${S(vpk)} ${hz || 50})`,
        `${c.el("C", "pow")} ${c.inner("mains")} ${bd} ${S(num(p, "cpow", 2e-12))}`,
        `${c.el("C", "body")} ${bd} 0 ${S(num(p, "cbody", 2e-10))}`,
        `${c.el("V", "ecg")} ${c.inner("lac")} ${bd} DC 0 ${pwl(periodPoints("ecg", num(p, "hr", 72), num(p, "amp", 1e-3)))}${acTerm(c)}`,
        `${c.el("V", "ofs")} ${c.inner("lao")} ${c.inner("lac")} DC ${S(num(p, "offset", 0.02))}`,
        ...electrode("ra", bd, c.pin("ra")),
        ...electrode("la", c.inner("lao"), c.pin("la"), mm),
        ...electrode("rl", bd, c.pin("rl")),
      ];
    },
  },

  /* ---------------------------------------------------------- INSTRUMENTS */
  {
    kind: "probe", name: "Scope probe", group: "instruments", prefix: "CH", key: "x",
    blurb: "Shows this node on the oscilloscope and Bode plot", tags: "oscilloscope channel measure voltage",
    pins: [{ id: "x", x: 0, y: 0, name: "tip" }],
    box: [-2, -32, 40, 34], textAt: [24, -38], noSense: true,
    defaults: { ch: "A" },
    props: [{ key: "ch", label: "Channel", type: "select", options: ["A", "B", "C", "D"].map((v) => ({ value: v, label: `Channel ${v}` })) }],
    symbol: (p) => (
      <>
        <path d="M0 0 L12 -12" />
        <rect x={12} y={-30} width={22} height={18} rx={9} fill={CHANNEL_COLOURS[str(p, "ch")] ?? CHANNEL_COLOURS.A} stroke="none" />
        <text x={23} y={-17} fontSize={11} fontWeight={700} fill="#fff" stroke="none" textAnchor="middle">{str(p, "ch")}</text>
      </>
    ),
    spice: () => [],
  },
  {
    kind: "voltmeter", name: "Voltmeter", group: "instruments", prefix: "VM",
    blurb: "Reads the voltage between its probes (10 MΩ, like a real DMM)", tags: "multimeter dmm measure",
    pins: [
      { id: "p", x: -40, y: 0, name: "+" },
      { id: "n", x: 40, y: 0, name: "COM" },
    ],
    box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: { rin: "10meg" },
    props: [{ key: "rin", label: "Input resistance", type: "si", unit: "Ω", hint: "A real meter loads the circuit; set 1e15 for an ideal one" }],
    symbol: () => <path d="M-40 0 H-18 M18 0 H40 M-18 0 A18 18 0 1 0 18 0 A18 18 0 1 0 -18 0 M-6 -7 L0 7 L6 -7" />,
    spice: (p, c) => [`${c.el("R")} ${c.pin("p")} ${c.pin("n")} ${S(num(p, "rin", 1e7))}`],
  },
  {
    kind: "ammeter", name: "Ammeter", group: "instruments", prefix: "AM",
    blurb: "Reads the current through it; place it in series", tags: "multimeter dmm current measure",
    pins: two, box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: {}, props: [],
    symbol: () => <path d="M-40 0 H-18 M18 0 H40 M-18 0 A18 18 0 1 0 18 0 A18 18 0 1 0 -18 0 M-6 7 L0 -7 L6 7 M-3.5 2 H3.5" />,
    spice: (_p, c) => [`${c.el("V")} ${c.pin("a")} ${c.pin("b")} DC 0`],
  },
];

export const LIBRARY: PartDef[] = [...PARTS_A, ...PARTS_B];
export const PART: Record<string, PartDef> = Object.fromEntries(LIBRARY.map((d) => [d.kind, d]));

/** Bundles the SPICE context type for the netlister without a circular import. */
export type { SpiceCtx, Part };
