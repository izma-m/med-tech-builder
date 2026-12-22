import type { ReactNode } from "react";
import type { Analysis, Part } from "./types";
import { formatSI, parseSI, spiceNum } from "./units";

/* ============================================================== types */

export type GroupId = "basic" | "sources" | "semis" | "ics" | "bio" | "instruments";

export const GROUPS: { id: GroupId; label: string }[] = [
  { id: "basic", label: "Basic" },
  { id: "sources", label: "Sources" },
  { id: "semis", label: "Semiconductors" },
  { id: "ics", label: "Op-amps & ICs" },
  { id: "bio", label: "Biomedical" },
  { id: "instruments", label: "Instruments" },
];

export interface PropDef {
  key: string;
  label: string;
  type: "si" | "number" | "select" | "boolean" | "text";
  unit?: string;
  options?: { value: string; label: string }[];
  hint?: string;
  /** slider range for live scrubbing (SI values) */
  min?: number;
  max?: number;
  log?: boolean;
}

export interface PinDef {
  id: string;
  x: number;
  y: number;
  /** label shown on hover and in netlists */
  name: string;
}

export interface SpiceCtx {
  /** element name with the right SPICE letter, unique per part (`R_p7`, `XU_p3`) */
  el: (letter: string, suffix?: string) => string;
  /** node name the device should use for one of its pins */
  pin: (id: string) => string;
  /** private internal node for this part */
  inner: (name: string) => string;
  /** register a .model / .subckt once */
  model: (key: string, text: string) => void;
  analysis: Analysis;
  /** this part is the AC input of a Bode sweep */
  acInput: boolean;
  /** this part is swept in a DC sweep */
  dcSwept: boolean;
}

export interface PartDef {
  kind: string;
  name: string;
  group: GroupId;
  /** reference designator letter(s): R, C, Q, U… */
  prefix: string;
  /** one-line description for the palette */
  blurb: string;
  pins: PinDef[];
  /** local bounding box [x, y, w, h] for hit-testing and selection */
  box: [number, number, number, number];
  /** where the label/value text sits (local coords) */
  textAt: [number, number];
  defaults: Record<string, string | number | boolean>;
  props: PropDef[];
  symbol: (p: Part) => ReactNode;
  /** value text under the reference designator */
  summary?: (p: Part) => string;
  spice: (p: Part, ctx: SpiceCtx) => string[];
  /** no current sense sources on these pins (ground, labels, probes) */
  noSense?: boolean;
  /** click behaviour while simulating */
  interactive?: "toggle" | "momentary";
  /** keyboard shortcut in the palette */
  key?: string;
  /** palette tags for search */
  tags?: string;
}

/* ============================================================== helpers */

export const num = (p: Part, k: string, fallback = 0) => {
  const v = parseSI(String(p.props[k] ?? ""));
  return Number.isFinite(v) ? v : fallback;
};
export const str = (p: Part, k: string) => String(p.props[k] ?? "");
const S = spiceNum;

export const two: PinDef[] = [
  { id: "a", x: -40, y: 0, name: "1" },
  { id: "b", x: 40, y: 0, name: "2" },
];

const box2: [number, number, number, number] = [-40, -16, 80, 32];

/** Wraps an AC magnitude onto a source when it is the Bode input. */
export const acTerm = (ctx: SpiceCtx) => (ctx.acInput ? " AC 1" : "");

/* ============================================================== symbols */

const Lead = ({ d }: { d: string }) => <path d={d} />;

const zigzag = "M-40 0 H-24 L-20 -8 L-12 8 L-4 -8 L4 8 L12 -8 L20 8 L24 0 H40";

/* ============================================================== parts */

