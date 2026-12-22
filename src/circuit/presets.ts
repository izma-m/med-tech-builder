import type { Analysis, Circuit, Part, Rot, Wire } from "./types";
import { makePart, newId } from "./editor";
import { partPins } from "./netlist";

/**
 * Ready-made lab circuits. Most come from the practical lists in HEC's BE Biomedical
 * curriculum (Electrical Circuit Analysis, Basic Electronics, Biomedical Electronics);
 * the last ones are biomedical front ends.
 */
export interface Preset {
  id: string;
  title: string;
  course: "Circuit Analysis" | "Basic Electronics" | "Biomedical Electronics" | "Biomedical front ends";
  objective: string;
  /** what to look at once it runs */
  tryThis: string;
  open: "live" | "scope" | "bode";
  analysis?: Partial<{ tranStop: number; acStart: number; acStop: number; acInputLabel: string }>;
  build: () => Circuit;
}

type Pt = { x: number; y: number };

class Sheet {
  parts: Part[] = [];
  wires: Wire[] = [];
  add(kind: string, x: number, y: number, props: Part["props"] = {}, rot: Rot = 0, label?: string) {
    const p = makePart(this.parts, kind, x, y, props, rot);
    if (label) p.label = label;
    this.parts.push(p);
    return p;
  }
  pin(p: Part, id: string): Pt {
    const r = partPins(p).find((x) => x.pin.id === id);
    if (!r) throw new Error(`no pin ${id} on ${p.kind}`);
    return { x: r.x, y: r.y };
  }
  /** straight wires through the given corner points */
  w(...pts: (Pt | [number, number])[]) {
    const ps = pts.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
    for (let i = 1; i < ps.length; i++) this.wires.push({ id: newId("w"), x1: ps[i - 1].x, y1: ps[i - 1].y, x2: ps[i].x, y2: ps[i].y });
  }
  gnd(at: Pt, drop = 20) {
    if (drop) this.w(at, [at.x, at.y + drop]);
    this.add("ground", at.x, at.y + drop);
  }
  label(name: string, at: Pt, left = false) {
    this.add("netlabel", at.x, at.y, { name }, left ? 2 : 0);
  }
  probe(ch: string, at: Pt) {
    this.add("probe", at.x, at.y, { ch });
  }
  /** ±V split supply drawn off to the side, feeding VCC / VEE labels */
  split(x: number, y: number, v = "15") {
    const vp = this.add("dcsource", x, y, { v }, 1);
    this.label("VCC", this.pin(vp, "p"));
    this.gnd(this.pin(vp, "n"));
    const vn = this.add("dcsource", x + 100, y, { v }, 3);
    this.label("VEE", this.pin(vn, "n"));
    this.gnd(this.pin(vn, "p"));
  }
  done(title: string): Circuit {
    return { title, parts: this.parts, wires: this.wires };
  }
}

/** Inverting-style op-amp block used by several presets: returns the sheet and key nodes. */
const opampCore = (s: Sheet, model = "LM741") => {
  const u = s.add("opamp", 340, 200, { model });
  s.label("VCC", s.pin(u, "vcc"));
  s.label("VEE", s.pin(u, "vee"));
  return u;
};

