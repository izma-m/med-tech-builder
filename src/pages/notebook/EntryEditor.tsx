import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, Plus, Trash2, Monitor, CircuitBoard, Lock, Link2, Users, Globe, X, History } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { notebook, useEntry } from "@/notebook/store";
import {
  CLO_LEVELS, ENTRY_TYPES, RUBRIC, SECTIONS, VISIBILITY, evidencedPlos, isAssessed, missingRequired, weightedScore,
  type CloDomain, type NotebookEntry, type Visibility,
} from "@/notebook/model";
import { fromSet, plosFor, ploLabel, toSet } from "@/data/plos";
import { usePloSet, useSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

const VIS_ICON: Record<Visibility, typeof Lock> = { private: Lock, link: Link2, community: Users, public: Globe };

/** Textarea that grows with its content, written on ruled paper. */
const Lined = ({
  id, value, onChange, placeholder, minRows = 3,
}: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; minRows?: number }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, minRows * 28)}px`;
  }, [value, minRows]);
  return (
    <textarea
      id={id}
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full resize-none bg-transparent text-[15px] text-foreground leading-[28px] pl-14 pr-4 pt-[3px] ruled-paper rounded-sm border border-transparent focus:border-border focus:outline-none placeholder:text-muted-foreground/70"
      style={{ minHeight: minRows * 28 }}
    />
  );
};

const sameContent = (a: NotebookEntry, b?: NotebookEntry["history"][number]) =>
  !!b && JSON.stringify(a.sections) === JSON.stringify(b.sections) && JSON.stringify(a.scores) === JSON.stringify(b.scores);

const EntryEditor = () => {
  const { entryId } = useParams();
  const navigate = useNavigate();
  const stored = useEntry(entryId);
  const me = useSettings();
  const ploSet = usePloSet();

  const [entry, setEntry] = useState<NotebookEntry | undefined>(stored);
  const [saveState, setSaveState] = useState<"saved" | "saving">("saved");
  const [confirmPublic, setConfirmPublic] = useState<Visibility | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const loadedId = useRef<string | undefined>(undefined);
  const skipSave = useRef(false);

  // Load once per entry id; after that the editor owns the copy and autosaves it.
  useEffect(() => {
    if (stored && loadedId.current !== stored.id) {
      loadedId.current = stored.id;
      skipSave.current = true;
      setEntry(stored);
    }
  }, [stored]);

  useEffect(() => {
    if (!entry || loadedId.current !== entry.id) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    setSaveState("saving");
    const t = setTimeout(() => {
      const { id, history, version, status, submittedAt, createdAt, ...rest } = entry;
      void history; void version; void status; void submittedAt; void createdAt;
      notebook.update(id, rest);
      setSaveState("saved");
    }, 500);
    return () => clearTimeout(t);
  }, [entry]);

  const missing = useMemo(() => (entry ? missingRequired(entry) : []), [entry]);
  const plosB = useMemo(() => (entry ? evidencedPlos(entry) : []), [entry]);

  if (!entry) {
    return (
      <div className="p-8 max-w-xl">
        <h1 className="text-2xl text-foreground">This entry isn't in your notebook</h1>
        <p className="text-sm text-muted-foreground mt-2">It may have been deleted, or it was saved in a different browser.</p>
        <Button className="mt-4" onClick={() => navigate("/app/notebook")}>Back to notebook</Button>
      </div>
    );
  }

  const set = (patch: Partial<NotebookEntry>) => setEntry((e) => (e ? { ...e, ...patch } : e));
  const setSection = (k: keyof NotebookEntry["sections"], v: string) => set({ sections: { ...entry.sections, [k]: v } });
  const setHeader = (k: keyof NotebookEntry["header"], v: string) => set({ header: { ...entry.header, [k]: v } });
  const setClo = (patch: Partial<NotebookEntry["clo"]>) => set({ clo: { ...entry.clo, ...patch } });

  const last = entry.history[entry.history.length - 1];
  const changedSinceSubmit = entry.status === "submitted" && !sameContent(entry, last);
  const assessed = isAssessed(entry);
  const score = weightedScore(entry.scores);

  const chooseVisibility = (v: Visibility) => {
    if (v === "public" && entry.visibility !== "public") setConfirmPublic(v);
    else set({ visibility: v });
  };

  const submit = () => {
    if (missing.length || !assessed) {
      setShowErrors(true);
      const parts = [];
      if (missing.length) parts.push(`fill in ${missing.map((m) => m.title.toLowerCase()).join(", ")}`);
      if (!assessed) parts.push("score every row of the self-assessment");
      toast.error(`To submit, ${parts.join(" and ")}.`);
      return;
    }
    notebook.update(entry.id, { ...entry });
    const done = notebook.submit(entry.id);
    if (done) {
      setEntry(done);
      setShowErrors(false);
      toast.success(`Submitted as version ${done.version}. Your progress is updated.`);
    }
  };

  const toggleClOPlo = (nInSet: number) => {
    const b = fromSet(nInSet, ploSet);
    const has = entry.clo.plos.includes(b);
    setClo({ plos: has ? entry.clo.plos.filter((p) => p !== b) : [...entry.clo.plos, b] });
  };
  const cloPlosInSet = toSet(entry.clo.plos, ploSet);
  const VisIcon = VIS_ICON[entry.visibility];

  return (
    <div className="min-h-full bg-background">
      {/* Top bar */}
      <header className="sticky top-0 z-20 h-14 border-b border-border bg-card/95 backdrop-blur-sm flex items-center gap-3 px-4">
        <Button variant="ghost" size="icon" asChild aria-label="Back to notebook">
          <Link to="/app/notebook"><ArrowLeft className="h-5 w-5" /></Link>
        </Button>
        <div className="flex-1 min-w-0">
          <p className="accent-italic text-[11px] text-muted-foreground leading-none">Notebook entry</p>
          <p className="text-sm text-foreground truncate mt-0.5">{entry.title || "Untitled lab entry"}</p>
        </div>
        <span className="hidden sm:inline text-xs text-muted-foreground" aria-live="polite">
          {saveState === "saving" ? "Saving…" : "Saved"}
        </span>
        <span
          className={cn(
            "hidden sm:inline text-xs px-2 py-0.5 rounded",
            entry.status === "draft" ? "bg-blue-tint text-secondary-foreground" : "bg-accent text-accent-foreground",
          )}
        >
          {entry.status === "draft" ? "Draft" : changedSinceSubmit ? `v${entry.version} · edited` : `Submitted · v${entry.version}`}
        </span>
        <Select value={entry.visibility} onValueChange={(v) => chooseVisibility(v as Visibility)}>
          <SelectTrigger className="w-[132px] h-8 text-xs" aria-label="Who can see this entry" title={VISIBILITY.find((v) => v.id === entry.visibility)?.hint}>
            <VisIcon className="h-3.5 w-3.5 mr-1" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VISIBILITY.map((v) => (
              <SelectItem key={v.id} value={v.id} className="text-xs" title={v.hint}>
                {v.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" onClick={submit} disabled={entry.status === "submitted" && !changedSinceSubmit}>
          <Check className="h-4 w-4 mr-1" />
          {entry.status === "draft" ? "Submit" : `Submit v${entry.version + 1}`}
        </Button>
      </header>

      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 grid grid-cols-1 xl:grid-cols-[1fr_220px] gap-8">
        {/* The page */}
        <article className="paper-card p-6 md:p-10 space-y-8 min-w-0">
          {/* Title + type */}
          <div className="space-y-4">
            <label htmlFor="title" className="sr-only">Entry title</label>
            <input
              id="title"
              value={entry.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="Title of the experiment"
              className="w-full bg-transparent text-3xl font-accent text-foreground border-b border-border pb-2 focus:outline-none focus:border-secondary-foreground"
            />
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Entry type">
              {ENTRY_TYPES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={entry.type === t.id}
                  title={t.hint}
                  onClick={() => set({ type: t.id })}
                  className={cn(
                    "text-xs px-3 py-1.5 rounded-md border",
                    entry.type === t.id ? "border-primary bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:bg-accent",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Header block, like the top of a lab manual page */}
          <section aria-label="Lab details" className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
            {([
              ["course", "Course code and title", "BME-301 Biomedical Instrumentation"],
              ["labNo", "Lab session no.", "4"],
              ["date", "Date", ""],
              ["instructor", "Instructor", "Optional"],
            ] as const).map(([k, label, ph]) => (
              <div key={k} className={k === "course" ? "col-span-2" : ""}>
                <label htmlFor={`h-${k}`} className="text-xs text-muted-foreground">{label}</label>
                <Input
                  id={`h-${k}`}
                  type={k === "date" ? "date" : "text"}
                  value={entry.header[k]}
                  placeholder={ph}
                  onChange={(e) => setHeader(k, e.target.value)}
                  className="field-underline h-9 text-sm"
                />
              </div>
            ))}
            <div className="col-span-2">
              <p className="text-xs text-muted-foreground">Student</p>
              <p className="text-sm text-foreground border-b border-border h-9 flex items-center">{me.name}</p>
            </div>
            <div className="col-span-2">
              <p className="text-xs text-muted-foreground">Batch · PLO set</p>
              <p className="text-sm text-foreground border-b border-border h-9 flex items-center">
                {me.batchYear} · {ploSet === "B" ? "11 PLOs (2025 onwards)" : "12 PLOs (to 2024)"}
              </p>
            </div>
          </section>

          {entry.source && (
            <section className="rounded-md border border-border bg-blue-tint/50 p-4 flex gap-3">
              {entry.source.kind === "circuit" ? (
                <CircuitBoard className="h-4 w-4 text-secondary-foreground mt-0.5" />
              ) : (
                <Monitor className="h-4 w-4 text-secondary-foreground mt-0.5" />
              )}
              <div className="text-sm">
                <p className="text-foreground">From {entry.source.kind === "circuit" ? "circuit" : "simulation"}: {entry.source.name}</p>
                <p className="text-muted-foreground text-xs mt-0.5">{entry.source.summary}</p>
              </div>
            </section>
          )}

          {/* CLO block (optional in v1) */}
          <section aria-labelledby="clo-h" className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 id="clo-h" className="text-lg text-foreground">Course learning outcome</h2>
              <span className="text-xs text-muted-foreground">Optional</span>
            </div>
            <Input
              value={entry.clo.statement}
              onChange={(e) => setClo({ statement: e.target.value })}
              placeholder="Copy the CLO from your lab manual, e.g. Construct an instrumentation amplifier to acquire ECG"
              aria-label="CLO statement"
              className="field-underline text-sm"
            />
            <div className="flex flex-wrap gap-3">
              <Select value={entry.clo.domain || undefined} onValueChange={(v) => setClo({ domain: v as CloDomain, level: "" })}>
                <SelectTrigger className="w-[160px] h-8 text-xs" aria-label="Learning domain"><SelectValue placeholder="Domain" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cognitive" className="text-xs">Cognitive</SelectItem>
                  <SelectItem value="psychomotor" className="text-xs">Psychomotor</SelectItem>
                  <SelectItem value="affective" className="text-xs">Affective</SelectItem>
                </SelectContent>
              </Select>
              <Select value={entry.clo.level || undefined} onValueChange={(v) => setClo({ level: v })} disabled={!entry.clo.domain}>
                <SelectTrigger className="w-[210px] h-8 text-xs" aria-label="Taxonomy level"><SelectValue placeholder="Taxonomy level" /></SelectTrigger>
                <SelectContent>
                  {entry.clo.domain && CLO_LEVELS[entry.clo.domain].map((l) => (
                    <SelectItem key={l} value={l} className="text-xs">{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-1.5" aria-label="Mapped PLOs">
              {plosFor(ploSet).map((p) => {
                const on = cloPlosInSet.includes(p.n);
                return (
                  <button
                    key={p.n}
                    onClick={() => toggleClOPlo(p.n)}
                    aria-pressed={on}
                    title={p.title}
                    className={cn(
                      "text-[11px] font-mono px-2 py-1 rounded border",
                      on ? "border-secondary-foreground bg-blue-tint text-secondary-foreground" : "border-border text-muted-foreground hover:bg-muted",
                    )}
                  >
                    PLO {p.n}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Readings */}
          <section aria-labelledby="readings-h" className="space-y-3">
            <h2 id="readings-h" className="text-lg text-foreground">Readings</h2>
            {entry.readings.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="font-normal py-1.5 pr-2">Quantity</th>
                    <th className="font-normal py-1.5 pr-2 w-32">Value</th>
                    <th className="font-normal py-1.5 pr-2 w-28">Unit</th>
                    <th className="w-8"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody>
                  {entry.readings.map((r, i) => (
                    <tr key={i} className="border-b border-border/60">
                      {(["label", "value", "unit"] as const).map((k) => (
                        <td key={k} className="pr-2">
                          <input
                            value={r[k]}
                            aria-label={`${k} ${i + 1}`}
                            onChange={(e) => {
                              const readings = entry.readings.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x));
                              set({ readings });
                            }}
                            className={cn("w-full bg-transparent py-1.5 focus:outline-none", k !== "label" && "font-mono")}
                          />
                        </td>
                      ))}
                      <td>
                        <button
                          onClick={() => set({ readings: entry.readings.filter((_, j) => j !== i) })}
                          className="text-muted-foreground hover:text-destructive p-1"
                          aria-label={`Remove reading ${i + 1}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => set({ readings: [...entry.readings, { label: "", value: "", unit: "" }] })}
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> Add reading
            </Button>
          </section>

          {/* Standard sections */}
          {SECTIONS.map((s) => {
            const empty = !entry.sections[s.key].trim();
            const flag = s.required && empty && showErrors;
            return (
              <section key={s.key} id={`sec-${s.key}`} aria-labelledby={`${s.key}-h`} className="space-y-2 scroll-mt-20">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 id={`${s.key}-h`} className="text-lg text-foreground">
                    <label htmlFor={`f-${s.key}`}>{s.title}</label>
                  </h2>
                  <span className={cn("text-xs", flag ? "text-destructive" : "text-muted-foreground")}>
                    {s.required ? (flag ? "Needed to submit" : "Required") : "Optional"}
                  </span>
                </div>
                <Lined
                  id={`f-${s.key}`}
                  value={entry.sections[s.key]}
                  onChange={(v) => setSection(s.key, v)}
                  placeholder={s.prompt}
                  minRows={s.key === "procedure" || s.key === "observations" ? 5 : 3}
                />
              </section>
            );
          })}

          {/* Self-assessment */}
          <section aria-labelledby="rubric-h" className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 id="rubric-h" className="text-lg text-foreground">Self-assessment</h2>
              <span className="text-sm text-foreground">
                Weighted score <span className="font-mono">{assessed ? `${score}%` : "—"}</span>
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Score yourself honestly from 0 to 4 on each row. The score feeds your PLO progress; it is never shown publicly.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-border">
                <thead>
                  <tr className="bg-muted text-muted-foreground">
                    <th className="text-left font-normal p-2 w-44">Criterion</th>
                    {[0, 1, 2, 3, 4].map((n) => (
                      <th key={n} className="font-normal p-2 text-center">{n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {RUBRIC.map((c) => {
                    const unscored = showErrors && typeof entry.scores[c.id] !== "number";
                    return (
                      <tr key={c.id} className="border-t border-border" role="radiogroup" aria-label={c.title}>
                        <th scope="row" className={cn("text-left font-normal p-2 align-top", unscored && "text-destructive")}>
                          <span className="text-foreground text-[13px]">{c.title}</span>
                          <span className="block text-muted-foreground font-mono mt-0.5">{c.weight}% · {ploLabel(toSet([c.plo], ploSet)[0], ploSet).split(" · ")[0]}</span>
                        </th>
                        {c.levels.map((desc, n) => {
                          const on = entry.scores[c.id] === n;
                          return (
                            <td key={n} className="p-1 align-top">
                              <button
                                role="radio"
                                aria-checked={on}
                                onClick={() => set({ scores: { ...entry.scores, [c.id]: n } })}
                                className={cn(
                                  "w-full h-full min-h-[52px] rounded p-1.5 text-left leading-snug border",
                                  on ? "border-primary bg-accent text-accent-foreground" : "border-transparent text-muted-foreground hover:bg-muted",
                                )}
                              >
                                {desc}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Footer: PLOs + danger */}
          <section className="border-t border-border pt-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs text-muted-foreground mb-2">This entry gives evidence for</p>
              <div className="flex flex-wrap gap-1.5">
                {toSet(plosB, ploSet).map((n) => (
                  <span key={n} className="text-[11px] px-2 py-1 rounded bg-muted text-foreground" title={ploLabel(n, ploSet)}>
                    {ploLabel(n, ploSet)}
                  </span>
                ))}
                {plosB.length === 0 && <span className="text-xs text-muted-foreground">Nothing yet. Fill in a section to start.</span>}
              </div>
            </div>
            <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4 mr-1" /> Delete entry
            </Button>
          </section>
        </article>

        {/* Outline */}
        <aside className="hidden xl:block">
          <nav className="sticky top-20 space-y-4 text-xs" aria-label="Entry outline">
            <div>
              <p className="accent-italic text-sm text-foreground mb-2">Sections</p>
              <ul className="space-y-1">
                {SECTIONS.map((s) => {
                  const done = !!entry.sections[s.key].trim();
                  return (
                    <li key={s.key}>
                      <a href={`#sec-${s.key}`} className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
                        <span
                          className={cn(
                            "h-3.5 w-3.5 rounded-sm border grid place-items-center",
                            done ? "bg-primary border-primary text-primary-foreground" : "border-border",
                          )}
                        >
                          {done && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className={cn(done && "text-foreground")}>{s.title}</span>
                        {s.required && !done && <span className="text-[10px] text-secondary-foreground">req.</span>}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
            {entry.history.length > 0 && (
              <div>
                <p className="accent-italic text-sm text-foreground mb-2 flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5" /> Versions
                </p>
                <ul className="space-y-1 text-muted-foreground">
                  {[...entry.history].reverse().map((h) => (
                    <li key={h.version} className="font-mono">
                      v{h.version} · {new Date(h.submittedAt).toLocaleDateString("en-GB")} · {weightedScore(h.scores)}%
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </nav>
        </aside>
      </div>

      <AlertDialog open={!!confirmPublic} onOpenChange={(o) => !o && setConfirmPublic(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make this entry public?</AlertDialogTitle>
            <AlertDialogDescription>
              Anyone can read it and it appears on your profile. Before you publish, remove any real patient data, and don't
              paste large parts of your lab manual. Your self-assessment scores stay private.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current setting</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                set({ visibility: "public" });
                setConfirmPublic(null);
              }}
            >
              Make public
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{entry.title}"?</AlertDialogTitle>
            <AlertDialogDescription>
              The entry and all its versions are removed, and your progress is recalculated without it. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep entry</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                notebook.remove(entry.id);
                toast.success("Entry deleted");
                navigate("/app/notebook");
              }}
            >
              Delete entry
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default EntryEditor;
