import type { Channel, CommunityState, Message, Server, User } from "./types";
import { settings } from "@/lib/settings";
import { presetById } from "@/circuit/presets";
import { encodeCircuit } from "@/circuit/editor";

/** Starter community for the browser build. All people here are fictional. */

const now = () => Date.now();
const min = 60_000, hr = 60 * min, day = 24 * hr;

const USERS: User[] = [
  { id: "simie", name: "simie", handle: "simie", colour: "#3B5142", presence: "online", bot: true, about: "I answer questions about the simulator and post updates." },
  { id: "u_sana", name: "Dr. Sana Iqbal", handle: "sana.iqbal", colour: "#4E6E8E", presence: "online", status: "Office hours Thu 3–5 pm", about: "Lecturer, biomedical instrumentation. Ask me about front ends, safety and standards.", pronouns: "she/her", university: "Karachi" },
  { id: "u_omar", name: "Omar Farooq", handle: "omar.f", colour: "#9A5B3C", presence: "idle", status: "Marking lab 3 reports", about: "TA for BME-301. Final-year project: wearable ECG patch.", university: "Karachi" },
  { id: "u_hamza", name: "Hamza Raza", handle: "hamza", colour: "#5B7563", presence: "online", about: "4th semester. Likes op-amps, dislikes breadboards.", university: "Lahore" },
  { id: "u_ayesha", name: "Ayesha Khan", handle: "ayesha.k", colour: "#7B5E96", presence: "online", status: "SpO₂ sensor build 🔧", about: "Working on a pulse oximeter for my FYP.", university: "Islamabad" },
  { id: "u_bilal", name: "Bilal Ahmed", handle: "bilal", colour: "#8B9480", presence: "dnd", status: "Exams. Back Monday", university: "Peshawar" },
  { id: "u_mariam", name: "Mariam Siddiqui", handle: "mariam.s", colour: "#B8584A", presence: "online", university: "Karachi" },
  { id: "u_fatima", name: "Fatima Noor", handle: "fatima.n", colour: "#3E8E96", presence: "offline", university: "Multan" },
  { id: "u_daniel", name: "Daniel Okafor", handle: "daniel.o", colour: "#B8962E", presence: "online", about: "BME student in Lagos. Building a low-cost ventilator alarm.", university: "Lagos" },
  { id: "u_lina", name: "Lina Haddad", handle: "lina.h", colour: "#4F7A9A", presence: "idle", university: "Irbid" },
  { id: "u_wei", name: "Wei Zhang", handle: "wei.z", colour: "#6B7F3A", presence: "offline", university: "Shenzhen" },
];

const ch = (serverId: string, categoryId: string | null, id: string, name: string, kind: Channel["kind"] = "text", topic?: string, postRoles?: string[]): Channel => ({ id, serverId, categoryId, name, kind, topic, postRoles });

let n = 0;
const msg = (channelId: string, authorId: string, content: string, ago: number, extra: Partial<Message> = {}): Message => ({
  id: `seed${(n++).toString(36)}`, channelId, authorId, content, ts: now() - ago, reactions: {}, ...extra,
});

