import { useEffect, useMemo, useState } from "react";
import { Users, MessageCircle, Check, X, UserMinus, Mic, MicOff, Headphones, HeadphoneOff, PhoneOff, Volume2, MonitorUp, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CommunityState } from "@/community/types";
import { community } from "@/community/store";
import { acceptLater } from "@/community/bot";
import { Avatar, PRESENCE } from "./common";

/* ------------------------------------------------------------------ friends */

type Tab = "online" | "all" | "pending" | "add";

export const FriendsView = ({ state: s, onMessage, onProfile }: { state: CommunityState; onMessage: (id: string) => void; onProfile: (id: string, el: HTMLElement) => void }) => {
  const [tab, setTab] = useState<Tab>("online");
  const [handle, setHandle] = useState("");
  const list = tab === "pending" ? s.pending.map((p) => p.id) : s.friends.filter((id) => tab === "all" || s.users[id]?.presence !== "offline");
  const pendingIn = s.pending.filter((p) => p.incoming).length;
  const add = () => {
    const h = handle.trim().replace(/^@/, "").toLowerCase();
    const u = Object.values(s.users).find((x) => x.handle.toLowerCase() === h || x.name.toLowerCase() === h);
    if (!u || u.id === s.me) return toast.error("No one has that username", { description: "Usernames look like hamza or sana.iqbal. Check the spelling." });
    if (s.friends.includes(u.id)) return toast(`You're already friends with ${u.name}`);
    community.dispatch({ t: "friend", user: u.id, op: "add" });
    if (!u.bot) acceptLater(u.id);
    toast.success(`Friend request sent to ${u.name}`);
    setHandle("");
  };
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <Users className="h-5 w-5 text-muted-foreground" /><span className="mr-3 font-semibold">Friends</span>
        {(["online", "all", "pending"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn("rounded-md px-2.5 py-1 text-sm font-semibold capitalize", tab === t ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60")}>
            {t}{t === "pending" && pendingIn > 0 && <span className="ml-1.5 rounded-full bg-[hsl(var(--clay))] px-1.5 text-[11px] text-white">{pendingIn}</span>}
          </button>
        ))}
        <button onClick={() => setTab("add")} className={cn("rounded-md px-2.5 py-1 text-sm font-semibold", tab === "add" ? "bg-transparent text-[hsl(var(--sage))]" : "bg-primary text-primary-foreground")}>Add friend</button>
      </header>
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {tab === "add" ? (
          <div className="max-w-xl">
            <h2 className="font-accent text-xl font-semibold">Add friend</h2>
            <p className="mb-3 text-sm text-muted-foreground">You can add friends with their simie username.</p>
            <div className="flex gap-2">
              <Input value={handle} onChange={(e) => setHandle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="e.g. hamza" aria-label="Username" />
              <Button onClick={add} disabled={!handle.trim()}>Send friend request</Button>
            </div>
            <p className="mt-8 text-sm font-semibold">People you might know</p>
            <div className="mt-2 space-y-1">
              {Object.values(s.users).filter((u) => u.id !== s.me && !u.bot && !s.friends.includes(u.id) && !s.pending.some((p) => p.id === u.id)).map((u) => (
                <div key={u.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-secondary/50">
                  <Avatar user={u} size={36} />
                  <span className="flex-1"><b>{u.name}</b><span className="block text-xs text-muted-foreground">{u.handle}{u.university ? ` · ${u.university}` : ""}</span></span>
                  <Button size="sm" variant="outline" onClick={() => { community.dispatch({ t: "friend", user: u.id, op: "add" }); acceptLater(u.id); }}>Add</Button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <p className="pb-2 text-xs font-semibold text-muted-foreground">{tab === "pending" ? "Pending" : tab === "online" ? "Online" : "All friends"} — {list.length}</p>
            {list.map((id) => {
              const u = s.users[id];
              if (!u) return null;
              const p = s.pending.find((x) => x.id === id);
              return (
                <div key={id} className="group flex items-center gap-3 border-t border-border px-2 py-2.5 hover:rounded-xl hover:bg-secondary/50">
                  <button onClick={(e) => onProfile(id, e.currentTarget)}><Avatar user={u} size={36} presence ring="ring-background" /></button>
                  <span className="min-w-0 flex-1">
                    <b>{u.name}</b> <span className="text-xs text-muted-foreground">{u.handle}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p ? (p.incoming ? "Incoming friend request" : "Outgoing friend request") : u.status || PRESENCE[u.presence].label}</span>
                  </span>
                  {p?.incoming && <RoundBtn label="Accept" onClick={() => community.dispatch({ t: "friend", user: id, op: "accept" })}><Check className="h-5 w-5 text-[#3F8352]" /></RoundBtn>}
                  {p && <RoundBtn label={p.incoming ? "Ignore" : "Cancel"} onClick={() => community.dispatch({ t: "friend", user: id, op: "remove" })}><X className="h-5 w-5 text-destructive" /></RoundBtn>}
                  {!p && <RoundBtn label="Message" onClick={() => onMessage(id)}><MessageCircle className="h-5 w-5" /></RoundBtn>}
                  {!p && <RoundBtn label="Remove friend" onClick={() => community.dispatch({ t: "friend", user: id, op: "remove" })}><UserMinus className="h-5 w-5" /></RoundBtn>}
                </div>
              );
            })}
            {!list.length && (
              <p className="py-16 text-center text-muted-foreground">
                {tab === "pending" ? "No pending requests." : tab === "online" ? "None of your friends are online right now." : "No friends yet. Use Add friend to find classmates."}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

const RoundBtn = ({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} aria-label={label} title={label} className="rounded-full bg-secondary p-2 text-muted-foreground hover:text-foreground">{children}</button>
);

/* ------------------------------------------------------------------ voice room */

export const VoiceRoom = ({ state: s, channelId, muted, deaf, setMuted, setDeaf }: {
  state: CommunityState; channelId: string; muted: boolean; deaf: boolean; setMuted: (v: boolean) => void; setDeaf: (v: boolean) => void;
}) => {
  const ch = s.channels[channelId];
  const users = s.voice[channelId] ?? [];
  const joined = users.includes(s.me);
  const [speaking, setSpeaking] = useState<string | null>(null);
  // others "talk" now and then so the room feels alive; real audio arrives with the server build
  useEffect(() => {
    const t = setInterval(() => {
      const others = users.filter((u) => u !== s.me);
      setSpeaking(others.length && Math.random() < 0.7 ? others[Math.floor(Math.random() * others.length)] : null);
    }, 1400);
    return () => clearInterval(t);
  }, [users, s.me]);
  const tiles = useMemo(() => users.map((id) => s.users[id]).filter(Boolean), [users, s.users]);
  if (!ch) return null;
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[hsl(var(--rich))] text-white">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-white/10 px-4">
        <Volume2 className="h-5 w-5 opacity-70" /><span className="font-semibold">{ch.name}</span>
      </header>
      <div className="flex flex-1 flex-wrap content-center items-center justify-center gap-4 overflow-y-auto p-6">
        {tiles.map((u) => {
          const talking = speaking === u.id;
          return (
            <div key={u.id} className={cn("flex h-44 w-64 flex-col items-center justify-center gap-3 rounded-2xl bg-white/5 transition-shadow", talking && "ring-[3px] ring-[#5FBF7A]")}>
              <Avatar user={u} size={80} />
              <span className="flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-0.5 text-sm font-semibold">
                {u.name}{u.id === s.me && muted && <MicOff className="h-3.5 w-3.5 text-[#F29A8E]" />}
              </span>
            </div>
          );
        })}
        {!tiles.length && (
          <div className="text-center">
            <p className="font-accent text-2xl font-semibold">No one's here yet</p>
            <p className="mt-1 text-white/70">Join to start hanging out. Friends who join will see you here.</p>
          </div>
        )}
      </div>
      <p className="px-6 text-center text-xs text-white/60">Voice audio and screen sharing turn on when simie moves to its server. For now you can see who's in the room.</p>
      <div className="flex shrink-0 items-center justify-center gap-3 p-5">
        {joined ? (
          <>
            <VBtn label={muted ? "Unmute" : "Mute"} on={muted} onClick={() => setMuted(!muted)}>{muted ? <MicOff /> : <Mic />}</VBtn>
            <VBtn label={deaf ? "Undeafen" : "Deafen"} on={deaf} onClick={() => setDeaf(!deaf)}>{deaf ? <HeadphoneOff /> : <Headphones />}</VBtn>
            <VBtn label="Camera (needs the server build)" onClick={() => toast("Camera needs the server build", { description: "Video arrives with the Supabase/LiveKit backend." })}><Video /></VBtn>
            <VBtn label="Share screen (needs the server build)" onClick={() => toast("Screen sharing needs the server build")}><MonitorUp /></VBtn>
            <button onClick={() => community.dispatch({ t: "voice", channel: null, user: s.me })} className="rounded-full bg-[#C2564A] p-3.5 hover:bg-[#A8473C]" aria-label="Leave voice"><PhoneOff /></button>
          </>
        ) : (
          <Button onClick={() => community.dispatch({ t: "voice", channel: channelId, user: s.me })} className="bg-[#4E9A62] px-6 text-white hover:bg-[#3F8352]">Join voice</Button>
        )}
      </div>
    </div>
  );
};

const VBtn = ({ label, on, onClick, children }: { label: string; on?: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} aria-label={label} title={label} aria-pressed={on} className={cn("rounded-full p-3.5 [&_svg]:h-5 [&_svg]:w-5", on ? "bg-white text-[hsl(var(--rich))]" : "bg-white/10 hover:bg-white/20")}>{children}</button>
);
