import type { RawSim } from "./raw";

export type EngineStatus = "idle" | "loading" | "ready" | "running" | "restarting";

type Pending = { resolve: (r: RawSim) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

/**
 * Main-thread client for the ngspice worker.
 * - boots lazily (the engine is ~20 MB) and reports its status
 * - one run at a time; `latest` runs replace any queued run (live tuning)
 * - a run that never returns (ngspice exits on some fatal model errors) gets the worker
 *   replaced, so the page keeps working
 */
class SpiceEngine {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private queue: { netlist: string; timeoutMs: number; resolve: Pending["resolve"]; reject: Pending["reject"]; latest: boolean }[] = [];
  private busy = false;
  private listeners = new Set<(s: EngineStatus) => void>();
  status: EngineStatus = "idle";

  onStatus(l: (s: EngineStatus) => void) {
    this.listeners.add(l);
    l(this.status);
    return () => this.listeners.delete(l);
  }

  private set(s: EngineStatus) {
    this.status = s;
    this.listeners.forEach((l) => l(s));
  }

  private spawn() {
    this.worker = new Worker(new URL("./spice.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; raw?: RawSim; error?: string; warm?: boolean }>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      clearTimeout(p.timer);
      this.pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.raw as RawSim);
      else p.reject(new Error(e.data.error || "Simulation failed"));
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.restart("The simulator stopped unexpectedly.");
    };
  }

  private call(msg: { netlist?: string; warm?: boolean }, timeoutMs: number) {
    if (!this.worker) this.spawn();
    const id = this.nextId++;
    return new Promise<RawSim>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("The simulator didn't finish in time and was restarted. A custom model with unsupported parameters, or a very long run, can cause this."));
        this.restart();
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.worker!.postMessage({ id, ...msg });
    });
  }

  /** Load the engine ahead of the first run (shows "Loading simulator…" once). */
  async warm() {
    if (this.status !== "idle") return;
    this.set("loading");
    try {
      await this.call({ warm: true }, 60000);
      this.set("ready");
    } catch {
      this.set("idle");
    }
  }

  restart(reason?: string) {
    this.worker?.terminate();
    this.worker = null;
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error(reason ?? "The simulator was restarted."));
    }
    this.pending.clear();
    this.busy = false;
    this.set("restarting");
    this.set("idle");
    this.warm().then(() => this.pump());
  }

  /** Runs a netlist. With `latest`, any not-yet-started latest run is dropped (live tuning). */
  run(netlist: string, opts: { timeoutMs?: number; latest?: boolean } = {}): Promise<RawSim> {
    return new Promise((resolve, reject) => {
      if (opts.latest) {
        this.queue = this.queue.filter((q) => {
          if (q.latest) q.reject(new Error("superseded"));
          return !q.latest;
        });
      }
      this.queue.push({ netlist, timeoutMs: opts.timeoutMs ?? 20000, resolve, reject, latest: !!opts.latest });
      this.pump();
    });
  }

  private async pump() {
    if (this.busy || !this.queue.length) return;
    const job = this.queue.shift()!;
    this.busy = true;
    if (this.status === "idle") this.set("loading");
    try {
      const raw = await this.call({ netlist: job.netlist }, job.timeoutMs + (this.status === "loading" ? 60000 : 0));
      this.set("ready");
      job.resolve(raw);
    } catch (e) {
      job.reject(e as Error);
    } finally {
      this.busy = false;
      if (this.status === "running") this.set("ready");
      this.pump();
    }
  }
}

export const engine = new SpiceEngine();
