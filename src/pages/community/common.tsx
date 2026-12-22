import type { CommunityState, Presence, Server, User } from "@/community/types";
import { cn } from "@/lib/utils";

export const PRESENCE: Record<Presence, { label: string; dot: string }> = {
  online: { label: "Online", dot: "bg-[#4E9A62]" },
  idle: { label: "Idle", dot: "bg-[#D6A23A]" },
  dnd: { label: "Do not disturb", dot: "bg-[#C2564A]" },
  offline: { label: "Offline", dot: "bg-[#9AA19A]" },
};

const initials = (name: string) =>
  name
    .replace(/^(Dr|Prof|Engr)\.?\s+/i, "")
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export const Avatar = ({ user, size = 40, presence = false, ring = "ring-card", className }: { user?: User; size?: number; presence?: boolean; ring?: string; className?: string }) => {
  const u = user ?? { name: "?", colour: "#9AA19A", presence: "offline" as Presence, bot: false };
  const dot = Math.max(10, Math.round(size * 0.32));
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      <span
        className="flex h-full w-full items-center justify-center rounded-full font-semibold text-white"
        style={{ background: u.colour, fontSize: size * 0.38 }}
        aria-hidden
      >
        {u.bot ? <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className="h-full w-full rounded-full object-cover" /> : initials(u.name)}
      </span>
      {presence && (
        <span
          className={cn("absolute -bottom-0.5 -right-0.5 rounded-full ring-[3px]", ring, PRESENCE[u.presence].dot)}
          style={{ width: dot, height: dot }}
          title={PRESENCE[u.presence].label}
        />
      )}
    </span>
  );
};

export const ServerIcon = ({ server, size = 48, active }: { server: Server; size?: number; active?: boolean }) => (
  <span
    className={cn(
      "flex items-center justify-center font-accent font-semibold text-white transition-[border-radius] duration-200",
      active ? "rounded-[16px]" : "rounded-[24px] group-hover:rounded-[16px]",
    )}
    style={{ width: size, height: size, background: server.colour, fontSize: server.icon.length > 2 ? size * 0.28 : size * 0.36 }}
  >
    {server.icon}
  </span>
);

export const BotTag = () => <span className="rounded bg-[hsl(var(--blue))] px-1 py-px text-[10px] font-bold uppercase leading-none text-white">bot</span>;

export const timeOf = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const stamp = (ts: number) => {
  const d = new Date(ts);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return `Today at ${timeOf(ts)}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday at ${timeOf(ts)}`;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" })}, ${timeOf(ts)}`;
};

export const dayLabel = (ts: number) => new Date(ts).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export const convTitle = (s: CommunityState, conv: string) => {
  const c = s.channels[conv];
  if (c) return c.kind === "voice" ? c.name : `#${c.name}`;
  const t = s.threads[conv];
  if (t) return t.name;
  const dm = s.dms.find((d) => d.id === conv);
  if (dm) return dm.members.filter((m) => m !== s.me).map((m) => s.users[m]?.name).join(", ");
  return "";
};

export const dmFor = (s: CommunityState, userId: string) => {
  const id = `dm_${[s.me, userId].sort().join("_")}`;
  return s.dms.find((d) => d.members.length === 2 && d.members.includes(userId)) ?? { id, members: [s.me, userId] };
};
