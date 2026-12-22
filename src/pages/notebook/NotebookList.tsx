import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Search, Lock, Link2, Users, Globe, NotebookPen, Monitor, CircuitBoard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNotebook, notebook } from "@/notebook/store";
import { ENTRY_TYPES, isAssessed, missingRequired, weightedScore, type NotebookEntry, type Visibility } from "@/notebook/model";
import { cn } from "@/lib/utils";

const VIS_ICON: Record<Visibility, typeof Lock> = { private: Lock, link: Link2, community: Users, public: Globe };
const FILTERS = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "submitted", label: "Submitted" },
] as const;

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const NotebookList = () => {
  const navigate = useNavigate();
  const entries = useNotebook();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = entries.filter(
      (e) =>
        (filter === "all" || e.status === filter) &&
        (!q || [e.title, e.header.course, e.source?.name ?? ""].some((s) => s.toLowerCase().includes(q))),
    );
    const byCourse = new Map<string, NotebookEntry[]>();
    shown.forEach((e) => {
      const k = e.header.course.trim() || "No course yet";
      byCourse.set(k, [...(byCourse.get(k) ?? []), e]);
    });
    return [...byCourse.entries()];
  }, [entries, filter, query]);

  const newEntry = () => {
    const e = notebook.create();
    navigate(`/app/notebook/${e.id}`);
  };

  return (
    <div className="min-h-full notebook-grid">
      <header className="border-b border-border bg-background/85 backdrop-blur-sm px-6 md:px-8 py-5 sticky top-0 z-10">
        <div className="max-w-5xl flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl text-foreground">Notebook</h1>
            <p className="text-sm text-muted-foreground mt-1">
              One entry per lab session, in the standard lab-report format. Entries are private until you share them.
            </p>
          </div>
          <Button onClick={newEntry}>
            <Plus className="h-4 w-4 mr-1.5" /> New entry
          </Button>
        </div>
        <div className="max-w-5xl mt-4 flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Filter entries" className="inline-flex bg-muted border border-border rounded-md p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "text-xs px-3 py-1.5 rounded",
                  filter === f.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative w-full max-w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search entries" aria-label="Search entries" className="h-8 pl-8 text-sm bg-card" />
          </div>
        </div>
      </header>

      <main className="p-6 md:p-8 max-w-5xl space-y-8">
        {entries.length === 0 && (
          <div className="paper-card washi p-8 pt-10 max-w-xl">
            <NotebookPen className="h-5 w-5 text-primary mb-3" />
            <h2 className="text-xl text-foreground">Your notebook is empty</h2>
            <p className="text-sm text-muted-foreground mt-2">
              Run a simulation or build a circuit, and simie will offer to start an entry with your readings already filled in.
              You can also start a blank entry for a lab you did on the bench.
            </p>
            <div className="flex gap-2 mt-5">
              <Button onClick={() => navigate("/app/simulations/patient-monitor")}>Open a simulation</Button>
              <Button variant="outline" onClick={newEntry}>Start a blank entry</Button>
            </div>
          </div>
        )}

        {entries.length > 0 && groups.length === 0 && (
          <p className="text-sm text-muted-foreground">No entries match. Clear the search or switch the filter to All.</p>
        )}

        {groups.map(([course, list]) => (
          <section key={course} aria-label={course}>
            <h2 className="accent-italic text-base text-foreground mb-2">{course}</h2>
            <ul className="paper-card divide-y divide-border">
              {list.map((e) => {
                const VisIcon = VIS_ICON[e.visibility];
                const SrcIcon = e.source?.kind === "circuit" ? CircuitBoard : e.source ? Monitor : NotebookPen;
                const missing = missingRequired(e).length;
                return (
                  <li key={e.id}>
                    <Link to={`/app/notebook/${e.id}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-3 hover-tint">
                      <SrcIcon className="h-4 w-4 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="text-sm text-foreground truncate">
                          {e.header.labNo && <span className="text-muted-foreground font-mono mr-2">Lab {e.header.labNo}</span>}
                          {e.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {ENTRY_TYPES.find((t) => t.id === e.type)?.label} · updated {fmt(e.updatedAt)}
                          {e.status === "draft" && missing > 0 && ` · ${missing} required left`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        {e.status === "submitted" && isAssessed(e) && (
                          <span className="font-mono text-foreground" title="Self-assessed weighted score">{weightedScore(e.scores)}%</span>
                        )}
                        <span
                          className={cn(
                            "px-2 py-0.5 rounded",
                            e.status === "draft" ? "bg-blue-tint text-secondary-foreground" : "bg-accent text-accent-foreground",
                          )}
                        >
                          {e.status === "draft" ? "Draft" : `Submitted · v${e.version}`}
                        </span>
                        <VisIcon className="h-3.5 w-3.5 text-muted-foreground" aria-label={e.visibility} />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
};

export default NotebookList;
