import type { Analysis, Circuit, Issue, Part, Wire } from "./types";
import { PART } from "./parts-b";
import type { PinDef, SpiceCtx } from "./parts";
import { spiceNum } from "./units";

/* ------------------------------------------------------------ geometry */

/** Local → sheet coordinates: mirror, then quarter-turns clockwise, then translate. */
export const toWorld = (p: Pick<Part, "x" | "y" | "rot" | "flip">, x: number, y: number) => {
  let px = p.flip ? -x : x;
  let py = y;
  for (let k = 0; k < p.rot; k++) [px, py] = [-py, px];
  return { x: p.x + px, y: p.y + py };
};

export const pinKey = (partId: string, pinId: string) => `${partId}.${pinId}`;
const ptKey = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;

export interface PinRef {
  part: Part;
  pin: PinDef;
  key: string;
  x: number;
  y: number;
}

export const partPins = (part: Part): PinRef[] => {
  const def = PART[part.kind];
  if (!def) return [];
  return def.pins.map((pin) => {
    const w = toWorld(part, pin.x, pin.y);
    return { part, pin, key: pinKey(part.id, pin.id), x: w.x, y: w.y };
  });
};

/* ------------------------------------------------------------ connectivity */

export interface Net {
  index: number;
  /** SPICE node name ("0" for ground) */
  node: string;
  /** name shown to students: GND, a net label, or N3 */
  display: string;
  pins: string[];
  isGround: boolean;
}

/** One straight piece of wire between two connection points, after splitting at junctions. */
export interface Edge {
  wire: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  net: number;
}

export interface Connectivity {
  nets: Net[];
  pinNet: Map<string, number>;
  pointNet: Map<string, number>;
  edges: Edge[];
  /** sheet points where three or more connections meet (junction dots) */
  junctions: { x: number; y: number }[];
  pins: PinRef[];
}

