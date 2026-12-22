import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  MousePointer2, Spline, ZoomIn, ZoomOut, Maximize, Undo2, Redo2, Zap, Activity, Waves, BookOpen, Save, FolderOpen,
  Share2, NotebookPen, ChevronDown, Loader2, PanelBottomClose, PanelBottomOpen, FilePlus2, Trash2, Download,
} from "lucide-react";
import { toast } from "sonner";
import type { Analysis, Circuit, Issue, Part } from "@/circuit/types";
import { PART, LIBRARY } from "@/circuit/parts-b";
import { buildNetlist, wireCurrents, type Netlist } from "@/circuit/netlist";
import { engine, type EngineStatus } from "@/circuit/engine";
import { explain } from "@/circuit/raw";
import { SimView, bode, cutoffs, frequency, max, min, rms } from "@/circuit/results";
import { checkRun } from "@/circuit/checks";
import { PRESETS, STARTER, presetById } from "@/circuit/presets";
import {
  useEditor, rotatePart, cleanWires, library, encodeCircuit, decodeCircuit, newId, type SavedCircuit,
} from "@/circuit/editor";
import { formatSI, parseSI } from "@/circuit/units";
import { useNotebookSession } from "@/notebook/useNotebookSession";
import type { NotebookEntry } from "@/notebook/model";
import Canvas, { FLOW_CSS, type CanvasHandle, type LiveFrame } from "./Canvas";
import Palette from "./Palette";
import Inspector from "./Inspector";
import AnalysisPanel, { type AnalysisSettings, type Tab } from "./AnalysisPanel";
import { cn } from "@/lib/utils";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const DEFAULT_SETTINGS: AnalysisSettings = {
  tranStop: "10m", acStart: "10", acStop: "100k", acInput: "", dcSource: "", dcStart: "0", dcStop: "5", dcStep: "0.05", dcCurrentOf: "", scopeCurrentOf: "",
};

/** Lowest repetition frequency in the circuit, to choose a sensible oscilloscope time span. */
const slowestFrequency = (c: Circuit) => {
  const fs: number[] = [];
  for (const p of c.parts) {
    const n = (k: string) => parseSI(String(p.props[k] ?? ""));
    if (p.kind === "acsource" || p.kind === "funcgen") fs.push(n("freq"));
    if (p.kind === "biosignal") fs.push(String(p.props.type) === "eeg" ? 6 : n("rate") / 60);
    if (p.kind === "body") fs.push(n("hr") / 60);
    if (p.kind === "photodiode" && p.props.mode === "ppg") fs.push(n("rate") / 60);
  }
  const ok = fs.filter((f) => Number.isFinite(f) && f > 0);
  return ok.length ? Math.min(...ok) : null;
};

const frameFrom = (view: SimView, k: number): LiveFrame => {
  const conn = view.net.conn;
  const netV = conn.nets.map((_, i) => view.netV(i)[k] ?? 0);
  const pinI = new Map<string, number>();
  for (const [key] of view.net.sense) {
    const [pid, pin] = key.split(".");
    const a = view.pinI(pid, pin);
    if (a) pinI.set(key, a[k]);
  }
  const edgeI = wireCurrents(conn, (key) => pinI.get(key));
  const vMax = Math.max(1e-6, ...netV.map(Math.abs));
  return { conn, netV, pinI, edgeI, vMax };
};

const startCircuit = (): { circuit: Circuit; name: string; savedId?: string } => {
  const w = library.working();
  return w && w.circuit?.parts ? w : { circuit: STARTER(), name: "My first circuit" };
};

