import { useEffect, useMemo, useRef, useState } from "react";
import { formatSI } from "@/circuit/units";
import { at } from "@/circuit/results";

export interface Series {
  name: string;
  color: string;
  x: Float64Array;
  y: Float64Array;
  dashed?: boolean;
}

export interface Marker {
  x: number;
  label: string;
  color?: string;
}

interface Props {
  series: Series[];
  xUnit: string;
  yUnit: string;
  xLog?: boolean;
  height?: number;
  markers?: Marker[];
  /** horizontal reference lines (e.g. −3 dB) */
  hLines?: { y: number; label: string }[];
  /** fixed y range; otherwise auto with 8 % padding */
  yRange?: [number, number];
  /** show two click-to-place cursors */
  cursors?: boolean;
  ariaLabel: string;
  /** y values formatted as plain numbers with this unit (e.g. "dB", "°") instead of SI */
  plainY?: boolean;
}

const niceStep = (span: number, target = 6) => {
  const raw = span / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
};

const cssVar = (name: string, fallback: string) => {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `hsl(${v})` : fallback;
};

const Plot = ({ series, xUnit, yUnit, xLog, height = 220, markers = [], hLines = [], yRange, cursors, ariaLabel, plainY }: Props) => {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  const [cur, setCur] = useState<[number | null, number | null]>([null, null]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = { l: 58, r: 14, t: 10, b: 28 };
  const fmtY = (v: number) => (plainY ? `${Number(v.toPrecision(3))} ${yUnit}` : formatSI(v, yUnit));

  const dom = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series) {
      for (let i = 0; i < s.x.length; i++) {
        const x = s.x[i], y = s.y[i];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (xLog && x <= 0) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (!Number.isFinite(x0)) return null;
    if (yRange) [y0, y1] = yRange;
    if (y1 - y0 < 1e-12) {
      const m = Math.abs(y0) || 1;
      y0 -= m * 0.5;
      y1 += m * 0.5;
    }
    const py = (y1 - y0) * 0.08;
    if (!yRange) {
      y0 -= py;
      y1 += py;
    }
    if (x1 === x0) x1 = x0 + 1;
    return { x0, x1, y0, y1 };
  }, [series, xLog, yRange]);

  const sx = (x: number) => {
    if (!dom) return 0;
    const w = width - pad.l - pad.r;
    if (xLog) return pad.l + ((Math.log10(x) - Math.log10(dom.x0)) / (Math.log10(dom.x1) - Math.log10(dom.x0))) * w;
    return pad.l + ((x - dom.x0) / (dom.x1 - dom.x0)) * w;
  };
  const sy = (y: number) => (dom ? pad.t + (1 - (y - dom.y0) / (dom.y1 - dom.y0)) * (height - pad.t - pad.b) : 0);
  const ix = (px: number) => {
    if (!dom) return 0;
    const f = (px - pad.l) / (width - pad.l - pad.r);
    return xLog ? Math.pow(10, Math.log10(dom.x0) + f * (Math.log10(dom.x1) - Math.log10(dom.x0))) : dom.x0 + f * (dom.x1 - dom.x0);
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = width * dpr;
    c.height = height * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    const grid = cssVar("--border", "#ddd");
    const text = cssVar("--muted-foreground", "#666");
    g.font = "11px 'Manrope Variable', system-ui, sans-serif";
    if (!dom) {
      g.fillStyle = text;
      g.fillText("No data yet", width / 2 - 30, height / 2);
      return;
    }
    // grid + ticks
    g.strokeStyle = grid;
    g.lineWidth = 1;
    g.fillStyle = text;
    const yStep = niceStep(dom.y1 - dom.y0, 5);
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (let y = Math.ceil(dom.y0 / yStep) * yStep; y <= dom.y1 + 1e-12; y += yStep) {
      const py = Math.round(sy(y)) + 0.5;
      g.beginPath();
      g.moveTo(pad.l, py);
      g.lineTo(width - pad.r, py);
      g.stroke();
      g.fillText(plainY ? `${Number(y.toPrecision(3))}` : formatSI(Math.abs(y) < yStep / 1e6 ? 0 : y, yUnit, 3), pad.l - 6, py);
    }
    g.textAlign = "center";
    g.textBaseline = "top";
    if (xLog) {
      for (let d = Math.floor(Math.log10(dom.x0)); d <= Math.ceil(Math.log10(dom.x1)); d++) {
        for (let k = 1; k < 10; k++) {
          const x = k * Math.pow(10, d);
          if (x < dom.x0 || x > dom.x1) continue;
          const px = Math.round(sx(x)) + 0.5;
          g.globalAlpha = k === 1 ? 1 : 0.35;
          g.beginPath();
          g.moveTo(px, pad.t);
          g.lineTo(px, height - pad.b);
          g.stroke();
          g.globalAlpha = 1;
          if (k === 1) g.fillText(formatSI(x, xUnit), px, height - pad.b + 6);
        }
      }
    } else {
      const xStep = niceStep(dom.x1 - dom.x0, Math.max(3, Math.floor(width / 110)));
      for (let x = Math.ceil(dom.x0 / xStep) * xStep; x <= dom.x1 + 1e-15; x += xStep) {
        const px = Math.round(sx(x)) + 0.5;
        g.beginPath();
        g.moveTo(px, pad.t);
        g.lineTo(px, height - pad.b);
        g.stroke();
        g.fillText(formatSI(Math.abs(x) < xStep / 1e6 ? 0 : x, xUnit), px, height - pad.b + 6);
      }
    }
    // reference lines
    for (const h of hLines) {
      if (h.y < dom.y0 || h.y > dom.y1) continue;
      g.setLineDash([4, 4]);
      g.strokeStyle = text;
      g.beginPath();
      g.moveTo(pad.l, sy(h.y));
      g.lineTo(width - pad.r, sy(h.y));
      g.stroke();
      g.setLineDash([]);
      g.textAlign = "left";
      g.textBaseline = "bottom";
      g.fillText(h.label, pad.l + 4, sy(h.y) - 2);
    }
    // traces, decimated to min/max per pixel column
    g.save();
    g.beginPath();
    g.rect(pad.l, pad.t, width - pad.l - pad.r, height - pad.t - pad.b);
    g.clip();
    for (const s of series) {
      g.strokeStyle = s.color;
      g.lineWidth = 1.8;
      g.setLineDash(s.dashed ? [5, 4] : []);
      g.beginPath();
      let started = false;
      let col = -1, colMin = 0, colMax = 0, lastY = 0;
      const flush = () => {
        if (col < 0) return;
        g.lineTo(col, sy(colMin));
        g.lineTo(col, sy(colMax));
        g.lineTo(col, sy(lastY));
      };
      for (let i = 0; i < s.x.length; i++) {
        const x = s.x[i], y = s.y[i];
        if (!Number.isFinite(y) || (xLog && x <= 0)) continue;
        const px = Math.round(sx(x));
        if (!started) {
          g.moveTo(px, sy(y));
          started = true;
          col = px;
          colMin = colMax = lastY = y;
          continue;
        }
        if (px !== col) {
          flush();
          col = px;
          colMin = colMax = y;
        } else {
          colMin = Math.min(colMin, y);
          colMax = Math.max(colMax, y);
        }
        lastY = y;
      }
      flush();
      g.stroke();
    }
    g.setLineDash([]);
    g.restore();
    // markers
    for (const m of markers) {
      if (m.x < dom.x0 || m.x > dom.x1) continue;
      const px = sx(m.x);
      g.strokeStyle = m.color ?? text;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.moveTo(px, pad.t);
      g.lineTo(px, height - pad.b);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = m.color ?? text;
      g.textAlign = px > width - 120 ? "right" : "left";
      g.textBaseline = "top";
      g.fillText(m.label, px + (px > width - 120 ? -4 : 4), pad.t + 2);
    }
    // cursors
    const cc = cssVar("--clay", "#9A5B3C");
    cur.forEach((x, i) => {
      if (x === null || x < dom.x0 || x > dom.x1) return;
      const px = sx(x);
      g.strokeStyle = cc;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(px, pad.t);
      g.lineTo(px, height - pad.b);
      g.stroke();
      g.fillStyle = cc;
      g.textAlign = "center";
      g.fillText(i === 0 ? "C1" : "C2", px, height - pad.b - 14);
    });
    // hover
    if (hover !== null) {
      const px = sx(hover);
      g.strokeStyle = text;
      g.globalAlpha = 0.5;
      g.beginPath();
      g.moveTo(px, pad.t);
      g.lineTo(px, height - pad.b);
      g.stroke();
      g.globalAlpha = 1;
      for (const s of series) {
        const y = at(s.x, s.y, hover);
        if (!Number.isFinite(y)) continue;
        g.fillStyle = s.color;
        g.beginPath();
        g.arc(px, sy(y), 3.5, 0, Math.PI * 2);
        g.fill();
      }
    }
  }, [series, dom, width, height, hover, markers, hLines, cur, xLog, xUnit, yUnit, plainY]);

  const onMove = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < pad.l || px > width - pad.r || !dom) return setHover(null);
    setHover(ix(px));
  };
  const onClick = (e: React.MouseEvent) => {
    if (!cursors || hover === null) return;
    setCur(([a, b]) => (e.shiftKey || (a !== null && b === null) ? [a, hover] : [hover, null]));
  };

  const readout = hover !== null && dom ? series.map((s) => ({ s, y: at(s.x, s.y, hover) })) : [];
  const [c1, c2] = cur;

  return (
    <div ref={wrap} className="relative w-full select-none">
      <canvas
        ref={canvas}
        style={{ width, height, cursor: cursors ? "crosshair" : "default" }}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onClick={onClick}
        role="img"
        aria-label={ariaLabel}
      />
      {readout.length > 0 && (
        <div className="pointer-events-none absolute top-2 right-3 rounded-xl bg-card/95 shadow-soft px-3 py-2 text-[11px] leading-5 font-mono">
          <div className="text-muted-foreground">{formatSI(hover!, xUnit)}</div>
          {readout.map(({ s, y }) => (
            <div key={s.name} style={{ color: s.color }}>
              {s.name}: {Number.isFinite(y) ? fmtY(y) : "—"}
            </div>
          ))}
        </div>
      )}
      {cursors && c1 !== null && (
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-muted-foreground">
          <span>C1 {formatSI(c1, xUnit)}</span>
          {c2 !== null && (
            <>
              <span>C2 {formatSI(c2, xUnit)}</span>
              <span className="text-foreground">Δ {formatSI(Math.abs(c2 - c1), xUnit)}</span>
              {xUnit === "s" && Math.abs(c2 - c1) > 0 && <span className="text-foreground">1/Δ {formatSI(1 / Math.abs(c2 - c1), "Hz")}</span>}
              {series.map((s) => (
                <span key={s.name} style={{ color: s.color }}>
                  Δ{s.name} {fmtY(at(s.x, s.y, c2) - at(s.x, s.y, c1))}
                </span>
              ))}
            </>
          )}
          <button className="underline" onClick={() => setCur([null, null])}>clear</button>
        </div>
      )}
    </div>
  );
};

export default Plot;
