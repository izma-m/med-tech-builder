/**
 * Synthetic physiological waveforms for the biosignal source and the body model.
 * Each returns one period as (time, value) pairs; SPICE repeats it with PWL ... r=0.
 */

const g = (x: number, mu: number, sigma: number) => Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma));

/** Lead-II-like ECG beat, R peak = 1 (normalised), baseline 0. Phase 0..1 of the RR interval. */
export const ecgShape = (p: number) =>
  0.12 * g(p, 0.18, 0.025) - 0.12 * g(p, 0.31, 0.012) + 1.0 * g(p, 0.33, 0.012) - 0.25 * g(p, 0.355, 0.014) + 0.3 * g(p, 0.56, 0.045);

/** Photoplethysmogram pulse with dicrotic notch, peak ≈ 1, trough ≈ 0. */
export const ppgShape = (p: number) => {
  const v = g(p, 0.22, 0.085) + 0.38 * g(p, 0.5, 0.07);
  return v;
};

export const ECG_PEAK = Math.max(...Array.from({ length: 2001 }, (_, i) => ecgShape(i / 2000)));
export const PPG_PEAK = Math.max(...Array.from({ length: 2001 }, (_, i) => ppgShape(i / 2000)));

export type Shape = "ecg" | "ppg";

/** One period sampled for PWL. `rate` in beats per minute, `amp` in volts (peak). */
export const periodPoints = (shape: Shape, rate: number, amp: number, n = 160): [number, number][] => {
  const T = 60 / Math.max(rate, 1);
  const f = shape === "ecg" ? ecgShape : ppgShape;
  const peak = shape === "ecg" ? ECG_PEAK : PPG_PEAK;
  const base = f(0) / peak;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const p = i / n;
    // force exact continuity at the wrap point
    const v = i === n ? base : f(p) / peak;
    pts.push([p * T, (v - base) * amp]);
  }
  return pts;
};

/** SPICE PWL with repeat, split over continuation lines. */
export const pwl = (pts: [number, number][], scale = 1) => {
  const pairs = pts.map(([t, v]) => `${t.toExponential(5)} ${(v * scale).toExponential(5)}`);
  const lines: string[] = [];
  for (let i = 0; i < pairs.length; i += 8) lines.push(pairs.slice(i, i + 8).join(" "));
  return `PWL(${lines.join("\n+ ")}) r=0`;
};