const CircuitBuilderPage = () => {
  const [params, setParams] = useSearchParams();
  const initial = useMemo(startCircuit, []);
  const editor = useEditor(initial.circuit);
  const { circuit } = editor;
  const [name, setName] = useState(initial.name);
  const [savedId, setSavedId] = useState<string | undefined>(initial.savedId);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [tool, setTool] = useState<"select" | "wire">("select");
  const [placing, setPlacing] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "parts" | "inspector">(null);
  const [live, setLive] = useState(true);
  const [showVoltages, setShowVoltages] = useState(true);
  const [showCurrent, setShowCurrent] = useState(true);
  const [tab, setTab] = useState<Tab>("checks");
  const [panelOpen, setPanelOpen] = useState(true);
  const [settings, setSettingsState] = useState<AnalysisSettings>(DEFAULT_SETTINGS);
  const setSettings = (s: Partial<AnalysisSettings>) => setSettingsState((o) => ({ ...o, ...s }));
  const [status, setStatus] = useState<EngineStatus>(engine.status);
  const [op, setOp] = useState<SimView | null>(null);
  const [tran, setTran] = useState<SimView | null>(null);
  const [ac, setAc] = useState<SimView | null>(null);
  const [dc, setDc] = useState<SimView | null>(null);
  const [busy, setBusy] = useState<Partial<Record<"tran" | "ac" | "dc", boolean>>>({});
  const [preIssues, setPreIssues] = useState<Issue[]>([]);
  const [engineIssues, setEngineIssues] = useState<Issue[]>([]);
  const [animate, setAnimate] = useState(false);
  const [playIdx, setPlayIdx] = useState<number | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [lastNetlist, setLastNetlist] = useState("");
  const canvasRef = useRef<CanvasHandle>(null);
  const [simulated, setSimulated] = useState(false);

  useEffect(() => {
    const off = engine.onStatus(setStatus);
    return () => {
      off();
    };
  }, []);
  useEffect(() => {
    engine.warm();
  }, []);

  // keep the work in progress
  useEffect(() => {
    library.keepWorking({ circuit, name, savedId });
  }, [circuit, name, savedId]);

  // a shared link (?c=...) opens that circuit
  useEffect(() => {
    const code = params.get("c");
    if (!code) return;
    const c = decodeCircuit(code);
    if (c) {
      editor.replace(c);
      setName(c.title || "Shared circuit");
      setSavedId(undefined);
      setTimeout(() => canvasRef.current?.fit(), 50);
      toast.success("Opened the shared circuit");
    }
    params.delete("c");
    setParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nodeName = useCallback((net: Netlist) => (n: string) => {
    const hit = net.conn.nets.find((x) => x.node === n.toLowerCase());
    if (hit) return hit.display;
    const m = n.match(/^p_(.+?)_(.+)$/);
    if (m) {
      const part = circuit.parts.find((p) => p.id === m[1]);
      if (part) return `${part.label} pin ${m[2]}`;
    }
    return n;
  }, [circuit.parts]);

  const toIssues = (net: Netlist, messages: string[]): Issue[] =>
    explain(messages, nodeName(net)).map((e) => ({ level: e.level, message: e.message }));

  /* ------------------------------------------------ live operating point */
  useEffect(() => {
    if (!live) {
      setOp(null);
      return;
    }
    const t = setTimeout(async () => {
      const net = buildNetlist(circuit, { kind: "op" });
      setPreIssues(net.issues);
      setLastNetlist(net.text);
      if (net.issues.some((i) => i.level === "error") || !circuit.parts.length) {
        setOp(null);
        return;
      }
      try {
        const raw = await engine.run(net.text, { latest: true });
        setOp(new SimView(net, raw));
        setEngineIssues(toIssues(net, raw.messages));
      } catch (e) {
        if ((e as Error).message !== "superseded") setEngineIssues([{ level: "error", message: (e as Error).message }]);
      }
    }, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circuit, live]);

  /* ------------------------------------------------ analyses */
  const run = useCallback(async (kind: "tran" | "ac" | "dc", quiet = false) => {
    let analysis: Analysis;
    if (kind === "tran") {
      const stop = parseSI(settings.tranStop);
      if (!(stop > 0)) return void (!quiet && toast.error("Set how long to run, e.g. 10m for 10 ms."));
      analysis = { kind: "tran", stop, step: stop / 2500 };
    } else if (kind === "ac") {
      const input = settings.acInput || circuit.parts.find((p) => ["acsource", "funcgen", "biosignal", "body", "photodiode", "dcsource"].includes(p.kind))?.id || "";
      if (!settings.acInput && input) setSettings({ acInput: input });
      analysis = { kind: "ac", start: parseSI(settings.acStart) || 1, stop: parseSI(settings.acStop) || 1e5, ppd: 40, input };
    } else {
      const source = settings.dcSource || circuit.parts.find((p) => ["dcsource", "battery", "isource"].includes(p.kind))?.id || "";
      if (!settings.dcSource && source) setSettings({ dcSource: source });
      const step = parseSI(settings.dcStep);
      analysis = { kind: "dc", source, start: parseSI(settings.dcStart), stop: parseSI(settings.dcStop), step: step > 0 ? step : 0.05 };
    }
    const net = buildNetlist(circuit, analysis);
    setLastNetlist(net.text);
    const errs = net.issues.filter((i) => i.level === "error");
    if (errs.length) {
      setPreIssues(net.issues);
      if (!quiet) {
        toast.error(errs[0].message);
        setTab("checks");
      }
      return;
    }
    setBusy((b) => ({ ...b, [kind]: true }));
    try {
      const raw = await engine.run(net.text, { latest: quiet, timeoutMs: 30000 });
      const view = new SimView(net, raw);
      if (kind === "tran") setTran(view);
      if (kind === "ac") setAc(view);
      if (kind === "dc") setDc(view);
      setEngineIssues(toIssues(net, raw.messages));
      setSimulated(true);
    } catch (e) {
      if ((e as Error).message !== "superseded" && !quiet) toast.error((e as Error).message);
    } finally {
      setBusy((b) => ({ ...b, [kind]: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circuit, settings]);

  // with Live on, the open analysis re-runs as you edit
  useEffect(() => {
    if (!live) return;
    const kind = tab === "scope" ? "tran" : tab === "bode" ? "ac" : tab === "dc" ? "dc" : null;
    if (!kind) return;
    const t = setTimeout(() => run(kind, true), 380);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circuit, tab, live]);

  /* ------------------------------------------------ playback of a transient on the schematic */
  useEffect(() => {
    if (!animate || !tran || tran.points < 2) {
      setPlayIdx(null);
      return;
    }
    const t = tran.x;
    const span = t[t.length - 1] - t[0];
    const wall = Math.min(12, Math.max(4, span * 2)); // seconds of real time per run
    let raf = 0;
    const t0 = performance.now();
    let idx = 0;
    const tick = (now: number) => {
      const target = t[0] + ((((now - t0) / 1000) % wall) / wall) * span;
      while (idx < t.length - 1 && t[idx] < target) idx++;
      if (t[idx] > target + span / 2) idx = 0;
      setPlayIdx(idx);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate, tran]);

  const frame: LiveFrame | null = useMemo(() => {
    if (animate && tran && playIdx !== null) return frameFrom(tran, playIdx);
    if (op) return frameFrom(op, 0);
    return null;
  }, [op, tran, animate, playIdx]);

  const runIssues = useMemo(() => {
    const view = animate && tran ? tran : op;
    return view ? checkRun(circuit, view) : [];
  }, [op, tran, animate, circuit]);
  const issues = useMemo(() => [...preIssues, ...engineIssues, ...runIssues], [preIssues, engineIssues, runIssues]);
  const issueParts = useMemo(() => {
    const m = new Map<string, "error" | "warning">();
    for (const i of issues) for (const id of i.parts ?? []) if (i.level !== "info" && m.get(id) !== "error") m.set(id, i.level as "error" | "warning");
    return m;
  }, [issues]);

  /* ------------------------------------------------ editing actions */
  const selectedPart = selection.size === 1 ? circuit.parts.find((p) => selection.has(p.id)) ?? null : null;

  const updatePart = (id: string, fn: (p: Part) => Part, record = true) =>
    editor.change((c) => ({ ...c, parts: c.parts.map((p) => (p.id === id ? fn(p) : p)) }), record);

  const deleteSelection = useCallback(() => {
    if (!selection.size) return;
    editor.change((c) => ({ ...c, parts: c.parts.filter((p) => !selection.has(p.id)), wires: c.wires.filter((w) => !selection.has(w.id)) }));
    setSelection(new Set());
  }, [selection, editor]);

  const rotateSelection = useCallback((dir: 1 | -1 = 1) => {
    editor.change((c) => ({ ...c, parts: c.parts.map((p) => (selection.has(p.id) ? rotatePart(p, dir) : p)) }));
  }, [selection, editor]);

  const flipSelection = useCallback(() => {
    editor.change((c) => ({ ...c, parts: c.parts.map((p) => (selection.has(p.id) ? { ...p, flip: !p.flip } : p)) }));
  }, [selection, editor]);

  const clipboard = useRef<{ parts: Part[]; wires: Circuit["wires"] } | null>(null);
  const duplicate = useCallback((src?: { parts: Part[]; wires: Circuit["wires"] }) => {
    const parts = src?.parts ?? circuit.parts.filter((p) => selection.has(p.id));
    const wires = src?.wires ?? circuit.wires.filter((w) => selection.has(w.id));
    if (!parts.length && !wires.length) return;
    const ids = new Set<string>();
    editor.change((c) => {
      const all = [...c.parts];
      const np = parts.map((p) => {
        const def = PART[p.kind];
        const copy: Part = { ...p, id: newId(), x: p.x + 40, y: p.y + 40, props: { ...p.props } };
        if (!["ground", "netlabel"].includes(p.kind)) {
          const used = new Set(all.map((x) => x.label));
          let k = 1;
          while (used.has(`${def.prefix}${k}`)) k++;
          copy.label = `${def.prefix}${k}`;
        }
        all.push(copy);
        ids.add(copy.id);
        return copy;
      });
      const nw = wires.map((w) => {
        const id = newId("w");
        ids.add(id);
        return { id, x1: w.x1 + 40, y1: w.y1 + 40, x2: w.x2 + 40, y2: w.y2 + 40 };
      });
      return { ...c, parts: [...c.parts, ...np], wires: cleanWires([...c.wires, ...nw]) };
    });
    setSelection(ids);
  }, [circuit, selection, editor]);

  const onInteract = (partId: string, action: "toggle" | "press" | "release") => {
    const part = circuit.parts.find((p) => p.id === partId);
    if (!part || !PART[part.kind]?.interactive) return;
    if (action === "toggle" && PART[part.kind].interactive === "toggle") updatePart(partId, (p) => ({ ...p, props: { ...p.props, closed: !p.props.closed } }));
    if (action === "press") updatePart(partId, (p) => ({ ...p, props: { ...p.props, closed: true } }), false);
    if (action === "release") updatePart(partId, (p) => ({ ...p, props: { ...p.props, closed: false } }), false);
  };

  /* ------------------------------------------------ keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? editor.redo() : editor.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        editor.redo();
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicate();
      } else if (mod && e.key.toLowerCase() === "c") {
        clipboard.current = { parts: circuit.parts.filter((p) => selection.has(p.id)), wires: circuit.wires.filter((w) => selection.has(w.id)) };
      } else if (mod && e.key.toLowerCase() === "v") {
        if (clipboard.current) duplicate(clipboard.current);
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      } else if (mod) {
        return;
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelection();
      } else if (e.key === "Escape") {
        setPlacing(null);
        setTool("select");
        setSelection(new Set());
      } else if (e.key.toLowerCase() === "r" && selection.size) {
        rotateSelection(e.shiftKey ? -1 : 1);
      } else if (e.key.toLowerCase() === "f" && selection.size) {
        flipSelection();
      } else if (e.key.toLowerCase() === "w") {
        setTool((t) => (t === "wire" ? "select" : "wire"));
        setPlacing(null);
      } else if (e.key.length === 1 && /[a-z]/i.test(e.key)) {
        const def = LIBRARY.find((d) => d.key === e.key.toLowerCase());
        if (def) {
          setPlacing(def.kind);
          setTool("select");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, circuit, editor, deleteSelection, rotateSelection, flipSelection, duplicate]);

  /* ------------------------------------------------ presets, saving, sharing */
  const loadPreset = (id: string) => {
    const p = presetById(id);
    if (!p) return;
    editor.replace(p.build());
    setName(p.title);
    setSavedId(undefined);
    setSelection(new Set());
    setTran(null);
    setAc(null);
    setDc(null);
    setAnimate(false);
    setSettingsState({
      ...DEFAULT_SETTINGS,
      tranStop: p.analysis?.tranStop ? String(p.analysis.tranStop) : DEFAULT_SETTINGS.tranStop,
      acStart: p.analysis?.acStart ? String(p.analysis.acStart) : DEFAULT_SETTINGS.acStart,
      acStop: p.analysis?.acStop ? String(p.analysis.acStop) : DEFAULT_SETTINGS.acStop,
    });
    setTab(p.open === "scope" ? "scope" : p.open === "bode" ? "bode" : "checks");
    setPanelOpen(true);
    setTimeout(() => canvasRef.current?.fit(), 60);
    toast(p.title, { description: `${p.objective} ${p.tryThis}`, duration: 9000 });
  };

  // a sensible default oscilloscope span when the circuit's signals change
  useEffect(() => {
    const f = slowestFrequency(circuit);
    if (f && settings.tranStop === DEFAULT_SETTINGS.tranStop) setSettings({ tranStop: formatSI(Math.min(10, 4 / f), "").replace(/\s/g, "").replace("µ", "u") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circuit.parts.length]);

  const save = () => {
    const id = savedId ?? newId("c");
    library.save({ id, name: name.trim() || "Untitled circuit", updatedAt: new Date().toISOString(), circuit: { ...circuit, title: name } });
    setSavedId(id);
    toast.success(`Saved "${name}" to My circuits`);
  };

  const share = async () => {
    const code = encodeCircuit({ ...circuit, title: name });
    const { origin, pathname, hash } = window.location;
    const url = hash.startsWith("#/") ? `${origin}${pathname}#/app/circuits?c=${code}` : `${origin}${pathname}?c=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied. Anyone with it can open a copy of this circuit.");
    } catch {
      toast.error("Couldn't copy the link here. Use Export → netlist instead.");
    }
  };

  const exportBom = () => {
    const rows = [["Ref", "Part", "Value / model", "Notes"], ...circuit.parts.filter((p) => !["ground", "netlabel", "probe"].includes(p.kind)).map((p) => {
      const def = PART[p.kind];
      return [p.label, def.name, def.summary?.(p) ?? "", p.kind === "resistor" ? `${p.props.power} W, ±${p.props.tol} %` : ""];
    })];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(name || "circuit").replace(/[^\w-]+/g, "_")}_BOM.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /* ------------------------------------------------ notebook */
  const { prompt: notebookPrompt, openPrompt } = useNotebookSession({
    worthLogging: simulated,
    build: (): Partial<NotebookEntry> => {
      const parts = circuit.parts.filter((p) => !["ground", "netlabel", "probe"].includes(p.kind));
      const bom = parts.map((p) => `${p.label}: ${PART[p.kind].name}${PART[p.kind].summary ? ` ${PART[p.kind].summary!(p)}` : ""}`).join("; ");
      const readings: NotebookEntry["readings"] = [];
      const obs: string[] = [];
      if (tran) {
        for (const p of circuit.parts.filter((x) => x.kind === "probe")) {
          const idx = tran.net.conn.pinNet.get(`${p.id}.x`);
          if (idx === undefined) continue;
          const v = tran.netV(idx);
          readings.push({ label: `Channel ${p.props.ch} peak-to-peak`, value: formatSI(max(v) - min(v), "").trim(), unit: "V" });
          readings.push({ label: `Channel ${p.props.ch} RMS`, value: formatSI(rms(v, tran.x), "").trim(), unit: "V" });
          const f = frequency(v, tran.x);
          if (Number.isFinite(f)) readings.push({ label: `Channel ${p.props.ch} frequency`, value: formatSI(f, "").trim(), unit: "Hz" });
        }
      }
      if (ac) {
        for (const p of circuit.parts.filter((x) => x.kind === "probe")) {
          const idx = ac.net.conn.pinNet.get(`${p.id}.x`);
          if (idx === undefined) continue;
          const c = cutoffs(ac.x, bode(ac.netVc(idx)).db);
          readings.push({ label: `Channel ${p.props.ch} peak gain`, value: c.peak.toFixed(2), unit: "dB" });
          if (c.upper) readings.push({ label: `Channel ${p.props.ch} upper −3 dB`, value: formatSI(c.upper, "").trim(), unit: "Hz" });
          if (c.lower) readings.push({ label: `Channel ${p.props.ch} lower −3 dB`, value: formatSI(c.lower, "").trim(), unit: "Hz" });
        }
      }
      for (const i of issues.filter((x) => x.level !== "info")) obs.push(`Check: ${i.message}`);
      const preset = PRESETS.find((p) => p.title === name);
      return {
        title: name || "Circuit",
        type: "project",
        source: { kind: "circuit", ref: savedId ?? "unsaved", name: name || "Circuit", summary: `${parts.length} components, simulated with ngspice in simie.` },
        readings,
        sections: {
          objective: preset?.objective ?? "",
          apparatus: `simie circuit builder (ngspice). Components: ${bom}.`,
          theory: "",
          procedure: `Draft from your session; rewrite it in your own words:\n1. Built the circuit "${name}" in the simie circuit builder.\n2. ${tran ? "Ran a transient analysis on the oscilloscope." : "Checked the DC operating point."}${ac ? "\n3. Ran an AC sweep for the Bode plot." : ""}`,
          observations: obs.join("\n"),
          calculations: "", results: "", discussion: "", safety: "", application: "", conclusion: "", references: "",
        },
      };
    },
  });

  /* ------------------------------------------------ render */
  const engineLabel = status === "loading" ? "Loading simulator…" : status === "restarting" ? "Restarting simulator…" : live ? "Live" : "Paused";
  const errors = issues.filter((i) => i.level === "error").length;
  const saved = library.list();


  const inspector = (
    <Inspector
      part={selectedPart}
      count={selection.size}
      live={frame}
      running={live && !!frame}
      onScrubStart={editor.checkpoint}
      onProp={(key, value, record) => selectedPart && updatePart(selectedPart.id, (p) => ({ ...p, props: { ...p.props, [key]: value } }), record)}
      onLabel={(label) => selectedPart && updatePart(selectedPart.id, (p) => ({ ...p, label }), false)}
      onRotate={() => rotateSelection(1)}
      onFlip={flipSelection}
      onDelete={deleteSelection}
      onDuplicate={() => duplicate()}
      netNames={[]}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <style>{FLOW_CSS}</style>

      {/* header */}
      <header className="flex shrink-0 flex-wrap items-center gap-3 px-5 pt-4 pb-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-[26px] leading-tight">Build a Circuit, Test It</h1>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Circuit name"
            className="mt-0.5 w-72 max-w-full bg-transparent text-sm text-muted-foreground focus:text-foreground focus:outline-none"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">
            <BookOpen className="h-4 w-4" /> Lab circuits <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-[70vh] w-80 overflow-y-auto">
            {(["Circuit Analysis", "Basic Electronics", "Biomedical Electronics", "Biomedical front ends"] as const).map((course, i) => (
              <div key={course}>
                {i > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-xs text-[hsl(var(--olive))]">{course}</DropdownMenuLabel>
                {PRESETS.filter((p) => p.course === course).map((p) => (
                  <DropdownMenuItem key={p.id} onSelect={() => loadPreset(p.id)} className="flex-col items-start gap-0">
                    <span className="font-semibold">{p.title}</span>
                    <span className="text-xs text-muted-foreground">{p.objective}</span>
                  </DropdownMenuItem>
                ))}
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[hsl(var(--deep))] px-4 text-sm font-semibold text-[hsl(var(--rich))]">
            File <ChevronDown className="h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => { editor.replace({ parts: [], wires: [] }); setName("Untitled circuit"); setSavedId(undefined); }}><FilePlus2 className="mr-2 h-4 w-4" /> New blank sheet</DropdownMenuItem>
            <DropdownMenuItem onSelect={save}><Save className="mr-2 h-4 w-4" /> Save to My circuits</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setOpenDialog(true)}><FolderOpen className="mr-2 h-4 w-4" /> Open My circuits ({saved.length})</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={share}><Share2 className="mr-2 h-4 w-4" /> Copy share link</DropdownMenuItem>
            <DropdownMenuItem onSelect={exportBom}><Download className="mr-2 h-4 w-4" /> Bill of materials (.csv)</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => { setTab("netlist"); setPanelOpen(true); }}><Download className="mr-2 h-4 w-4" /> SPICE netlist (.cir)</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <button onClick={openPrompt} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[hsl(var(--deep))] px-4 text-sm font-semibold text-[hsl(var(--rich))]">
          <NotebookPen className="h-4 w-4" /> Log to notebook
        </button>
      </header>

      {/* workspace */}
      <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        <aside className="hidden w-[196px] shrink-0 overflow-hidden rounded-[20px] bg-secondary md:block" aria-label="Parts">
          <Palette placing={placing} onPick={(k) => { setPlacing((p) => (p === k ? null : k)); setTool("select"); }} />
        </aside>

        {/* phones and tablets: parts and the inspector open as sheets */}
        <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end gap-2 lg:hidden">
          {selectedPart && (
            <button onClick={() => setSheet("inspector")} className="rounded-full border border-border bg-card px-4 py-2.5 text-sm font-semibold shadow-lg">
              Edit {selectedPart.label}
            </button>
          )}
          <button onClick={() => setSheet("parts")} className="rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg md:hidden">
            {placing ? "Tap the grid to place it" : "Add a part"}
          </button>
        </div>
        <Sheet open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)}>
          <SheetContent side="bottom" className="max-h-[75dvh] overflow-y-auto rounded-t-[20px] p-0">
            <SheetHeader className="px-4 pt-4"><SheetTitle>{sheet === "parts" ? "Add a part" : "Edit part"}</SheetTitle></SheetHeader>
            {sheet === "parts" ? (
              <Palette placing={placing} onPick={(k) => { setPlacing(k); setTool("select"); setSheet(null); }} />
            ) : (
              inspector
            )}
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="relative min-h-[260px] flex-1 overflow-hidden rounded-[20px] bg-card shadow-soft">
            <Canvas
              ref={canvasRef}
              editor={editor}
              selection={selection}
              setSelection={setSelection}
              tool={tool}
              placing={placing}
              setPlacing={setPlacing}
              live={frame}
              running={live && !!frame}
              showVoltages={showVoltages}
              showCurrent={showCurrent}
              issueParts={issueParts}
              onInteract={onInteract}
            />

            {/* floating toolbar */}
            <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1 rounded-full bg-card/95 p-1 shadow-soft backdrop-blur">
              {[
                { id: "select", icon: MousePointer2, label: "Select and move (Esc)" },
                { id: "wire", icon: Spline, label: "Draw wires (W)" },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => { setTool(t.id as "select" | "wire"); setPlacing(null); }}
                  aria-pressed={tool === t.id}
                  title={t.label}
                  aria-label={t.label}
                  className={cn("grid h-8 w-8 place-items-center rounded-full", tool === t.id && !placing ? "bg-primary text-primary-foreground" : "hover:bg-secondary")}
                >
                  <t.icon className="h-4 w-4" />
                </button>
              ))}
              <span className="mx-1 h-5 w-px bg-border" />
              <button onClick={editor.undo} disabled={!editor.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo" className="grid h-8 w-8 place-items-center rounded-full hover:bg-secondary disabled:opacity-40"><Undo2 className="h-4 w-4" /></button>
              <button onClick={editor.redo} disabled={!editor.canRedo} title="Redo (Ctrl+Y)" aria-label="Redo" className="grid h-8 w-8 place-items-center rounded-full hover:bg-secondary disabled:opacity-40"><Redo2 className="h-4 w-4" /></button>
              <span className="mx-1 h-5 w-px bg-border" />
              <button onClick={() => canvasRef.current?.zoom(1.25)} title="Zoom in" aria-label="Zoom in" className="grid h-8 w-8 place-items-center rounded-full hover:bg-secondary"><ZoomIn className="h-4 w-4" /></button>
              <button onClick={() => canvasRef.current?.zoom(0.8)} title="Zoom out" aria-label="Zoom out" className="grid h-8 w-8 place-items-center rounded-full hover:bg-secondary"><ZoomOut className="h-4 w-4" /></button>
              <button onClick={() => canvasRef.current?.fit()} title="Fit to screen" aria-label="Fit to screen" className="grid h-8 w-8 place-items-center rounded-full hover:bg-secondary"><Maximize className="h-4 w-4" /></button>
            </div>

            <div className="absolute right-3 top-3 flex flex-wrap items-center justify-end gap-1 rounded-full bg-card/95 p-1 shadow-soft backdrop-blur">
              <button
                onClick={() => setLive((v) => !v)}
                aria-pressed={live}
                className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold", live ? "bg-primary text-primary-foreground" : "hover:bg-secondary")}
                title="Re-solve the circuit with ngspice every time you change it"
              >
                {status === "loading" || status === "restarting" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                {engineLabel}
              </button>
              <button onClick={() => setShowVoltages((v) => !v)} aria-pressed={showVoltages} title="Show node voltages" className={cn("inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-bold", showVoltages ? "bg-secondary text-[hsl(var(--deep))]" : "text-muted-foreground hover:bg-secondary")}>
                <Activity className="h-3.5 w-3.5" /> V
              </button>
              <button onClick={() => setShowCurrent((v) => !v)} aria-pressed={showCurrent} title="Animate current flow" className={cn("inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-bold", showCurrent ? "bg-secondary text-[hsl(var(--deep))]" : "text-muted-foreground hover:bg-secondary")}>
                <Waves className="h-3.5 w-3.5" /> I
              </button>
            </div>

            {placing && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground shadow-soft">
                Click to place a {PART[placing].name.toLowerCase()} · hold Shift to place several · Esc to stop
              </div>
            )}
            {!placing && tool === "wire" && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground shadow-soft">
                Click pins or points to draw a wire · it ends on a pin or wire · Esc to stop
              </div>
            )}
            {errors === 0 && !placing && tool !== "wire" && live && !animate && slowestFrequency(circuit) && (
              <button onClick={() => { setTab("scope"); setPanelOpen(true); setAnimate(true); if (!tran) run("tran"); }} className="absolute bottom-3 left-3 rounded-full bg-card/95 px-3.5 py-1.5 text-xs font-semibold text-[hsl(var(--deep))] shadow-soft hover:bg-secondary">
                Values shown are DC. Play the AC signals on the schematic
              </button>
            )}
            {errors > 0 && !placing && tool !== "wire" && (
              <button onClick={() => { setTab("checks"); setPanelOpen(true); }} className="absolute bottom-3 left-3 rounded-full bg-[hsl(var(--clay))] px-3.5 py-1.5 text-xs font-bold text-white shadow-soft">
                {errors} problem{errors > 1 ? "s" : ""} · see Checks
              </button>
            )}
            <button
              onClick={() => setPanelOpen((v) => !v)}
              className="absolute bottom-3 right-3 grid h-8 w-8 place-items-center rounded-full bg-card/95 shadow-soft hover:bg-secondary"
              aria-label={panelOpen ? "Hide analysis panel" : "Show analysis panel"}
            >
              {panelOpen ? <PanelBottomClose className="h-4 w-4" /> : <PanelBottomOpen className="h-4 w-4" />}
            </button>
          </div>

          {panelOpen && (
            <div className="h-[310px] shrink-0 overflow-hidden rounded-[20px] bg-secondary shadow-soft">
              <AnalysisPanel
                tab={tab}
                setTab={setTab}
                circuit={circuit}
                settings={settings}
                setSettings={setSettings}
                issues={issues}
                tran={tran}
                ac={ac}
                dc={dc}
                busy={busy}
                run={run}
                netlist={lastNetlist}
                onSelectPart={(id) => setSelection(new Set([id]))}
                animate={animate}
                setAnimate={setAnimate}
                playTime={animate && tran && playIdx !== null ? tran.x[playIdx] : null}
              />
            </div>
          )}
        </div>

        <aside className="hidden w-[280px] shrink-0 overflow-y-auto rounded-[20px] bg-secondary lg:block" aria-label="Inspector">
          {inspector}
        </aside>
      </div>

      <Dialog open={openDialog} onOpenChange={setOpenDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>My circuits</DialogTitle>
            <DialogDescription>Saved in this browser. Open one to keep working on it.</DialogDescription>
          </DialogHeader>
          {saved.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing saved yet. Use File → Save to keep a circuit here.</p>
          ) : (
            <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto">
              {saved.map((s: SavedCircuit) => (
                <li key={s.id} className="flex items-center gap-3 py-2">
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      editor.replace(s.circuit);
                      setName(s.name);
                      setSavedId(s.id);
                      setOpenDialog(false);
                      setTimeout(() => canvasRef.current?.fit(), 60);
                    }}
                  >
                    <p className="truncate font-semibold">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{s.circuit.parts.length} parts · {new Date(s.updatedAt).toLocaleDateString("en-GB")}</p>
                  </button>
                  <button
                    onClick={() => {
                      library.remove(s.id);
                      setOpenDialog(false);
                      setTimeout(() => setOpenDialog(true), 0);
                    }}
                    aria-label={`Delete ${s.name}`}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {notebookPrompt}
    </div>
  );
};

export default CircuitBuilderPage;
