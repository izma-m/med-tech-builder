import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Circuit, Part, Wire } from "@/circuit/types";
import { GRID } from "@/circuit/types";
import { PART } from "@/circuit/parts-b";
import { CHANNEL_COLOURS } from "@/circuit/parts-b";
import { LED_COLOURS } from "@/circuit/models";
import type { Connectivity, Edge } from "@/circuit/netlist";
import { connect, partPins, toWorld } from "@/circuit/netlist";
import { circuitBounds, cleanWires, makePart, moveSelection, newId, partBox, route, snap, type Editor } from "@/circuit/editor";
import { formatSI } from "@/circuit/units";
import { cn } from "@/lib/utils";

export interface LiveFrame {
  conn: Connectivity;
  /** voltage per net index */
  netV: number[];
  /** current INTO each part pin */
  pinI: Map<string, number>;
  /** current along each wire edge, a → b */
  edgeI: Map<Edge, number>;
  vMax: number;
}

export interface View {
  x: number;
  y: number;
  z: number;
}

export interface CanvasHandle {
  fit: () => void;
  zoom: (factor: number) => void;
  center: () => { x: number; y: number };
}

interface Props {
  editor: Editor;
  selection: Set<string>;
  setSelection: (s: Set<string>) => void;
  tool: "select" | "wire";
  placing: string | null;
  setPlacing: (k: string | null) => void;
  live: LiveFrame | null;
  running: boolean;
  showVoltages: boolean;
  showCurrent: boolean;
  issueParts: Map<string, "error" | "warning">;
  onInteract: (partId: string, action: "toggle" | "press" | "release") => void;
}

/* ---------------------------------------------------------------- colour helpers */

const voltageColour = (v: number, vMax: number) => {
  const k = Math.max(-1, Math.min(1, v / Math.max(vMax, 1e-9)));
  if (Math.abs(k) < 0.02) return "hsl(80 6% 55%)";
  if (k > 0) return `hsl(146 ${30 + 25 * k}% ${48 - 16 * k}%)`;
  return `hsl(18 ${35 + 30 * -k}% ${52 - 12 * -k}%)`;
};

/** Dot speed in px/s for a current: slow for µA, brisk for A. */
const speedFor = (i: number) => {
  const a = Math.abs(i);
  if (a < 1e-9) return 0;
  return Math.min(140, Math.max(10, 28 + 22 * Math.log10(a / 1e-6)));
};

const onWire = (w: Wire, x: number, y: number) => {
  const minX = Math.min(w.x1, w.x2), maxX = Math.max(w.x1, w.x2);
  const minY = Math.min(w.y1, w.y2), maxY = Math.max(w.y1, w.y2);
  if (x < minX || x > maxX || y < minY || y > maxY) return false;
  return (w.x2 - w.x1) * (y - w.y1) - (w.y2 - w.y1) * (x - w.x1) === 0;
};

/* ---------------------------------------------------------------- part drawing */

const PartGlyph = ({ part, colour, live, running }: { part: Part; colour: string; live: LiveFrame | null; running: boolean }) => {
  const def = PART[part.kind];
  if (!def) return null;
  const t = `translate(${part.x} ${part.y}) rotate(${part.rot * 90}) scale(${part.flip ? -1 : 1} 1)`;

  // LED / lamp glow from the live current or power
  let glow: { r: number; colour: string; opacity: number } | null = null;
  if (live && running) {
    if (part.kind === "led") {
      const i = live.pinI.get(`${part.id}.a`) ?? 0;
      const k = Math.max(0, Math.min(1, i / 0.02));
      if (k > 0.02) glow = { r: 13 + 9 * k, colour: LED_COLOURS[String(part.props.colour)]?.hex ?? "#e04a3a", opacity: 0.18 + 0.4 * k };
    }
    if (part.kind === "lamp") {
      const i = Math.abs(live.pinI.get(`${part.id}.a`) ?? 0);
      const vr = Number(part.props.vr) || 12, pr = Number(part.props.pr) || 2;
      const k = Math.max(0, Math.min(1, (i * i * ((vr * vr) / pr)) / pr));
      if (k > 0.02) glow = { r: 16 + 12 * k, colour: "#f2c14e", opacity: 0.3 + 0.6 * k };
    }
  }
  return (
    <g transform={t} style={{ color: colour }}>
      {glow && <circle cx={0} cy={0} r={glow.r} fill={glow.colour} opacity={glow.opacity} stroke="none" />}
      <g fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {def.symbol(part)}
      </g>
    </g>
  );
};

