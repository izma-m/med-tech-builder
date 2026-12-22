import { Link } from "react-router-dom";
import { Award } from "lucide-react";
import { useNotebook } from "@/notebook/store";
import { computeAttainment, ENTRY_TYPES, isAssessed, weightedScore } from "@/notebook/model";
import { fromSet, plosFor } from "@/data/plos";
import { usePloSet } from "@/lib/settings";
import { cn } from "@/lib/utils";

const Progress = () => {
  const entries = useNotebook();
  const ploSet = usePloSet();
  const submitted = entries.filter((e) => e.status === "submitted");
  const drafts = entries.length - submitted.length;
  const scored = submitted.filter(isAssessed);
  const avg = scored.length ? Math.round(scored.reduce((s, e) => s + weightedScore(e.scores), 0) / scored.length) : null;
  const attainment = computeAttainment(entries);

  const badges = [
    { name: "First page", desc: "Submit your first notebook entry", earned: submitted.length >= 1 },
    { name: "Steady hand", desc: "Submit five entries", earned: submitted.length >= 5 },
    { name: "Fault finder", desc: "Log a session where you injected a device fault", earned: submitted.some((e) => /fault/i.test(e.sections.procedure)) },
    { name: "Circuit architect", desc: "Submit an entry from the circuit builder", earned: submitted.some((e) => e.source?.kind === "circuit") },
    { name: "Open notebook", desc: "Make an entry public", earned: entries.some((e) => e.visibility === "public") },
  ];

  return (
    <div className="min-h-full notebook-grid">
      <header className="border-b border-border bg-background/85 backdrop-blur-sm px-6 md:px-8 py-5">
        <h1 className="text-3xl text-foreground">Progress</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Calculated from your submitted notebook entries and your self-assessment. Using the{" "}
          {ploSet === "B" ? "11 PLOs for batch 2025 onwards" : "12 PLOs for batches up to 2024"}; change your batch year in{" "}
          <Link to="/app/settings" className="text-primary hover:underline">Settings</Link>.
        </p>
      </header>

      <main className="p-6 md:p-8 max-w-5xl space-y-8">
        <section className="grid grid-cols-3 gap-4 max-w-xl">
          {[
            ["Submitted", String(submitted.length)],
            ["Drafts", String(drafts)],
            ["Average score", avg === null ? "—" : `${avg}%`],
          ].map(([label, value]) => (
            <div key={label} className="paper-card px-4 py-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-2xl font-accent text-foreground mt-0.5">{value}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="plo-h" className="paper-card p-6">
          <h2 id="plo-h" className="text-xl text-foreground">PLO attainment</h2>
          <p className="text-xs text-muted-foreground mt-1 mb-5">
            Bar = average self-assessed score on the rubric rows linked to that PLO. Evidence = submitted entries with a filled
            section that supports it. Some PLOs, such as ethics and teamwork, show evidence only; they are scored by your instructors.
          </p>
          <ul className="space-y-3">
            {plosFor(ploSet).map((p) => {
              const a = attainment.find((x) => x.plo === fromSet(p.n, ploSet))!;
              return (
                <li key={p.n} className="grid grid-cols-[minmax(0,15rem)_1fr_auto] items-center gap-4">
                  <span className="text-sm text-foreground truncate" title={p.title}>
                    <span className="font-mono text-muted-foreground mr-2">{String(p.n).padStart(2, "0")}</span>
                    {p.title}
                  </span>
                  <div className="h-2 rounded-full bg-muted overflow-hidden" aria-hidden={a.attainment === null}>
                    {a.attainment !== null && (
                      <div className="h-full rounded-full bg-primary" style={{ width: `${a.attainment}%` }} />
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground w-36 text-right">
                    {a.attainment !== null && <span className="font-mono text-foreground mr-2">{a.attainment}%</span>}
                    {a.evidence} {a.evidence === 1 ? "entry" : "entries"}
                  </span>
                </li>
              );
            })}
          </ul>
          {submitted.length === 0 && (
            <p className="text-sm text-muted-foreground mt-5">
              Nothing to show yet. Submit an entry from your{" "}
              <Link to="/app/notebook" className="text-primary hover:underline">notebook</Link> to see your first bars.
            </p>
          )}
        </section>

        <section aria-labelledby="log-h" className="paper-card overflow-hidden">
          <h2 id="log-h" className="text-xl text-foreground px-6 pt-5 pb-3">Lab log</h2>
          {submitted.length === 0 ? (
            <p className="px-6 pb-5 text-sm text-muted-foreground">Submitted entries are listed here with their score.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-border bg-muted/50 text-xs text-muted-foreground">
                  <th className="text-left font-normal px-6 py-2">Date</th>
                  <th className="text-left font-normal px-6 py-2">Entry</th>
                  <th className="text-left font-normal px-6 py-2">Type</th>
                  <th className="text-right font-normal px-6 py-2">Score</th>
                </tr>
              </thead>
              <tbody>
                {submitted.map((e) => (
                  <tr key={e.id} className="border-b border-border last:border-0">
                    <td className="px-6 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(e.submittedAt!).toLocaleDateString("en-GB")}
                    </td>
                    <td className="px-6 py-2.5">
                      <Link to={`/app/notebook/${e.id}`} className="text-foreground hover:text-primary">{e.title}</Link>
                    </td>
                    <td className="px-6 py-2.5 text-xs text-muted-foreground">{ENTRY_TYPES.find((t) => t.id === e.type)?.label}</td>
                    <td className="px-6 py-2.5 text-right font-mono">{weightedScore(e.scores)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section aria-labelledby="badge-h" className="pb-8">
          <h2 id="badge-h" className="text-xl text-foreground mb-3">Badges</h2>
          <ul className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {badges.map((b) => (
              <li key={b.name} className={cn("paper-card p-4 text-center", !b.earned && "opacity-50")}>
                <Award className={cn("h-5 w-5 mx-auto mb-2", b.earned ? "text-primary" : "text-muted-foreground")} />
                <p className="text-sm text-foreground">{b.name}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{b.desc}</p>
                <span className="sr-only">{b.earned ? "Earned" : "Not earned yet"}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
};

export default Progress;
