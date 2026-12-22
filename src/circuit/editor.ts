import { useCallback, useMemo, useRef, useState } from "react";
import type { Circuit, Part, Rot, Wire } from "./types";
import { GRID } from "./types";
import { PART } from "./parts-b";
import { partPins, toWorld } from "./netlist";

export const snap = (v: number) => Math.round(v / GRID) * GRID;

let counter = Date.now() % 100000;
export const newId = (p = "p") => `${p}${(counter++).toString(36)}`;

/** Next free reference designator for a prefix: R1, R2, … */
export const nextLabel = (parts: Part[], prefix: string) => {
  const used = new Set(parts.map((p) => p.label));
  for (let i = 1; ; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
};

const NO_LABEL = new Set(["ground", "netlabel"]);

export const makePart = (parts: Part[], kind: string, x: number, y: number, props?: Part["props"], rot: Rot = 0): Part => {
  const def = PART[kind];
  return {
    id: newId(),
    kind,
    label: NO_LABEL.has(kind) ? def.prefix : nextLabel(parts, def.prefix),
    x: snap(x),
    y: snap(y),
    rot,
    props: { ...def.defaults, ...(props ?? {}) },
  };
};

/** Orthogonal route between two points: horizontal first (or vertical first). */
export const route = (x1: number, y1: number, x2: number, y2: number, hFirst = true): Wire[] => {
  if (x1 === x2 || y1 === y2) return [{ id: newId("w"), x1, y1, x2, y2 }];
  const [cx, cy] = hFirst ? [x2, y1] : [x1, y2];
  return [
    { id: newId("w"), x1, y1, x2: cx, y2: cy },
    { id: newId("w"), x1: cx, y1: cy, x2, y2 },
  ];
};

/** Removes zero-length wires and merges exact duplicates. */
export const cleanWires = (wires: Wire[]) => {
  const seen = new Set<string>();
  return wires.filter((w) => {
    if (w.x1 === w.x2 && w.y1 === w.y2) return false;
    const a = `${w.x1},${w.y1}`, b = `${w.x2},${w.y2}`;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

export const rotatePart = (p: Part, dir: 1 | -1 = 1): Part => ({ ...p, rot: (((p.rot + dir) % 4) + 4) % 4 as Rot });

/**
 * Moves parts by (dx, dy) and keeps them connected: a wire end sitting on a moved pin
 * follows it, re-routed as an L so the drawing stays tidy.
 */
export const moveSelection = (c: Circuit, ids: Set<string>, dx: number, dy: number): Circuit => {
  if (!dx && !dy) return c;
  const movedPins = new Set<string>();
  for (const p of c.parts) {
    if (!ids.has(p.id)) continue;
    for (const pin of partPins(p)) movedPins.add(`${pin.x},${pin.y}`);
  }
  const parts = c.parts.map((p) => (ids.has(p.id) ? { ...p, x: p.x + dx, y: p.y + dy } : p));
  const wires: Wire[] = [];
  for (const w of c.wires) {
    if (ids.has(w.id)) {
      wires.push({ ...w, x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy });
      continue;
    }
    const aMoves = movedPins.has(`${w.x1},${w.y1}`);
    const bMoves = movedPins.has(`${w.x2},${w.y2}`);
    if (aMoves && bMoves) wires.push({ ...w, x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy });
    else if (aMoves) wires.push(...route(w.x2, w.y2, w.x1 + dx, w.y1 + dy, w.y1 !== w.y2));
    else if (bMoves) wires.push(...route(w.x1, w.y1, w.x2 + dx, w.y2 + dy, w.y1 === w.y2));
    else wires.push(w);
  }
  return { ...c, parts, wires: cleanWires(wires) };
};

/** Bounding box of a part in sheet coordinates. */
export const partBox = (p: Part) => {
  const def = PART[p.kind];
  const [bx, by, bw, bh] = def?.box ?? [-20, -20, 40, 40];
  const corners = [
    toWorld(p, bx, by), toWorld(p, bx + bw, by), toWorld(p, bx, by + bh), toWorld(p, bx + bw, by + bh),
  ];
  const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

export const circuitBounds = (c: Circuit) => {
  const boxes = c.parts.map(partBox);
  const xs = [...boxes.flatMap((b) => [b.x, b.x + b.w]), ...c.wires.flatMap((w) => [w.x1, w.x2])];
  const ys = [...boxes.flatMap((b) => [b.y, b.y + b.h]), ...c.wires.flatMap((w) => [w.y1, w.y2])];
  if (!xs.length) return { x: 0, y: 0, w: 800, h: 500 };
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

/* ------------------------------------------------------------ history hook */

export interface Editor {
  circuit: Circuit;
  /** change the circuit; `record` adds an undo step (default true) */
  change: (fn: (c: Circuit) => Circuit, record?: boolean) => void;
  /** start a gesture: the next change(..., false) calls can be undone as one step */
  checkpoint: () => void;
  replace: (c: Circuit) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export const useEditor = (initial: Circuit): Editor => {
  const [circuit, setCircuit] = useState(initial);
  const past = useRef<Circuit[]>([]);
  const future = useRef<Circuit[]>([]);
  const [, force] = useState(0);
  const current = useRef(circuit);
  current.current = circuit;

  const push = useCallback((c: Circuit) => {
    past.current.push(c);
    if (past.current.length > 150) past.current.shift();
    future.current = [];
  }, []);

  const change = useCallback(
    (fn: (c: Circuit) => Circuit, record = true) => {
      const before = current.current;
      const after = fn(before);
      if (after === before) return;
      if (record) push(before);
      current.current = after;
      setCircuit(after);
    },
    [push],
  );

  const checkpoint = useCallback(() => {
    push(current.current);
    force((n) => n + 1);
  }, [push]);

  const replace = useCallback(
    (c: Circuit) => {
      push(current.current);
      current.current = c;
      setCircuit(c);
    },
    [push],
  );

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(current.current);
    current.current = prev;
    setCircuit(prev);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(current.current);
    current.current = next;
    setCircuit(next);
  }, []);

  return useMemo(
    () => ({ circuit, change, checkpoint, replace, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 }),
    [circuit, change, checkpoint, replace, undo, redo],
  );
};

/* ------------------------------------------------------------ saved circuits */

export interface SavedCircuit {
  id: string;
  name: string;
  updatedAt: string;
  circuit: Circuit;
}

const KEY = "simie.circuits.v1";
const WORK = "simie.circuit.working.v1";

const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export const library = {
  list: (): SavedCircuit[] => safe(() => JSON.parse(localStorage.getItem(KEY) || "[]"), []),
  save: (s: SavedCircuit) => {
    const all = library.list().filter((x) => x.id !== s.id);
    safe(() => localStorage.setItem(KEY, JSON.stringify([s, ...all].slice(0, 60))), undefined);
  },
  remove: (id: string) => safe(() => localStorage.setItem(KEY, JSON.stringify(library.list().filter((x) => x.id !== id))), undefined),
  working: (): { circuit: Circuit; name: string; savedId?: string } | null => safe(() => JSON.parse(localStorage.getItem(WORK) || "null"), null),
  keepWorking: (w: { circuit: Circuit; name: string; savedId?: string }) => safe(() => localStorage.setItem(WORK, JSON.stringify(w)), undefined),
};

/** Compact share code for a circuit (URL-safe base64 of the JSON). */
export const encodeCircuit = (c: Circuit) => {
  const json = JSON.stringify({ p: c.parts.map((p) => [p.kind, p.label, p.x, p.y, p.rot, p.flip ? 1 : 0, p.props]), w: c.wires.map((w) => [w.x1, w.y1, w.x2, w.y2]), t: c.title });
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const decodeCircuit = (code: string): Circuit | null =>
  safe(() => {
    const json = decodeURIComponent(escape(atob(code.replace(/-/g, "+").replace(/_/g, "/"))));
    const d = JSON.parse(json);
    return {
      title: d.t,
      parts: d.p.map(([kind, label, x, y, rot, flip, props]: [string, string, number, number, Rot, number, Part["props"]]) => ({ id: newId(), kind, label, x, y, rot, flip: !!flip, props })),
      wires: d.w.map(([x1, y1, x2, y2]: number[]) => ({ id: newId("w"), x1, y1, x2, y2 })),
    };
  }, null);
