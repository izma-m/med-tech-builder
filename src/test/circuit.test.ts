// @vitest-environment node
/**
 * Accuracy tests: real circuits through simie's netlister and ngspice, checked against
 * hand calculations. If a model or the netlister drifts, these fail.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Simulation } from "eecircuit-engine";
import { buildNetlist, connect, partPins, wireCurrents, pinKey } from "@/circuit/netlist";
import { convertResult } from "@/circuit/raw";
import { SimView, at, bode, cutoffs, max, rms } from "@/circuit/results";
import { checkRun } from "@/circuit/checks";
import { parseSI, formatSI, spiceNum } from "@/circuit/units";
import type { Analysis, Circuit, Part } from "@/circuit/types";

let sim: Simulation;
beforeAll(async () => {
  sim = new Simulation();
  await sim.start();
}, 60000);

/* ---------------------------------------------------------------- tiny circuit builder */

let uid = 0;
class Bench {
  parts: Part[] = [];
  /** places a part far from the others so pins never touch by accident */
  add(kind: string, props: Record<string, string | number | boolean> = {}, label?: string) {
    const id = `p${++uid}`;
    const p: Part = { id, kind, label: label ?? id, x: this.parts.length * 400, y: 0, rot: 0, props };
    this.parts.push(p);
    return p;
  }
  /** joins pins by dropping net labels on them (no wires needed) */
  net(name: string, ...pins: [Part, string][]) {
    for (const [part, pin] of pins) {
      const ref = partPins(part).find((r) => r.pin.id === pin)!;
      const kind = name === "0" ? "ground" : "netlabel";
      this.parts.push({ id: `p${++uid}`, kind, label: name, x: ref.x, y: ref.y, rot: 0, props: { name } });
    }
  }
  get circuit(): Circuit {
    return { parts: this.parts, wires: [] };
  }
}

const withDefaults = (kind: string, props: Record<string, string | number | boolean>) => props;

const run = async (c: Circuit, analysis: Analysis) => {
  const net = buildNetlist(c, analysis);
  sim.setNetList(net.text);
  const r = await sim.runSim();
  const raw = convertResult(r as never, sim.getError(), 0);
  return { view: new SimView(net, raw), net };
};

/* ---------------------------------------------------------------- units */

describe("SI units", () => {
  it("parses what students type", () => {
    expect(parseSI("4.7k")).toBeCloseTo(4700);
    expect(parseSI("4k7")).toBeCloseTo(4700);
    expect(parseSI("100n")).toBeCloseTo(1e-7);
    expect(parseSI("2.2 µF")).toBeCloseTo(2.2e-6);
    expect(parseSI("1meg")).toBe(1e6);
    expect(parseSI("1M")).toBe(1e6);
    expect(parseSI("10mV")).toBeCloseTo(0.01);
    expect(parseSI("50Hz")).toBe(50);
    expect(parseSI("abc")).toBeNaN();
  });
  it("formats and writes SPICE numbers", () => {
    expect(formatSI(4700, "Ω")).toBe("4.7 kΩ");
    expect(formatSI(1e-6, "F")).toBe("1 µF");
    expect(spiceNum(1e6)).toBe("1meg");
    expect(spiceNum(2.2e-6)).toBe("2.2u");
  });
});

/* ---------------------------------------------------------------- circuits */

