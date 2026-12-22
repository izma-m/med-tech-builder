import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Play, Loader2, Copy, Download, XCircle } from "lucide-react";
import type { Circuit, Issue, Part } from "@/circuit/types";
import { PART, CHANNEL_COLOURS } from "@/circuit/parts-b";
import { SimView, at, bode, cutoffs, frequency, max, mean, min, rms } from "@/circuit/results";
import { formatSI, parseSI } from "@/circuit/units";
import Plot, { type Series } from "./Plot";
import { cn } from "@/lib/utils";

export type Tab = "checks" | "scope" | "bode" | "dc" | "netlist";

export interface AnalysisSettings {
  tranStop: string;
  acStart: string;
  acStop: string;
  acInput: string;
  dcSource: string;
  dcStart: string;
  dcStop: string;
  dcStep: string;
  dcCurrentOf: string;
  scopeCurrentOf: string;
}

interface Props {
  tab: Tab;
  setTab: (t: Tab) => void;
  circuit: Circuit;
  settings: AnalysisSettings;
  setSettings: (s: Partial<AnalysisSettings>) => void;
  issues: Issue[];
  tran: SimView | null;
  ac: SimView | null;
  dc: SimView | null;
  busy: Partial<Record<"tran" | "ac" | "dc", boolean>>;
  run: (kind: "tran" | "ac" | "dc") => void;
  netlist: string;
  onSelectPart: (id: string) => void;
  animate: boolean;
  setAnimate: (v: boolean) => void;
  playTime: number | null;
}

const probes = (c: Circuit) =>
  c.parts.filter((p) => p.kind === "probe").sort((a, b) => String(a.props.ch).localeCompare(String(b.props.ch)));

const twoPin = (c: Circuit) => c.parts.filter((p) => PART[p.kind]?.pins.length === 2 && !["voltmeter"].includes(p.kind));

const Field = ({ label, value, onChange, unit, w = "w-24" }: { label: string; value: string; onChange: (v: string) => void; unit?: string; w?: string }) => {
  const bad = !Number.isFinite(parseSI(value));
  return (
    <label className="flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--deep))]">
      {label}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={bad}
        className={cn("h-7 rounded-lg border bg-card px-2 font-mono text-xs font-normal text-foreground", w, bad ? "border-destructive" : "border-border")}
      />
      {unit && <span className="font-normal text-muted-foreground">{unit}</span>}
    </label>
  );
};

const RunButton = ({ busy, onClick, label = "Run" }: { busy?: boolean; onClick: () => void; label?: string }) => (
  <button
    onClick={onClick}
    disabled={busy}
    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60"
  >
    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} {label}
  </button>
);

const PartSelect = ({ parts, value, onChange, placeholder, label }: { parts: Part[]; value: string; onChange: (v: string) => void; placeholder: string; label: string }) => (
  <select
    value={value}
    onChange={(e) => onChange(e.target.value)}
    aria-label={label}
    className="h-7 rounded-lg border border-border bg-card px-2 text-xs"
  >
    <option value="">{placeholder}</option>
    {parts.map((p) => (
      <option key={p.id} value={p.id}>{p.label} ({PART[p.kind].name})</option>
    ))}
  </select>
);

/* ---------------------------------------------------------------- tabs */

