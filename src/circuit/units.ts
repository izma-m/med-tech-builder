/**
 * SI values as students type them ("4.7k", "100n", "2.2 µF", "1meg", "0.5")
 * and as SPICE wants them ("4.7k", "100n", "2.2u", "1meg").
 */

const PREFIX: Record<string, number> = {
  f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, "μ": 1e-6, m: 1e-3,
  k: 1e3, K: 1e3, meg: 1e6, M: 1e6, g: 1e9, G: 1e9, t: 1e12, T: 1e12,
};

/** Parses "4.7k", "4k7", "100 nF", "1meg", "2.2µ", "-5", "1e-3". Returns NaN when it can't. */
export const parseSI = (input: string | number): number => {
  if (typeof input === "number") return input;
  let s = input.trim().replace(/\s+/g, "").replace(/Ω|ohms?|ohm/gi, "");
  if (!s) return NaN;
  // Strip a trailing unit letter (V, A, F, H, Hz, W, s, %) that follows a number or prefix.
  s = s.replace(/(hz|Hz|HZ|[VAFHWs])$/, "");
  // "4k7" style (resistor code)
  const code = s.match(/^(\d+)([pnuµμmkKMG])(\d+)$/);
  if (code) return Number(`${code[1]}.${code[3]}`) * PREFIX[code[2]];
  const m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(meg|MEG|Meg|[fpnuµμmkKMgGtT])?$/);
  if (!m) return NaN;
  const base = Number(m[1]);
  const pre = m[2] ? PREFIX[m[2].toLowerCase() === "meg" ? "meg" : m[2]] : 1;
  return base * pre;
};

const STEPS: [number, string][] = [
  [1e12, "T"], [1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"],
];

/** 4700 → "4.7 kΩ" (with unit), 0.000001 → "1 µF". */
export const formatSI = (value: number, unit = "", digits = 3): string => {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return `0 ${unit}`.trim();
  const abs = Math.abs(value);
  for (const [scale, p] of STEPS) {
    if (abs >= scale * 0.9995) {
      const v = value / scale;
      const txt = Number(v.toPrecision(digits)).toString();
      return `${txt} ${p}${unit}`.trim();
    }
  }
  return `${Number(value.toPrecision(digits))} ${unit}`.trim();
};

/** Number in SPICE notation: 4700 → "4.7k", 1e6 → "1meg", 2.2e-6 → "2.2u". */
export const spiceNum = (value: number): string => {
  if (!Number.isFinite(value)) return "0";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  const table: [number, string][] = [
    [1e12, "t"], [1e9, "g"], [1e6, "meg"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "u"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"],
  ];
  for (const [scale, p] of table) {
    if (abs >= scale) return `${Number((value / scale).toPrecision(9))}${p}`;
  }
  return value.toExponential(6);
};