class DSU {
  parent = new Map<string, string>();
  find(a: string): string {
    if (!this.parent.has(a)) this.parent.set(a, a);
    let r = a;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    let c = a;
    while (this.parent.get(c) !== r) {
      const n = this.parent.get(c)!;
      this.parent.set(c, r);
      c = n;
    }
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

const onSegment = (w: Wire, x: number, y: number) => {
  const minX = Math.min(w.x1, w.x2), maxX = Math.max(w.x1, w.x2);
  const minY = Math.min(w.y1, w.y2), maxY = Math.max(w.y1, w.y2);
  if (x < minX - 0.5 || x > maxX + 0.5 || y < minY - 0.5 || y > maxY + 0.5) return false;
  const cross = (w.x2 - w.x1) * (y - w.y1) - (w.y2 - w.y1) * (x - w.x1);
  return Math.abs(cross) < 0.5 * Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
};

const sanitize = (s: string) => s.replace(/[^A-Za-z0-9_]/g, "_").slice(0, 24) || "net";

export const connect = (c: Circuit): Connectivity => {
  const dsu = new DSU();
  const pins = c.parts.flatMap(partPins);
  const wires = c.wires.filter((w) => w.x1 !== w.x2 || w.y1 !== w.y2);

  // Every point that can join something: wire ends and pins.
  const special = new Map<string, { x: number; y: number }>();
  for (const w of wires) {
    special.set(ptKey(w.x1, w.y1), { x: w.x1, y: w.y1 });
    special.set(ptKey(w.x2, w.y2), { x: w.x2, y: w.y2 });
  }
  for (const p of pins) special.set(ptKey(p.x, p.y), { x: p.x, y: p.y });

  // Split every wire at the points that lie on it (T-junctions, pins on a wire).
  const edges: Omit<Edge, "net">[] = [];
  const degree = new Map<string, number>();
  const bump = (k: string) => degree.set(k, (degree.get(k) ?? 0) + 1);
  for (const w of wires) {
    const on = [...special.values()].filter((pt) => onSegment(w, pt.x, pt.y));
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const t = (pt: { x: number; y: number }) => ((pt.x - w.x1) * (w.x2 - w.x1) + (pt.y - w.y1) * (w.y2 - w.y1)) / (len * len);
    on.sort((a, b) => t(a) - t(b));
    for (let i = 1; i < on.length; i++) {
      const a = on[i - 1], b = on[i];
      const ka = ptKey(a.x, a.y), kb = ptKey(b.x, b.y);
      if (ka === kb) continue;
      dsu.union(ka, kb);
      edges.push({ wire: w.id, ax: a.x, ay: a.y, bx: b.x, by: b.y });
      bump(ka);
      bump(kb);
    }
  }
  for (const p of pins) {
    const k = ptKey(p.x, p.y);
    dsu.find(k);
    bump(k);
  }

  // Ground symbols share one net; net labels join by name.
  for (const p of pins) {
    const kind = p.part.kind;
    if (kind === "ground") dsu.union(ptKey(p.x, p.y), "#GND");
    if (kind === "netlabel") dsu.union(ptKey(p.x, p.y), `#L:${String(p.part.props.name ?? "").trim().toUpperCase()}`);
  }

  // Build nets from the groups that contain at least one pin.
  const rootToNet = new Map<string, number>();
  const nets: Net[] = [];
  const pinNet = new Map<string, number>();
  for (const p of pins) {
    const root = dsu.find(ptKey(p.x, p.y));
    let idx = rootToNet.get(root);
    if (idx === undefined) {
      idx = nets.length;
      rootToNet.set(root, idx);
      nets.push({ index: idx, node: "", display: "", pins: [], isGround: false });
    }
    nets[idx].pins.push(p.key);
    pinNet.set(p.key, idx);
  }
  const gndRoot = dsu.parent.has("#GND") ? dsu.find("#GND") : null;
  let counter = 1;
  for (const [root, idx] of rootToNet) {
    const net = nets[idx];
    if (root === gndRoot) {
      net.isGround = true;
      net.node = "0";
      net.display = "GND";
      continue;
    }
    const label = net.pins
      .map((k) => pins.find((p) => p.key === k)!)
      .find((p) => p.part.kind === "netlabel");
    if (label) {
      const name = String(label.part.props.name ?? "NET").trim() || "NET";
      net.display = name;
      net.node = `l_${sanitize(name).toLowerCase()}`;
    } else {
      net.display = `N${counter}`;
      net.node = `n${counter}`;
      counter++;
    }
  }

  const pointNet = new Map<string, number>();
  for (const k of special.keys()) {
    const idx = rootToNet.get(dsu.find(k));
    if (idx !== undefined) pointNet.set(k, idx);
  }
  const fullEdges: Edge[] = edges.map((e) => ({ ...e, net: pointNet.get(ptKey(e.ax, e.ay)) ?? -1 }));
  const junctions = [...degree.entries()]
    .filter(([, d]) => d >= 3)
    .map(([k]) => {
      const [x, y] = k.split(",").map(Number);
      return { x, y };
    });

  return { nets, pinNet, pointNet, edges: fullEdges, junctions, pins };
};

/* ------------------------------------------------------------ netlist */

export interface Netlist {
  text: string;
  conn: Connectivity;
  issues: Issue[];
  /** pin key → SPICE name of its current-sense source (lower case), current INTO the part */
  sense: Map<string, string>;
  /** SPICE element name used for a DC sweep */
  sweepElement?: string;
}

const TWO_TERMINAL_SOURCES = new Set(["dcsource", "battery", "acsource", "funcgen", "biosignal"]);

export const sweepElementFor = (p: Part) => (p.kind === "isource" ? `I_${p.id}` : `V_${p.id}`);

export const buildNetlist = (circuit: Circuit, analysis: Analysis, extraModels = ""): Netlist => {
  const conn = connect(circuit);
  const issues: Issue[] = [];
  const models = new Map<string, string>();
  const body: string[] = [];
  const senses: string[] = [];
  const sense = new Map<string, string>();

  const parts = circuit.parts.filter((p) => PART[p.kind]);
  const hasGround = conn.nets.some((n) => n.isGround);
  if (!parts.some((p) => p.kind === "ground") || !hasGround) {
    issues.push({ level: "error", message: "Add a ground symbol. SPICE measures every voltage from the 0 V ground node." });
  }

  for (const part of parts) {
    const def = PART[part.kind];
    const nodeOf = new Map<string, string>();
    for (const pin of def.pins) {
      const key = pinKey(part.id, pin.id);
      const idx = conn.pinNet.get(key);
      const net = idx === undefined ? undefined : conn.nets[idx];
      const lonely = !net || net.pins.length < 2;
      if (lonely && !net?.isGround && !["netlabel", "probe"].includes(part.kind)) {
        issues.push({
          level: "warning",
          message: `${part.label} ${def.pins.length > 1 ? `pin ${pin.name} ` : ""}is not connected to anything.`,
          parts: [part.id],
        });
      }
      const netNode = net ? net.node : `nc_${part.id}_${pin.id}`;
      if (def.noSense) {
        nodeOf.set(pin.id, netNode);
      } else {
        const pinNode = `p_${part.id}_${pin.id}`;
        const name = `V_s_${part.id}_${pin.id}`;
        senses.push(`${name} ${netNode} ${pinNode} 0`);
        sense.set(key, name.toLowerCase());
        nodeOf.set(pin.id, pinNode);
      }
    }

    // Wiring mistakes SPICE would only report cryptically.
    if (TWO_TERMINAL_SOURCES.has(part.kind)) {
      const a = conn.pinNet.get(pinKey(part.id, "p"));
      const b = conn.pinNet.get(pinKey(part.id, "n"));
      if (a !== undefined && a === b) {
        issues.push({ level: "error", message: `${part.label} is short-circuited: both terminals are on the same wire.`, parts: [part.id] });
      }
    }
    if (part.kind === "opamp" || part.kind === "ina") {
      const vcc = conn.pinNet.get(pinKey(part.id, "vcc"));
      const vee = conn.pinNet.get(pinKey(part.id, "vee"));
      const powered = (i?: number) => i !== undefined && conn.nets[i].pins.length > 1;
      if (!powered(vcc) || !powered(vee)) {
        issues.push({ level: "error", message: `${part.label} has no power. Connect V+ and V− to a supply (V− can go to ground for single-supply parts).`, parts: [part.id] });
      }
    }

    const ctx: SpiceCtx = {
      el: (letter, suffix) => `${letter}_${part.id}${suffix ? `_${suffix}` : ""}`,
      pin: (id) => nodeOf.get(id) ?? `nc_${part.id}_${id}`,
      inner: (name) => `i_${part.id}_${name}`,
      model: (key, text) => {
        if (!models.has(key)) models.set(key, text);
      },
      analysis,
      acInput: analysis.kind === "ac" && analysis.input === part.id,
      dcSwept: analysis.kind === "dc" && analysis.source === part.id,
    };
    try {
      body.push(`* ${part.label} (${def.name})`, ...def.spice(part, ctx));
    } catch {
      issues.push({ level: "error", message: `${part.label} has a value simie can't read. Check its properties.`, parts: [part.id] });
    }
  }

  let control = ".op";
  let sweepElement: string | undefined;
  if (analysis.kind === "tran") {
    const stop = Math.max(analysis.stop, 1e-9);
    const step = analysis.step ?? stop / 2000;
    control = `.tran ${spiceNum(step)} ${spiceNum(stop)} 0 ${spiceNum(step)}`;
  } else if (analysis.kind === "ac") {
    control = `.ac dec ${Math.round(analysis.ppd)} ${spiceNum(analysis.start)} ${spiceNum(analysis.stop)}`;
    if (!analysis.input || !parts.some((p) => p.id === analysis.input)) {
      issues.push({ level: "error", message: "Choose the source to sweep for the Bode plot." });
    }
  } else if (analysis.kind === "dc") {
    const src = parts.find((p) => p.id === analysis.source);
    if (!src) issues.push({ level: "error", message: "Choose the source to sweep." });
    else {
      sweepElement = sweepElementFor(src);
      control = `.dc ${sweepElement} ${spiceNum(analysis.start)} ${spiceNum(analysis.stop)} ${spiceNum(analysis.step)}`;
    }
  }

  const text = [
    `* ${circuit.title || "simie circuit"}`,
    "* generated by simie (ngspice netlist)",
    ".options rshunt=1e12 itl1=300 itl4=40",
    ...models.values(),
    ...(extraModels.trim() ? ["* user models", extraModels.trim()] : []),
    ...body,
    "* current sense (0 V) sources: one per pin",
    ...senses,
    control,
    ".end",
  ].join("\n");

  return { text, conn, issues, sense, sweepElement };
};

/* ------------------------------------------------------------ wire currents */

/**
 * Current along each wire edge, from (ax, ay) towards (bx, by), given the current INTO
 * each part pin. Uses a spanning tree per net (loops of redundant wire carry nothing),
 * rooted at a ground or label pin so current that leaves by a virtual connection is
 * drawn correctly up to that symbol.
 */
export const wireCurrents = (conn: Connectivity, pinCurrentIn: (pinKey: string) => number | undefined) => {
  const flows = new Map<Edge, number>();
  const inject = new Map<string, number>();
  const rootPref = new Set<string>();
  for (const p of conn.pins) {
    const k = ptKey(p.x, p.y);
    const i = pinCurrentIn(p.key);
    if (i !== undefined) inject.set(k, (inject.get(k) ?? 0) - i); // current leaving the part enters the wire
    if (p.part.kind === "ground" || p.part.kind === "netlabel") rootPref.add(k);
  }
  const adj = new Map<string, { edge: Edge; to: string; forward: boolean }[]>();
  for (const e of conn.edges) {
    const a = ptKey(e.ax, e.ay), b = ptKey(e.bx, e.by);
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ edge: e, to: b, forward: true });
    adj.get(b)!.push({ edge: e, to: a, forward: false });
  }
  const seen = new Set<string>();
  const starts = [...[...adj.keys()].filter((k) => rootPref.has(k)), ...adj.keys()];
  for (const root of starts) {
    if (seen.has(root)) continue;
    // iterative DFS to get an order, then accumulate from the leaves
    const order: { node: string; via?: { edge: Edge; forward: boolean }; parent?: string }[] = [];
    const stack: typeof order = [{ node: root }];
    seen.add(root);
    while (stack.length) {
      const cur = stack.pop()!;
      order.push(cur);
      for (const nb of adj.get(cur.node) ?? []) {
        if (seen.has(nb.to)) continue;
        seen.add(nb.to);
        stack.push({ node: nb.to, via: { edge: nb.edge, forward: nb.forward }, parent: cur.node });
      }
    }
    const sub = new Map<string, number>();
    for (let i = order.length - 1; i >= 0; i--) {
      const { node, via, parent } = order[i];
      const total = (sub.get(node) ?? 0) + (inject.get(node) ?? 0);
      if (via && parent) {
        // `total` flows from this node towards its parent.
        // via.forward means the edge runs parent(a) → node(b), so the flow is b → a: negative.
        flows.set(via.edge, via.forward ? -total : total);
        sub.set(parent, (sub.get(parent) ?? 0) + total);
      }
    }
  }
  return flows;
};
