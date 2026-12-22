import { useSyncExternalStore } from "react";
import { ploSetForBatch, type PloSet } from "@/data/plos";

/**
 * Student profile + preferences. Stored in the browser for v1; moves to Supabase with auth.
 */
export interface Settings {
  name: string;
  email: string;
  university: string;
  department: string;
  batchYear: number;
  theme: "light" | "dark";
  /** show the "Log this session?" prompt after simulations and circuit work */
  notebookPrompts: boolean;
}

const KEY = "simie.settings.v1";
const DEFAULTS: Settings = {
  name: "Jane Doe",
  email: "",
  university: "",
  department: "Biomedical Engineering",
  batchYear: new Date().getFullYear(),
  theme: "light",
  notebookPrompts: true,
};

const listeners = new Set<() => void>();
let cache: Settings | null = null;

const read = (): Settings => {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    cache = { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache!;
};

export const applyTheme = (theme: Settings["theme"]) => {
  document.documentElement.classList.toggle("dark", theme === "dark");
};

export const settings = {
  get: read,
  set: (patch: Partial<Settings>) => {
    cache = { ...read(), ...patch };
    try {
      window.localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {
      /* ignore */
    }
    if (patch.theme) applyTheme(patch.theme);
    listeners.forEach((l) => l());
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useSettings = () => useSyncExternalStore(subscribe, read, read);

export const usePloSet = (): PloSet => ploSetForBatch(useSettings().batchYear);

export const firstName = (s: Settings) => s.name.trim().split(/\s+/)[0] || "there";
export const initials = (s: Settings) =>
  s.name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "S";
