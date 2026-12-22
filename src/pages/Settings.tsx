import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { settings, useSettings, usePloSet } from "@/lib/settings";

const YEARS = Array.from({ length: 10 }, (_, i) => new Date().getFullYear() + 1 - i);

const Row = ({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor?: string }) => (
  <div className="flex items-center justify-between gap-6 py-3">
    <div>
      <label htmlFor={htmlFor} className="text-sm text-foreground">{label}</label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
    {children}
  </div>
);

const SettingsPage = () => {
  const s = useSettings();
  const ploSet = usePloSet();

  return (
    <div className="min-h-full notebook-grid">
      <header className="border-b border-border bg-background/85 backdrop-blur-sm px-6 md:px-8 py-5">
        <h1 className="text-3xl text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Changes save as you make them.</p>
      </header>

      <main className="p-6 md:p-8 max-w-2xl space-y-6">
        <section className="paper-card p-6" aria-labelledby="profile-h">
          <h2 id="profile-h" className="text-lg text-foreground mb-2">Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {([
              ["name", "Full name", "Jane Doe"],
              ["email", "Email", "you@university.edu"],
              ["university", "University", "e.g. NED University"],
              ["department", "Department", "Biomedical Engineering"],
            ] as const).map(([k, label, ph]) => (
              <div key={k}>
                <label htmlFor={`s-${k}`} className="text-xs text-muted-foreground">{label}</label>
                <Input
                  id={`s-${k}`}
                  value={s[k]}
                  placeholder={ph}
                  onChange={(e) => settings.set({ [k]: e.target.value })}
                  className="field-underline text-sm"
                />
              </div>
            ))}
          </div>
        </section>

        <section className="paper-card p-6" aria-labelledby="ob-h">
          <h2 id="ob-h" className="text-lg text-foreground">Outcome-based education</h2>
          <div className="divide-y divide-border">
            <Row
              label="Batch year"
              hint={ploSet === "B" ? "Uses PEC's 11 PLOs (batch 2025 onwards)" : "Uses PEC's 12 PLOs (batches up to 2024)"}
            >
              <Select value={String(s.batchYear)} onValueChange={(v) => settings.set({ batchYear: Number(v) })}>
                <SelectTrigger className="w-28 h-8 text-sm" aria-label="Batch year"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {YEARS.map((y) => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
            <Row label="Notebook prompts" hint="Offer to start an entry when you leave a simulation or circuit" htmlFor="s-prompts">
              <Switch id="s-prompts" checked={s.notebookPrompts} onCheckedChange={(v) => settings.set({ notebookPrompts: v })} />
            </Row>
          </div>
        </section>

        <section className="paper-card p-6" aria-labelledby="ap-h">
          <h2 id="ap-h" className="text-lg text-foreground">Appearance</h2>
          <div className="divide-y divide-border">
            <Row label="Night notebook" hint="Dark paper, pale ink" htmlFor="s-dark">
              <Switch id="s-dark" checked={s.theme === "dark"} onCheckedChange={(v) => settings.set({ theme: v ? "dark" : "light" })} />
            </Row>
          </div>
        </section>
      </main>
    </div>
  );
};

export default SettingsPage;
