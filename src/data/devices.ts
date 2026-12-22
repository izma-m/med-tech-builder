import type { LucideIcon } from "lucide-react";
import { Stethoscope, Monitor, Pill, HeartPulse, Accessibility, FlaskConical } from "lucide-react";

/**
 * Single source of truth for every device simie knows about.
 * Pages, search, routing and (later) the public /devices pages all read from here.
 */

export type DeviceCategoryId =
  | "diagnostic"
  | "monitoring"
  | "therapeutic"
  | "life-support"
  | "rehabilitation"
  | "laboratory";

export interface Device {
  slug: string;
  name: string;
  desc: string;
  category: DeviceCategoryId;
  /** true when a working simulation exists; others show the "on the bench" screen */
  available: boolean;
  /** runs an embedded WebGL build instead of the built-in simulation */
  embed?: "dvxr";
  /** old URLs from the prototype that should still resolve to this device */
  aliases?: string[];
}

export interface DeviceCategory {
  id: DeviceCategoryId;
  title: string;
  icon: LucideIcon;
}

export const CATEGORIES: DeviceCategory[] = [
  { id: "diagnostic", title: "Diagnostic Devices", icon: Stethoscope },
  { id: "monitoring", title: "Monitoring Devices", icon: Monitor },
  { id: "therapeutic", title: "Therapeutic Devices", icon: Pill },
  { id: "life-support", title: "Life Support Devices", icon: HeartPulse },
  { id: "rehabilitation", title: "Rehabilitation Devices", icon: Accessibility },
  { id: "laboratory", title: "Laboratory / Analytical Devices", icon: FlaskConical },
];

export const DEVICES: Device[] = [
  { slug: "ecg-machine", name: "ECG Machine", desc: "12-lead cardiac diagnostics", category: "diagnostic", available: false },
  { slug: "eeg-system", name: "EEG System", desc: "Brain wave acquisition", category: "diagnostic", available: false },
  { slug: "ultrasound", name: "Ultrasound", desc: "Echo & doppler imaging", category: "diagnostic", available: false },
  { slug: "mri-scanner", name: "MRI Scanner", desc: "Magnetic resonance imaging", category: "diagnostic", available: false, aliases: ["mri"] },

  { slug: "patient-monitor", name: "Patient Monitor", desc: "Multi-parameter vitals", category: "monitoring", available: true },
  { slug: "pulse-oximeter", name: "Pulse Oximeter", desc: "SpO₂ + plethysmography", category: "monitoring", available: false },
  { slug: "holter-recorder", name: "Holter Recorder", desc: "Ambulatory ECG", category: "monitoring", available: false, aliases: ["holter"] },

  { slug: "infusion-pump", name: "Infusion Pump", desc: "Drug delivery control", category: "therapeutic", available: false },
  { slug: "defibrillator", name: "Defibrillator", desc: "Cardiac rhythm therapy", category: "therapeutic", available: false },
  { slug: "electrosurgical-unit", name: "Electrosurgical Unit", desc: "Cut & coagulation unit", category: "therapeutic", available: false, aliases: ["esu", "electrosurgical"] },

  { slug: "ventilator", name: "Ventilator", desc: "Mechanical respiration", category: "life-support", available: false },
  { slug: "anesthesia-machine", name: "Anesthesia Machine", desc: "Gas + ventilation mix", category: "life-support", available: false, aliases: ["anesthesia"] },
  { slug: "ecmo-console", name: "ECMO Console", desc: "Extracorporeal oxygenation", category: "life-support", available: false, aliases: ["ecmo"] },

  { slug: "tens-unit", name: "TENS Unit", desc: "Nerve stimulation", category: "rehabilitation", available: false, aliases: ["tens"] },
  { slug: "smart-prosthetics", name: "Smart Prosthetics", desc: "EMG-driven actuation", category: "rehabilitation", available: false, aliases: ["prosthetics"] },
  { slug: "gait-analyzer", name: "Gait Analyzer", desc: "Motion + force sensing", category: "rehabilitation", available: false, aliases: ["gait"] },

  { slug: "blood-analyzer", name: "Blood Analyzer", desc: "CBC & chemistry panels", category: "laboratory", available: true, embed: "dvxr" },
  { slug: "centrifuge", name: "Centrifuge", desc: "Sample separation", category: "laboratory", available: true, embed: "dvxr" },
  { slug: "spectrophotometer", name: "Spectrophotometer", desc: "Absorbance measurement", category: "laboratory", available: true, embed: "dvxr", aliases: ["spectro"] },
];

const bySlug = new Map<string, Device>();
for (const d of DEVICES) {
  bySlug.set(d.slug, d);
  d.aliases?.forEach((a) => bySlug.set(a, d));
}

/** Finds a device by its slug or by an old prototype alias. */
export const findDevice = (slug: string | undefined): Device | undefined =>
  slug ? bySlug.get(slug) : undefined;

export const devicesIn = (category: DeviceCategoryId) => DEVICES.filter((d) => d.category === category);

/** Search used by the dashboard and the catalog: matches category title, device name or description. */
export const searchCategories = (query: string) => {
  const q = query.trim().toLowerCase();
  return CATEGORIES.map((cat) => {
    const catMatch = cat.title.toLowerCase().includes(q);
    const items = devicesIn(cat.id).filter(
      (d) => !q || catMatch || d.name.toLowerCase().includes(q) || d.desc.toLowerCase().includes(q),
    );
    return { ...cat, items };
  }).filter((cat) => cat.items.length > 0);
};
