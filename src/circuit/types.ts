/** Core data types for the schematic editor and the SPICE netlister. */

export type Rot = 0 | 1 | 2 | 3;

export interface Part {
  id: string;
  kind: string;
  /** reference designator shown on the sheet, e.g. R1, U2 */
  label: string;
  /** grid position of the part origin (px, multiples of GRID) */
  x: number;
  y: number;
  /** quarter-turns clockwise */
  rot: Rot;
  /** mirrored left-right before rotating */
  flip?: boolean;
  props: Record<string, string | number | boolean>;
}

export interface Wire {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Circuit {
  parts: Part[];
  wires: Wire[];
  /** optional title and notes */
  title?: string;
}

export const GRID = 20;

export type Analysis =
  | { kind: "op" }
  | { kind: "tran"; stop: number; step?: number }
  | { kind: "ac"; start: number; stop: number; ppd: number; input?: string }
  | { kind: "dc"; source: string; start: number; stop: number; step: number };

export interface Issue {
  level: "error" | "warning" | "info";
  message: string;
  /** part ids the issue is about, for highlighting */
  parts?: string[];
  /** for safety checks: the standard or datasheet limit behind it */
  source?: string;
}
