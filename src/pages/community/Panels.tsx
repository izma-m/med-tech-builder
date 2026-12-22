import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { X, MessageSquareText, Pin, Search, UserPlus, Check, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CommunityState, Message, User } from "@/community/types";
import { community, memberRoles, nameColour } from "@/community/store";
import { Markdown, plain } from "@/community/markdown";
import { acceptLater } from "@/community/bot";
import { Avatar, BotTag, PRESENCE, stamp } from "./common";
import { MessageList, Composer, type ChatCtx } from "./Chat";

/* ------------------------------------------------------------------ member list */

export const MemberList = ({ state: s, serverId, onProfile }: { state: CommunityState; serverId: string; onProfile: (id: string, el: HTMLElement) => void }) => {
  const server = s.servers.find((x) => x.id === serverId);
  const groups = useMemo(() => {
    if (!server) return [];
    const ids = Object.keys(server.members).filter((id) => s.users[id]);
    const online = ids.filter((id) => s.users[id].presence !== "offline");
    const offline = ids.filter((id) => s.users[id].presence === "offline");
    const out: { label: string; ids: string[] }[] = [];
    const placed = new Set<string>();
    for (const r of server.roles.filter((r) => r.hoist)) {
      const inRole = online.filter((id) => !placed.has(id) && (server.members[id] ?? []).includes(r.id));
      inRole.forEach((id) => placed.add(id));
      if (inRole.length) out.push({ label: r.name, ids: inRole });
    }
    const rest = online.filter((id) => !placed.has(id));
    if (rest.length) out.push({ label: "Online", ids: rest });
    if (offline.length) out.push({ label: "Offline", ids: offline });
    out.forEach((g) => g.ids.sort((a, b) => s.users[a].name.localeCompare(s.users[b].name)));
    return out;
  }, [server, s.users]);
  if (!server) return null;
  return (
    <aside className="hidden w-60 shrink-0 overflow-y-auto border-l border-border bg-secondary/30 px-2 py-4 xl:block" aria-label="Members">
      {groups.map((g) => (
        <div key={g.label} className="mb-4">
          <p className="px-2 pb-1 text-xs font-semibold text-muted-foreground">{g.label} — {g.ids.length}</p>
          {g.ids.map((id) => {
            const u = s.users[id];
            const off = u.presence === "offline";
            return (
              <button key={id} onClick={(e) => onProfile(id, e.currentTarget)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-secondary", off && "opacity-50")}>
                <Avatar user={u} size={32} presence ring="ring-background" />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 truncate text-sm font-semibold" style={{ color: nameColour(s, serverId, id) }}>{u.name}{u.bot && <BotTag />}</span>
                  {u.status && !off && <span className="block truncate text-xs text-muted-foreground">{u.status}</span>}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </aside>
  );
};

/* ------------------------------------------------------------------ profile popout */

export const ProfileCard = ({
  state: s, userId, anchor, serverId, onClose, onMessage,
}: { state: CommunityState; userId: string; anchor: DOMRect; serverId: string | null; onClose: () => void; onMessage: (id: string) => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: anchor.right + 8, top: anchor.top });
  const u = s.users[userId];
  const roles = serverId ? memberRoles(s, serverId, userId) : [];
  const friend = s.friends.includes(userId);
  const pending = s.pending.find((p) => p.id === userId);
  const shared = s.servers.filter((x) => s.serverOrder.includes(x.id) && x.members[userId]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = anchor.right + 8;
    if (left + w > window.innerWidth - 8) left = anchor.left - w - 8;
    if (left < 8) left = Math.min(window.innerWidth - w - 8, anchor.left);
    const top = Math.max(8, Math.min(anchor.top, window.innerHeight - h - 8));
    setPos({ left, top });
  }, [anchor]);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    setTimeout(() => document.addEventListener("mousedown", down));
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  if (!u) return null;
  return (
    <div ref={ref} role="dialog" aria-label={`${u.name}'s profile`} className="fixed z-50 w-80 overflow-hidden rounded-2xl border border-border bg-card shadow-xl" style={pos}>
      <div className="h-16" style={{ background: u.colour }} />
      <div className="px-4 pb-4">
        <div className="-mt-9 mb-2"><Avatar user={u} size={72} presence ring="ring-card" /></div>
        <p className="flex items-center gap-1.5 font-accent text-xl font-semibold">{u.name}{u.bot && <BotTag />}</p>
        <p className="text-sm text-muted-foreground">{u.handle}{u.pronouns ? ` · ${u.pronouns}` : ""}</p>
        {u.status && <p className="mt-2 text-sm">{u.status}</p>}
        <div className="my-3 h-px bg-border" />
        {u.about && (
          <>
            <p className="text-xs font-semibold text-muted-foreground">About me</p>
            <p className="mb-3 text-sm">{u.about}</p>
          </>
        )}
        {u.university && <p className="mb-3 text-sm"><span className="text-xs font-semibold text-muted-foreground">University · </span>{u.university}</p>}
        {roles.length > 0 && (
          <>
            <p className="text-xs font-semibold text-muted-foreground">Roles</p>
            <div className="mb-3 mt-1 flex flex-wrap gap-1">
              {roles.map((r) => (
                <span key={r.id} className="flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full" style={{ background: r.colour || "hsl(var(--muted-foreground))" }} />{r.name}
                </span>
              ))}
            </div>
          </>
        )}
        {userId !== s.me && shared.length > 0 && <p className="mb-3 text-xs text-muted-foreground">{shared.length} mutual {shared.length === 1 ? "server" : "servers"}: {shared.map((x) => x.name).join(", ")}</p>}
        {userId !== s.me && (
          <div className="flex gap-2">
            <Button size="sm" className="flex-1" onClick={() => onMessage(userId)}><MessageCircle className="mr-1 h-4 w-4" />Message</Button>
            {!u.bot && (
              friend ? (
                <Button size="sm" variant="outline" disabled><Check className="mr-1 h-4 w-4" />Friends</Button>
              ) : pending?.incoming ? (
                <Button size="sm" variant="outline" onClick={() => community.dispatch({ t: "friend", user: userId, op: "accept" })}>Accept request</Button>
              ) : pending ? (
                <Button size="sm" variant="outline" disabled>Request sent</Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => { community.dispatch({ t: "friend", user: userId, op: "add" }); acceptLater(userId); }}><UserPlus className="mr-1 h-4 w-4" />Add friend</Button>
              )
            )}
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("h-2 w-2 rounded-full", PRESENCE[u.presence].dot)} />{PRESENCE[u.presence].label}</p>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ thread panel */

export const ThreadPanel = ({ threadId, onClose, ...ctx }: ChatCtx & { threadId: string; onClose: () => void }) => {
  const s = ctx.state;
  const t = s.threads[threadId];
  const [reply, setReply] = useState<Message | null>(null);
  if (!t) return null;
  const parent = (s.messages[t.channelId] ?? []).find((m) => m.id === t.parentId);
  return (
    <aside className="fixed inset-0 z-40 flex w-full shrink-0 flex-col border-l border-border bg-background md:static md:z-auto md:max-w-[420px]" aria-label={`Thread ${t.name}`}>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <MessageSquareText className="h-5 w-5 text-[hsl(var(--sage))]" />
        <span className="truncate font-semibold">{t.name}</span>
        <button onClick={onClose} className="ml-auto rounded-full p-1 hover:bg-secondary" aria-label="Close thread"><X className="h-5 w-5" /></button>
      </header>
      <MessageList
        {...ctx}
        conv={t.id}
        inThread
        onReply={setReply}
        intro={
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary"><MessageSquareText className="h-6 w-6" /></span>
            <h3 className="mt-2 font-accent text-xl font-semibold">{t.name}</h3>
            <p className="text-sm text-muted-foreground">Started by {s.users[t.createdBy]?.name}</p>
            {parent && (
              <div className="mt-3 rounded-xl border border-border bg-card p-3 text-sm">
                <p className="mb-1 flex items-center gap-2"><Avatar user={s.users[parent.authorId]} size={20} /><b>{s.users[parent.authorId]?.name}</b><span className="text-xs text-muted-foreground">{stamp(parent.ts)}</span></p>
                <div className="whitespace-pre-wrap break-words"><Markdown text={parent.content} state={s} onChannel={ctx.onChannel} onMention={ctx.onProfile} /></div>
              </div>
            )}
          </div>
        }
      />
      <Composer conv={t.id} state={s} serverId={ctx.serverId} placeholder={`Message ${t.name}`} replyTo={reply} clearReply={() => setReply(null)} compact />
    </aside>
  );
};

/* ------------------------------------------------------------------ pins, threads and search lists */

const ResultRow = ({ s, m, onJump, serverId }: { s: CommunityState; m: Message; onJump: () => void; serverId: string | null }) => {
  const u: User | undefined = s.users[m.authorId];
  return (
    <button onClick={onJump} className="block w-full rounded-xl border border-border bg-card p-3 text-left hover:bg-secondary/40">
      <p className="mb-1 flex items-center gap-2 text-sm">
        <Avatar user={u} size={20} />
        <b style={{ color: nameColour(s, serverId, m.authorId) }}>{u?.name}</b>
        <span className="text-xs text-muted-foreground">{stamp(m.ts)}</span>
        {s.channels[m.channelId] && <span className="ml-auto text-xs text-muted-foreground">#{s.channels[m.channelId].name}</span>}
      </p>
      <p className="line-clamp-3 text-sm">{plain(m.content, s)}</p>
    </button>
  );
};

export const SidePanel = ({
  kind, state: s, conv, serverId, query, onClose, onJump, onOpenThread,
}: {
  kind: "pins" | "threads" | "search"; state: CommunityState; conv: string; serverId: string | null; query: string;
  onClose: () => void; onJump: (conv: string, msgId: string) => void; onOpenThread: (id: string) => void;
}) => {
  const results = useMemo(() => {
    if (kind === "pins") return (s.messages[conv] ?? []).filter((m) => m.pinned).reverse();
    if (kind !== "search" || !query.trim()) return [];
    // from:name and in:channel filters, then plain words
    let q = query.trim().toLowerCase();
    let from: string | null = null, inCh: string | null = null;
    q = q.replace(/from:(\S+)/, (_, v) => ((from = v), "")).replace(/in:#?(\S+)/, (_, v) => ((inCh = v), "")).trim();
    const convs = serverId ? Object.values(s.channels).filter((c) => c.serverId === serverId).map((c) => c.id) : [conv];
    const out: Message[] = [];
    for (const c of convs) {
      if (inCh && s.channels[c]?.name !== inCh) continue;
      for (const m of s.messages[c] ?? []) {
        const u = s.users[m.authorId];
        if (from && !(u?.name.toLowerCase().includes(from) || u?.handle.includes(from))) continue;
        if (q && !plain(m.content, s).toLowerCase().includes(q)) continue;
        out.push(m);
      }
    }
    return out.sort((a, b) => b.ts - a.ts).slice(0, 50);
  }, [kind, s, conv, serverId, query]);
  const threads = kind === "threads" ? Object.values(s.threads).filter((t) => t.channelId === conv) : [];
  const title = kind === "pins" ? "Pinned messages" : kind === "threads" ? "Threads" : `${results.length} ${results.length === 1 ? "result" : "results"}`;
  const Icon = kind === "pins" ? Pin : kind === "threads" ? MessageSquareText : Search;
  return (
    <aside className="fixed inset-0 z-40 flex w-full shrink-0 flex-col border-l border-border bg-background md:static md:z-auto md:max-w-[400px]" aria-label={title}>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <Icon className="h-5 w-5 text-muted-foreground" /><span className="font-semibold">{title}</span>
        <button onClick={onClose} className="ml-auto rounded-full p-1 hover:bg-secondary" aria-label="Close panel"><X className="h-5 w-5" /></button>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {kind === "threads" &&
          (threads.length ? threads.map((t) => {
            const msgs = s.messages[t.id] ?? [];
            const last = msgs[msgs.length - 1];
            return (
              <button key={t.id} onClick={() => onOpenThread(t.id)} className="block w-full rounded-xl border border-border bg-card p-3 text-left hover:bg-secondary/40">
                <p className="font-semibold">{t.name}</p>
                <p className="text-xs text-muted-foreground">{msgs.length} messages{last ? ` · last ${stamp(last.ts)}` : ""}</p>
                {last && <p className="mt-1 line-clamp-2 text-sm"><b>{s.users[last.authorId]?.name}:</b> {plain(last.content, s)}</p>}
              </button>
            );
          }) : <Empty text="No threads here yet. Hover a message and choose “Create thread” to start one." />)}
        {kind !== "threads" && results.map((m) => <ResultRow key={m.id} s={s} m={m} serverId={serverId} onJump={() => onJump(m.channelId, m.id)} />)}
        {kind === "pins" && !results.length && <Empty text="Nothing pinned yet. Pin important messages from the ⋯ menu on a message." />}
        {kind === "search" && !results.length && <Empty text={query.trim() ? "No messages match. Try fewer words, or filters like from:omar or in:general." : "Type to search. Filters: from:name, in:channel."} />}
      </div>
    </aside>
  );
};

const Empty = ({ text }: { text: string }) => <p className="px-4 py-10 text-center text-sm text-muted-foreground">{text}</p>;
