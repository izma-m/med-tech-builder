import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, Bell, ChevronRight, Play, NotebookPen, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import EcgMachineIcon from "@/components/EcgMachineIcon";
import { CATEGORIES, searchCategories } from "@/data/devices";
import { useNotebook } from "@/notebook/store";
import { missingRequired } from "@/notebook/model";
import { useSettings, firstName, initials } from "@/lib/settings";

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const Dashboard = () => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const me = useSettings();
  const entries = useNotebook();
  const drafts = entries.filter((e) => e.status === "draft").slice(0, 3);
  const recent = entries.filter((e) => e.status === "submitted").slice(0, 3);
  const results = searchCategories(query);

  return (
    <div className="min-h-full flex flex-col notebook-grid">
      <header className="h-16 border-b border-border bg-background/85 backdrop-blur-sm flex items-center justify-between gap-4 px-6 shrink-0 sticky top-0 z-10">
        <div className="relative w-full max-w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search devices, e.g. ECG, ventilator"
            aria-label="Search devices"
            className="pl-10 bg-card"
          />
        </div>
        <div className="flex items-center gap-4">
          <button className="text-muted-foreground hover:text-foreground transition-colors" aria-label="Notifications">
            <Bell className="h-5 w-5" />
          </button>
          <Link
            to="/app/profile"
            className="w-9 h-9 rounded-full border border-border bg-accent grid place-items-center text-sm text-accent-foreground"
            aria-label="Your profile"
          >
            {initials(me)}
          </Link>
        </div>
      </header>

      <main className="flex-1 p-6 md:p-8 space-y-10 max-w-5xl w-full">
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl text-foreground">Welcome back, {firstName(me)}</h1>
            <p className="text-sm text-muted-foreground mt-1">Pick up a simulation, or finish a page in your notebook.</p>
          </div>
          <div className="flex gap-6">
            <p className="meta-field"><span>No.</span><span>{entries.length + 1}</span></p>
            <p className="meta-field"><span>Date</span><span>{new Date().toLocaleDateString("en-GB")}</span></p>
          </div>
        </section>

        {drafts.length > 0 && (
          <section aria-labelledby="drafts-h">
            <h2 id="drafts-h" className="accent-italic text-lg text-foreground mb-3">Drafts to finish</h2>
            <ul className="paper-card divide-y divide-border">
              {drafts.map((d) => {
                const missing = missingRequired(d).length;
                return (
                  <li key={d.id}>
                    <Link to={`/app/notebook/${d.id}`} className="flex items-center gap-4 px-5 py-3 hover-tint">
                      <NotebookPen className="h-4 w-4 text-primary shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-foreground truncate">{d.title}</p>
                        <p className="text-xs text-muted-foreground">
                          Started {shortDate(d.createdAt)} · {missing === 0 ? "ready to submit" : `${missing} required section${missing > 1 ? "s" : ""} left`}
                        </p>
                      </div>
                      <span className="text-xs text-primary">Continue writing</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section>
          <div className="paper-card washi p-6 pt-8 flex items-center justify-between gap-6">
            <div className="flex-1">
              <p className="accent-italic text-xs text-primary">featured experiment</p>
              <h2 className="text-xl text-foreground mt-1">Patient monitor under four clinical scenarios</h2>
              <p className="text-sm text-muted-foreground mt-1 mb-4 max-w-md">
                Change heart rate, SpO₂ and blood pressure, then watch five live traces respond to V-tach, apnea and hypoxia.
              </p>
              <Button onClick={() => navigate("/app/simulations/patient-monitor")}>
                <Play className="h-4 w-4 mr-2" /> Start experiment
              </Button>
            </div>
            <div className="hidden md:flex w-40 h-32 items-center justify-center border border-border rounded-md bg-accent/40 p-2">
              <EcgMachineIcon className="w-full h-full text-primary" />
            </div>
          </div>
        </section>

        <section aria-labelledby="cat-h">
          <div className="flex items-baseline justify-between mb-4">
            <h2 id="cat-h" className="accent-italic text-lg text-foreground">Devices by function</h2>
            <Link to="/app/simulations" className="text-xs text-primary hover:underline">Open the full library</Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {results.map((cat) => (
              <div key={cat.id} className="paper-card p-5">
                <div className="flex items-center gap-3 mb-3 pb-3 border-b border-border">
                  <cat.icon className="h-4 w-4 text-primary" strokeWidth={1.5} />
                  <h3 className="accent-italic text-foreground">{cat.title}</h3>
                </div>
                <ul className="space-y-0.5">
                  {cat.items.map((d) => (
                    <li key={d.slug}>
                      <Link
                        to={`/app/simulations/${d.slug}`}
                        className="flex items-center justify-between px-2 py-1.5 rounded hover-tint group"
                      >
                        <div>
                          <p className="text-sm text-foreground group-hover:text-primary">{d.name}</p>
                          <p className="text-[11px] text-muted-foreground">{d.available ? d.desc : `${d.desc} · on the bench`}</p>
                        </div>
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {results.length === 0 && (
              <div className="col-span-full paper-card p-8 text-center">
                <p className="text-sm text-muted-foreground">
                  No devices match "{query}". Try a device name such as ECG or a function such as monitoring.
                </p>
              </div>
            )}
          </div>
          {!query && <p className="sr-only">{CATEGORIES.length} categories</p>}
        </section>

        <section aria-labelledby="recent-h" className="pb-8">
          <div className="flex items-baseline justify-between mb-3">
            <h2 id="recent-h" className="accent-italic text-lg text-foreground">Recent notebook entries</h2>
            <Link to="/app/notebook" className="text-xs text-primary hover:underline">Open notebook</Link>
          </div>
          {recent.length === 0 ? (
            <div className="paper-card p-6 text-sm text-muted-foreground">
              Your submitted entries will appear here. Run a simulation and simie will offer to start one for you.
            </div>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {recent.map((e) => (
                <li key={e.id}>
                  <Link to={`/app/notebook/${e.id}`} className="paper-card p-4 block hover-tint h-full">
                    <FileText className="h-4 w-4 text-secondary-foreground mb-2" />
                    <p className="text-sm text-foreground">{e.title}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {e.header.course || "No course"} · v{e.version} · {shortDate(e.submittedAt ?? e.updatedAt)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
};

export default Dashboard;
