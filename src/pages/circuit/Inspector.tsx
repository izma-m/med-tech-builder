import { useEffect, useState } from "react";
import { RotateCw, FlipHorizontal2, Trash2, Copy } from "lucide-react";
import type { Part } from "@/circuit/types";
import { PART } from "@/circuit/parts-b";
import type { PropDef } from "@/circuit/parts";
import { OPAMPS, BJTS, MOSFETS } from "@/circuit/models";
import { formatSI, parseSI } from "@/circuit/units";
import type { LiveFrame } from "./Canvas";
import { Thumb } from "./Palette";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const BATTERIES: Record<string, { v: string; rint: string }> = {
  aa: { v: "1.5", rint: "0.15" },
  "9v": { v: "9", rint: "1.5" },
  cr2032: { v: "3", rint: "15" },
  liion: { v: "3.7", rint: "0.1" },
};

/* ---------------------------------------------------------------- value editors */

const SIField = ({ def, value, onChange, onScrub, onScrubStart }: {
  def: PropDef; value: string; onChange: (v: string) => void; onScrub: (v: string) => void; onScrubStart: () => void;
}) => {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const parsed = parseSI(text);
  const bad = text.trim() !== "" && !Number.isFinite(parsed);
  const n = parseSI(value);
  const hasSlider = def.min !== undefined && def.max !== undefined;
  const toSlider = (v: number) => (def.log ? Math.log10(Math.max(v, def.min!)) : v);
  const fromSlider = (s: number) => (def.log ? Math.pow(10, s) : s);
  const lo = hasSlider ? toSlider(def.min!) : 0, hi = hasSlider ? toSlider(def.max!) : 1;

  const commit = () => {
    if (!bad && text !== value) onChange(text.trim());
  };
  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          aria-invalid={bad}
          aria-label={def.label}
          className={cn(
            "h-8 w-full rounded-lg border bg-card px-2.5 font-mono text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            bad ? "border-destructive" : "border-border",
          )}
        />
        {def.unit && <span className="w-6 shrink-0 text-xs text-muted-foreground">{def.unit}</span>}
      </div>
      {bad && <p className="mt-1 text-[11px] text-destructive">Type a number with an optional prefix, like 4.7k, 100n or 2.2u.</p>}
      {hasSlider && Number.isFinite(n) && (
        <input
          type="range"
          min={lo}
          max={hi}
          step={(hi - lo) / 400}
          value={Math.min(hi, Math.max(lo, toSlider(n)))}
          onPointerDown={onScrubStart}
          onChange={(e) => {
            const v = fromSlider(Number(e.target.value));
            onScrub(Number(v.toPrecision(3)).toString());
          }}
          aria-label={`${def.label} slider`}
          className="mt-1.5 w-full accent-[hsl(var(--deep))]"
        />
      )}
    </div>
  );
};

/* ---------------------------------------------------------------- readings */

const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <div className="flex items-baseline justify-between gap-3 py-0.5">
    <span className="text-xs text-muted-foreground">{k}</span>
    <span className={cn("font-mono text-sm", strong ? "text-[hsl(var(--rich))] font-semibold" : "text-foreground")}>{v}</span>
  </div>
);

