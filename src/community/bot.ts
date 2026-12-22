import type { CommunityState, Message } from "./types";
import { community, uid } from "./store";

/**
 * Local stand-ins for other people so the browser build feels alive:
 * the simie bot answers in help channels (and when mentioned), and
 * DM partners reply. A server build replaces this with real people.
 */

const TIPS: { re: RegExp; text: string }[] = [
  { re: /oscillat|ring(ing)?|unstable/i, text: "Oscillation is usually missing decoupling (0.1 µF at each supply pin) or a capacitive load on the op-amp output. In the builder, run a **Bode plot** and look for gain peaking near the crossover." },
  { re: /gain|bandwidth|gbw|741|op.?amp/i, text: "Closed-loop bandwidth ≈ GBW ÷ noise gain. An LM741 (GBW ≈ 1 MHz) at a gain of 11 rolls off near 90 kHz. Open **Lab circuits → Non-inverting amplifier** and check the −3 dB marker on the Bode tab." },
  { re: /ecg|ina|instrumentation|electrode|cmrr|drl|right.?leg/i, text: "For ECG front ends: keep the INA gain modest (≈100) so electrode offset (up to ±300 mV) can't saturate it, high-pass after the INA, then add the rest of the gain. The **ECG front end** lab circuit has a body model with electrode mismatch and mains coupling to try this." },
  { re: /leak|60601|safety|patient/i, text: "IEC 60601-1 patient leakage limits (normal condition): **10 µA** for CF parts (touching the heart), **100 µA** for BF. The builder's **Checks** tab flags electrode currents above these." },
  { re: /rectif|diode|4\.3|0\.7|drop/i, text: "A silicon diode drops about 0.6–0.7 V when conducting, so a 5 V peak gives ≈4.3 V out. A Schottky (1N5819) drops ≈0.3 V. Try both in **Lab circuits → Half-wave rectifier**." },
  { re: /ppg|spo2|oxim|photodiode|tia|transimpedance/i, text: "PPG photocurrents are tiny (µA) with a ~1–2 % pulsatile part. A transimpedance amplifier with a feedback cap for stability is the usual first stage: see **Lab circuits → PPG transimpedance amplifier**." },
  { re: /filter|cutoff|corner|sallen|notch|50 ?hz|60 ?hz/i, text: "For a 2nd-order Butterworth Sallen-Key with equal resistors, use C1 = 2·C2 and f = 1/(2πR√(C1C2)). A twin-T notch at 50 Hz removes mains hum. Both are in **Lab circuits → Biomedical Electronics**." },
  { re: /transistor|bjt|bias|saturat/i, text: "Check the BJT region in the inspector: active needs V_BE ≈ 0.65 V and V_CE > 0.2 V. For a switch, drive the base so I_B ≈ I_C ÷ 10 to make sure it saturates." },
  { re: /notebook|report|clo|plo|rubric/i, text: "Use **Log to notebook** in the circuit builder to start a lab entry with your circuit attached. Your self-assessment maps to the PEC PLOs on **My progress**." },
];

const HELP_CHANNELS = new Set(["hq_chelp", "hq_dhelp"]);

const REPLIES: Record<string, string[]> = {
  u_ayesha: ["ooh nice, send me a screenshot of your Bode plot?", "haha same problem here 😅", "ok let's do 4 pm tomorrow in the Study Hall voice channel", "that makes sense, thanks!"],
  u_sana: ["Thanks, I'll take a look this evening.", "Good question. Bring it to office hours on Thursday and we'll work through it.", "Make sure your CLO and taxonomy level are on the cover page."],
  u_hamza: ["lol yes", "wait how did you get the corner exactly on 150 Hz", "send the circuit link 👀"],
  u_omar: ["Looks good. Check your supply decoupling though.", "Post it in #schematics so the team can review."],
};

const later = (ms: number, fn: () => void) => window.setTimeout(fn, ms);

const say = (conv: string, authorId: string, content: string, replyTo?: string) =>
  community.dispatch({ t: "send", msg: { id: uid(), channelId: conv, authorId, content, ts: Date.now(), reactions: {}, replyTo } });

export const respond = (s: CommunityState, m: Message) => {
  if (m.authorId !== s.me) return;
  const conv = m.channelId;
  const text = m.content;

  // the simie bot
  const mentioned = text.includes("<@simie>");
  if (HELP_CHANNELS.has(conv) || mentioned || conv.startsWith("dm_") && s.dms.find((d) => d.id === conv)?.members.includes("simie")) {
    const tip = TIPS.find((t) => t.re.test(text));
    if (!tip && !mentioned && HELP_CHANNELS.has(conv)) return;
    later(700, () => community.typing(conv, "simie"));
    later(1900, () =>
      say(conv, "simie", tip ? tip.text : "I can help with circuits, devices, safety limits and the lab notebook. Try asking about op-amp gain, ECG front ends, filters or patient leakage.", m.id),
    );
    return;
  }

  // DM partners
  const dm = s.dms.find((d) => d.id === conv);
  if (dm) {
    const other = dm.members.find((x) => x !== s.me)!;
    const pool = REPLIES[other];
    const u = s.users[other];
    if (!pool || !u || u.presence === "offline" || u.presence === "dnd") return;
    later(1500, () => community.typing(conv, other));
    later(4200, () => community.typing(conv, other));
    later(5600, () => say(conv, other, pool[Math.floor(Math.random() * pool.length)]));
  }
};

/** Fictional users accept friend requests after a moment. */
export const acceptLater = (user: string) => later(3500, () => community.dispatch({ t: "friend", user, op: "accept" }));
