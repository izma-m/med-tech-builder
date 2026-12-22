import { useState } from "react";
import { X } from "lucide-react";
import { resetDemo } from "./seed";

/** Small note in the demo build: data is stored in this browser only. */
const DemoBanner = () => {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div
      role="note"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-full border border-border bg-card/95 backdrop-blur px-4 py-1.5 text-xs text-muted-foreground shadow-sm"
    >
      <span>
        <span className="text-foreground">simie demo</span> · entries are saved in this browser only
      </span>
      <button onClick={resetDemo} className="text-primary hover:underline">Reset</button>
      <button onClick={() => setOpen(false)} aria-label="Hide demo note" className="hover:text-foreground">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export default DemoBanner;