const PartText = ({ part, reading }: { part: Part; reading?: string }) => {
  const def = PART[part.kind];
  if (!def || part.kind === "ground") return null;
  if (part.kind === "netlabel") {
    const mid = toWorld(part, 36, 0);
    return (
      <text x={mid.x} y={mid.y + 4} textAnchor="middle" className="fill-[hsl(var(--rich))]" fontSize={11} fontWeight={700} style={{ pointerEvents: "none" }}>
        {String(part.props.name)}
      </text>
    );
  }
  if (part.kind === "probe") {
    if (!reading) return null;
    const p = toWorld(part, 38, -21);
    return (
      <text x={p.x + 2} y={p.y + 4} fontSize={11} fontWeight={700} fill={CHANNEL_COLOURS[String(part.props.ch)] ?? "#3B5142"} style={{ pointerEvents: "none" }}>
        {reading}
      </text>
    );
  }
  // op-amps and INAs: label inside the triangle, always upright
  if (part.kind === "opamp" || part.kind === "ina") {
    const c = toWorld(part, part.kind === "ina" ? -4 : -10, 0);
    return (
      <text x={c.x} y={c.y - 3} textAnchor="middle" fontSize={10} style={{ pointerEvents: "none" }}>
        <tspan className="fill-[hsl(var(--rich))]" fontWeight={700}>{part.label}</tspan>
        <tspan x={c.x} dy={12} className="fill-muted-foreground">{def.summary?.(part)}</tspan>
        {reading && <tspan x={c.x} dy={12} className="fill-[hsl(var(--clay))]" fontWeight={700}>{reading}</tspan>}
      </text>
    );
  }
  // transistors: label to the side of the body
  if (["npn", "pnp", "nmos", "pmos", "njfet"].includes(part.kind)) {
    const b = partBox(part);
    const right = part.rot === 0 || part.rot === 1 ? !part.flip : !!part.flip;
    const x = right ? b.x + b.w + 6 : b.x - 6;
    return (
      <text x={x} y={part.y - 2} textAnchor={right ? "start" : "end"} fontSize={11} style={{ pointerEvents: "none" }}>
        <tspan className="fill-[hsl(var(--rich))]" fontWeight={700}>{part.label}</tspan>
        <tspan x={x} dy={13} className="fill-muted-foreground">{def.summary?.(part)}</tspan>
      </text>
    );
  }
  const vertical = part.rot % 2 === 1;
  const summary = def.summary?.(part) ?? "";
  if (vertical) {
    const b = partBox(part);
    return (
      <text x={b.x + b.w + 6} y={part.y - 2} fontSize={11} style={{ pointerEvents: "none" }}>
        <tspan className="fill-[hsl(var(--rich))]" fontWeight={700}>{part.label}</tspan>
        <tspan x={b.x + b.w + 6} dy={13} className="fill-muted-foreground">{summary}</tspan>
        {reading && <tspan x={b.x + b.w + 6} dy={13} className="fill-[hsl(var(--clay))]" fontWeight={700}>{reading}</tspan>}
      </text>
    );
  }
  const p = toWorld(part, def.textAt[0], def.textAt[1]);
  const above = def.textAt[1] < 0 !== (part.rot === 2);
  return (
    <text x={p.x} y={p.y + (above ? -4 : 8)} textAnchor="middle" fontSize={11} style={{ pointerEvents: "none" }}>
      <tspan className="fill-[hsl(var(--rich))]" fontWeight={700}>{part.label}</tspan>
      {summary && <tspan className="fill-muted-foreground"> {summary}</tspan>}
      {reading && <tspan x={p.x} dy={13} className="fill-[hsl(var(--clay))]" fontWeight={700}>{reading}</tspan>}
    </text>
  );
};

/* ---------------------------------------------------------------- canvas */