export const PARTS_A: PartDef[] = [
  /* ---------------------------------------------------------- BASIC */
  {
    kind: "resistor", name: "Resistor", group: "basic", prefix: "R", key: "r",
    blurb: "Limits current; V = IR", tags: "ohm load",
    pins: two, box: box2, textAt: [0, -22],
    defaults: { value: "1k", power: "0.25", style: "us", tol: "5" },
    props: [
      { key: "value", label: "Resistance", type: "si", unit: "Ω", min: 1, max: 10e6, log: true },
      { key: "power", label: "Power rating", type: "select", unit: "W", options: ["0.125", "0.25", "0.5", "1", "2", "5"].map((v) => ({ value: v, label: `${v} W` })) },
      { key: "tol", label: "Tolerance", type: "select", options: ["0.1", "1", "5", "10"].map((v) => ({ value: v, label: `±${v} %` })), hint: "Shown on the BOM; the simulation uses the nominal value." },
      { key: "style", label: "Symbol", type: "select", options: [{ value: "us", label: "Zigzag (ANSI)" }, { value: "iec", label: "Box (IEC)" }] },
    ],
    symbol: (p) => (p.props.style === "iec" ? <path d="M-40 0 H-20 M20 0 H40 M-20 -8 H20 V8 H-20 Z" /> : <Lead d={zigzag} />),
    summary: (p) => formatSI(num(p, "value", 1000), "Ω"),
    spice: (p, c) => [`${c.el("R")} ${c.pin("a")} ${c.pin("b")} ${S(num(p, "value", 1000))}`],
  },
  {
    kind: "potentiometer", name: "Potentiometer", group: "basic", prefix: "RV", key: "p",
    blurb: "Variable divider; drag the wiper while it runs", tags: "pot trimmer variable resistor",
    pins: [
      { id: "a", x: -40, y: 0, name: "1" },
      { id: "w", x: 0, y: -40, name: "wiper" },
      { id: "b", x: 40, y: 0, name: "3" },
    ],
    box: [-40, -40, 80, 52], textAt: [0, 22],
    defaults: { value: "10k", pos: 0.5 },
    props: [
      { key: "value", label: "Total resistance", type: "si", unit: "Ω", min: 100, max: 1e6, log: true },
      { key: "pos", label: "Wiper position", type: "number", min: 0, max: 1, hint: "0 = at pin 1, 1 = at pin 3" },
    ],
    symbol: () => (
      <>
        <Lead d={zigzag} />
        <path d="M0 -40 V-12" />
        <path d="M-5 -16 L0 -8 L5 -16 Z" fill="currentColor" />
      </>
    ),
    summary: (p) => `${formatSI(num(p, "value", 1e4), "Ω")} · ${Math.round(num(p, "pos", 0.5) * 100)}%`,
    spice: (p, c) => {
      const r = num(p, "value", 1e4);
      const k = Math.min(Math.max(num(p, "pos", 0.5), 0), 1);
      return [
        `${c.el("R", "1")} ${c.pin("a")} ${c.pin("w")} ${S(Math.max(r * k, 1e-3))}`,
        `${c.el("R", "2")} ${c.pin("w")} ${c.pin("b")} ${S(Math.max(r * (1 - k), 1e-3))}`,
      ];
    },
  },
  {
    kind: "capacitor", name: "Capacitor", group: "basic", prefix: "C", key: "c",
    blurb: "Stores charge; blocks DC, passes AC", tags: "ceramic film cap",
    pins: two, box: [-40, -16, 80, 32], textAt: [0, -24],
    defaults: { value: "100n", vmax: "50" },
    props: [
      { key: "value", label: "Capacitance", type: "si", unit: "F", min: 1e-12, max: 1e-3, log: true },
      { key: "vmax", label: "Voltage rating", type: "si", unit: "V" },
    ],
    symbol: () => <path d="M-40 0 H-5 M-5 -13 V13 M5 -13 V13 M5 0 H40" />,
    summary: (p) => formatSI(num(p, "value", 1e-7), "F"),
    spice: (p, c) => [`${c.el("C")} ${c.pin("a")} ${c.pin("b")} ${S(num(p, "value", 1e-7))}`],
  },
  {
    kind: "electrolytic", name: "Electrolytic capacitor", group: "basic", prefix: "C",
    blurb: "Large polarised capacitor; + must stay positive", tags: "polarised polarized cap bulk",
    pins: [
      { id: "a", x: -40, y: 0, name: "+" },
      { id: "b", x: 40, y: 0, name: "−" },
    ],
    box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: { value: "100u", vmax: "25", esr: "0.2" },
    props: [
      { key: "value", label: "Capacitance", type: "si", unit: "F", min: 1e-7, max: 1e-2, log: true },
      { key: "vmax", label: "Voltage rating", type: "si", unit: "V" },
      { key: "esr", label: "ESR", type: "si", unit: "Ω", hint: "Equivalent series resistance from the datasheet" },
    ],
    symbol: () => (
      <>
        <path d="M-40 0 H-5 M-5 -13 V13 M14 0 H40" />
        <path d="M11 -13 Q3 0 11 13" />
        <path d="M-16 -16 H-10 M-13 -19 V-13" strokeWidth={1.5} />
      </>
    ),
    summary: (p) => formatSI(num(p, "value", 1e-4), "F"),
    spice: (p, c) => {
      const esr = num(p, "esr", 0.2);
      return esr > 0
        ? [`${c.el("R", "esr")} ${c.pin("a")} ${c.inner("x")} ${S(esr)}`, `${c.el("C")} ${c.inner("x")} ${c.pin("b")} ${S(num(p, "value", 1e-4))}`]
        : [`${c.el("C")} ${c.pin("a")} ${c.pin("b")} ${S(num(p, "value", 1e-4))}`];
    },
  },
  {
    kind: "inductor", name: "Inductor", group: "basic", prefix: "L", key: "l",
    blurb: "Stores energy in a magnetic field; resists change in current", tags: "coil choke",
    pins: two, box: [-40, -14, 80, 24], textAt: [0, -22],
    defaults: { value: "10m", dcr: "0.5" },
    props: [
      { key: "value", label: "Inductance", type: "si", unit: "H", min: 1e-6, max: 10, log: true },
      { key: "dcr", label: "Winding resistance", type: "si", unit: "Ω" },
    ],
    symbol: () => <path d="M-40 0 H-28 C-28 -12 -14 -12 -14 0 C-14 -12 0 -12 0 0 C0 -12 14 -12 14 0 C14 -12 28 -12 28 0 H40" />,
    summary: (p) => formatSI(num(p, "value", 0.01), "H"),
    spice: (p, c) => {
      const dcr = num(p, "dcr", 0);
      return dcr > 0
        ? [`${c.el("L")} ${c.pin("a")} ${c.inner("x")} ${S(num(p, "value", 0.01))}`, `${c.el("R", "dcr")} ${c.inner("x")} ${c.pin("b")} ${S(dcr)}`]
        : [`${c.el("L")} ${c.pin("a")} ${c.pin("b")} ${S(num(p, "value", 0.01))}`];
    },
  },
  {
    kind: "transformer", name: "Transformer", group: "basic", prefix: "T",
    blurb: "Steps AC up or down and isolates the patient side", tags: "isolation mains step down",
    pins: [
      { id: "p1", x: -40, y: -40, name: "P1" },
      { id: "p2", x: -40, y: 40, name: "P2" },
      { id: "s1", x: 40, y: -40, name: "S1" },
      { id: "s2", x: 40, y: 40, name: "S2" },
    ],
    box: [-40, -44, 80, 88], textAt: [0, -52],
    defaults: { ratio: "10", lp: "10", k: "0.999" },
    props: [
      { key: "ratio", label: "Turns ratio (primary : 1)", type: "si", hint: "10 means 230 V in gives 23 V out" },
      { key: "lp", label: "Primary inductance", type: "si", unit: "H" },
      { key: "k", label: "Coupling", type: "si", hint: "0.95–0.999 for real cores" },
    ],
    symbol: () => (
      <>
        <path d="M-40 -40 H-14 C-2 -40 -2 -20 -14 -20 C-2 -20 -2 0 -14 0 C-2 0 -2 20 -14 20 C-2 20 -2 40 -14 40 H-40" />
        <path d="M40 -40 H14 C2 -40 2 -20 14 -20 C2 -20 2 0 14 0 C2 0 2 20 14 20 C2 20 2 40 14 40 H40" />
        <path d="M-3 -38 V38 M3 -38 V38" />
      </>
    ),
    summary: (p) => `${str(p, "ratio")} : 1`,
    spice: (p, c) => {
      const n = num(p, "ratio", 10) || 1;
      const lp = num(p, "lp", 10);
      const k = Math.min(Math.max(num(p, "k", 0.999), 0.01), 0.99999);
      return [
        `${c.el("L", "p")} ${c.pin("p1")} ${c.pin("p2")} ${S(lp)}`,
        `${c.el("L", "s")} ${c.pin("s1")} ${c.pin("s2")} ${S(lp / (n * n))}`,
        `${c.el("K")} ${c.el("L", "p")} ${c.el("L", "s")} ${k}`,
      ];
    },
  },
  {
    kind: "switch", name: "Switch", group: "basic", prefix: "S", key: "s",
    blurb: "On/off; click it while simulating", tags: "spst toggle",
    pins: two, box: [-40, -20, 80, 30], textAt: [0, 22], interactive: "toggle",
    defaults: { closed: false },
    props: [{ key: "closed", label: "Closed", type: "boolean" }],
    symbol: (p) => (
      <>
        <path d="M-40 0 H-15 M15 0 H40" />
        <circle cx={-12} cy={0} r={3.5} />
        <circle cx={12} cy={0} r={3.5} />
        <path d={p.props.closed ? "M-9 -1 L10 -1" : "M-9 -2 L12 -17"} />
      </>
    ),
    summary: (p) => (p.props.closed ? "closed" : "open"),
    spice: (p, c) => [`${c.el("R")} ${c.pin("a")} ${c.pin("b")} ${p.props.closed ? "1m" : "1e12"}`],
  },
  {
    kind: "button", name: "Push button", group: "basic", prefix: "SW",
    blurb: "Closed only while you hold it", tags: "momentary tactile",
    pins: two, box: [-40, -26, 80, 34], textAt: [0, 20], interactive: "momentary",
    defaults: { closed: false },
    props: [],
    symbol: (p) => (
      <>
        <path d="M-40 0 H-15 M15 0 H40" />
        <circle cx={-12} cy={0} r={3.5} />
        <circle cx={12} cy={0} r={3.5} />
        <path d={p.props.closed ? "M-14 -4 H14 M0 -4 V-22 M-6 -22 H6" : "M-14 -11 H14 M0 -11 V-24 M-6 -24 H6"} />
      </>
    ),
    summary: (p) => (p.props.closed ? "pressed" : ""),
    spice: (p, c) => [`${c.el("R")} ${c.pin("a")} ${c.pin("b")} ${p.props.closed ? "1m" : "1e12"}`],
  },
  {
    kind: "fuse", name: "Fuse", group: "basic", prefix: "F",
    blurb: "Opens if current exceeds its rating", tags: "protection",
    pins: two, box: [-40, -10, 80, 20], textAt: [0, -18],
    defaults: { rating: "0.5" },
    props: [{ key: "rating", label: "Current rating", type: "si", unit: "A" }],
    symbol: () => <path d="M-40 0 H40 M-18 -7 H18 V7 H-18 Z" />,
    summary: (p) => formatSI(num(p, "rating", 0.5), "A"),
    spice: (_p, c) => [`${c.el("R")} ${c.pin("a")} ${c.pin("b")} 50m`],
  },
  {
    kind: "lamp", name: "Lamp", group: "basic", prefix: "LP",
    blurb: "Filament bulb; glows with power", tags: "bulb light indicator",
    pins: two, box: [-40, -16, 80, 32], textAt: [0, -24],
    defaults: { vr: "12", pr: "2" },
    props: [
      { key: "vr", label: "Rated voltage", type: "si", unit: "V" },
      { key: "pr", label: "Rated power", type: "si", unit: "W" },
    ],
    symbol: () => <path d="M-40 0 H-14 M14 0 H40 M-14 0 A14 14 0 1 0 14 0 A14 14 0 1 0 -14 0 M-10 -10 L10 10 M10 -10 L-10 10" />,
    summary: (p) => `${formatSI(num(p, "vr", 12), "V")} ${formatSI(num(p, "pr", 2), "W")}`,
    spice: (p, c) => {
      const v = num(p, "vr", 12);
      const w = num(p, "pr", 2) || 1;
      return [`${c.el("R")} ${c.pin("a")} ${c.pin("b")} ${S((v * v) / w)}`];
    },
  },
  {
    kind: "load", name: "Load", group: "basic", prefix: "RL",
    blurb: "Generic resistive load (IEC box)", tags: "resistor iec",
    pins: two, box: box2, textAt: [0, -22],
    defaults: { value: "100" },
    props: [{ key: "value", label: "Resistance", type: "si", unit: "Ω", min: 1, max: 1e6, log: true }],
    symbol: () => (
      <>
        <path d="M-40 0 H-22 M22 0 H40 M-22 -9 H22 V9 H-22 Z" />
      </>
    ),
    summary: (p) => formatSI(num(p, "value", 100), "Ω"),
    spice: (p, c) => [`${c.el("R")} ${c.pin("a")} ${c.pin("b")} ${S(num(p, "value", 100))}`],
  },

  /* ---------------------------------------------------------- SOURCES */
  {
    kind: "ground", name: "Ground", group: "sources", prefix: "GND", key: "g",
    blurb: "0 V reference; every circuit needs one", tags: "earth common 0v",
    pins: [{ id: "g", x: 0, y: 0, name: "GND" }],
    box: [-14, -2, 28, 24], textAt: [0, 34], noSense: true,
    defaults: {}, props: [],
    symbol: () => <path d="M0 0 V10 M-13 10 H13 M-8 15 H8 M-3 20 H3" />,
    spice: () => [],
  },
  {
    kind: "dcsource", name: "DC supply", group: "sources", prefix: "V", key: "v",
    blurb: "Bench power supply, constant voltage", tags: "voltage source vcc vdd battery",
    pins: [
      { id: "p", x: -40, y: 0, name: "+" },
      { id: "n", x: 40, y: 0, name: "−" },
    ],
    box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: { v: "5" },
    props: [{ key: "v", label: "Voltage", type: "si", unit: "V", min: -30, max: 30 }],
    symbol: () => (
      <path d="M-40 0 H-18 M18 0 H40 M-18 0 A18 18 0 1 0 18 0 A18 18 0 1 0 -18 0 M-11 0 H-3 M-7 -4 V4 M3 0 H11" />
    ),
    summary: (p) => formatSI(num(p, "v", 5), "V"),
    spice: (p, c) => [`${c.el("V")} ${c.pin("p")} ${c.pin("n")} DC ${S(num(p, "v", 5))}${acTerm(c)}`],
  },
  {
    kind: "battery", name: "Battery", group: "sources", prefix: "B",
    blurb: "Cell with internal resistance; sags under load", tags: "cell aa 9v coin li-ion wearable",
    pins: [
      { id: "p", x: -40, y: 0, name: "+" },
      { id: "n", x: 40, y: 0, name: "−" },
    ],
    box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: { type: "9v", v: "9", rint: "1.5" },
    props: [
      {
        key: "type", label: "Battery", type: "select",
        options: [
          { value: "aa", label: "AA alkaline 1.5 V" },
          { value: "9v", label: "9 V (PP3)" },
          { value: "cr2032", label: "CR2032 coin 3 V" },
          { value: "liion", label: "Li-ion 3.7 V" },
          { value: "custom", label: "Custom" },
        ],
      },
      { key: "v", label: "Voltage", type: "si", unit: "V" },
      { key: "rint", label: "Internal resistance", type: "si", unit: "Ω" },
    ],
    symbol: () => (
      <>
        <path d="M-40 0 H-12 M-12 -15 V15 M-5 -8 V8 M5 -15 V15 M12 -8 V8 M12 0 H40" />
        <path d="M-24 -14 H-18 M-21 -17 V-11" strokeWidth={1.5} />
      </>
    ),
    summary: (p) => formatSI(num(p, "v", 9), "V"),
    spice: (p, c) => [
      `${c.el("V")} ${c.pin("p")} ${c.inner("x")} DC ${S(num(p, "v", 9))}${acTerm(c)}`,
      `${c.el("R", "int")} ${c.inner("x")} ${c.pin("n")} ${S(Math.max(num(p, "rint", 1.5), 1e-3))}`,
    ],
  },
  {
    kind: "acsource", name: "AC source", group: "sources", prefix: "V", key: "a",
    blurb: "Sine wave, e.g. mains or a test signal", tags: "sine mains alternating",
    pins: [
      { id: "p", x: -40, y: 0, name: "+" },
      { id: "n", x: 40, y: 0, name: "−" },
    ],
    box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: { amp: "1", freq: "1k", offset: "0", phase: "0" },
    props: [
      { key: "amp", label: "Amplitude (peak)", type: "si", unit: "V", min: 0.001, max: 325, log: true },
      { key: "freq", label: "Frequency", type: "si", unit: "Hz", min: 0.1, max: 1e6, log: true },
      { key: "offset", label: "DC offset", type: "si", unit: "V" },
      { key: "phase", label: "Phase", type: "number", unit: "°" },
    ],
    symbol: () => <path d="M-40 0 H-18 M18 0 H40 M-18 0 A18 18 0 1 0 18 0 A18 18 0 1 0 -18 0 M-10 0 C-7 -9 -3 -9 0 0 C3 9 7 9 10 0" />,
    summary: (p) => `${formatSI(num(p, "amp", 1), "V")} ${formatSI(num(p, "freq", 1000), "Hz")}`,
    spice: (p, c) => [
      `${c.el("V")} ${c.pin("p")} ${c.pin("n")} DC ${S(num(p, "offset", 0))} SIN(${S(num(p, "offset", 0))} ${S(num(p, "amp", 1))} ${S(num(p, "freq", 1000))} 0 0 ${num(p, "phase", 0)})${acTerm(c)}`,
    ],
  },
  {
    kind: "funcgen", name: "Function generator", group: "sources", prefix: "FG", key: "f",
    blurb: "Sine, square, triangle, sawtooth or pulse", tags: "signal generator square wave clock pwm",
    pins: [
      { id: "p", x: -40, y: 0, name: "out" },
      { id: "n", x: 40, y: 0, name: "com" },
    ],
    box: [-40, -20, 80, 40], textAt: [0, -28],
    defaults: { wave: "square", amp: "2.5", freq: "1k", offset: "2.5", duty: "50" },
    props: [
      {
        key: "wave", label: "Waveform", type: "select",
        options: ["sine", "square", "triangle", "sawtooth", "pulse"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
      },
      { key: "amp", label: "Amplitude (peak)", type: "si", unit: "V", min: 0.001, max: 20, log: true },
      { key: "freq", label: "Frequency", type: "si", unit: "Hz", min: 0.1, max: 1e6, log: true },
      { key: "offset", label: "DC offset", type: "si", unit: "V" },
      { key: "duty", label: "Duty cycle (pulse)", type: "number", unit: "%", min: 1, max: 99 },
    ],
    symbol: () => (
      <>
        <path d="M-40 0 H-24 M24 0 H40 M-24 -17 H24 V17 H-24 Z" />
        <path d="M-16 6 V-6 H-6 V6 H4 V-6 H14 V6" strokeWidth={1.6} />
      </>
    ),
    summary: (p) => `${str(p, "wave")} ${formatSI(num(p, "freq", 1000), "Hz")}`,
    spice: (p, c) => {
      const a = num(p, "amp", 1);
      const f = Math.max(num(p, "freq", 1000), 1e-3);
      const off = num(p, "offset", 0);
      const T = 1 / f;
      const lo = off - a;
      const hi = off + a;
      const edge = T / 1000;
      const head = `${c.el("V")} ${c.pin("p")} ${c.pin("n")} DC ${S(off)}`;
      switch (str(p, "wave")) {
        case "sine":
          return [`${head} SIN(${S(off)} ${S(a)} ${S(f)})${acTerm(c)}`];
        case "triangle":
          return [`${head} PULSE(${S(lo)} ${S(hi)} 0 ${S(T / 2 - edge)} ${S(T / 2 - edge)} ${S(edge)} ${S(T)})${acTerm(c)}`];
        case "sawtooth":
          return [`${head} PULSE(${S(lo)} ${S(hi)} 0 ${S(T - 2 * edge)} ${S(edge)} 0 ${S(T)})${acTerm(c)}`];
        case "pulse": {
          const d = Math.min(Math.max(num(p, "duty", 50), 1), 99) / 100;
          return [`${head} PULSE(${S(lo)} ${S(hi)} 0 ${S(edge)} ${S(edge)} ${S(T * d - edge)} ${S(T)})${acTerm(c)}`];
        }
        default:
          return [`${head} PULSE(${S(lo)} ${S(hi)} 0 ${S(edge)} ${S(edge)} ${S(T / 2 - edge)} ${S(T)})${acTerm(c)}`];
      }
    },
  },
  {
    kind: "isource", name: "Current source", group: "sources", prefix: "I",
    blurb: "Pushes a fixed current, whatever the voltage", tags: "constant current",
    pins: [
      { id: "n", x: -40, y: 0, name: "in" },
      { id: "p", x: 40, y: 0, name: "out" },
    ],
    box: [-40, -18, 80, 36], textAt: [0, -26],
    defaults: { i: "1m" },
    props: [{ key: "i", label: "Current", type: "si", unit: "A", min: 1e-6, max: 1, log: true }],
    symbol: () => <path d="M-40 0 H-18 M18 0 H40 M-18 0 A18 18 0 1 0 18 0 A18 18 0 1 0 -18 0 M-10 0 H9 M3 -6 L10 0 L3 6" />,
    summary: (p) => formatSI(num(p, "i", 1e-3), "A"),
    spice: (p, c) => [`${c.el("I")} ${c.pin("n")} ${c.pin("p")} DC ${S(num(p, "i", 1e-3))}${acTerm(c)}`],
  },
  {
    kind: "netlabel", name: "Net label", group: "sources", prefix: "NL", key: "n",
    blurb: "Joins every pin with the same name, no wire needed", tags: "tag vcc name",
    pins: [{ id: "x", x: 0, y: 0, name: "net" }],
    box: [-2, -12, 64, 24], textAt: [32, 4], noSense: true,
    defaults: { name: "VCC" },
    props: [{ key: "name", label: "Net name", type: "text" }],
    symbol: () => <path d="M0 0 H10 L18 -9 H58 V9 H18 L10 0" strokeWidth={1.5} />,
    spice: () => [],
  },
];
