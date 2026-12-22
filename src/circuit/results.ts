import type { Netlist } from "./netlist";
import { pinKey } from "./netlist";
import type { RawSim } from "./raw";
import type { Part } from "./types";
import { PART } from "./parts-b";

/** Convenient, named access to one simulation run. */
export class SimView {
  constructor(public net: Netlist, public raw: RawSim) {}

  get x() {
    return this.raw.x;
  }

  get points() {
    return this.raw.x.length || Object.values(this.raw.re)[0]?.length || 0;
  }

  /** Real voltage of a net over the run (zeros for ground). */
  netV(netIndex: number): Float64Array {
    const n = this.net.conn.nets[netIndex];
    if (!n || n.isGround) return new Float64Array(this.points);
    return this.raw.re[`v(${n.node})`] ?? new Float64Array(this.points);
  }

  /** Complex voltage of a net (AC analysis). */
  netVc(netIndex: number): { re: Float64Array; im: Float64Array } {
    const n = this.net.conn.nets[netIndex];
    const z = new Float64Array(this.points);
    if (!n || n.isGround || !this.raw.im) return { re: z, im: z };
    return { re: this.raw.re[`v(${n.node})`] ?? z, im: this.raw.im[`v(${n.node})`] ?? z };
  }

  /** Voltage at a pin (its net), or undefined if the pin is not connected. */
  pinV(partId: string, pin: string): Float64Array | undefined {
    const idx = this.net.conn.pinNet.get(pinKey(partId, pin));
    return idx === undefined ? undefined : this.netV(idx);
  }

  /** Current flowing INTO a part through one pin. */
  pinI(partId: string, pin: string): Float64Array | undefined {
    const s = this.net.sense.get(pinKey(partId, pin));
    return s ? this.raw.re[`i(${s})`] : undefined;
  }

  pinIc(partId: string, pin: string): { re: Float64Array; im: Float64Array } | undefined {
    const s = this.net.sense.get(pinKey(partId, pin));
    if (!s || !this.raw.im) return undefined;
    return { re: this.raw.re[`i(${s})`], im: this.raw.im[`i(${s})`] };
  }

  /** Voltage across a two-pin part (first pin minus second). */
  across(p: Part): Float64Array | undefined {
    const pins = PART[p.kind]?.pins;
    if (!pins || pins.length < 2) return undefined;
    const a = this.pinV(p.id, pins[0].id);
    const b = this.pinV(p.id, pins[1].id);
    if (!a || !b) return undefined;
    return a.map((v, i) => v - b[i]);
  }

  /** Current through a two-pin part, entering at its first pin. */
  through(p: Part): Float64Array | undefined {
    const pins = PART[p.kind]?.pins;
    return pins ? this.pinI(p.id, pins[0].id) : undefined;
  }

  /** Instantaneous power absorbed by a part: Σ V(pin) · I(into pin). Negative = delivering. */
  power(p: Part): Float64Array | undefined {
    const pins = PART[p.kind]?.pins;
    if (!pins) return undefined;
    let out: Float64Array | undefined;
    for (const pin of pins) {
      const v = this.pinV(p.id, pin.id);
      const i = this.pinI(p.id, pin.id);
      if (!v || !i) continue;
      if (!out) out = new Float64Array(v.length);
      for (let k = 0; k < v.length; k++) out[k] += v[k] * i[k];
    }
    return out;
  }
}

/* ------------------------------------------------------------ measurements */

export const last = (a?: Float64Array) => (a && a.length ? a[a.length - 1] : NaN);
export const maxAbs = (a?: Float64Array) => (a ? a.reduce((m, v) => Math.max(m, Math.abs(v)), 0) : NaN);
export const min = (a: Float64Array) => a.reduce((m, v) => Math.min(m, v), Infinity);
export const max = (a: Float64Array) => a.reduce((m, v) => Math.max(m, v), -Infinity);

/** Time-weighted mean over a transient (trapezoidal), or the single value for .op. */
export const mean = (a: Float64Array, t?: Float64Array) => {
  if (!t || t.length < 2 || t.length !== a.length) return a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
  let s = 0;
  for (let i = 1; i < a.length; i++) s += ((a[i] + a[i - 1]) / 2) * (t[i] - t[i - 1]);
  return s / (t[t.length - 1] - t[0]);
};