type Drag =
  | { mode: "pan"; sx: number; sy: number; vx: number; vy: number }
  | { mode: "move"; sx: number; sy: number; base: Circuit; ids: Set<string>; moved: boolean; part?: string }
  | { mode: "marquee"; x0: number; y0: number; x1: number; y1: number; add: boolean }
  | null;

const Canvas = forwardRef<CanvasHandle, Props>(function Canvas(
  { editor, selection, setSelection, tool, placing, setPlacing, live, running, showVoltages, showCurrent, issueParts, onInteract },
  ref,
) {
  const { circuit } = editor;
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, z: 1 });
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [hoverPart, setHoverPart] = useState<string | null>(null);
  const [wireStart, setWireStart] = useState<{ x: number; y: number; hFirst: boolean | null } | null>(null);
  const drag = useRef<Drag>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const spaceDown = useRef(false);
  const pressed = useRef<string | null>(null);

  const conn = useMemo(() => connect(circuit), [circuit]);

  useEffect(() => {
    const el = svg.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const b = circuitBounds(circuit);
    const z = Math.min(1.35, Math.max(0.35, Math.min((size.w - 80) / Math.max(b.w, 200), (size.h - 80) / Math.max(b.h, 160))));
    setView({ z, x: size.w / 2 - (b.x + b.w / 2) * z, y: size.h / 2 - (b.y + b.h / 2) * z });
  }, [circuit, size]);

  useImperativeHandle(ref, () => ({
    fit,
    zoom: (f: number) => setView((v) => {
      const z = Math.min(3, Math.max(0.25, v.z * f));
      const cx = size.w / 2, cy = size.h / 2;
      return { z, x: cx - ((cx - v.x) / v.z) * z, y: cy - ((cy - v.y) / v.z) * z };
    }),
    center: () => ({ x: snap((size.w / 2 - view.x) / view.z), y: snap((size.h / 2 - view.y) / view.z) }),
  }), [fit, size, view]);

  // first fit once the container has a size
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && size.w > 100) {
      fitted.current = true;
      fit();
    }
  }, [size, fit]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) spaceDown.current = true;
      if (e.key === "Escape") {
        setWireStart(null);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    if (tool !== "wire") setWireStart(null);
  }, [tool]);

  const toSheet = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z };
  };

  /** Is there a pin, wire or wire end at this snapped point? */
  const isConnectionPoint = (x: number, y: number) =>
    conn.pins.some((p) => p.x === x && p.y === y) || circuit.wires.some((w) => onWire(w, x, y));

  const addWire = (from: { x: number; y: number }, to: { x: number; y: number }, hFirst: boolean) => {
    if (from.x === to.x && from.y === to.y) return;
    editor.change((c) => ({ ...c, wires: cleanWires([...c.wires, ...route(from.x, from.y, to.x, to.y, hFirst)]) }));
  };

  /* ------------------------------------------------ pointer handlers */

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const pt = toSheet(e);
    const sp = { x: snap(pt.x), y: snap(pt.y) };
    const target = e.target as Element;
    const partId = target.closest("[data-part]")?.getAttribute("data-part") ?? null;
    const wireId = target.closest("[data-wire]")?.getAttribute("data-wire") ?? null;
    const pinHit = target.closest("[data-pin]")?.getAttribute("data-pin");

    if (e.button === 1 || spaceDown.current) {
      drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
      return;
    }
    if (placing) {
      const p = makePart(circuit.parts, placing, sp.x, sp.y);
      editor.change((c) => ({ ...c, parts: [...c.parts, p] }));
      setSelection(new Set([p.id]));
      if (!e.shiftKey) setPlacing(null);
      return;
    }
    // Start or continue a wire: wire tool anywhere, or any tool from a pin.
    if (wireStart) {
      const hFirst = wireStart.hFirst ?? Math.abs(sp.x - wireStart.x) >= Math.abs(sp.y - wireStart.y);
      addWire(wireStart, sp, hFirst);
      if (isConnectionPoint(sp.x, sp.y) || e.detail >= 2) setWireStart(null);
      else setWireStart({ ...sp, hFirst: null });
      return;
    }
    if (pinHit || tool === "wire") {
      const [x, y] = pinHit ? pinHit.split(",").map(Number) : [sp.x, sp.y];
      setWireStart({ x, y, hFirst: null });
      return;
    }
    if (partId) {
      const part = circuit.parts.find((p) => p.id === partId)!;
      const def = PART[part.kind];
      if (running && def?.interactive && !e.shiftKey) {
        if (def.interactive === "momentary") {
          pressed.current = partId;
          onInteract(partId, "press");
        } else {
          drag.current = { mode: "move", sx: e.clientX, sy: e.clientY, base: circuit, ids: new Set([partId]), moved: false, part: partId };
          setSelection(new Set([partId]));
        }
        return;
      }
      const ids = e.shiftKey ? new Set([...selection, partId]) : selection.has(partId) ? selection : new Set([partId]);
      setSelection(ids);
      drag.current = { mode: "move", sx: e.clientX, sy: e.clientY, base: circuit, ids, moved: false };
      return;
    }
    if (wireId) {
      const ids = e.shiftKey ? new Set([...selection, wireId]) : selection.has(wireId) ? selection : new Set([wireId]);
      setSelection(ids);
      drag.current = { mode: "move", sx: e.clientX, sy: e.clientY, base: circuit, ids, moved: false };
      return;
    }
    drag.current = { mode: "marquee", x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, add: e.shiftKey };
    if (!e.shiftKey) setSelection(new Set());
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pt = toSheet(e);
    setCursor({ x: snap(pt.x), y: snap(pt.y) });
    const d = drag.current;
    if (!d) return;
    if (d.mode === "pan") {
      setView((v) => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }));
    } else if (d.mode === "move") {
      const dx = snap((e.clientX - d.sx) / view.z);
      const dy = snap((e.clientY - d.sy) / view.z);
      if (!d.moved && (dx || dy)) {
        d.moved = true;
        editor.checkpoint();
      }
      if (d.moved) editor.change(() => moveSelection(d.base, d.ids, dx, dy), false);
    } else if (d.mode === "marquee") {
      d.x1 = pt.x;
      d.y1 = pt.y;
      setMarquee({ x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1 });
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (pressed.current) {
      onInteract(pressed.current, "release");
      pressed.current = null;
    }
    if (!d) return;
    if (d.mode === "move" && !d.moved && d.part) onInteract(d.part, "toggle");
    if (d.mode === "marquee") {
      setMarquee(null);
      const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
      if (x1 - x0 < 4 && y1 - y0 < 4) return;
      const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
      const ids = new Set<string>(d.add ? selection : []);
      circuit.parts.forEach((p) => {
        const b = partBox(p);
        if (inside(b.x, b.y) && inside(b.x + b.w, b.y + b.h)) ids.add(p.id);
      });
      circuit.wires.forEach((w) => inside(w.x1, w.y1) && inside(w.x2, w.y2) && ids.add(w.id));
      setSelection(ids);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    setView((v) => {
      const z = Math.min(3, Math.max(0.25, v.z * f));
      return { z, x: mx - ((mx - v.x) / v.z) * z, y: my - ((my - v.y) / v.z) * z };
    });
  };

  const onDrop = (e: React.DragEvent) => {
    const kind = e.dataTransfer.getData("application/x-simie-part");
    if (!kind || !PART[kind]) return;
    e.preventDefault();
    const pt = toSheet(e);
    const p = makePart(circuit.parts, kind, pt.x, pt.y);
    editor.change((c) => ({ ...c, parts: [...c.parts, p] }));
    setSelection(new Set([p.id]));
  };

  /* ------------------------------------------------ live values */

  const netOfPoint = (x: number, y: number) => conn.pointNet.get(`${x},${y}`);
  const liveNetV = (idx?: number) => (live && idx !== undefined && live.netV[idx] !== undefined ? live.netV[idx] : undefined);
  const edgeKey = (e: { ax: number; ay: number; bx: number; by: number }) => `${e.ax},${e.ay},${e.bx},${e.by}`;
  const liveEdges = useMemo(() => {
    const m = new Map<string, { i: number; net: number }>();
    if (live) for (const [e, i] of live.edgeI) m.set(edgeKey(e), { i, net: e.net });
    return m;
  }, [live]);

  // one voltage tag per net, at the middle of its longest wire (or its first pin)
  const tags = useMemo(() => {
    if (!live || !showVoltages) return [];
    const best = new Map<number, { x: number; y: number; len: number }>();
    for (const e of conn.edges) {
      const len = Math.hypot(e.bx - e.ax, e.by - e.ay);
      const cur = best.get(e.net);
      if (e.net >= 0 && (!cur || len > cur.len)) best.set(e.net, { x: (e.ax + e.bx) / 2, y: (e.ay + e.by) / 2, len });
    }
    return [...best.entries()]
      .filter(([idx]) => !conn.nets[idx]?.isGround)
      .map(([idx, p]) => ({ idx, ...p, v: liveNetV(idx) }))
      .filter((t) => t.v !== undefined);
  }, [live, showVoltages, conn]);

  const readingFor = (p: Part): string | undefined => {
    if (!live || !running) return undefined;
    const vAt = (pin: string) => liveNetV(conn.pinNet.get(`${p.id}.${pin}`));
    if (p.kind === "probe") {
      const v = vAt("x");
      return v === undefined ? undefined : formatSI(v, "V");
    }
    if (p.kind === "voltmeter") {
      const a = vAt("p"), b = vAt("n");
      return a === undefined || b === undefined ? undefined : formatSI(a - b, "V");
    }
    if (p.kind === "ammeter") {
      const i = live.pinI.get(`${p.id}.a`);
      return i === undefined ? undefined : formatSI(i, "A");
    }
    return undefined;
  };

  /* ------------------------------------------------ render */

  const wirePreview = wireStart && cursor ? route(wireStart.x, wireStart.y, cursor.x, cursor.y, wireStart.hFirst ?? Math.abs(cursor.x - wireStart.x) >= Math.abs(cursor.y - wireStart.y)) : [];
  const deep = "hsl(var(--deep))";

  return (
    <svg
      ref={svg}
      className={cn("absolute inset-0 h-full w-full touch-none", placing || tool === "wire" || wireStart ? "cursor-crosshair" : "cursor-default")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setCursor(null)}
      onWheel={onWheel}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      onDoubleClick={() => setWireStart(null)}
      role="application"
      aria-label="Schematic editor"
    >
      <defs>
        <pattern id="minor" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
          <path d={`M ${GRID} 0 L 0 0 0 ${GRID}`} fill="none" stroke="hsl(var(--graph-minor))" strokeWidth={1 / view.z} />
        </pattern>
        <pattern id="major" width={GRID * 5} height={GRID * 5} patternUnits="userSpaceOnUse">
          <rect width={GRID * 5} height={GRID * 5} fill="url(#minor)" />
          <path d={`M ${GRID * 5} 0 L 0 0 0 ${GRID * 5}`} fill="none" stroke="hsl(var(--graph-major))" strokeWidth={1 / view.z} />
        </pattern>
      </defs>
      <g transform={`translate(${view.x} ${view.y}) scale(${view.z})`}>
        <rect x={-view.x / view.z - 40} y={-view.y / view.z - 40} width={size.w / view.z + 80} height={size.h / view.z + 80} fill="url(#major)" />

        {/* wires */}
        {circuit.wires.map((w) => {
          const sel = selection.has(w.id);
          const net = netOfPoint(w.x1, w.y1);
          const v = liveNetV(net);
          const colour = running && live && v !== undefined ? voltageColour(v, live.vMax) : "hsl(var(--sage))";
          return (
            <g key={w.id} data-wire={w.id}>
              <line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="transparent" strokeWidth={10} />
              <line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={sel ? "hsl(var(--clay))" : colour} strokeWidth={sel ? 3 : 2.2} strokeLinecap="round" />
            </g>
          );
        })}

        {/* current flow: dots along every edge, speed by current, direction by sign */}
        {running && live && showCurrent &&
          conn.edges.map((e, k) => {
            const le = liveEdges.get(edgeKey(e));
            if (!le) return null;
            const sp = speedFor(le.i);
            if (!sp) return null;
            return (
              <line
                key={k}
                x1={e.ax} y1={e.ay} x2={e.bx} y2={e.by}
                stroke="hsl(var(--clay))"
                strokeWidth={3.2}
                strokeLinecap="round"
                strokeDasharray="0.1 15.9"
                style={{ animation: `simie-flow ${16 / sp}s linear infinite`, animationDirection: le.i >= 0 ? "normal" : "reverse", pointerEvents: "none" }}
              />
            );
          })}

        {/* junction dots */}
        {conn.junctions.map((j) => (
          <circle key={`${j.x},${j.y}`} cx={j.x} cy={j.y} r={3.6} fill="hsl(var(--sage))" style={{ pointerEvents: "none" }} />
        ))}

        {/* parts */}
        {circuit.parts.map((p) => {
          const sel = selection.has(p.id);
          const issue = issueParts.get(p.id);
          const b = partBox(p);
          const colour = issue === "error" ? "hsl(var(--clay))" : deep;
          return (
            <g key={p.id} data-part={p.id} onPointerEnter={() => setHoverPart(p.id)} onPointerLeave={() => setHoverPart((h) => (h === p.id ? null : h))} style={{ cursor: running && PART[p.kind]?.interactive ? "pointer" : "move" }}>
              <rect x={b.x - 4} y={b.y - 4} width={b.w + 8} height={b.h + 8} rx={8} fill={sel ? "hsl(var(--clay) / 0.08)" : "transparent"} stroke={sel ? "hsl(var(--clay))" : issue ? `hsl(var(--clay) / ${issue === "error" ? 0.9 : 0.5})` : "none"} strokeDasharray={sel ? "none" : "4 3"} strokeWidth={1.2} />
              <PartGlyph part={p} colour={colour} live={live} running={running} />
            </g>
          );
        })}
        {circuit.parts.map((p) => (
          <PartText key={`t${p.id}`} part={p} reading={readingFor(p)} />
        ))}

        {/* pins: visible on hover, while wiring, or when left unconnected */}
        {conn.pins.map((pin) => {
          const netIdx = conn.pinNet.get(pin.key);
          const lonely = netIdx === undefined || conn.nets[netIdx].pins.length < 2;
          const special = pin.part.kind === "ground" || pin.part.kind === "netlabel" || pin.part.kind === "probe";
          const show = tool === "wire" || !!wireStart || hoverPart === pin.part.id || (lonely && !special);
          return (
            <g key={pin.key} data-pin={`${pin.x},${pin.y}`} style={{ cursor: "crosshair" }}>
              <circle cx={pin.x} cy={pin.y} r={7} fill="transparent" />
              {show && <circle cx={pin.x} cy={pin.y} r={3.2} fill="hsl(var(--card))" stroke={lonely && !special ? "hsl(var(--clay))" : deep} strokeWidth={1.4} />}
            </g>
          );
        })}

        {/* voltage tags */}
        {tags.map((t) => (
          <g key={t.idx} transform={`translate(${t.x} ${t.y - 12})`} style={{ pointerEvents: "none" }}>
            <rect x={-26} y={-9} width={52} height={16} rx={8} fill="hsl(var(--card))" stroke={voltageColour(t.v!, live!.vMax)} strokeWidth={1.2} />
            <text textAnchor="middle" y={3} fontSize={10} fontWeight={700} fill="hsl(var(--rich))">{formatSI(t.v!, "V", 3)}</text>
          </g>
        ))}

        {/* wire being drawn */}
        {wirePreview.map((w) => (
          <line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="hsl(var(--clay))" strokeWidth={2} strokeDasharray="5 4" style={{ pointerEvents: "none" }} />
        ))}

        {/* ghost of the part being placed */}
        {placing && cursor && (
          <g opacity={0.55} style={{ pointerEvents: "none" }}>
            <PartGlyph part={{ id: "ghost", kind: placing, label: "", x: cursor.x, y: cursor.y, rot: 0, props: PART[placing].defaults }} colour={deep} live={null} running={false} />
          </g>
        )}

        {marquee && (
          <rect
            x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)}
            width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)}
            fill="hsl(var(--sage) / 0.08)" stroke="hsl(var(--sage))" strokeDasharray="4 3"
          />
        )}
      </g>
    </svg>
  );
});

export default Canvas;

/** Keyframes for the current dots (injected once). */
export const FLOW_CSS = `@keyframes simie-flow { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -16; } }
@media (prefers-reduced-motion: reduce) { [style*="simie-flow"] { animation: none !important; } }`;

export { newId };
