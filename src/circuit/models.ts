/**
 * SPICE device models used by the circuit builder.
 *
 * Discrete semiconductors use widely published manufacturer-style SPICE parameters
 * (Gummel-Poon BJT, Shockley diode, JFET level 1, VDMOS). Op-amps use simie's own
 * single-pole macromodel built from datasheet figures (typical values, rounded):
 * open-loop gain, gain-bandwidth, slew rate, input resistance, offset voltage,
 * bias current, CMRR, output swing and supply current.
 *
 * Every model here is checked against hand calculations in src/test/circuit.test.ts.
 */

export interface ModelInfo {
  /** what the inspector shows */
  label: string;
  /** SPICE text (.model or .subckt), emitted once per netlist */
  spice: string;
  /** absolute limits used by the smoke/safety checks */
  limits?: Record<string, number>;
}

// ---------------------------------------------------------------- diodes

export const DIODES: Record<string, ModelInfo> = {
  "1N4148": {
    label: "1N4148 small-signal switching",
    spice: ".model D1N4148 D(Is=2.52n Rs=0.568 N=1.752 Cjo=4p M=0.4 Tt=20n Bv=100 Ibv=100u)",
    limits: { iAvg: 0.2, iPeak: 0.45, vRev: 100, p: 0.5 },
  },
  "1N4007": {
    label: "1N4007 1 A rectifier",
    spice: ".model D1N4007 D(Is=7.03n Rs=0.034 N=1.81 Cjo=10p M=0.3 Tt=100n Bv=1000 Ibv=5u)",
    limits: { iAvg: 1, iPeak: 30, vRev: 1000, p: 3 },
  },
  "1N5819": {
    label: "1N5819 Schottky",
    spice: ".model D1N5819 D(Is=31.7u Rs=0.051 N=1.373 Cjo=190p M=0.3 Eg=0.69 Xti=2 Bv=40 Ibv=1m)",
    limits: { iAvg: 1, iPeak: 25, vRev: 40, p: 1.25 },
  },
};

export const ZENERS: Record<string, ModelInfo> = {
  "1N4733A": {
    label: "1N4733A 5.1 V, 1 W",
    spice: ".model D1N4733A D(Is=5n Rs=0.5 N=1.6 Cjo=185p Bv=5.1 Ibv=49m Nbv=12)",
    limits: { p: 1, iz: 0.178 },
  },
  "1N4742A": {
    label: "1N4742A 12 V, 1 W",
    spice: ".model D1N4742A D(Is=5n Rs=0.6 N=1.6 Cjo=80p Bv=12 Ibv=21m Nbv=12)",
    limits: { p: 1, iz: 0.076 },
  },
  "BZX79C3V3": {
    label: "BZX79-C3V3 3.3 V, 0.5 W",
    spice: ".model DBZX79C3V3 D(Is=5n Rs=1 N=1.6 Cjo=200p Bv=3.3 Ibv=5m Nbv=20)",
    limits: { p: 0.5, iz: 0.135 },
  },
};

/** LED colours: forward voltage at 20 mA and peak wavelength. */
export const LED_COLOURS: Record<string, { vf: number; nm: number; rs: number; hex: string; label: string }> = {
  red: { vf: 1.9, nm: 660, rs: 1, hex: "#e04a3a", label: "Red (660 nm)" },
  ir: { vf: 1.3, nm: 940, rs: 1, hex: "#9b5a8a", label: "Infrared (940 nm), as in pulse oximeters" },
  yellow: { vf: 2.0, nm: 590, rs: 1, hex: "#e8b52c", label: "Yellow (590 nm)" },
  green: { vf: 2.1, nm: 565, rs: 1, hex: "#4fb043", label: "Green (565 nm)" },
  blue: { vf: 3.1, nm: 470, rs: 8, hex: "#3b78e0", label: "Blue (470 nm)" },
  white: { vf: 3.1, nm: 0, rs: 8, hex: "#f2f0e6", label: "White" },
};

const VT = 0.025865; // thermal voltage at 27 °C