export const rms = (a: Float64Array, t?: Float64Array) => {
  if (!t || t.length < 2 || t.length !== a.length) return Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(a.length, 1));
  let s = 0;
  for (let i = 1; i < a.length; i++) s += ((a[i] ** 2 + a[i - 1] ** 2) / 2) * (t[i] - t[i - 1]);
  return Math.sqrt(s / (t[t.length - 1] - t[0]));
};

/** Frequency from rising crossings of the mean, over the second half of a run (skips start-up). */
export const frequency = (a: Float64Array, t: Float64Array) => {
  const start = Math.floor(a.length / 2);
  const seg = a.subarray(start);
  const ts = t.subarray(start);
  const m = mean(seg, ts);
  const lo = min(seg), hi = max(seg);
  const hyst = (hi - lo) * 0.1;
  if (hi - lo < 1e-9) return NaN;
  const crossings: number[] = [];
  let armed = seg[0] < m - hyst;
  for (let i = 1; i < seg.length; i++) {
    if (seg[i] < m - hyst) armed = true;
    if (armed && seg[i - 1] < m && seg[i] >= m) {
      const f = (m - seg[i - 1]) / (seg[i] - seg[i - 1]);
      crossings.push(ts[i - 1] + f * (ts[i] - ts[i - 1]));
      armed = false;
    }
  }
  if (crossings.length < 2) return NaN;
  return (crossings.length - 1) / (crossings[crossings.length - 1] - crossings[0]);
};

/** Magnitude in dB and phase in degrees of a complex series. */
export const bode = (c: { re: Float64Array; im: Float64Array }) => {
  const db = new Float64Array(c.re.length);
  const ph = new Float64Array(c.re.length);
  for (let i = 0; i < c.re.length; i++) {
    db[i] = 20 * Math.log10(Math.max(Math.hypot(c.re[i], c.im[i]), 1e-30));
    ph[i] = (Math.atan2(c.im[i], c.re[i]) * 180) / Math.PI;
  }
  // unwrap phase so it reads as a continuous curve
  for (let i = 1; i < ph.length; i++) {
    while (ph[i] - ph[i - 1] > 180) ph[i] -= 360;
    while (ph[i] - ph[i - 1] < -180) ph[i] += 360;
  }
  return { db, ph };
};

/**
 * −3 dB frequencies relative to the peak gain, interpolated on a log-frequency axis.
 * Returns the lower (high-pass) and upper (low-pass) corners when they exist.
 */
export const cutoffs = (f: Float64Array, db: Float64Array) => {
  let peak = -Infinity, ip = 0;
  for (let i = 0; i < db.length; i++) if (db[i] > peak) { peak = db[i]; ip = i; }
  const target = peak - 3.0103;
  const interp = (i: number) => {
    const lf1 = Math.log10(f[i - 1]), lf2 = Math.log10(f[i]);
    const k = (target - db[i - 1]) / (db[i] - db[i - 1]);
    return Math.pow(10, lf1 + k * (lf2 - lf1));
  };
  let upper: number | undefined, lower: number | undefined;
  for (let i = ip + 1; i < db.length; i++) if (db[i - 1] >= target && db[i] < target) { upper = interp(i); break; }
  for (let i = ip; i > 0; i--) if (db[i] >= target && db[i - 1] < target) { lower = interp(i); break; }
  return { peak, peakF: f[ip], lower, upper };
};

/** Value of a series at a given x by linear interpolation (x must increase). */
export const at = (x: Float64Array, y: Float64Array, x0: number) => {
  if (!x.length) return NaN;
  if (x0 <= x[0]) return y[0];
  if (x0 >= x[x.length - 1]) return y[y.length - 1];
  let lo = 0, hi = x.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (x[mid] <= x0) lo = mid;
    else hi = mid;
  }
  const k = (x0 - x[lo]) / (x[hi] - x[lo]);
  return y[lo] + k * (y[hi] - y[lo]);
};