describe("ngspice accuracy against hand calculations", () => {
  it("voltage divider: 10 V across 1 kΩ + 3 kΩ gives 7.5 V and 2.5 mA", async () => {
    const b = new Bench();
    const v = b.add("dcsource", { v: "10" });
    const r1 = b.add("resistor", { value: "1k", power: "0.25" });
    const r2 = b.add("resistor", { value: "3k", power: "0.25" });
    b.net("IN", [v, "p"], [r1, "a"]);
    b.net("OUT", [r1, "b"], [r2, "a"]);
    b.net("0", [r2, "b"], [v, "n"]);
    const { view } = await run(b.circuit, { kind: "op" });
    expect(view.pinV(r2.id, "a")![0]).toBeCloseTo(7.5, 4);
    expect(view.through(r1)![0]).toBeCloseTo(2.5e-3, 7);
    expect(view.power(r1)![0]).toBeCloseTo(6.25e-3, 6);
    // the source delivers what the resistors absorb
    expect(view.power(v)![0]).toBeCloseTo(-0.025, 6);
  });

  it("RC low-pass: 1 kΩ, 159.15 nF has its −3 dB corner at 1 kHz", async () => {
    const b = new Bench();
    const v = b.add("acsource", { amp: "1", freq: "1k", offset: "0", phase: "0" });
    const r = b.add("resistor", { value: "1k" });
    const c = b.add("capacitor", { value: "159.15n", vmax: "50" });
    b.net("IN", [v, "p"], [r, "a"]);
    b.net("OUT", [r, "b"], [c, "a"]);
    b.net("0", [c, "b"], [v, "n"]);
    const { view } = await run(b.circuit, { kind: "ac", start: 10, stop: 1e5, ppd: 20, input: v.id });
    const out = view.netVc(view.net.conn.pinNet.get(pinKey(c.id, "a"))!);
    const { db } = bode(out);
    const { upper } = cutoffs(view.x, db);
    expect(upper!).toBeGreaterThan(990);
    expect(upper!).toBeLessThan(1010);
  });

  it("RC charging reaches 63.2 % at t = RC", async () => {
    const b = new Bench();
    const v = b.add("funcgen", { wave: "pulse", amp: "0.5", offset: "0.5", freq: "10", duty: "50" });
    const r = b.add("resistor", { value: "10k" });
    const c = b.add("capacitor", { value: "1u" });
    b.net("IN", [v, "p"], [r, "a"]);
    b.net("OUT", [r, "b"], [c, "a"]);
    b.net("0", [c, "b"], [v, "n"]);
    const { view } = await run(b.circuit, { kind: "tran", stop: 0.04, step: 1e-5 });
    const vc = view.pinV(c.id, "a")!;
    expect(at(view.x, vc, 0.01)).toBeGreaterThan(0.62);
    expect(at(view.x, vc, 0.01)).toBeLessThan(0.645);
  });

  it("half-wave rectifier loses one diode drop (1N4148)", async () => {
    const b = new Bench();
    const v = b.add("acsource", { amp: "5", freq: "50", offset: "0", phase: "0" });
    const d = b.add("diode", { model: "1N4148" });
    const r = b.add("resistor", { value: "1k" });
    b.net("IN", [v, "p"], [d, "a"]);
    b.net("OUT", [d, "k"], [r, "a"]);
    b.net("0", [r, "b"], [v, "n"]);
    const { view } = await run(b.circuit, { kind: "tran", stop: 0.04 });
    const peak = max(view.pinV(r.id, "a")!);
    expect(peak).toBeGreaterThan(4.2);
    expect(peak).toBeLessThan(4.5);
  });

  it("inverting amplifier (LM741): gain −10 and bandwidth = GBW / noise gain", async () => {
    const b = new Bench();
    const vin = b.add("dcsource", { v: "0.5" });
    const vcc = b.add("dcsource", { v: "15" });
    const vee = b.add("dcsource", { v: "15" });
    const r1 = b.add("resistor", { value: "10k" });
    const r2 = b.add("resistor", { value: "100k" });
    const u = b.add("opamp", { model: "LM741" });
    b.net("IN", [vin, "p"], [r1, "a"]);
    b.net("SUM", [r1, "b"], [r2, "a"], [u, "inn"]);
    b.net("OUT", [r2, "b"], [u, "out"]);
    b.net("VP", [vcc, "p"], [u, "vcc"]);
    b.net("VN", [vee, "n"], [u, "vee"]);
    b.net("0", [vin, "n"], [vcc, "n"], [vee, "p"], [u, "inp"]);
    const op = await run(b.circuit, { kind: "op" });
    // ideal −5 V; the 741's 1 mV offset × noise gain 11 and 80 nA bias × 100 kΩ shift it slightly
    expect(op.view.pinV(u.id, "out")![0]).toBeGreaterThan(-5.05);
    expect(op.view.pinV(u.id, "out")![0]).toBeLessThan(-4.95);
    // supply current: quiescent 1.7 mA plus the output current
    expect(Math.abs(op.view.pinI(u.id, "vcc")![0])).toBeGreaterThan(1.6e-3);

    const ac = await run(b.circuit, { kind: "ac", start: 10, stop: 1e7, ppd: 30, input: vin.id });
    const { db } = bode(ac.view.netVc(ac.view.net.conn.pinNet.get(pinKey(u.id, "out"))!));
    const { peak, upper } = cutoffs(ac.view.x, db);
    expect(peak).toBeCloseTo(20, 1);
    expect(upper!).toBeGreaterThan(85e3);
    expect(upper!).toBeLessThan(97e3);
  });

  it("CE amplifier bias (2N3904, divider 47k/10k, RC 4.7k, RE 1k): Ic ≈ 1.35 mA", async () => {
    const b = new Bench();
    const vcc = b.add("dcsource", { v: "12" });
    const r1 = b.add("resistor", { value: "47k" });
    const r2 = b.add("resistor", { value: "10k" });
    const rc = b.add("resistor", { value: "4.7k" });
    const re = b.add("resistor", { value: "1k" });
    const q = b.add("npn", { model: "2N3904" });
    b.net("VCC", [vcc, "p"], [r1, "a"], [rc, "a"]);
    b.net("B", [r1, "b"], [r2, "a"], [q, "b"]);
    b.net("C", [rc, "b"], [q, "c"]);
    b.net("E", [q, "e"], [re, "a"]);
    b.net("0", [r2, "b"], [re, "b"], [vcc, "n"]);
    const { view } = await run(b.circuit, { kind: "op" });
    const ic = view.pinI(q.id, "c")![0];
    expect(ic).toBeGreaterThan(1.25e-3);
    expect(ic).toBeLessThan(1.45e-3);
    // KCL at the transistor: Ic + Ib + Ie = 0
    const sum = ic + view.pinI(q.id, "b")![0] + view.pinI(q.id, "e")![0];
    expect(Math.abs(sum)).toBeLessThan(1e-9);
  });

  it("Zener regulator (1N4733A) holds about 5 V", async () => {
    const b = new Bench();
    const v = b.add("dcsource", { v: "12" });
    const r = b.add("resistor", { value: "220", power: "0.5" });
    const z = b.add("zener", { model: "1N4733A" });
    const rl = b.add("resistor", { value: "1k" });
    b.net("IN", [v, "p"], [r, "a"]);
    b.net("REG", [r, "b"], [z, "k"], [rl, "a"]);
    b.net("0", [z, "a"], [rl, "b"], [v, "n"]);
    const { view } = await run(b.circuit, { kind: "op" });
    const vz = view.pinV(z.id, "k")![0];
    expect(vz).toBeGreaterThan(4.8);
    expect(vz).toBeLessThan(5.2);
  });

  it("red LED with 150 Ω from 5 V draws ~20 mA; with 22 Ω it trips the burn-out check", async () => {
    const make = async (r: string) => {
      const b = new Bench();
      const v = b.add("dcsource", { v: "5" });
      const res = b.add("resistor", { value: r, power: "0.5" });
      const led = b.add("led", { colour: "red" });
      b.net("A", [v, "p"], [res, "a"]);
      b.net("B", [res, "b"], [led, "a"]);
      b.net("0", [led, "k"], [v, "n"]);
      const { view } = await run(b.circuit, { kind: "op" });
      return { i: view.through(led)![0], issues: checkRun(b.circuit, view), led };
    };
    const ok = await make("150");
    expect(ok.i).toBeGreaterThan(0.018);
    expect(ok.i).toBeLessThan(0.022);
    expect(ok.issues.filter((x) => x.parts?.includes(ok.led.id))).toHaveLength(0);
    const hot = await make("22");
    expect(hot.issues.some((x) => x.level === "error" && x.parts?.includes(hot.led.id))).toBe(true);
  });

  it("instrumentation amp: G = 1 + 49.4k/Rg, and common-mode is rejected", async () => {
    const b = new Bench();
    const vd = b.add("dcsource", { v: "1m" });
    const vcm = b.add("acsource", { amp: "1", freq: "50", offset: "0", phase: "0" });
    const vcc = b.add("dcsource", { v: "15" });
    const vee = b.add("dcsource", { v: "15" });
    const u = b.add("ina", { rg: "1k", mismatch: "0.01" });
    b.net("CM", [vcm, "p"], [vd, "n"], [u, "inn"]);
    b.net("INP", [vd, "p"], [u, "inp"]);
    b.net("VP", [vcc, "p"], [u, "vcc"]);
    b.net("VN", [vee, "n"], [u, "vee"]);
    b.net("0", [vcm, "n"], [vcc, "n"], [vee, "p"], [u, "ref"]);
    const op = await run(b.circuit, { kind: "op" });
    const g = op.view.pinV(u.id, "out")![0] / 1e-3;
    expect(g).toBeGreaterThan(50.4 * 0.99);
    expect(g).toBeLessThan(50.4 * 1.01);
    const ac = await run(b.circuit, { kind: "ac", start: 10, stop: 1000, ppd: 10, input: vcm.id });
    const { db } = bode(ac.view.netVc(ac.view.net.conn.pinNet.get(pinKey(u.id, "out"))!));
    const cmGainDb = db[Math.round(db.length / 2)];
    // CMRR = differential gain / common-mode gain; expect > 80 dB
    expect(20 * Math.log10(50.4) - cmGainDb).toBeGreaterThan(80);
  });

  it("transformer 10:1 steps 325 V peak down to 32.5 V peak", async () => {
    const b = new Bench();
    const v = b.add("acsource", { amp: "325", freq: "50", offset: "0", phase: "0" });
    const t = b.add("transformer", { ratio: "10", lp: "10", k: "0.999" });
    const rl = b.add("resistor", { value: "1k", power: "2" });
    b.net("P1", [v, "p"], [t, "p1"]);
    b.net("0", [v, "n"], [t, "p2"], [t, "s2"]);
    b.net("S1", [t, "s1"], [rl, "a"]);
    b.net("0", [rl, "b"]);
    const { view } = await run(b.circuit, { kind: "tran", stop: 0.06 });
    const pk = max(view.pinV(rl.id, "a")!.subarray(Math.floor(view.points / 2)));
    expect(pk).toBeGreaterThan(31.5);
    expect(pk).toBeLessThan(33);
  });

  it("patient model: a properly grounded ECG lead is safe; driving RL from a 20 V source is flagged", async () => {
    const safe = new Bench();
    const pt = safe.add("body", { amp: "1m", hr: "72", mains: "230/50", cpow: "2p", cbody: "200p", rs: "100", rd: "51k", cd: "47n", mismatch: "20", offset: "20m" });
    const r1 = safe.add("resistor", { value: "10meg" });
    const r2 = safe.add("resistor", { value: "10meg" });
    safe.net("RA", [pt, "ra"], [r1, "a"]);
    safe.net("LA", [pt, "la"], [r2, "a"]);
    safe.net("0", [pt, "rl"], [r1, "b"], [r2, "b"]);
    const s = await run(safe.circuit, { kind: "tran", stop: 0.1 });
    expect(checkRun(safe.circuit, s.view).filter((i) => i.source?.includes("60601"))).toHaveLength(0);

    const bad = new Bench();
    const pt2 = bad.add("body", { amp: "1m", hr: "72", mains: "230/50", cpow: "2p", cbody: "200p", rs: "100", rd: "51k", cd: "47n", mismatch: "20", offset: "20m" });
    const src = bad.add("acsource", { amp: "20", freq: "50", offset: "0", phase: "0" });
    bad.net("RL", [pt2, "rl"], [src, "p"]);
    bad.net("0", [src, "n"], [pt2, "ra"], [pt2, "la"]);
    const x = await run(bad.circuit, { kind: "tran", stop: 0.1 });
    const leak = checkRun(bad.circuit, x.view).filter((i) => i.source?.includes("60601"));
    expect(leak.some((i) => i.level === "error")).toBe(true);
    expect(rms(x.view.pinI(pt2.id, "rl")!, x.view.x)).toBeGreaterThan(100e-6);
  });

  it("wire currents obey Kirchhoff: what enters a junction leaves it", async () => {
    // V+ → R1 → junction → (R2 ‖ R3) → ground, drawn with real wires
    const parts: Part[] = [
      { id: "v", kind: "dcsource", label: "V1", x: 0, y: 0, rot: 1, props: { v: "9" } },
      { id: "r1", kind: "resistor", label: "R1", x: 100, y: -40, rot: 0, props: { value: "1k" } },
      { id: "r2", kind: "resistor", label: "R2", x: 200, y: 0, rot: 1, props: { value: "2k" } },
      { id: "r3", kind: "resistor", label: "R3", x: 300, y: 0, rot: 1, props: { value: "2k" } },
      { id: "g", kind: "ground", label: "GND", x: 0, y: 60, rot: 0, props: {} },
    ];
    // V1 rotated: + at (0,-40), − at (0,40)
    const wires = [
      { id: "w1", x1: 0, y1: -40, x2: 60, y2: -40 },
      { id: "w2", x1: 140, y1: -40, x2: 300, y2: -40 },
      { id: "w3", x1: 0, y1: 40, x2: 300, y2: 40 },
      { id: "w4", x1: 0, y1: 40, x2: 0, y2: 60 },
    ];
    const c: Circuit = { parts, wires };
    const conn = connect(c);
    expect(conn.junctions.length).toBeGreaterThanOrEqual(2);
    const { view, net } = await run(c, { kind: "op" });
    expect(view.through(parts[1])![0]).toBeCloseTo(9 / 2000, 6);
    const flows = wireCurrents(net.conn, (k) => {
      const [pid, pin] = k.split(".");
      return view.pinI(pid, pin)?.[0];
    });
    // the edge from the R2 tap to R3 carries R3's current: 2.25 mA
    const tapToR3 = [...flows.entries()].find(([e]) => e.ay === -40 && Math.min(e.ax, e.bx) === 200);
    expect(Math.abs(tapToR3![1])).toBeCloseTo(2.25e-3, 6);
  });

  it("reports a missing ground before running", () => {
    const c: Circuit = { parts: [{ id: "r", kind: "resistor", label: "R1", x: 0, y: 0, rot: 0, props: { value: "1k" } }], wires: [] };
    const net = buildNetlist(c, { kind: "op" });
    expect(net.issues.some((i) => i.level === "error" && /ground/i.test(i.message))).toBe(true);
    expect(withDefaults("x", {})).toEqual({});
  });
});