/** Saturation current that gives the LED its datasheet Vf at 20 mA (N = 2). */
export const ledModel = (colour: string) => {
  const c = LED_COLOURS[colour] ?? LED_COLOURS.red;
  const i = 0.02;
  const is = i / Math.exp((c.vf - i * c.rs) / (2 * VT));
  return `.model DLED_${colour.toUpperCase()} D(Is=${is.toExponential(4)} N=2 Rs=${c.rs} Cjo=30p Bv=5 Ibv=10u)`;
};
export const LED_LIMITS = { iMax: 0.03, vRev: 5 };

/** Photodiode (BPW34-like): dark junction + capacitance; photocurrent is added as a source. */
export const PHOTODIODE = ".model DPHOTO D(Is=2n N=1.1 Rs=10 Cjo=70p M=0.33 Bv=32 Ibv=10u)";

// ---------------------------------------------------------------- transistors

export const BJTS: Record<string, ModelInfo & { type: "NPN" | "PNP" }> = {
  "2N3904": {
    type: "NPN", label: "2N3904 general-purpose NPN",
    spice: ".model Q2N3904 NPN(Is=6.734f Xti=3 Eg=1.11 Vaf=74.03 Bf=416.4 Ne=1.259 Ise=6.734f Ikf=66.78m Xtb=1.5 Br=0.7371 Nc=2 Isc=0 Ikr=0 Rc=1 Cjc=3.638p Mjc=0.3085 Vjc=0.75 Fc=0.5 Cje=4.493p Mje=0.2593 Vje=0.75 Tr=239.5n Tf=301.2p Itf=0.4 Vtf=4 Xtf=2 Rb=10)",
    limits: { ic: 0.2, vce: 40, p: 0.625 },
  },
  "2N2222A": {
    type: "NPN", label: "2N2222A medium-power NPN",
    spice: ".model Q2N2222A NPN(Is=14.34f Xti=3 Eg=1.11 Vaf=74.03 Bf=255.9 Ne=1.307 Ise=14.34f Ikf=0.2847 Xtb=1.5 Br=6.092 Nc=2 Isc=0 Ikr=0 Rc=1 Cjc=7.306p Mjc=0.3416 Vjc=0.75 Fc=0.5 Cje=22.01p Mje=0.377 Vje=0.75 Tr=46.91n Tf=411.1p Itf=0.6 Vtf=1.7 Xtf=3 Rb=10)",
    limits: { ic: 0.8, vce: 40, p: 0.5 },
  },
  "BC547B": {
    type: "NPN", label: "BC547B low-noise NPN",
    spice: ".model QBC547B NPN(Is=2.39e-14 Nf=1.008 Ise=3.545e-15 Ne=1.541 Bf=294.3 Ikf=0.1357 Vaf=63.2 Nr=1.004 Isc=6.272e-14 Nc=1.243 Br=7.946 Ikr=0.1144 Var=25.9 Rb=1 Irb=1e-6 Rbm=1 Re=0.4683 Rc=0.85 Xtb=0 Eg=1.11 Xti=3 Cje=1.358e-11 Vje=0.65 Mje=0.3279 Tf=4.391e-10 Xtf=120 Vtf=2.643 Itf=0.7495 Cjc=3.728e-12 Vjc=0.3997 Mjc=0.2955 Xcjc=0.6193 Tr=1e-32 Fc=0.9579)",
    limits: { ic: 0.1, vce: 45, p: 0.5 },
  },
  "2N3906": {
    type: "PNP", label: "2N3906 general-purpose PNP",
    spice: ".model Q2N3906 PNP(Is=1.41f Xti=3 Eg=1.11 Vaf=18.7 Bf=180.7 Ne=1.5 Ise=0 Ikf=80m Xtb=1.5 Br=4.977 Nc=2 Isc=0 Ikr=0 Rc=2.5 Cjc=9.728p Mjc=0.5776 Vjc=0.75 Fc=0.5 Cje=8.063p Mje=0.3677 Vje=0.75 Tr=33.42n Tf=179.3p Itf=0.4 Vtf=4 Xtf=6 Rb=10)",
    limits: { ic: 0.2, vce: 40, p: 0.625 },
  },
  "BC557B": {
    type: "PNP", label: "BC557B low-noise PNP",
    spice: ".model QBC557B PNP(Is=1.02e-14 Nf=1.0 Ise=2.7e-15 Ne=1.5 Bf=290 Ikf=0.1 Vaf=50 Nr=1 Br=7 Rb=1 Re=0.5 Rc=1 Cje=1.2e-11 Vje=0.7 Mje=0.33 Tf=5e-10 Cjc=6e-12 Vjc=0.5 Mjc=0.3 Fc=0.9)",
    limits: { ic: 0.1, vce: 45, p: 0.5 },
  },
};

