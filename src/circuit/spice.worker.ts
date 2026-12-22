/// <reference lib="webworker" />
/**
 * Runs ngspice (eecircuit-engine, compiled to WebAssembly) off the main thread.
 * The engine is ~20 MB, so it loads only when the circuit builder first simulates.
 */
import "./dataurl-fetch";
import { Simulation } from "eecircuit-engine";
import { convertResult } from "./raw";

const post = (msg: unknown, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, transfer);

let sim: Simulation | null = null;
let ready: Promise<void> | null = null;

const boot = () => {
  if (!ready) {
    sim = new Simulation();
    ready = sim.start();
  }
  return ready;
};

self.onmessage = async (e: MessageEvent<{ id: number; netlist?: string; warm?: boolean }>) => {
  const { id, netlist, warm } = e.data;
  try {
    const t0 = performance.now();
    await boot();
    if (warm || !netlist) {
      post({ id, ok: true, warm: true, ms: performance.now() - t0 });
      return;
    }
    sim!.setNetList(netlist);
    const t1 = performance.now();
    const result = await sim!.runSim();
    const messages = [...sim!.getError(), ...sim!.getInfo().split("\n")];
    const raw = convertResult(result as never, messages, performance.now() - t1);
    const transfer = [raw.x.buffer, ...Object.values(raw.re).map((a) => a.buffer), ...Object.values(raw.im ?? {}).map((a) => a.buffer)];
    post({ id, ok: true, raw }, transfer);
  } catch (err) {
    post({ id, ok: false, error: String((err as Error)?.message ?? err) });
  }
};
