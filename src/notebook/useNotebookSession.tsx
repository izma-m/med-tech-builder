import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBlocker, useNavigate } from "react-router-dom";
import { NotebookPen, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { notebook, useNotebook } from "./store";
import type { NotebookEntry } from "./model";
import { settings } from "@/lib/settings";

/**
 * "Log this session?" — shown when a student leaves a simulation or circuit
 * after real work, or on demand from the page's "Log to notebook" button.
 *
 * - Start entry: creates a pre-filled entry and opens it.
 * - Add to a draft: appends this session's readings and notes to an existing draft.
 * - Later: saves a pre-filled draft and carries on.
 * - Don't log: carries on without saving.
 * Closing the tab after real work silently saves a draft (the safety net).
 */
export interface SessionOptions {
  /** seconds of activity before leaving triggers the prompt */
  minSeconds?: number;
  /** true once the student has done something worth logging (e.g. a successful simulate) */
  worthLogging?: boolean;
  /** builds the pre-filled draft from the current state of the page */
  build: () => Partial<NotebookEntry>;
}

export const useNotebookSession = ({ minSeconds: requested = 120, worthLogging, build }: SessionOptions) => {
  // The demo build prompts sooner so the flow can be tried quickly.
  const minSeconds = import.meta.env.VITE_DEMO === "1" ? Math.min(requested, 30) : requested;
  const navigate = useNavigate();
  const startedAt = useRef(Date.now());
  const logged = useRef(false);
  const buildRef = useRef(build);
  buildRef.current = build;
  const [manualOpen, setManualOpen] = useState(false);

  const eligible = useCallback(() => {
    if (logged.current || !settings.get().notebookPrompts) return false;
    const elapsed = (Date.now() - startedAt.current) / 1000;
    return worthLogging ?? elapsed >= minSeconds;
  }, [minSeconds, worthLogging]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && eligible(),
  );

  // Safety net: closing the tab after real work keeps a draft.
  useEffect(() => {
    const onUnload = () => {
      if (!eligible()) return;
      notebook.create(buildRef.current());
      logged.current = true;
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [eligible]);

  const open = manualOpen || blocker.state === "blocked";

  const close = (proceed: boolean) => {
    setManualOpen(false);
    if (blocker.state === "blocked") {
      if (proceed) blocker.proceed();
      else blocker.reset();
    }
  };

  const startEntry = () => {
    logged.current = true;
    const e = notebook.create(buildRef.current());
    setManualOpen(false);
    if (blocker.state === "blocked") blocker.reset();
    navigate(`/app/notebook/${e.id}`);
  };

  const addTo = (target: NotebookEntry) => {
    logged.current = true;
    const d = buildRef.current();
    const note = [d.source?.summary, d.sections?.observations].filter(Boolean).join("\n");
    notebook.update(target.id, {
      readings: [...target.readings, ...(d.readings ?? [])],
      sections: {
        ...target.sections,
        observations: [target.sections.observations, note].filter((s) => s && s.trim()).join("\n\n"),
      },
    });
    setManualOpen(false);
    if (blocker.state === "blocked") blocker.reset();
    navigate(`/app/notebook/${target.id}`);
  };

  const later = () => {
    logged.current = true;
    notebook.create(buildRef.current());
    toast.success("Saved as a draft in your notebook");
    close(true);
  };

  const skip = () => {
    logged.current = true;
    close(true);
  };

  const prompt = open ? (
    <SessionPrompt
      leaving={blocker.state === "blocked"}
      onStart={startEntry}
      onAdd={addTo}
      onLater={later}
      onSkip={skip}
      onStay={() => close(false)}
    />
  ) : null;

  return { prompt, openPrompt: () => setManualOpen(true) };
};

const SessionPrompt = ({
  leaving, onStart, onAdd, onLater, onSkip, onStay,
}: {
  leaving: boolean;
  onStart: () => void;
  onAdd: (e: NotebookEntry) => void;
  onLater: () => void;
  onSkip: () => void;
  onStay: () => void;
}) => {
  const drafts = useNotebook().filter((e) => e.status === "draft").slice(0, 4);
  const [picking, setPicking] = useState(false);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onStay();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStay]);

  return createPortal(
    <div
      role="dialog"
      aria-labelledby="log-h"
      className="fixed bottom-6 right-6 z-50 w-[min(380px,calc(100vw-3rem))] paper-card washi p-5 pt-7 shadow-[0_8px_30px_-12px_hsl(var(--ink)/0.25)] animate-fade-in"
    >
      <button onClick={onStay} className="absolute top-3 right-3 text-muted-foreground hover:text-foreground" aria-label={leaving ? "Stay on this page" : "Close"}>
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-center gap-2">
        <NotebookPen className="h-4 w-4 text-primary" />
        <h2 id="log-h" className="text-lg text-foreground">Log this session?</h2>
      </div>
      <p className="text-sm text-muted-foreground mt-1">
        Your readings and steps are filled in already. You write the rest in your own words.
      </p>

      {!picking ? (
        <div className="mt-4 space-y-2">
          <Button ref={first} className="w-full" onClick={onStart}>Start entry</Button>
          {drafts.length > 0 && (
            <Button variant="outline" className="w-full" onClick={() => setPicking(true)}>Add to a draft</Button>
          )}
          <div className="flex justify-between pt-1">
            <button onClick={onLater} className="text-xs text-primary hover:underline">Save as draft for later</button>
            <button onClick={onSkip} className="text-xs text-muted-foreground hover:text-foreground">
              {leaving ? "Leave without logging" : "Don't log"}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-xs text-muted-foreground mb-2">Add this session to:</p>
          <ul className="space-y-1">
            {drafts.map((d) => (
              <li key={d.id}>
                <button onClick={() => onAdd(d)} className="w-full text-left text-sm px-3 py-2 rounded-md border border-border hover-tint truncate">
                  {d.title}
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => setPicking(false)} className="text-xs text-muted-foreground mt-2 hover:text-foreground">Back</button>
        </div>
      )}
    </div>,
    document.body,
  );
};