export const MOSFETS: Record<string, ModelInfo & { type: "N" | "P" }> = {
  "2N7000": {
    type: "N", label: "2N7000 small-signal N-MOSFET",
    spice: ".model M2N7000 VDMOS(Rg=3 Vto=1.6 Rd=0 Rs=0.75 Rb=3 Kp=0.17 mtriode=1.25 Cgdmax=80p Cgdmin=12p Cgs=50p Cjo=50p Is=0.04p ksubthres=0.1)",
    limits: { id: 0.2, vds: 60, vgs: 20, p: 0.4 },
  },
  "IRLZ44N": {
    type: "N", label: "IRLZ44N logic-level power N-MOSFET",
    spice: ".model MIRLZ44N VDMOS(Rg=2 Vto=1.9 Rd=8m Rs=4m Rb=5m Kp=60 lambda=0.01 Cgdmax=1.6n Cgdmin=0.1n Cgs=1.4n Cjo=0.6n Is=1p ksubthres=0.1)",
    limits: { id: 47, vds: 55, vgs: 16, p: 110 },
  },
  "BS250": {
    type: "P", label: "BS250 small-signal P-MOSFET",
    spice: ".model MBS250 VDMOS(pchan Rg=3 Vto=-1.6 Rd=1 Rs=1 Rb=1 Kp=0.25 mtriode=1.2 Cgdmax=60p Cgdmin=8p Cgs=60p Cjo=40p Is=0.1p ksubthres=0.1)",
    limits: { id: 0.18, vds: 45, vgs: 20, p: 0.83 },
  },
};

export const JFETS: Record<string, ModelInfo> = {
  "2N5457": {
    label: "2N5457 N-channel JFET",
    spice: ".model J2N5457 NJF(Beta=1.125m Rd=1 Rs=1 Lambda=2.3m Vto=-1.372 Is=181.3f Cgd=2.16p Cgs=2.083p Pb=1 Fc=0.5)",
    limits: { id: 0.01, vds: 25, p: 0.31 },
  },
};

// ---------------------------------------------------------------- op-amps

export interface OpAmpSpec {
  label: string;
  /** open-loop gain (V/V) */ aol: number;
  /** gain-bandwidth product (Hz) */ gbw: number;
  /** slew rate (V/s) */ sr: number;
  /** differential input resistance (Ω) */ rin: number;
  /** output resistance (Ω) */ rout: number;
  /** input offset voltage (V) */ vos: number;
  /** input bias current (A) */ ib: number;
  /** CMRR (dB) */ cmrr: number;
  /** output headroom from V+ and V− (V) */ hrp: number; hrn: number;
  /** quiescent supply current (A) */ iq: number;
  /** max total supply (V) and output current (A) */ vsMax: number; ioMax: number;
  note: string;
}

export const OPAMPS: Record<string, OpAmpSpec> = {
  ideal: {
    label: "Ideal (for theory)", aol: 1e6, gbw: 100e6, sr: 1e9, rin: 1e12, rout: 0.01, vos: 0, ib: 0, cmrr: 160,
    hrp: 0.01, hrn: 0.01, iq: 0, vsMax: 1000, ioMax: 10, note: "Near-ideal; still clips at its supply rails",
  },
  LM741: {
    label: "LM741 general purpose", aol: 200e3, gbw: 1e6, sr: 0.5e6, rin: 2e6, rout: 75, vos: 1e-3, ib: 80e-9, cmrr: 90,
    hrp: 1, hrn: 1, iq: 1.7e-3, vsMax: 36, ioMax: 0.025, note: "Classic lab op-amp; needs ±5 V or more",
  },
  TL081: {
    label: "TL081 JFET input", aol: 200e3, gbw: 3e6, sr: 13e6, rin: 1e12, rout: 100, vos: 3e-3, ib: 30e-12, cmrr: 86,
    hrp: 1.5, hrn: 1.5, iq: 1.4e-3, vsMax: 36, ioMax: 0.03, note: "Tiny bias current; good for high-impedance sensors",
  },
  LM358: {
    label: "LM358 single supply", aol: 100e3, gbw: 0.7e6, sr: 0.3e6, rin: 10e6, rout: 50, vos: 2e-3, ib: 20e-9, cmrr: 80,
    hrp: 1.5, hrn: 0.005, iq: 0.35e-3, vsMax: 32, ioMax: 0.03, note: "Runs from one supply; output swings to 0 V",
  },
  OP07: {
    label: "OP07 precision", aol: 400e3, gbw: 0.6e6, sr: 0.3e6, rin: 33e6, rout: 60, vos: 60e-6, ib: 1.8e-9, cmrr: 120,
    hrp: 2, hrn: 2, iq: 2.7e-3, vsMax: 44, ioMax: 0.025, note: "Very low offset; suits ECG and strain-gauge front ends",
  },
};

