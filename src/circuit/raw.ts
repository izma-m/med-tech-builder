/**
 * Converts eecircuit-engine output into flat typed arrays and turns ngspice's messages
 * into explanations a student can act on. Shared by the Web Worker and the tests.
 */

export interface RawSim {
  /** "real" for .op/.tran/.dc, "complex" for .ac */
  type: "real" | "complex";
  /** sweep variable: time, frequency or swept source value (empty for .op) */
  x: Float64Array;
  re: Record<string, Float64Array>;
  im?: Record<string, Float64Array>;
  messages: string[];
  ms: number;
}

interface EngineResult {
  dataType: "real" | "complex";
  numPoints: number;
  data: { name: string; type: string; values: (number | { real: number; img: number })[] }[];
}

export const convertResult = (r: EngineResult, messages: string[], ms: number): RawSim => {
  const re: Record<string, Float64Array> = {};
  const im: Record<string, Float64Array> = {};
  let x = new Float64Array(0);
  for (const d of r.data) {
    const name = d.name.toLowerCase();
    const isSweep = d.type === "time" || d.type === "frequency" || name === "v(v-sweep)" || name === "i(i-sweep)" || name.endsWith("-sweep)");
    if (r.dataType === "complex") {
      const a = new Float64Array(d.values.length);
      const b = new Float64Array(d.values.length);
      d.values.forEach((v, i) => {
        const c = v as { real: number; img: number };
        a[i] = c.real;
        b[i] = c.img;
      });
      if (isSweep) x = a;
      else {
        re[name] = a;
        im[name] = b;
      }
    } else {
      const a = Float64Array.from(d.values as number[]);
      if (isSweep) x = a;
      else re[name] = a;
    }
  }
  return { type: r.dataType, x, re, im: r.dataType === "complex" ? im : undefined, messages, ms };
};

/** Messages worth showing. ngspice prints a lot of routine notes. */
export const meaningful = (lines: string[]) =>
  lines
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/has no value, DC 0 assumed|dc value used for op|Transient op (started|finished)|binary raw file|No\. of Data Rows|^Note: Starting|^Circuit:|Doing analysis|Reference value/i.test(l));

export interface Explained {
  level: "error" | "warning";
  message: string;
  nodes?: string[];
}

/** Turns ngspice errors into plain English. `nodeName` maps SPICE node names to what the student sees. */
export const explain = (lines: string[], nodeName: (n: string) => string): Explained[] => {
  const out: Explained[] = [];
  const seen = new Set<string>();
  const add = (e: Explained) => {
    if (seen.has(e.message)) return;
    seen.add(e.message);
    out.push(e);
  };
  for (const l of meaningful(lines)) {
    let m: RegExpMatchArray | null;
    if ((m = l.match(/singular matrix:\s*check node\s+(\S+)/i))) {
      const n = nodeName(m[1]);
      add({
        level: "warning",
        nodes: [m[1]],
        message: `Node ${n} has no DC path to ground, or two voltage sources fight over it. Check for a floating part, a capacitor-only connection, or sources in parallel.`,
      });
    } else if (/timestep too small/i.test(l)) {
      add({ level: "error", message: "The time step became too small. The circuit changes faster than SPICE can follow: add a little resistance to ideal switches or sources, or shorten the run." });
    } else if (/gmin stepping failed|source stepping failed/i.test(l)) {
      add({ level: "warning", message: "SPICE struggled to find the DC operating point. Results may be unreliable: check that every node connects to ground through a resistor or a source." });
    } else if ((m = l.match(/unknown (model|subckt|parameter)[^\w]*(\S+)?/i))) {
      add({ level: "error", message: `Unknown ${m[1]}${m[2] ? ` "${m[2]}"` : ""}. Check the custom model text.` });
    } else if (/fatal|error/i.test(l) && !/^Warning/i.test(l)) {
      add({ level: "error", message: l.replace(/^ERROR:\s*/i, "") });
    }
  }
  return out;
};
