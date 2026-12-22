import type { Circuit, Issue, Part } from "./types";
import { SimView, maxAbs, mean, rms } from "./results";
import { BJTS, DIODES, JFETS, LED_LIMITS, MOSFETS, OPAMPS, ZENERS } from "./models";
import { num, str } from "./parts";
import { formatSI } from "./units";

/**
 * Datasheet-limit and patient-safety checks on a finished run (operating point or transient).
 * A real part would overheat, burn out or break down where these say so.
 */
export const LEAKAGE = { cf: 10e-6, bf: 100e-6 };

export const checkRun = (circuit: Circuit, sim: SimView): Issue[] => {
  const out: Issue[] = [];
  const t = sim.raw.x.length > 1 ? sim.raw.x : undefined;
  const avg = (a?: Float64Array) => (a ? mean(a, t) : NaN);
  const peak = maxAbs;
  const add = (level: Issue["level"], p: Part, message: string, source?: string) => out.push({ level, message, parts: [p.id], source });

  for (const p of circuit.parts) {
    const label = p.label;
    switch (p.kind) {
      case "resistor":
      case "load":
      case "potentiometer": {
        const pw = avg(sim.power(p));
        const rating = p.kind === "resistor" ? Number(p.props.power ?? 0.25) : p.kind === "potentiometer" ? 0.5 : Infinity;
        if (pw > rating) add("error", p, `${label} dissipates ${formatSI(pw, "W")}, over its ${formatSI(rating, "W")} rating. It would overheat; use a higher wattage part or more resistance.`);
        else if (pw > 0.7 * rating) add("warning", p, `${label} runs hot: ${formatSI(pw, "W")} of its ${formatSI(rating, "W")} rating.`);
        break;
      }
      case "capacitor":
      case "electrolytic": {
        const v = sim.across(p);
        if (!v) break;
        const vmax = num(p, "vmax", 50);
        if (peak(v) > vmax) add("error", p, `${label} sees ${formatSI(peak(v), "V")}, above its ${formatSI(vmax, "V")} rating.`);
        if (p.kind === "electrolytic") {
          const minV = v.reduce((m, x) => Math.min(m, x), Infinity);
          if (minV < -0.5) add("error", p, `${label} is reverse-biased (${formatSI(minV, "V")}). Electrolytic capacitors can vent or explode; turn it round so + is at the higher voltage.`);
        }
        break;
      }
      case "diode":
      case "zener": {
        const i = sim.through(p);
        const v = sim.across(p);
        const pw = avg(sim.power(p));
        const lim = (p.kind === "diode" ? DIODES[str(p, "model")] : ZENERS[str(p, "model")])?.limits ?? {};
        if (lim.iAvg && i && Math.abs(avg(i)) > lim.iAvg) add("error", p, `${label} carries ${formatSI(Math.abs(avg(i)), "A")} on average, over its ${formatSI(lim.iAvg, "A")} rating.`);
        if (lim.vRev && v && -v.reduce((m, x) => Math.min(m, x), 0) > lim.vRev) add("error", p, `${label} would break down: reverse voltage exceeds ${formatSI(lim.vRev, "V")}.`);
        if (lim.p && pw > lim.p) add("error", p, `${label} dissipates ${formatSI(pw, "W")}, over its ${formatSI(lim.p, "W")} rating.`);
        break;
      }
      case "led": {
        const i = sim.through(p);
        const v = sim.across(p);
        if (i && peak(i) > LED_LIMITS.iMax) add("error", p, `${label} carries ${formatSI(peak(i), "A")}; most indicator LEDs burn out above ${formatSI(LED_LIMITS.iMax, "A")}. Add or increase the series resistor.`);
        if (v && -v.reduce((m, x) => Math.min(m, x), 0) > LED_LIMITS.vRev) add("error", p, `${label} is reverse-biased beyond ${LED_LIMITS.vRev} V and would be damaged.`);
        break;
      }
      case "npn":
      case "pnp": {
        const lim = BJTS[str(p, "model")]?.limits ?? {};
        const ic = sim.pinI(p.id, "c");
        const vc = sim.pinV(p.id, "c"), ve = sim.pinV(p.id, "e");
        const pw = avg(sim.power(p));
        if (lim.ic && ic && peak(ic) > lim.ic) add("error", p, `${label} collector current ${formatSI(peak(ic), "A")} exceeds its ${formatSI(lim.ic, "A")} rating.`);
        if (lim.vce && vc && ve && peak(vc.map((x, k) => x - ve[k])) > lim.vce) add("error", p, `${label} Vce exceeds ${formatSI(lim.vce, "V")}.`);
        if (lim.p && pw > lim.p) add("error", p, `${label} dissipates ${formatSI(pw, "W")}, over its ${formatSI(lim.p, "W")} rating. It needs a heatsink or a bigger part.`);
        break;
      }
      case "nmos":
      case "pmos":
      case "njfet": {
        const lim = (p.kind === "njfet" ? JFETS[str(p, "model")] : MOSFETS[str(p, "model")])?.limits ?? {};
        const id = sim.pinI(p.id, "d");
        const vd = sim.pinV(p.id, "d"), vs = sim.pinV(p.id, "s"), vg = sim.pinV(p.id, "g");
        const pw = avg(sim.power(p));
        if (lim.id && id && peak(id) > lim.id) add("error", p, `${label} drain current ${formatSI(peak(id), "A")} exceeds its ${formatSI(lim.id, "A")} rating.`);
        if (lim.vds && vd && vs && peak(vd.map((x, k) => x - vs[k])) > lim.vds) add("error", p, `${label} Vds exceeds ${formatSI(lim.vds, "V")}.`);
        if (lim.vgs && vg && vs && peak(vg.map((x, k) => x - vs[k])) > lim.vgs) add("error", p, `${label} gate–source voltage exceeds ±${formatSI(lim.vgs, "V")}; the gate oxide would fail.`);
        if (lim.p && pw > lim.p) add("error", p, `${label} dissipates ${formatSI(pw, "W")}, over its ${formatSI(lim.p, "W")} rating.`);
        break;
      }
      case "opamp":
      case "ina": {
        const spec = p.kind === "opamp" ? OPAMPS[str(p, "model")] ?? OPAMPS.LM741 : { vsMax: 36, ioMax: 0.018, hrp: 1.2, hrn: 1.2 };
        const vcc = sim.pinV(p.id, "vcc"), vee = sim.pinV(p.id, "vee"), vo = sim.pinV(p.id, "out");
        const io = sim.pinI(p.id, "out");
        if (vcc && vee) {
          const vs = peak(vcc.map((x, k) => x - vee[k]));
          if (vs > spec.vsMax) add("error", p, `${label} has ${formatSI(vs, "V")} across its supply pins; the maximum is ${formatSI(spec.vsMax, "V")}.`);
          if (vo) {
            let clipped = 0;
            for (let k = 0; k < vo.length; k++) {
              if (vo[k] > vcc[k] - spec.hrp - 0.05 || vo[k] < vee[k] + spec.hrn + 0.05) clipped++;
            }
            if (clipped > Math.max(1, vo.length * 0.02)) add("info", p, `${label}'s output is hitting its supply limit (clipping). Reduce the gain or the input, or widen the supply.`);
          }
        }
        if (io && peak(io) > spec.ioMax) add("warning", p, `${label} is asked for ${formatSI(peak(io), "A")} of output current; a real part limits at about ${formatSI(spec.ioMax, "A")}.`);
        break;
      }
      case "fuse": {
        const i = sim.through(p);
        const rating = num(p, "rating", 0.5);
        if (i && rms(i, t) > rating) add("error", p, `${label} would blow: ${formatSI(rms(i, t), "A")} rms through a ${formatSI(rating, "A")} fuse.`);
        break;
      }
      case "body": {
        // IEC 60601-1 patient leakage current, normal condition: type CF 10 µA, type BF 100 µA.
        for (const pin of ["ra", "la", "rl"]) {
          const i = sim.pinI(p.id, pin);
          if (!i) continue;
          const irms = t ? rms(i, t) : Math.abs(i[0]);
          const name = pin.toUpperCase();
          const src = "IEC 60601-1 patient leakage limits, normal condition";
          if (irms > LEAKAGE.bf) add("error", p, `${formatSI(irms, "A")} rms flows through the ${name} electrode, above the 100 µA limit for body-floating (BF) equipment. This is unsafe for a patient.`, src);
          else if (irms > LEAKAGE.cf) add("warning", p, `${formatSI(irms, "A")} rms flows through the ${name} electrode. Allowed for BF equipment (100 µA) but over the 10 µA limit for cardiac (CF) applied parts.`, src);
        }
        break;
      }
    }
  }
  return out;
};
