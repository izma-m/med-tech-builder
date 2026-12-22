// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { Simulation } from "eecircuit-engine";
import { PRESETS, STARTER } from "@/circuit/presets";
import { buildNetlist, pinKey } from "@/circuit/netlist";
import { convertResult, explain } from "@/circuit/raw";
import { SimView, bode, cutoffs, max, min } from "@/circuit/results";
import { checkRun } from "@/circuit/checks";

let sim: Simulation;
beforeAll(async () => {
  sim = new Simulation();
  await sim.start();
}, 60000);

const run = async (text: string) => {
  sim.setNetList(text);
  const r = await sim.runSim();
  return convertResult(r as never, sim.getError(), 0);
};

describe("lab presets", () => {
  for (const preset of [...PRESETS, { id: "starter", title: "Starter", build: STARTER } as (typeof PRESETS)[number]]) {
    it(`${preset.title}: wired correctly, solves, and passes the safety checks`, async () => {
      const c = preset.build();
      const net = buildNetlist(c, { kind: "op" });
      expect(net.issues, JSON.stringify(net.issues)).toEqual([]);
      const raw = await run(net.text);
      const problems = explain(raw.messages, (n) => n).filter((e) => e.level === "error" || /no DC path/.test(e.message));
      expect(problems, JSON.stringify(problems)).toEqual([]);
      const view = new SimView(net, raw);
      const errors = checkRun(c, view).filter((i) => i.level === "error");
      expect(errors, JSON.stringify(errors)).toEqual([]);
    });
  }

  it("CE amplifier: collector biased near mid-supply and gain ≈ −160 at 1 kHz", async () => {
    const c = PRESETS.find((p) => p.id === "ce-amp")!.build();
    const q = c.parts.find((p) => p.kind === "npn")!;
    const vin = c.parts.find((p) => p.kind === "acsource")!;
    const rl = c.parts.find((p) => p.label === "RL")!;
    const op = buildNetlist(c, { kind: "op" });
    const vop = new SimView(op, await run(op.text));
    const vc = vop.pinV(q.id, "c")![0];
    expect(vc).toBeGreaterThan(4.5);
    expect(vc).toBeLessThan(7);
    const ac = buildNetlist(c, { kind: "ac", start: 1e3, stop: 1e3, ppd: 1, input: vin.id });
    const v = new SimView(ac, await run(ac.text));
    const out = v.netVc(ac.conn.pinNet.get(pinKey(rl.id, "a"))!);
    const gain = Math.hypot(out.re[0], out.im[0]);
    expect(gain).toBeGreaterThan(110);
    expect(gain).toBeLessThan(200);
  });

  it("Sallen-Key: corner at 150 Hz", async () => {
    const c = PRESETS.find((p) => p.id === "sallen-key")!.build();
    const vin = c.parts.find((p) => p.label === "VIN")!;
    const u = c.parts.find((p) => p.kind === "opamp")!;
    const ac = buildNetlist(c, { kind: "ac", start: 1, stop: 1e5, ppd: 40, input: vin.id });
    const v = new SimView(ac, await run(ac.text));
    const { db } = bode(v.netVc(ac.conn.pinNet.get(pinKey(u.id, "out"))!));
    const { upper } = cutoffs(v.x, db);
    expect(upper!).toBeGreaterThan(140);
    expect(upper!).toBeLessThan(160);
  });

  it("Twin-T: more than 30 dB down at 50 Hz", async () => {
    const c = PRESETS.find((p) => p.id === "notch")!.build();
    const vin = c.parts.find((p) => p.label === "VIN")!;
    const probe = c.parts.find((p) => p.kind === "probe" && p.props.ch === "B")!;
    const ac = buildNetlist(c, { kind: "ac", start: 50, stop: 50, ppd: 1, input: vin.id });
    const v = new SimView(ac, await run(ac.text));
    const o = v.netVc(ac.conn.pinNet.get(pinKey(probe.id, "x"))!);
    expect(20 * Math.log10(Math.hypot(o.re[0], o.im[0]))).toBeLessThan(-30);
  });

  it("ECG front end: INA output shows ~100 mV R waves, not volts of hum", async () => {
    const c = PRESETS.find((p) => p.id === "ecg-frontend")!.build();
    const u = c.parts.find((p) => p.kind === "ina")!;
    const tr = buildNetlist(c, { kind: "tran", stop: 1.2, step: 5e-4 });
    const v = new SimView(tr, await run(tr.text));
    const out = v.pinV(u.id, "out")!.subarray(Math.floor(v.points / 3));
    const pp = max(out) - min(out);
    expect(pp).toBeGreaterThan(0.06);
    expect(pp).toBeLessThan(0.5);
  });

  it("PPG TIA: output sits near −1 V (10 µA × 100 kΩ)", async () => {
    const c = PRESETS.find((p) => p.id === "ppg-tia")!.build();
    const u = c.parts.find((p) => p.kind === "opamp")!;
    const op = buildNetlist(c, { kind: "op" });
    const v = new SimView(op, await run(op.text));
    expect(v.pinV(u.id, "out")![0]).toBeCloseTo(-1, 1);
  });
});
