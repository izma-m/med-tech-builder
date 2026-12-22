import { useSyncExternalStore } from "react";
import { createEntry, type NotebookEntry, type EntryVersion } from "./model";

/**
 * Notebook storage.
 * v1 keeps entries in the browser (localStorage). Every read and write goes through
 * this module, so swapping in Supabase later only changes this file.
 */

const KEY = "simie.notebook.v1";
const listeners = new Set<() => void>();
let cache: NotebookEntry[] | null = null;

const safeStorage = (): Storage | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

const load = (): NotebookEntry[] => {
  if (cache) return cache;
  try {
    const raw = safeStorage()?.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as NotebookEntry[]) : [];
  } catch {
    cache = [];
  }
  return cache;
};

const persist = (next: NotebookEntry[]) => {
  cache = next;
  try {
    safeStorage()?.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: keep the in-memory copy */
  }
  listeners.forEach((l) => l());
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
};

export const notebook = {
  list: (): NotebookEntry[] => load(),

  get: (id: string): NotebookEntry | undefined => load().find((e) => e.id === id),

  create: (init: Partial<NotebookEntry> = {}): NotebookEntry => {
    const entry = createEntry(init);
    persist([entry, ...load()]);
    return entry;
  },

  /** Saves a draft change. Submitted entries stay editable; the next submit becomes a new version. */
  update: (id: string, patch: Partial<NotebookEntry>): NotebookEntry | undefined => {
    let updated: NotebookEntry | undefined;
    persist(
      load().map((e) => {
        if (e.id !== id) return e;
        updated = { ...e, ...patch, updatedAt: new Date().toISOString() };
        return updated;
      }),
    );
    return updated;
  },

  /** Locks the current content as a new version and counts it towards progress. */
  submit: (id: string): NotebookEntry | undefined => {
    const e = notebook.get(id);
    if (!e) return undefined;
    const now = new Date().toISOString();
    const version = e.version + 1;
    const snapshot: EntryVersion = { version, submittedAt: now, sections: { ...e.sections }, scores: { ...e.scores } };
    return notebook.update(id, { status: "submitted", submittedAt: now, version, history: [...e.history, snapshot] });
  },

  remove: (id: string) => persist(load().filter((e) => e.id !== id)),

  /** Test helper. */
  _reset: (entries: NotebookEntry[] = []) => {
    cache = null;
    persist(entries);
  },
};

export const useNotebook = () => useSyncExternalStore(subscribe, notebook.list, notebook.list);

export const useEntry = (id: string | undefined) => {
  const all = useNotebook();
  return id ? all.find((e) => e.id === id) : undefined;
};