const Checks = ({ issues, onSelectPart }: { issues: Issue[]; onSelectPart: (id: string) => void }) => {
  if (!issues.length)
    return (
      <div className="flex items-center gap-2 p-5 text-sm text-[hsl(var(--deep))]">
        <CheckCircle2 className="h-4 w-4" /> No problems found. Every part is within its ratings.
      </div>
    );
  const order = { error: 0, warning: 1, info: 2 };
  return (
    <ul className="divide-y divide-border">
      {[...issues].sort((a, b) => order[a.level] - order[b.level]).map((i, k) => {
        const Icon = i.level === "error" ? XCircle : i.level === "warning" ? AlertTriangle : Info;
        return (
          <li key={k}>
            <button
              onClick={() => i.parts?.[0] && onSelectPart(i.parts[0])}
              className="flex w-full items-start gap-2.5 px-5 py-2.5 text-left text-sm hover:bg-secondary/60"
            >
              <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", i.level === "info" ? "text-[hsl(var(--blue))]" : "text-[hsl(var(--clay))]")} />
              <span>
                {i.message}
                {i.source && <span className="block text-[11px] text-muted-foreground">Limit: {i.source}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

const Scope = ({ circuit, view, settings, setSettings, busy, run, animate, setAnimate, playTime }: {
  circuit: Circuit; view: SimView | null; settings: AnalysisSettings; setSettings: Props["setSettings"]; busy?: boolean; run: () => void;
  animate: boolean; setAnimate: (v: boolean) => void; playTime: number | null;
}) => {
  const chans = probes(circuit);
  const iPart = circuit.parts.find((p) => p.id === settings.scopeCurrentOf);
  const { series, stats } = useMemo(() => {
    if (!view || !view.x.length) return { series: [] as Series[], stats: [] as { name: string; colour: string; v: Float64Array }[] };
    const s: Series[] = [];
    const st: { name: string; colour: string; v: Float64Array }[] = [];
    for (const p of chans) {
      const idx = view.net.conn.pinNet.get(`${p.id}.x`);
      if (idx === undefined) continue;
      const y = view.netV(idx);
      const name = String(p.props.ch);
      const colour = CHANNEL_COLOURS[name] ?? "#3B5142";
      s.push({ name, color: colour, x: view.x, y });
      st.push({ name, colour, v: y });
    }
    if (iPart) {
      const y = view.through(iPart);
      if (y) {
        // plotted in mA so it shares the axis sensibly with volts
        s.push({ name: `I(${iPart.label}) ×1000`, color: "#8B9480", x: view.x, y: y.map((v) => v * 1000), dashed: true });
        st.push({ name: `I(${iPart.label})`, colour: "#8B9480", v: y });
      }
    }
    return { series: s, stats: st };
  }, [view, chans, iPart]);

  return (
    <div className="space-y-2 px-5 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <Field label="Run for" value={settings.tranStop} onChange={(v) => setSettings({ tranStop: v })} unit="s" />
        <PartSelect parts={twoPin(circuit)} value={settings.scopeCurrentOf} onChange={(v) => setSettings({ scopeCurrentOf: v })} placeholder="+ current of a part" label="Show current of" />
        <RunButton busy={busy} onClick={run} />
        <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--deep))]">
          <input type="checkbox" checked={animate} onChange={(e) => setAnimate(e.target.checked)} className="accent-[hsl(var(--deep))]" />
          Play it on the schematic {playTime !== null && animate && <span className="font-mono font-normal text-muted-foreground">t = {formatSI(playTime, "s")}</span>}
        </label>
      </div>
      {!chans.length && <p className="text-xs text-muted-foreground">Add a scope probe (shortcut X) to a wire to see its waveform.</p>}
      <Plot series={series} xUnit="s" yUnit="V" height={190} cursors ariaLabel="Oscilloscope traces" markers={playTime !== null && animate ? [{ x: playTime, label: "", color: "hsl(20 44% 42%)" }] : []} />
      {stats.length > 0 && view && (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1 font-semibold">Trace</th><th className="font-semibold">Max</th><th className="font-semibold">Min</th><th className="font-semibold">Pk-pk</th><th className="font-semibold">Mean</th><th className="font-semibold">RMS</th><th className="font-semibold">Frequency</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {stats.map(({ name, colour, v }) => {
              const unit = name.startsWith("I(") ? "A" : "V";
              const f = frequency(v, view.x);
              return (
                <tr key={name}>
                  <td className="py-0.5 font-sans font-bold" style={{ color: colour }}>{name}</td>
                  <td>{formatSI(max(v), unit)}</td>
                  <td>{formatSI(min(v), unit)}</td>
                  <td>{formatSI(max(v) - min(v), unit)}</td>
                  <td>{formatSI(mean(v, view.x), unit)}</td>
                  <td>{formatSI(rms(v, view.x), unit)}</td>
                  <td>{Number.isFinite(f) ? formatSI(f, "Hz") : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
};

const SOURCE_KINDS = new Set(["acsource", "dcsource", "funcgen", "biosignal", "isource", "battery", "body", "photodiode"]);

const BodePanel = ({ circuit, view, settings, setSettings, busy, run }: { circuit: Circuit; view: SimView | null; settings: AnalysisSettings; setSettings: Props["setSettings"]; busy?: boolean; run: () => void }) => {
  const chans = probes(circuit);
  const data = useMemo(() => {
    if (!view || !view.x.length || !view.raw.im) return null;
    return chans
      .map((p) => {
        const idx = view.net.conn.pinNet.get(`${p.id}.x`);
        if (idx === undefined) return null;
        const b = bode(view.netVc(idx));
        return { name: String(p.props.ch), colour: CHANNEL_COLOURS[String(p.props.ch)] ?? "#3B5142", ...b, c: cutoffs(view.x, b.db) };
      })
      .filter(Boolean) as { name: string; colour: string; db: Float64Array; ph: Float64Array; c: ReturnType<typeof cutoffs> }[];
  }, [view, chans]);
  const last = data?.[data.length - 1];
  const markers = last ? [last.c.lower, last.c.upper].filter((x): x is number => !!x).map((x) => ({ x, label: `−3 dB ${formatSI(x, "Hz")}`, color: last.colour })) : [];

  return (
    <div className="space-y-2 px-5 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <PartSelect parts={circuit.parts.filter((p) => SOURCE_KINDS.has(p.kind))} value={settings.acInput} onChange={(v) => setSettings({ acInput: v })} placeholder="Choose input source" label="Input source" />
        <Field label="From" value={settings.acStart} onChange={(v) => setSettings({ acStart: v })} unit="Hz" w="w-16" />
        <Field label="to" value={settings.acStop} onChange={(v) => setSettings({ acStop: v })} unit="Hz" w="w-16" />
        <RunButton busy={busy} onClick={run} />
      </div>
      {!chans.length && <p className="text-xs text-muted-foreground">Add scope probes: each probe becomes a gain curve, relative to a 1 V input.</p>}
      {data && data.length > 0 && view && (
        <>
          <Plot series={data.map((d) => ({ name: d.name, color: d.colour, x: view.x, y: d.db }))} xUnit="Hz" yUnit="dB" plainY xLog height={150} markers={markers} hLines={last ? [{ y: last.c.peak - 3.0103, label: "−3 dB" }] : []} ariaLabel="Bode magnitude" />
          <Plot series={data.map((d) => ({ name: d.name, color: d.colour, x: view.x, y: d.ph, dashed: true }))} xUnit="Hz" yUnit="°" plainY xLog height={110} ariaLabel="Bode phase" />
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 font-semibold">Probe</th><th className="font-semibold">Peak gain</th><th className="font-semibold">at</th><th className="font-semibold">Low −3 dB</th><th className="font-semibold">High −3 dB</th><th className="font-semibold">Gain at 50 Hz</th><th className="font-semibold">Gain at 1 kHz</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {data.map((d) => (
                <tr key={d.name}>
                  <td className="py-0.5 font-sans font-bold" style={{ color: d.colour }}>{d.name}</td>
                  <td>{d.c.peak.toFixed(2)} dB</td>
                  <td>{formatSI(d.c.peakF, "Hz")}</td>
                  <td>{d.c.lower ? formatSI(d.c.lower, "Hz") : "—"}</td>
                  <td>{d.c.upper ? formatSI(d.c.upper, "Hz") : "—"}</td>
                  <td>{view.x[0] <= 50 && view.x[view.x.length - 1] >= 50 ? `${at(view.x, d.db, 50).toFixed(1)} dB` : "—"}</td>
                  <td>{view.x[0] <= 1000 && view.x[view.x.length - 1] >= 1000 ? `${at(view.x, d.db, 1000).toFixed(1)} dB` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
};

const SweepPanel = ({ circuit, view, settings, setSettings, busy, run }: { circuit: Circuit; view: SimView | null; settings: AnalysisSettings; setSettings: Props["setSettings"]; busy?: boolean; run: () => void }) => {
  const chans = probes(circuit);
  const src = circuit.parts.find((p) => p.id === settings.dcSource);
  const iPart = circuit.parts.find((p) => p.id === settings.dcCurrentOf);
  const series = useMemo(() => {
    if (!view || !view.x.length) return [] as Series[];
    const s: Series[] = [];
    if (iPart) {
      const y = view.through(iPart);
      if (y) s.push({ name: `I(${iPart.label})`, color: "#9A5B3C", x: view.x, y });
    } else {
      for (const p of chans) {
        const idx = view.net.conn.pinNet.get(`${p.id}.x`);
        if (idx !== undefined) s.push({ name: String(p.props.ch), color: CHANNEL_COLOURS[String(p.props.ch)] ?? "#3B5142", x: view.x, y: view.netV(idx) });
      }
    }
    return s;
  }, [view, chans, iPart]);
  return (
    <div className="space-y-2 px-5 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <PartSelect parts={circuit.parts.filter((p) => ["dcsource", "battery", "isource"].includes(p.kind))} value={settings.dcSource} onChange={(v) => setSettings({ dcSource: v })} placeholder="Choose a DC source" label="Source to sweep" />
        <Field label="From" value={settings.dcStart} onChange={(v) => setSettings({ dcStart: v })} unit={src?.kind === "isource" ? "A" : "V"} w="w-16" />
        <Field label="to" value={settings.dcStop} onChange={(v) => setSettings({ dcStop: v })} w="w-16" />
        <Field label="step" value={settings.dcStep} onChange={(v) => setSettings({ dcStep: v })} w="w-16" />
        <PartSelect parts={twoPin(circuit)} value={settings.dcCurrentOf} onChange={(v) => setSettings({ dcCurrentOf: v })} placeholder="Plot probe voltages" label="Plot" />
        <RunButton busy={busy} onClick={run} />
      </div>
      <p className="text-xs text-muted-foreground">Plot a part's current against the source voltage to get its I-V curve, e.g. a diode or LED.</p>
      <Plot series={series} xUnit={src?.kind === "isource" ? "A" : "V"} yUnit={iPart ? "A" : "V"} height={200} ariaLabel="DC sweep" />
    </div>
  );
};

const NetlistTab = ({ netlist }: { netlist: string }) => {
  const [copied, setCopied] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([netlist], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "simie-circuit.cir";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="space-y-2 px-5 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-muted-foreground">The exact ngspice netlist simie runs. It also opens in LTspice, KiCad or ngspice.</p>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(netlist);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              setCopied(false);
            }
          }}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-border px-3 text-xs font-semibold hover:bg-card"
        >
          <Copy className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy"}
        </button>
        <button onClick={download} className="inline-flex h-7 items-center gap-1 rounded-full border border-border px-3 text-xs font-semibold hover:bg-card">
          <Download className="h-3.5 w-3.5" /> Download .cir
        </button>
      </div>
      <pre className="max-h-[190px] overflow-auto rounded-xl bg-secondary/70 p-3 font-mono text-[11px] leading-relaxed text-[hsl(var(--rich))]">{netlist}</pre>
    </div>
  );
};

/* ---------------------------------------------------------------- panel */

const AnalysisPanel = (p: Props) => {
  const errors = p.issues.filter((i) => i.level === "error").length;
  const warnings = p.issues.filter((i) => i.level === "warning").length;
  const tabs: { id: Tab; label: string; badge?: string }[] = [
    { id: "checks", label: "Checks", badge: errors ? `${errors}` : warnings ? `${warnings}` : undefined },
    { id: "scope", label: "Oscilloscope" },
    { id: "bode", label: "Bode plot" },
    { id: "dc", label: "DC sweep" },
    { id: "netlist", label: "Netlist" },
  ];
  return (
    <div className="flex h-full flex-col">
      <div role="tablist" aria-label="Analyses" className="flex shrink-0 gap-1 border-b border-border px-3 pt-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={p.tab === t.id}
            onClick={() => p.setTab(t.id)}
            className={cn(
              "relative -mb-px rounded-t-xl px-3.5 py-2 text-xs font-bold transition-colors",
              p.tab === t.id ? "border border-b-card border-border bg-card text-[hsl(var(--rich))]" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.badge && (
              <span className={cn("ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] text-white", errors ? "bg-[hsl(var(--clay))]" : "bg-[hsl(var(--olive))]")}>{t.badge}</span>
            )}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto bg-card">
        {p.tab === "checks" && <Checks issues={p.issues} onSelectPart={p.onSelectPart} />}
        {p.tab === "scope" && <Scope circuit={p.circuit} view={p.tran} settings={p.settings} setSettings={p.setSettings} busy={p.busy.tran} run={() => p.run("tran")} animate={p.animate} setAnimate={p.setAnimate} playTime={p.playTime} />}
        {p.tab === "bode" && <BodePanel circuit={p.circuit} view={p.ac} settings={p.settings} setSettings={p.setSettings} busy={p.busy.ac} run={() => p.run("ac")} />}
        {p.tab === "dc" && <SweepPanel circuit={p.circuit} view={p.dc} settings={p.settings} setSettings={p.setSettings} busy={p.busy.dc} run={() => p.run("dc")} />}
        {p.tab === "netlist" && <NetlistTab netlist={p.netlist} />}
      </div>
    </div>
  );
};

export default AnalysisPanel;