const Readings = ({ part, live }: { part: Part; live: LiveFrame }) => {
  const def = PART[part.kind];
  const v = (pin: string) => {
    const idx = live.conn.pinNet.get(`${part.id}.${pin}`);
    return idx === undefined ? NaN : live.netV[idx];
  };
  const i = (pin: string) => live.pinI.get(`${part.id}.${pin}`) ?? NaN;
  const rows: [string, string, boolean?][] = [];
  const power = def.pins.reduce((s, p) => s + (Number.isFinite(v(p.id) * i(p.id)) ? v(p.id) * i(p.id) : 0), 0);

  switch (part.kind) {
    case "npn":
    case "pnp": {
      const sgn = part.kind === "npn" ? 1 : -1;
      const vbe = v("b") - v("e"), vce = v("c") - v("e");
      const ic = i("c"), ib = i("b");
      const region = sgn * vbe < 0.5 ? "cut-off (off)" : sgn * vce < 0.25 ? "saturation (switch on)" : "active (amplifying)";
      rows.push(["Region", region, true], ["Vbe", formatSI(vbe, "V")], ["Vce", formatSI(vce, "V")], ["Ic", formatSI(ic, "A"), true], ["Ib", formatSI(ib, "A")]);
      if (Math.abs(ib) > 1e-12 && sgn * vce >= 0.25) rows.push(["β = Ic / Ib", (ic / ib).toFixed(0)]);
      rows.push(["Power", formatSI(power, "W")]);
      break;
    }
    case "nmos":
    case "pmos":
    case "njfet": {
      const vgs = v("g") - v("s"), vds = v("d") - v("s");
      rows.push(["Vgs", formatSI(vgs, "V")], ["Vds", formatSI(vds, "V")], ["Id", formatSI(i("d"), "A"), true], ["Power", formatSI(power, "W")]);
      break;
    }
    case "opamp":
    case "ina": {
      rows.push(["+in", formatSI(v("inp"), "V")], ["−in", formatSI(v("inn"), "V")], ["Difference", formatSI(v("inp") - v("inn"), "V")], ["Output", formatSI(v("out"), "V"), true], ["Output current", formatSI(-i("out"), "A")], ["Supply current", formatSI(i("vcc"), "A")]);
      break;
    }
    case "body": {
      for (const pin of ["ra", "la", "rl"]) rows.push([`${pin.toUpperCase()} electrode`, `${formatSI(v(pin), "V")} · ${formatSI(i(pin), "A")}`]);
      rows.push(["Leakage limit", "10 µA CF · 100 µA BF"]);
      break;
    }
    case "potentiometer":
      rows.push(["Wiper", formatSI(v("w"), "V"), true], ["Power", formatSI(power, "W")]);
      break;
    case "transformer":
      rows.push(["Primary", formatSI(v("p1") - v("p2"), "V")], ["Secondary", formatSI(v("s1") - v("s2"), "V"), true], ["Primary current", formatSI(i("p1"), "A")]);
      break;
    case "probe":
      rows.push(["Voltage", formatSI(v("x"), "V"), true]);
      break;
    case "ground":
    case "netlabel":
      break;
    default: {
      if (def.pins.length === 2) {
        const [a, b] = def.pins;
        rows.push(["Voltage", formatSI(v(a.id) - v(b.id), "V"), true], ["Current", formatSI(i(a.id), "A"), true], [power < 0 ? "Delivers" : "Power", formatSI(Math.abs(power), "W")]);
        if (part.kind === "led") rows.push(["Brightness", `${Math.round(Math.max(0, Math.min(1, i("a") / 0.02)) * 100)} % of 20 mA`]);
        if (part.kind === "voltmeter") rows.push(["Meter reads", formatSI(v("p") - v("n"), "V"), true]);
      }
    }
  }
  if (!rows.length) return null;
  return (
    <section className="rounded-2xl bg-secondary/70 px-3 py-2" aria-label="Live readings">
      <p className="mb-1 text-[11px] font-bold text-[hsl(var(--olive))]">Live readings</p>
      {rows.map(([k, val, s]) => (
        <Row key={k} k={k} v={val} strong={s} />
      ))}
    </section>
  );
};

/* ---------------------------------------------------------------- inspector */

interface Props {
  part: Part | null;
  count: number;
  live: LiveFrame | null;
  running: boolean;
  onProp: (key: string, value: string | number | boolean, record: boolean) => void;
  onScrubStart: () => void;
  onLabel: (label: string) => void;
  onRotate: () => void;
  onFlip: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  netNames: string[];
}