/** simie op-amp macromodel. Pins: inp inn out vcc vee. */
export const opampSubckt = (name: string, s: OpAmpSpec) => {
  const gm = 1e-3;
  const r1 = s.aol / gm;
  const fp = s.gbw / s.aol;
  const c1 = 1 / (2 * Math.PI * r1 * fp);
  const imax = s.sr * c1;
  const cmrrLin = Math.pow(10, s.cmrr / 20);
  const n = (v: number) => (v === 0 ? "0" : v.toExponential(6));
  return [
    `.subckt ${name} inp inn out vcc vee`,
    `Rin inp inn ${n(s.rin)}`,
    ...(s.ib ? [`Ibp inp 0 ${n(s.ib)}`, `Ibn inn 0 ${n(s.ib)}`] : []),
    `B1 0 int I = max(-${n(imax)}, min(${n(imax)}, ${n(gm)}*(V(inp)-V(inn)+${n(s.vos)}+(V(inp)+V(inn)-V(vcc)-V(vee))/(${n(2 * cmrrLin)}))))`,
    `R1 int 0 ${n(r1)}`,
    `C1 int 0 ${n(c1)}`,
    `Bhi hi 0 V = V(vcc)-${n(s.hrp)}`,
    `Blo lo 0 V = V(vee)+${n(s.hrn)}`,
    `D1 int hi DCLAMP`,
    `D2 lo int DCLAMP`,
    `Eout ob 0 int 0 1`,
    `Vo ob ob2 0`,
    `Rout ob2 out ${n(s.rout)}`,
    `Bsrc vcc 0 I = max(i(Vo),0)+${n(s.iq)}`,
    `Bsnk 0 vee I = max(-i(Vo),0)+${n(s.iq)}`,
    `.ends ${name}`,
  ].join("\n");
};

export const DCLAMP = ".model DCLAMP D(Is=1e-15 N=0.05)";

/**
 * Instrumentation amplifier (AD620-style three-op-amp topology).
 * G = 1 + 49.4 kΩ / Rg. `mismatch` (%) unbalances one difference-stage resistor, which is
 * what limits CMRR in a real part. Pins: inp inn ref out vcc vee.
 */
export const INA_STAGE: OpAmpSpec = {
  label: "INA internal amplifier", aol: 1e6, gbw: 12e6, sr: 1.2e6, rin: 10e9, rout: 20, vos: 30e-6, ib: 0.5e-9, cmrr: 130,
  hrp: 1.2, hrn: 1.2, iq: 0.3e-3, vsMax: 36, ioMax: 0.018, note: "",
};

export const inaSubckt = (name: string, rg: number, mismatchPct: number) => {
  const rDiff = 10e3;
  const rBad = rDiff * (1 + mismatchPct / 100);
  return [
    `.subckt ${name} inp inn ref out vcc vee`,
    `XA1 inp g1 o1 vcc vee OA_INA`,
    `XA2 inn g2 o2 vcc vee OA_INA`,
    `RF1 o1 g1 24.7k`,
    `RF2 o2 g2 24.7k`,
    `RG g1 g2 ${rg.toExponential(6)}`,
    `R3 o2 d1 ${rDiff}`,
    `R4 d1 out ${rDiff}`,
    `R5 o1 d2 ${rDiff}`,
    `R6 d2 ref ${rBad.toExponential(6)}`,
    `XA3 d2 d1 out vcc vee OA_INA`,
    `.ends ${name}`,
  ].join("\n");
};