export const seedCommunity = (): CommunityState => {
  const me: User = { id: "me", name: settings.get().name || "You", handle: "you", colour: "#28382C", presence: "online", about: "" };
  const all = [me, ...USERS];
  const everyone = (roles: Record<string, string[]>) => Object.fromEntries(all.map((u) => [u.id, roles[u.id] ?? []]));

  /* ---------------- servers */
  const hq: Server = {
    id: "s_hq", name: "simie HQ", colour: "#3B5142", icon: "si", ownerId: "u_sana", invite: "simie-hq",
    description: "The official simie server: announcements, help and show-and-tell.",
    categories: [{ id: "c_info", name: "Information" }, { id: "c_comm", name: "Community" }, { id: "c_help", name: "Help desk" }, { id: "c_voice", name: "Voice" }],
    roles: [
      { id: "r_admin", name: "Admin", colour: "#9A5B3C", hoist: true, admin: true },
      { id: "r_mentor", name: "Mentor", colour: "#4E6E8E", hoist: true },
      { id: "r_bot", name: "Bot", colour: "#7B5E96", hoist: true },
      { id: "r_student", name: "Student", colour: "", hoist: true },
    ],
    members: everyone({ u_sana: ["r_admin", "r_mentor"], u_omar: ["r_mentor"], simie: ["r_bot"], me: ["r_student"], u_hamza: ["r_student"], u_ayesha: ["r_student"], u_bilal: ["r_student"], u_mariam: ["r_student"], u_fatima: ["r_student"], u_daniel: ["r_student"], u_lina: ["r_student"], u_wei: ["r_student"] }),
  };
  const bme301: Server = {
    id: "s_301", name: "BME-301 Instrumentation", colour: "#4E6E8E", icon: "301", ownerId: "u_sana", invite: "bme301-fall",
    description: "Course server for Biomedical Instrumentation I.",
    categories: [{ id: "c_course", name: "Course" }, { id: "c_labs", name: "Labs" }, { id: "c_v301", name: "Voice" }],
    roles: [
      { id: "r_inst", name: "Instructor", colour: "#9A5B3C", hoist: true, admin: true },
      { id: "r_ta", name: "TA", colour: "#4E6E8E", hoist: true },
      { id: "r_stu", name: "Student", colour: "", hoist: true },
    ],
    members: { me: ["r_stu"], u_sana: ["r_inst"], u_omar: ["r_ta"], u_hamza: ["r_stu"], u_ayesha: ["r_stu"], u_mariam: ["r_stu"], u_bilal: ["r_stu"], u_fatima: ["r_stu"], simie: [] },
  };
  const ecg: Server = {
    id: "s_ecg", name: "ECG Builders", colour: "#9A5B3C", icon: "ECG", ownerId: "u_omar", invite: "ecg-builders",
    description: "Project team building a two-lead ECG patch.",
    categories: [{ id: "c_proj", name: "Project" }, { id: "c_vecg", name: "Voice" }],
    roles: [{ id: "r_lead", name: "Lead", colour: "#9A5B3C", hoist: true, admin: true }, { id: "r_team", name: "Team", colour: "#5B7563", hoist: true }],
    members: { u_omar: ["r_lead"], me: ["r_team"], u_ayesha: ["r_team"], u_hamza: ["r_team"], u_daniel: ["r_team"] },
  };
  const pk: Server = {
    id: "s_pk", name: "Pakistan BME Network", colour: "#5B7563", icon: "PK", ownerId: "u_mariam", invite: "pk-bme",
    description: "Jobs, final-year project ideas and events for BME students in Pakistan.",
    categories: [{ id: "c_pk", name: "Network" }],
    roles: [{ id: "r_mod", name: "Moderator", colour: "#9A5B3C", hoist: true, admin: true }, { id: "r_mem", name: "Member", colour: "", hoist: true }],
    members: { u_mariam: ["r_mod"], me: ["r_mem"], u_hamza: ["r_mem"], u_bilal: ["r_mem"], u_fatima: ["r_mem"], u_ayesha: ["r_mem"] },
  };

  const global: Server = {
    id: "s_global", name: "Global BME Students", colour: "#7B5E96", icon: "GB", ownerId: "u_lina", invite: "global-bme",
    description: "Students from Washington Accord countries comparing labs, curricula and projects.",
    categories: [{ id: "c_g", name: "Talk" }],
    roles: [{ id: "r_gmod", name: "Moderator", colour: "#9A5B3C", hoist: true, admin: true }, { id: "r_gmem", name: "Member", colour: "", hoist: true }],
    members: { u_lina: ["r_gmod"], u_daniel: ["r_gmem"], u_wei: ["r_gmem"] },
  };

  const channels: Channel[] = [
    ch("s_global", "c_g", "g_general", "general", "text", "Where are you studying?"),
    ch("s_global", "c_g", "g_curricula", "curricula", "text", "How BME is taught in your country."),
    ch("s_hq", "c_info", "hq_welcome", "welcome", "announcement", "Start here.", ["r_admin"]),
    ch("s_hq", "c_info", "hq_ann", "announcements", "announcement", "Product updates from the simie team.", ["r_admin"]),
    ch("s_hq", "c_info", "hq_rules", "rules", "announcement", "Be kind, no patient data, cite your sources.", ["r_admin"]),
    ch("s_hq", "c_comm", "hq_general", "general", "text", "Anything BME. Say hi!"),
    ch("s_hq", "c_comm", "hq_intro", "introductions", "text", "Name, university, semester, one thing you want to build."),
    ch("s_hq", "c_comm", "hq_show", "show-your-circuits", "text", "Share a circuit from the builder: use the + button → Share a circuit."),
    ch("s_hq", "c_help", "hq_chelp", "circuit-help", "text", "Stuck on a circuit? Paste the netlist or share the circuit. Mention what you expected vs what you got."),
    ch("s_hq", "c_help", "hq_dhelp", "device-questions", "text", "How does a real device work? Monitors, pumps, ventilators…"),
    ch("s_hq", "c_voice", "hq_study", "Study Hall", "voice"),
    ch("s_hq", "c_voice", "hq_office", "Office Hours", "voice"),
    ch("s_301", "c_course", "c301_general", "general", "text", "Course chat. Lectures Mon/Wed 10:00."),
    ch("s_301", "c_course", "c301_assign", "assignments", "text", "Deadlines and clarifications."),
    ch("s_301", "c_course", "c301_res", "resources", "text", "Datasheets, notes, past papers."),
    ch("s_301", "c_labs", "c301_lab4", "lab-4-ecg-amplifier", "text", "Lab 4: instrumentation amplifier for ECG. Due Friday."),
    ch("s_301", "c_v301", "c301_voice", "Lab group A", "voice"),
    ch("s_ecg", "c_proj", "ecg_log", "build-log", "text", "What did you do today?"),
    ch("s_ecg", "c_proj", "ecg_parts", "parts-and-suppliers", "text"),
    ch("s_ecg", "c_proj", "ecg_sch", "schematics", "text", "Schematic reviews. Share from the circuit builder."),
    ch("s_ecg", "c_vecg", "ecg_bench", "Bench", "voice"),
    ch("s_pk", "c_pk", "pk_jobs", "jobs-and-internships", "text", "Hospital BME departments, OEMs, service companies."),
    ch("s_pk", "c_pk", "pk_fyp", "fyp-ideas", "text", "Final-year project ideas and teammates."),
    ch("s_pk", "c_pk", "pk_events", "events", "text"),
  ];

  /* ---------------- messages */
  const M: Message[] = [];
  const add = (m: Message) => {
    M.push(m);
    return m;
  };
  add(msg("hq_welcome", "simie", "**Welcome to simie HQ!** 👋\nThis is where BME students and mentors meet.\n\n• Read <#hq_rules> first\n• Say hi in <#hq_intro>\n• Stuck on a circuit? Ask in <#hq_chelp>. Share the circuit itself with the **+** button so others can open it.", 20 * day, { pinned: true }));
  add(msg("hq_rules", "u_sana", "1. Be kind. Everyone was a first-semester student once.\n2. **No real patient data**, ever. Not even screenshots of monitors with names.\n3. Cite datasheets and textbooks when you answer.\n4. Don't post full lab reports for others to copy. Explain the idea instead.\n5. Medical devices can hurt people. If you build something that touches a person, ask a mentor to review it.", 20 * day, { pinned: true }));
  add(msg("hq_ann", "u_sana", "@everyone The circuit builder now runs **ngspice**, the same SPICE engine KiCad uses. Every component has a real model, and it warns you when a part would overheat or when patient leakage goes over the IEC 60601-1 limits. Try the ECG front-end lab circuit. 🎉", 2 * day, { reactions: { "🎉": ["u_hamza", "u_ayesha", "u_daniel", "u_mariam"], "🔥": ["u_omar", "u_lina"] } }));
  add(msg("hq_ann", "u_sana", "Office hours this Thursday 3–5 pm in **Office Hours** voice. Bring your Lab 4 questions.", 5 * hr));

  add(msg("hq_general", "u_hamza", "anyone else's breadboard op-amp oscillating at like 1 MHz? 😩", 3 * day));
  const g2 = add(msg("hq_general", "u_omar", "Classic. Add a 0.1 µF decoupling cap on each supply pin, right at the chip, and keep the feedback resistor leads short.", 3 * day - 20 * min, { reactions: { "👍": ["u_hamza", "u_ayesha"], "💯": ["u_mariam"] } }));
  add(msg("hq_general", "u_hamza", "that fixed it. thank you!!", 3 * day - 5 * min, { replyTo: g2.id }));
  add(msg("hq_general", "u_daniel", "Hello from Lagos 👋 just joined. Our lab only has two working oscilloscopes for 60 students, so this simulator is a lifesaver.", 26 * hr, { reactions: { "👋": ["u_sana", "u_ayesha", "u_lina"], "❤️": ["u_mariam"] } }));
  add(msg("hq_general", "u_lina", "Same in Irbid. We share one ECG simulator between the whole batch.", 25 * hr));
  add(msg("hq_general", "u_ayesha", "Does anyone have a good explanation of why we use **driven right leg** instead of just grounding the RL electrode?", 40 * min));
  add(msg("hq_general", "u_mariam", "Two reasons: it actively pulls the body's common-mode voltage down (better CMRR in practice), and the RL electrode connects through a large resistor, so if something fails the patient isn't tied straight to ground. Webster ch. 6 covers it.", 32 * min, { reactions: { "🙏": ["u_ayesha"] } }));

  add(msg("hq_intro", "u_ayesha", "Hi! Ayesha, 7th semester, Islamabad. Building a pulse oximeter for my FYP and I want to understand every stage of it.", 10 * day, { reactions: { "👋": ["u_hamza", "u_sana"] } }));
  add(msg("hq_intro", "u_wei", "Wei from Shenzhen. Interested in wearable sensors and low-power analog front ends.", 6 * day));

  const q = add(msg("hq_chelp", "u_bilal", "My non-inverting amp should have a gain of 11 but I measure 9.4. Netlist:\n```\nV1 in 0 SIN(0 0.5 1k)\nR1 n 0 10k\nR2 n out 100k\nX1 in n out vcc vee LM741\n```\nWhat am I missing?", 6 * hr));
  add(msg("hq_chelp", "u_omar", "Check your load. What's on `out`? If it's a 1 kΩ load, a 741's 75 Ω output resistance and its current limit will pull the gain down. Also check the frequency: at 1 kHz the 741 is fine, but at 100 kHz you'd only get about 9 because of the 1 MHz GBW.", 5 * hr, { replyTo: q.id }));
  add(msg("hq_chelp", "u_bilal", "it was the frequency 🤦 I was at 100 kHz. Bode plot shows the corner at ~90 kHz exactly like you said.", 4 * hr, { reactions: { "😂": ["u_hamza"], "✅": ["u_omar"] } }));
  const qThread = add(msg("hq_chelp", "u_fatima", "Why does my half-wave rectifier output peak at 4.35 V when the input is 5 V?", 2 * hr));
  add(msg("hq_dhelp", "u_daniel", "How do infusion pumps detect air in the line? Ultrasonic or optical?", 8 * hr));
  add(msg("hq_dhelp", "u_sana", "Mostly ultrasonic: a transducer pair clamps around the tubing and the signal drops sharply when a bubble passes, because air transmits ultrasound far worse than fluid. Some pumps add an optical sensor too.", 7 * hr, { reactions: { "🧠": ["u_daniel", "u_lina"] } }));

  add(msg("hq_show", "u_hamza", "Made a 150 Hz Sallen-Key for my ECG front end. Corner lands right on 150 Hz 🙌", 9 * hr, {
    embeds: [{ kind: "circuit", title: "Sallen-Key low-pass, 150 Hz Butterworth", code: encodeCircuit(presetById("sallen-key")!.build()), parts: presetById("sallen-key")!.build().parts.length }],
    reactions: { "🔥": ["u_ayesha", "u_omar", "u_lina"] },
  }));

  add(msg("c301_general", "u_sana", "Reminder: quiz 2 on Wednesday covers op-amp non-idealities (offset, bias current, GBW, slew rate).", 1 * day, { pinned: true }));
  add(msg("c301_general", "u_mariam", "is the slew rate formula on the formula sheet?", 23 * hr));
  add(msg("c301_general", "u_omar", "Yes: SR ≥ 2πfV_peak. Bring a calculator.", 22 * hr));
  add(msg("c301_assign", "u_omar", "Lab 3 reports are marked. Common mistake: not stating the CLO and the taxonomy level on the cover. See the template in <#c301_res>.", 2 * day));
  add(msg("c301_res", "u_sana", "AD620 datasheet, Webster chapter 3 notes, and the lab report template are pinned here.", 9 * day, { pinned: true }));
  add(msg("c301_lab4", "u_omar", "Lab 4 tip: set Rg for a gain of about 100 (Rg ≈ 499 Ω), then check what the electrode offset does to your output.", 6 * hr));
  add(msg("c301_lab4", "u_hamza", "mine sits at 2 V before the ECG even shows up 😅", 5 * hr));
  add(msg("c301_lab4", "u_omar", "<@me> you got that sorted in your notebook entry, right? Can you share how you calculated the INA gain?", 35 * min));

  add(msg("ecg_log", "u_omar", "Day 12: electrodes arrived. Ag/AgCl, foam backing. Skin–electrode impedance measured ~50 kΩ at 10 Hz dry, ~8 kΩ with gel.", 2 * day));
  add(msg("ecg_log", "u_ayesha", "Ordered 2× INA333 samples for the low-power version.", 1 * day));
  add(msg("ecg_sch", "u_omar", "Next review: front end + DRL. Post your circuits here before Sunday.", 20 * hr));
  add(msg("ecg_parts", "u_daniel", "Local supplier has OPA2333 but not INA333. Would an AD8237 work?", 9 * hr));

  add(msg("pk_jobs", "u_mariam", "A Karachi hospital's biomedical department is taking summer interns (equipment maintenance). Deadline end of month. DM me for details.", 3 * day, { reactions: { "👀": ["u_hamza", "u_bilal", "u_fatima"] } }));
  add(msg("pk_fyp", "u_bilal", "Looking for a teammate for a low-cost fetal Doppler FYP. Need someone comfortable with analog filters.", 4 * day));
  add(msg("g_general", "u_lina", "Welcome! Tell us where you study and what your lab looks like.", 4 * day));
  add(msg("g_curricula", "u_wei", "We do signals & systems before circuits, which feels backwards.", 3 * day));
  add(msg("pk_events", "u_mariam", "BME student meetup in Lahore next month. Poster session + device teardown workshop.", 6 * day));

  // a thread on Fatima's question
  const threadId = "t_seed1";
  const threadMsgs = [
    msg(threadId, "u_hamza", "The diode drops about 0.65 V when it conducts, so 5 − 0.65 ≈ 4.35 V.", 110 * min),
    msg(threadId, "u_fatima", "Oh, so a Schottky would lose less?", 100 * min),
    msg(threadId, "u_omar", "Yes, about 0.3–0.4 V. Try the 1N5819 in the builder and compare.", 95 * min, { reactions: { "👍": ["u_fatima"] } }),
  ];

  // DMs
  const dmA = { id: "dm_ayesha", members: ["me", "u_ayesha"] };
  const dmS = { id: "dm_sana", members: ["me", "u_sana"] };
  const dmMsgs = [
    msg("dm_ayesha", "u_ayesha", "hey! are you free to compare our TIA designs tomorrow? I'm getting ~2 % pulsatile on my PPG and want to check yours", 3 * hr),
    msg("dm_sana", "me", "Dr. Iqbal, could you look at my Lab 4 notebook entry when you have a minute?", 1 * day),
    msg("dm_sana", "u_sana", "Of course. Make it link-only from the notebook and send me the link.", 23 * hr),
  ];

  const messages: Record<string, Message[]> = {};
  for (const m of [...M, ...threadMsgs, ...dmMsgs]) (messages[m.channelId] ??= []).push(m);
  qThread.threadId = threadId;

  // what I've already read: everything older than an hour, except two channels and the DMs
  const reads: Record<string, number> = {};
  for (const id of Object.keys(messages)) reads[id] = now() - 60 * min;
  reads.hq_ann = now() - 3 * day;
  reads.dm_ayesha = now() - 4 * hr;

  return {
    version: 1,
    me: "me",
    users: Object.fromEntries(all.map((u) => [u.id, u])),
    servers: [hq, bme301, ecg, pk, global],
    channels: Object.fromEntries(channels.map((c) => [c.id, c])),
    threads: { [threadId]: { id: threadId, channelId: "hq_chelp", parentId: qThread.id, name: "Why 4.35 V and not 5 V?", createdBy: "u_hamza" } },
    messages,
    dms: [dmA, dmS],
    friends: ["u_ayesha", "u_hamza", "u_bilal", "u_sana"],
    pending: [{ id: "u_daniel", incoming: true }],
    reads,
    voice: { hq_study: ["u_hamza", "u_mariam"], hq_office: ["u_sana"] },
    muted: [],
    serverOrder: ["s_hq", "s_301", "s_ecg", "s_pk"],
  };
};