const Inspector = ({ part, count, live, running, onProp, onScrubStart, onLabel, onRotate, onFlip, onDelete, onDuplicate }: Props) => {
  if (!part) {
    return (
      <div className="space-y-4 p-4 text-sm">
        {count > 1 ? (
          <>
            <p className="font-accent text-lg text-[hsl(var(--rich))]">{count} items selected</p>
            <div className="flex gap-2">
              <button onClick={onDuplicate} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-card"><Copy className="h-3.5 w-3.5" /> Duplicate</button>
              <button onClick={onDelete} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-card hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
            </div>
          </>
        ) : (
          <>
            <p className="font-accent text-lg text-[hsl(var(--rich))]">Nothing selected</p>
            <p className="text-muted-foreground">Click a part to change its values and see what it's doing.</p>
          </>
        )}
        <div className="rounded-2xl bg-secondary/70 p-3 text-xs leading-6 text-muted-foreground">
          <p className="mb-1 font-bold text-[hsl(var(--olive))]">Shortcuts</p>
          <p><kbd className="font-mono">R</kbd> rotate · <kbd className="font-mono">F</kbd> flip · <kbd className="font-mono">Del</kbd> delete</p>
          <p><kbd className="font-mono">W</kbd> wire · <kbd className="font-mono">Esc</kbd> stop wiring</p>
          <p><kbd className="font-mono">Ctrl Z</kbd> undo · <kbd className="font-mono">Ctrl D</kbd> duplicate</p>
          <p>Space + drag or middle button to pan; wheel to zoom</p>
          <p>Letters place parts: R C L D E Q M O V A G X…</p>
        </div>
      </div>
    );
  }
  const def = PART[part.kind];
  const opamp = part.kind === "opamp" ? OPAMPS[String(part.props.model)] : undefined;
  const modelNote = BJTS[String(part.props.model)]?.label ?? MOSFETS[String(part.props.model)]?.label;

  return (
    <div className="space-y-4 p-4">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-card p-1 shadow-soft"><Thumb def={def} size={48} /></div>
        <div className="min-w-0 flex-1">
          {["ground", "netlabel", "probe"].includes(part.kind) ? (
            <p className="font-accent text-lg leading-tight text-[hsl(var(--rich))]">{def.name}</p>
          ) : (
            <input
              value={part.label}
              onChange={(e) => onLabel(e.target.value.slice(0, 8))}
              aria-label="Reference designator"
              className="w-full bg-transparent font-accent text-lg leading-tight text-[hsl(var(--rich))] focus:outline-none"
            />
          )}
          <p className="text-xs text-muted-foreground">{def.name} · {def.blurb}</p>
        </div>
      </header>

      <div className="flex gap-1.5">
        <button onClick={onRotate} title="Rotate (R)" className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold hover:bg-card"><RotateCw className="h-3.5 w-3.5" /> Rotate</button>
        <button onClick={onFlip} title="Flip (F)" className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold hover:bg-card"><FlipHorizontal2 className="h-3.5 w-3.5" /> Flip</button>
        <button onClick={onDelete} title="Delete (Del)" className="ml-auto inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-semibold hover:bg-card hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>

      {def.props.length > 0 && (
        <section className="space-y-3" aria-label="Properties">
          {def.props.map((pd) => {
            const val = part.props[pd.key];
            return (
              <div key={pd.key}>
                <label className="mb-1 block text-xs font-semibold text-[hsl(var(--deep))]">{pd.label}</label>
                {pd.type === "si" && (
                  <SIField
                    def={pd}
                    value={String(val ?? "")}
                    onChange={(v) => onProp(pd.key, v, true)}
                    onScrub={(v) => onProp(pd.key, v, false)}
                    onScrubStart={onScrubStart}
                  />
                )}
                {pd.type === "number" && (
                  <div className="flex items-center gap-2">
                    <input
                      type={pd.min !== undefined && pd.max !== undefined ? "range" : "number"}
                      min={pd.min}
                      max={pd.max}
                      step={pd.max !== undefined && pd.max <= 1 ? 0.01 : 1}
                      value={Number(val ?? 0)}
                      onPointerDown={onScrubStart}
                      onChange={(e) => onProp(pd.key, Number(e.target.value), false)}
                      aria-label={pd.label}
                      className={cn("flex-1", pd.min !== undefined ? "accent-[hsl(var(--deep))]" : "h-8 rounded-lg border border-border bg-card px-2.5 font-mono text-sm")}
                    />
                    <span className="w-14 text-right font-mono text-xs">{pd.max !== undefined && pd.max <= 1 ? `${Math.round(Number(val) * 100)}%` : `${val}${pd.unit ? ` ${pd.unit}` : ""}`}</span>
                  </div>
                )}
                {pd.type === "select" && (
                  <select
                    value={String(val ?? "")}
                    onChange={(e) => {
                      onProp(pd.key, e.target.value, true);
                      if (part.kind === "battery" && BATTERIES[e.target.value]) {
                        onProp("v", BATTERIES[e.target.value].v, false);
                        onProp("rint", BATTERIES[e.target.value].rint, false);
                      }
                    }}
                    aria-label={pd.label}
                    className="h-8 w-full rounded-lg border border-border bg-card px-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {pd.options?.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                )}
                {pd.type === "boolean" && <Switch checked={!!val} onCheckedChange={(v) => onProp(pd.key, v, true)} aria-label={pd.label} />}
                {pd.type === "text" && (
                  <input
                    value={String(val ?? "")}
                    onChange={(e) => onProp(pd.key, e.target.value.toUpperCase().replace(/[^A-Z0-9_+-]/g, "").slice(0, 12), true)}
                    aria-label={pd.label}
                    className="h-8 w-full rounded-lg border border-border bg-card px-2.5 font-mono text-sm uppercase"
                  />
                )}
                {pd.hint && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{pd.hint}</p>}
              </div>
            );
          })}
        </section>
      )}

      {opamp && (
        <section className="rounded-2xl border border-border px-3 py-2 text-xs" aria-label="Datasheet">
          <p className="mb-1 text-[11px] font-bold text-[hsl(var(--olive))]">Datasheet (typical)</p>
          <Row k="Gain-bandwidth" v={formatSI(opamp.gbw, "Hz")} />
          <Row k="Slew rate" v={`${formatSI(opamp.sr / 1e6, "")} V/µs`} />
          <Row k="Offset" v={formatSI(opamp.vos, "V")} />
          <Row k="Bias current" v={formatSI(opamp.ib, "A")} />
          <Row k="CMRR" v={`${opamp.cmrr} dB`} />
          <p className="mt-1 text-muted-foreground">{opamp.note}</p>
        </section>
      )}
      {modelNote && <p className="text-xs text-muted-foreground">Model: {modelNote}, standard SPICE parameters.</p>}

      {live && running ? <Readings part={part} live={live} /> : (
        <p className="text-xs text-muted-foreground">Turn on <b>Live</b> to see this part's voltage, current and power.</p>
      )}
    </div>
  );
};

export default Inspector;