export const PRESETS: Preset[] = [
  {
    id: "divider", title: "Voltage divider and Ohm's law", course: "Circuit Analysis",
    objective: "Measure the voltage across R2 and check it against V × R2 / (R1 + R2).",
    tryThis: "Select R2 and drag its value. The meter and the wire voltages update as you drag.",
    open: "live",
    build: () => {
      const s = new Sheet();
      const v = s.add("dcsource", 100, 200, { v: "9" }, 1);
      const r1 = s.add("resistor", 200, 160, { value: "1k" });
      const r2 = s.add("resistor", 280, 200, { value: "2k" }, 1);
      const vm = s.add("voltmeter", 380, 200, {}, 1);
      s.w(s.pin(v, "p"), s.pin(r1, "a"));
      s.w(s.pin(r1, "b"), s.pin(vm, "p"));
      s.w(s.pin(v, "n"), s.pin(vm, "n"));
      s.gnd(s.pin(v, "n"));
      void r2;
      return s.done("Voltage divider");
    },
  },
  {
    id: "rc-lowpass", title: "RC low-pass filter", course: "Circuit Analysis",
    objective: "Find the −3 dB cut-off and compare it with 1 / (2πRC) = 1 kHz.",
    tryThis: "Open the Bode tab. The cut-off is marked; change C1 and watch it move.",
    open: "bode", analysis: { acStart: 10, acStop: 1e6 },
    build: () => {
      const s = new Sheet();
      const v = s.add("acsource", 100, 200, { amp: "1", freq: "1k" }, 1);
      const r = s.add("resistor", 200, 160, { value: "1k" });
      const c = s.add("capacitor", 280, 200, { value: "159n" }, 1);
      s.w(s.pin(v, "p"), s.pin(r, "a"));
      s.w(s.pin(r, "b"), s.pin(c, "a"));
      s.w(s.pin(v, "n"), s.pin(c, "b"));
      s.gnd(s.pin(v, "n"));
      s.probe("A", { x: 140, y: 160 });
      s.probe("B", s.pin(c, "a"));
      return s.done("RC low-pass filter");
    },
  },
  {
    id: "rlc", title: "Series RLC: under-, critically and over-damped", course: "Circuit Analysis",
    objective: "See ringing at R = 100 Ω (ζ = 0.5); find the R that removes it (critical: 2√(L/C) = 200 Ω).",
    tryThis: "Open the Oscilloscope, then drag R1 from 20 Ω to 1 kΩ.",
    open: "scope", analysis: { tranStop: 0.01 },
    build: () => {
      const s = new Sheet();
      const v = s.add("funcgen", 100, 200, { wave: "square", amp: "0.5", offset: "0.5", freq: "100" }, 1);
      const r = s.add("resistor", 200, 160, { value: "100" });
      const l = s.add("inductor", 320, 160, { value: "10m", dcr: "0" });
      const c = s.add("capacitor", 420, 200, { value: "1u" }, 1);
      s.w(s.pin(v, "p"), s.pin(r, "a"));
      s.w(s.pin(r, "b"), s.pin(l, "a"));
      s.w(s.pin(l, "b"), s.pin(c, "a"));
      s.w(s.pin(v, "n"), s.pin(c, "b"));
      s.gnd(s.pin(v, "n"));
      s.probe("A", { x: 140, y: 160 });
      s.probe("B", s.pin(c, "a"));
      return s.done("Series RLC");
    },
  },
  {
    id: "halfwave", title: "Half-wave rectifier with smoothing", course: "Basic Electronics",
    objective: "Compare peak output with peak input minus one diode drop, and measure the ripple.",
    tryThis: "Halve C1 and watch the ripple double. Then reverse C1 and read the warning.",
    open: "scope", analysis: { tranStop: 0.1 },
    build: () => {
      const s = new Sheet();
      const v = s.add("acsource", 100, 200, { amp: "10", freq: "50" }, 1);
      const d = s.add("diode", 200, 160, { model: "1N4007" });
      const c = s.add("electrolytic", 300, 200, { value: "470u", vmax: "25" }, 1);
      const r = s.add("resistor", 400, 200, { value: "1k" }, 1);
      s.w(s.pin(v, "p"), s.pin(d, "a"));
      s.w(s.pin(d, "k"), s.pin(r, "a"));
      s.w(s.pin(v, "n"), s.pin(r, "b"));
      s.gnd(s.pin(v, "n"));
      s.probe("A", { x: 140, y: 160 });
      s.probe("B", s.pin(r, "a"));
      void c;
      return s.done("Half-wave rectifier");
    },
  },
  {
    id: "zener", title: "Zener voltage regulator", course: "Basic Electronics",
    objective: "Keep the load at ≈ 5.1 V while the input changes from 8 V to 15 V.",
    tryThis: "Drag V1 and watch the meter barely move. Try RL = 100 Ω and read why it stops regulating.",
    open: "live",
    build: () => {
      const s = new Sheet();
      const v = s.add("dcsource", 100, 200, { v: "12" }, 1);
      const r = s.add("resistor", 200, 160, { value: "220", power: "0.5" });
      const z = s.add("zener", 280, 200, { model: "1N4733A" }, 3);
      const rl = s.add("resistor", 380, 200, { value: "1k" }, 1, "RL");
      const vm = s.add("voltmeter", 480, 200, {}, 1);
      s.w(s.pin(v, "p"), s.pin(r, "a"));
      s.w(s.pin(r, "b"), s.pin(vm, "p"));
      s.w(s.pin(v, "n"), s.pin(vm, "n"));
      s.gnd(s.pin(v, "n"));
      void z; void rl;
      return s.done("Zener regulator");
    },
  },
  {
    id: "clipper", title: "Diode clipper (limiter)", course: "Basic Electronics",
    objective: "Clip a 5 V sine to about ±0.7 V with two diodes.",
    tryThis: "Delete D2 and only the positive half is clipped.",
    open: "scope", analysis: { tranStop: 0.003 },
    build: () => {
      const s = new Sheet();
      const v = s.add("acsource", 100, 200, { amp: "5", freq: "1k" }, 1);
      const r = s.add("resistor", 200, 160, { value: "1k" });
      const d1 = s.add("diode", 280, 200, { model: "1N4148" }, 1);
      const d2 = s.add("diode", 360, 200, { model: "1N4148" }, 3);
      s.w(s.pin(v, "p"), s.pin(r, "a"));
      s.w(s.pin(r, "b"), s.pin(d2, "k"));
      s.w(s.pin(v, "n"), s.pin(d2, "a"));
      s.gnd(s.pin(v, "n"));
      s.probe("A", { x: 140, y: 160 });
      s.probe("B", s.pin(d1, "a"));
      return s.done("Diode clipper");
    },
  },
  {
    id: "ce-amp", title: "Common-emitter amplifier (2N3904)", course: "Basic Electronics",
    objective: "Bias the transistor with a divider, then measure the small-signal voltage gain.",
    tryThis: "Select Q1 to read its operating point. Remove CE and the gain falls to about RC / RE.",
    open: "scope", analysis: { tranStop: 0.004 },
    build: () => {
      const s = new Sheet();
      const vs = s.add("dcsource", 640, 200, { v: "12" }, 1, "VCC1");
      s.label("VCC", s.pin(vs, "p"));
      s.gnd(s.pin(vs, "n"));
      const vin = s.add("acsource", 100, 240, { amp: "10m", freq: "1k" }, 1);
      const cin = s.add("capacitor", 180, 200, { value: "10u" }, 0, "Cin");
      const r1 = s.add("resistor", 260, 140, { value: "47k" }, 1);
      const r2 = s.add("resistor", 260, 260, { value: "10k" }, 1);
      const q = s.add("npn", 340, 200, { model: "2N3904" });
      const rc = s.add("resistor", 360, 100, { value: "4.7k" }, 1, "RC");
      const re = s.add("resistor", 360, 300, { value: "1k" }, 1, "RE");
      const ce = s.add("electrolytic", 440, 300, { value: "100u", vmax: "16" }, 1, "CE");
      const cout = s.add("capacitor", 440, 160, { value: "10u" }, 0, "Cout");
      const rl = s.add("resistor", 520, 200, { value: "10k" }, 1, "RL");
      s.w(s.pin(vin, "p"), s.pin(cin, "a"));
      s.gnd(s.pin(vin, "n"));
      s.w(s.pin(cin, "b"), [260, 200], s.pin(q, "b"));
      s.w(s.pin(r1, "b"), s.pin(r2, "a"));
      s.label("VCC", s.pin(r1, "a"));
      s.gnd(s.pin(r2, "b"));
      s.label("VCC", s.pin(rc, "a"));
      s.w(s.pin(rc, "b"), s.pin(q, "c"));
      s.w(s.pin(q, "e"), s.pin(re, "a"));
      s.w(s.pin(re, "a"), s.pin(ce, "a"));
      s.w(s.pin(re, "b"), s.pin(ce, "b"));
      s.gnd(s.pin(re, "b"));
      s.w(s.pin(q, "c"), s.pin(cout, "a"));
      s.w(s.pin(cout, "b"), s.pin(rl, "a"));
      s.gnd(s.pin(rl, "b"));
      s.probe("A", { x: 120, y: 200 });
      s.probe("B", s.pin(rl, "a"));
      return s.done("Common-emitter amplifier");
    },
  },
  {
    id: "bjt-switch", title: "Transistor switch driving an LED", course: "Basic Electronics",
    objective: "Use a 5 V logic signal to switch a 9 V LED circuit; check the transistor saturates.",
    tryThis: "Raise RB to 1 MΩ and the LED dims: the base no longer gets enough current.",
    open: "scope", analysis: { tranStop: 2 },
    build: () => {
      const s = new Sheet();
      const fg = s.add("funcgen", 100, 240, { wave: "square", amp: "2.5", offset: "2.5", freq: "2" }, 1);
      const rb = s.add("resistor", 200, 200, { value: "10k" }, 0, "RB");
      const q = s.add("npn", 320, 200, { model: "2N3904" });
      const led = s.add("led", 340, 120, { colour: "green" }, 1);
      const rled = s.add("resistor", 340, 20, { value: "330" }, 1);
      const vs = s.add("dcsource", 480, 120, { v: "9" }, 1);
      s.w(s.pin(fg, "p"), s.pin(rb, "a"));
      s.gnd(s.pin(fg, "n"));
      s.w(s.pin(rb, "b"), s.pin(q, "b"));
      s.gnd(s.pin(q, "e"));
      s.w(s.pin(rled, "b"), s.pin(led, "a"));
      s.label("V9", s.pin(rled, "a"));
      s.label("V9", s.pin(vs, "p"));
      s.gnd(s.pin(vs, "n"));
      s.probe("A", { x: 140, y: 200 });
      s.probe("B", s.pin(q, "c"));
      return s.done("Transistor switch");
    },
  },
  {
    id: "mosfet-pwm", title: "MOSFET PWM dimmer", course: "Basic Electronics",
    objective: "Dim an LED with a 1 kHz PWM signal; the average current follows the duty cycle.",
    tryThis: "Change the generator's duty cycle and read the LED's average current.",
    open: "scope", analysis: { tranStop: 0.005 },
    build: () => {
      const s = new Sheet();
      const fg = s.add("funcgen", 100, 240, { wave: "pulse", amp: "2.5", offset: "2.5", freq: "1k", duty: "30" }, 1);
      const rg = s.add("resistor", 200, 200, { value: "100" }, 0, "RG");
      const m = s.add("nmos", 320, 200, { model: "2N7000" });
      const led = s.add("led", 340, 120, { colour: "red" }, 1);
      const rled = s.add("resistor", 340, 20, { value: "150" }, 1);
      const vs = s.add("dcsource", 480, 120, { v: "5" }, 1);
      s.w(s.pin(fg, "p"), s.pin(rg, "a"));
      s.gnd(s.pin(fg, "n"));
      s.w(s.pin(rg, "b"), s.pin(m, "g"));
      s.gnd(s.pin(m, "s"));
      s.w(s.pin(rled, "b"), s.pin(led, "a"));
      s.label("V5", s.pin(rled, "a"));
      s.label("V5", s.pin(vs, "p"));
      s.gnd(s.pin(vs, "n"));
      s.probe("A", { x: 140, y: 200 });
      s.probe("B", s.pin(m, "d"));
      return s.done("MOSFET PWM dimmer");
    },
  },
  {
    id: "inverting", title: "Inverting amplifier (gain −10)", course: "Biomedical Electronics",
    objective: "Show that gain = −Rf / R1, and that bandwidth = GBW / (1 + Rf/R1).",
    tryThis: "Raise the input to 2 V and watch the output clip at the rails. The Bode tab shows the 90 kHz corner.",
    open: "scope", analysis: { tranStop: 0.003 },
    build: () => {
      const s = new Sheet();
      const v = s.add("acsource", 100, 220, { amp: "0.5", freq: "1k" }, 1, "VIN");
      const r1 = s.add("resistor", 200, 180, { value: "10k" });
      const rf = s.add("resistor", 340, 100, { value: "100k" }, 0, "Rf");
      const u = opampCore(s);
      s.w(s.pin(v, "p"), s.pin(r1, "a"));
      s.gnd(s.pin(v, "n"));
      s.w(s.pin(r1, "b"), s.pin(u, "inn"));
      s.w([260, 180], [260, 100], s.pin(rf, "a"));
      s.w(s.pin(rf, "b"), [420, 100], [420, 200]);
      s.w(s.pin(u, "out"), [460, 200]);
      s.w(s.pin(u, "inp"), [260, 220]);
      s.gnd({ x: 260, y: 220 });
      s.probe("A", { x: 120, y: 180 });
      s.probe("B", { x: 460, y: 200 });
      s.split(560, 280);
      return s.done("Inverting amplifier");
    },
  },
  {
    id: "noninverting", title: "Non-inverting amplifier (gain 10)", course: "Biomedical Electronics",
    objective: "Show that gain = 1 + Rf / R1 and that the input draws almost no current.",
    tryThis: "Select VIN: its current is nanoamps. Compare with the inverting amplifier.",
    open: "scope", analysis: { tranStop: 0.003 },
    build: () => {
      const s = new Sheet();
      const v = s.add("acsource", 160, 340, { amp: "0.5", freq: "1k" }, 1, "VIN");
      const r1 = s.add("resistor", 220, 220, { value: "10k" }, 1);
      const rf = s.add("resistor", 340, 100, { value: "90k" }, 0, "Rf");
      const u = opampCore(s);
      s.w(s.pin(v, "p"), [280, 300], s.pin(u, "inp"));
      s.gnd(s.pin(v, "n"));
      s.w(s.pin(u, "inn"), s.pin(r1, "a"));
      s.gnd(s.pin(r1, "b"), 0);
      s.w([260, 180], [260, 100], s.pin(rf, "a"));
      s.w(s.pin(rf, "b"), [420, 100], [420, 200]);
      s.w(s.pin(u, "out"), [460, 200]);
      s.probe("A", { x: 200, y: 300 });
      s.probe("B", { x: 460, y: 200 });
      s.split(560, 300);
      return s.done("Non-inverting amplifier");
    },
  },
  {
    id: "summing", title: "Summing amplifier", course: "Biomedical Electronics",
    objective: "Add a 1 V DC level and a 0.5 V sine: Vout = −(V1 + V2) with equal resistors.",
    tryThis: "Make R2 = 5 kΩ: the sine counts twice.",
    open: "scope", analysis: { tranStop: 0.006 },
    build: () => {
      const s = new Sheet();
      const u = s.add("opamp", 380, 220, { model: "LM741" });
      s.label("VCC", s.pin(u, "vcc"));
      s.label("VEE", s.pin(u, "vee"));
      const v1 = s.add("dcsource", 80, 180, { v: "1" }, 1);
      const v2 = s.add("acsource", 80, 320, { amp: "0.5", freq: "500" }, 1);
      const r1 = s.add("resistor", 200, 140, { value: "10k" });
      const r2 = s.add("resistor", 200, 280, { value: "10k" });
      const rf = s.add("resistor", 380, 120, { value: "10k" }, 0, "Rf");
      s.w(s.pin(v1, "p"), s.pin(r1, "a"));
      s.gnd(s.pin(v1, "n"));
      s.w(s.pin(v2, "p"), s.pin(r2, "a"));
      s.gnd(s.pin(v2, "n"));
      s.w(s.pin(r1, "b"), [280, 140], [280, 280]);
      s.w(s.pin(r2, "b"), [280, 280]);
      s.w([280, 200], s.pin(u, "inn"));
      s.w([280, 140], [280, 120], s.pin(rf, "a"));
      s.w(s.pin(rf, "b"), [460, 120], [460, 220]);
      s.w(s.pin(u, "out"), [500, 220]);
      s.w(s.pin(u, "inp"), [300, 240]);
      s.gnd({ x: 300, y: 240 });
      s.probe("A", { x: 500, y: 220 });
      s.split(580, 320);
      return s.done("Summing amplifier");
    },
  },
  {
    id: "integrator", title: "Op-amp integrator", course: "Biomedical Electronics",
    objective: "Turn a square wave into a triangle: slope = −Vin / (R1·Cf).",
    tryThis: "Remove Rp and the output drifts into the rail: the DC gain is no longer limited.",
    open: "scope", analysis: { tranStop: 0.004 },
    build: () => {
      const s = new Sheet();
      const v = s.add("funcgen", 100, 220, { wave: "square", amp: "1", offset: "0", freq: "1k" }, 1, "VIN");
      const r1 = s.add("resistor", 200, 180, { value: "10k" });
      const cf = s.add("capacitor", 340, 100, { value: "10n" }, 0, "Cf");
      const rp = s.add("resistor", 340, 40, { value: "1meg" }, 0, "Rp");
      const u = opampCore(s, "TL081");
      s.w(s.pin(v, "p"), s.pin(r1, "a"));
      s.gnd(s.pin(v, "n"));
      s.w(s.pin(r1, "b"), s.pin(u, "inn"));
      s.w([260, 180], [260, 40], s.pin(rp, "a"));
      s.w([260, 100], s.pin(cf, "a"));
      s.w(s.pin(rp, "b"), [420, 40], [420, 200]);
      s.w(s.pin(cf, "b"), [420, 100]);
      s.w(s.pin(u, "out"), [460, 200]);
      s.w(s.pin(u, "inp"), [260, 220]);
      s.gnd({ x: 260, y: 220 });
      s.probe("A", { x: 120, y: 180 });
      s.probe("B", { x: 460, y: 200 });
      s.split(560, 280);
      return s.done("Integrator");
    },
  },
  {
    id: "sallen-key", title: "Sallen-Key low-pass, 150 Hz Butterworth", course: "Biomedical Electronics",
    objective: "Build the ECG anti-aliasing filter: flat to 150 Hz, then −40 dB per decade.",
    tryThis: "In the Bode tab, check the corner at 150 Hz and the slope beyond it. Make C1 = C2 and the corner softens (Q falls).",
    open: "bode", analysis: { acStart: 1, acStop: 100e3 },
    build: () => {
      const s = new Sheet();
      const v = s.add("acsource", 60, 240, { amp: "1", freq: "50" }, 1, "VIN");
      const r1 = s.add("resistor", 140, 200, { value: "10k" });
      const r2 = s.add("resistor", 260, 200, { value: "10k" });
      const c1 = s.add("capacitor", 200, 140, { value: "150n" }, 1);
      const c2 = s.add("capacitor", 320, 240, { value: "75n" }, 1);
      const u = s.add("opamp", 420, 180, { model: "TL081" }, 0);
      // flip so +in is at the top-left? keep standard: −in top, +in bottom
      s.label("VCC", s.pin(u, "vcc"));
      s.label("VEE", s.pin(u, "vee"));
      s.w(s.pin(v, "p"), s.pin(r1, "a"));
      s.gnd(s.pin(v, "n"));
      s.w(s.pin(r1, "b"), s.pin(r2, "a"));
      s.w(s.pin(c1, "b"), [200, 200]);
      s.w(s.pin(r2, "b"), s.pin(u, "inp"));
      s.gnd(s.pin(c2, "b"));
      s.w(s.pin(c1, "a"), [500, 100], [500, 180]);
      s.w(s.pin(u, "inn"), [360, 120], [500, 120]);
      s.w(s.pin(u, "out"), [540, 180]);
      s.probe("A", { x: 80, y: 200 });
      s.probe("B", { x: 540, y: 180 });
      s.split(620, 300);
      return s.done("Sallen-Key low-pass");
    },
  },
  {
    id: "notch", title: "Twin-T 50 Hz notch filter", course: "Biomedical Electronics",
    objective: "Remove mains hum: a deep notch at f = 1 / (2πRC) = 50 Hz.",
    tryThis: "Change R1 by 5 % and see how fast the notch gets shallower: it needs matched parts.",
    open: "bode", analysis: { acStart: 1, acStop: 10e3 },
    build: () => {
      const s = new Sheet();
      const v = s.add("acsource", 60, 260, { amp: "1", freq: "50" }, 1, "VIN");
      const r1 = s.add("resistor", 140, 120, { value: "31.8k" });
      const r2 = s.add("resistor", 260, 120, { value: "31.8k" });
      const c3 = s.add("capacitor", 200, 160, { value: "200n" }, 1);
      const c1 = s.add("capacitor", 140, 260, { value: "100n" });
      const c2 = s.add("capacitor", 260, 260, { value: "100n" });
      const r3 = s.add("resistor", 200, 300, { value: "15.9k" }, 1);
      s.w(s.pin(v, "p"), [100, 220]);
      s.gnd(s.pin(v, "n"));
      s.w(s.pin(r1, "a"), s.pin(c1, "a"));
      s.w(s.pin(r1, "b"), s.pin(r2, "a"));
      s.w(s.pin(c1, "b"), s.pin(c2, "a"));
      s.gnd(s.pin(c3, "b"), 0);
      s.gnd(s.pin(r3, "b"));
      s.w(s.pin(r2, "b"), s.pin(c2, "b"));
      s.w([300, 190], [360, 190]);
      s.probe("A", { x: 100, y: 170 });
      s.probe("B", { x: 360, y: 190 });
      return s.done("Twin-T notch");
    },
  },
  {
    id: "ecg-frontend", title: "ECG front end: patient → instrumentation amp", course: "Biomedical front ends",
    objective: "Amplify a 1 mV ECG by 100 while the INA rejects the volts of 50 Hz mains pickup on the body.",
    tryThis: "Channel A sits near 2 V: the 20 mV electrode offset amplified 100 times, which is why real ECG amplifiers add a high-pass stage after the INA. Raise the electrode mismatch and watch 50 Hz hum leak through.",
    open: "scope", analysis: { tranStop: 2 },
    build: () => {
      const s = new Sheet();
      const pt = s.add("body", 100, 240, {}, 0, "PT1");
      const u = s.add("ina", 320, 240, { rg: "499", mismatch: "0.01" });
      s.w(s.pin(pt, "ra"), [220, 200], [220, 220], s.pin(u, "inn"));
      s.w(s.pin(pt, "la"), [200, 240], [200, 260], s.pin(u, "inp"));
      s.w(s.pin(pt, "rl"), [180, 280]);
      s.gnd({ x: 180, y: 280 });
      s.label("VCC", s.pin(u, "vcc"));
      s.w(s.pin(u, "vee"), [320, 300]);
      s.label("VEE", { x: 320, y: 300 }, true);
      s.gnd(s.pin(u, "ref"));
      s.w(s.pin(u, "out"), [460, 240]);
      s.probe("A", { x: 460, y: 240 });
      s.probe("B", { x: 160, y: 240 });
      s.split(560, 320, "9");
      return s.done("ECG front end");
    },
  },
  {
    id: "ppg-tia", title: "PPG transimpedance amplifier", course: "Biomedical front ends",
    objective: "Turn a pulse oximeter's photodiode current into a voltage: Vout = −Iph × Rf.",
    tryThis: "The 2 % pulsatile part rides on −1 V. Raise Rf and watch the pulse grow, until the output clips.",
    open: "scope", analysis: { tranStop: 3 },
    build: () => {
      const s = new Sheet();
      const pd = s.add("photodiode", 220, 220, { iph: "10u", mode: "ppg", rate: "72", pi: "2" }, 1, "PD1");
      const rf = s.add("resistor", 340, 100, { value: "100k" }, 0, "Rf");
      const cf = s.add("capacitor", 340, 40, { value: "1n" }, 0, "Cf");
      const u = opampCore(s, "TL081");
      s.w(s.pin(pd, "a"), s.pin(u, "inn"));
      s.gnd(s.pin(pd, "k"));
      s.w([260, 180], [260, 40], s.pin(cf, "a"));
      s.w([260, 100], s.pin(rf, "a"));
      s.w(s.pin(cf, "b"), [420, 40], [420, 200]);
      s.w(s.pin(rf, "b"), [420, 100]);
      s.w(s.pin(u, "out"), [460, 200]);
      s.w(s.pin(u, "inp"), [280, 240]);
      s.gnd({ x: 280, y: 240 }, 0);
      s.probe("A", { x: 460, y: 200 });
      s.split(560, 280, "5");
      return s.done("PPG transimpedance amplifier");
    },
  },
];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id);

/** A starter sheet: an LED with its resistor, ready to run. */
export const STARTER = (): Circuit => {
  const s = new Sheet();
  const v = s.add("dcsource", 120, 200, { v: "5" }, 1);
  const r = s.add("resistor", 220, 160, { value: "220" });
  const led = s.add("led", 320, 200, { colour: "red" }, 1);
  s.w(s.pin(v, "p"), s.pin(r, "a"));
  s.w(s.pin(r, "b"), s.pin(led, "a"));
  s.w(s.pin(v, "n"), s.pin(led, "k"));
  s.gnd(s.pin(v, "n"));
  return s.done("My first circuit");
};

export type { Analysis };
