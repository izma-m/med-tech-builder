import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { GROUPS, type PartDef } from "@/circuit/parts";
import { LIBRARY } from "@/circuit/parts-b";
import { cn } from "@/lib/utils";

export const Thumb = ({ def, size = 44 }: { def: PartDef; size?: number }) => {
  const [bx, by, bw, bh] = def.box;
  const pad = 8;
  const vb = `${bx - pad} ${by - pad} ${bw + pad * 2} ${bh + pad * 2}`;
  return (
    <svg viewBox={vb} width={size} height={size * 0.75} aria-hidden="true" className="shrink-0 text-[hsl(var(--deep))]">
      <g fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {def.symbol({ id: "t", kind: def.kind, label: "", x: 0, y: 0, rot: 0, props: def.defaults })}
      </g>
    </svg>
  );
};

const Palette = ({ placing, onPick }: { placing: string | null; onPick: (kind: string) => void }) => {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    return GROUPS.map((g) => ({
      ...g,
      items: LIBRARY.filter((d) => d.group === g.id && (!s || `${d.name} ${d.blurb} ${d.tags ?? ""}`.toLowerCase().includes(s))),
    })).filter((g) => g.items.length);
  }, [q]);

  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a part"
            aria-label="Find a part"
            className="h-9 w-full rounded-full border border-border bg-card pl-8 pr-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {groups.map((g) => (
          <section key={g.id} className="mb-3" aria-label={g.label}>
            <h3 className="px-2 pb-1 font-sans text-[11px] font-bold text-[hsl(var(--olive))]">{g.label}</h3>
            <ul className="grid grid-cols-2 gap-1">
              {g.items.map((d) => (
                <li key={d.kind}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-simie-part", d.kind);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => onPick(d.kind)}
                    title={`${d.blurb}${d.key ? ` · shortcut ${d.key.toUpperCase()}` : ""}`}
                    className={cn(
                      "flex w-full flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-center transition-colors",
                      placing === d.kind ? "bg-primary text-primary-foreground [&_svg]:text-primary-foreground" : "hover:bg-card",
                    )}
                  >
                    <Thumb def={d} />
                    <span className="text-[11px] font-semibold leading-tight">{d.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!groups.length && <p className="px-2 text-xs text-muted-foreground">No part matches "{q}".</p>}
      </div>
    </div>
  );
};

export default Palette;
