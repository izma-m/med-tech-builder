import { useState } from "react";
import {
  Plus, Compass, Hash, Volume2, Megaphone, ChevronDown, Mic, MicOff, Headphones, HeadphoneOff, Settings, UserPlus,
  FolderPlus, LogOut, BellOff, Bell, Users, PhoneOff, Signal, X,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { CommunityState, Server } from "@/community/types";
import { community, memberRoles, unreadFor, uid } from "@/community/store";
import { Avatar, ServerIcon, PRESENCE, convTitle } from "./common";
import { PresencePicker } from "./Modals";

/* ------------------------------------------------------------------ server rail */

const Badge = ({ n }: { n: number }) =>
  n > 0 ? <span className="absolute -bottom-0.5 -right-0.5 min-w-[18px] rounded-full bg-[hsl(var(--clay))] px-1 text-center text-[11px] font-bold leading-[18px] text-white ring-[3px] ring-[hsl(var(--rich))]">{n > 99 ? "99+" : n}</span> : null;

export const serverUnread = (s: CommunityState, serverId: string) => {
  let count = 0, mentions = 0;
  for (const c of Object.values(s.channels)) {
    if (c.serverId !== serverId || c.kind === "voice" || s.muted.includes(c.id)) continue;
    const u = unreadFor(s, c.id);
    count += u.count;
    mentions += u.mentions;
  }
  return { count, mentions };
};

export const dmUnread = (s: CommunityState) => s.dms.reduce((n, d) => n + unreadFor(s, d.id).count, 0);

export const ServerRail = ({
  state: s, active, onPick, onAdd, onExplore,
}: { state: CommunityState; active: string; onPick: (id: string) => void; onAdd: () => void; onExplore: () => void }) => {
  const servers = s.serverOrder.map((id) => s.servers.find((x) => x.id === id)).filter(Boolean) as Server[];
  const dms = dmUnread(s) + s.pending.filter((p) => p.incoming).length;
  const [drag, setDrag] = useState<string | null>(null);
  const Item = ({ id, label, children, badge, unread }: { id: string; label: string; children: React.ReactNode; badge?: number; unread?: boolean }) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="group relative flex w-full justify-center">
          <span
            className={cn(
              "absolute left-0 top-1/2 w-1 -translate-y-1/2 rounded-r-full bg-white transition-all",
              active === id ? "h-10" : unread ? "h-2 group-hover:h-5" : "h-0 group-hover:h-5",
            )}
          />
          <button
            onClick={() => onPick(id)}
            draggable={id !== "@me"}
            onDragStart={() => setDrag(id)}
            onDragOver={(e) => drag && drag !== id && id !== "@me" && e.preventDefault()}
            onDrop={() => {
              if (!drag || drag === id) return;
              const order = s.serverOrder.filter((x) => x !== drag);
              order.splice(order.indexOf(id), 0, drag);
              community.dispatch({ t: "reorder", order });
              setDrag(null);
            }}
            className="relative rounded-[24px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            aria-label={label}
            aria-current={active === id ? "page" : undefined}
          >
            {children}
            {badge ? <Badge n={badge} /> : null}
          </button>
        </div>
      </TooltipTrigger>
      <TooltipContent side="right" className="font-semibold">{label}</TooltipContent>
    </Tooltip>
  );
  return (
    <nav className="flex w-[72px] shrink-0 flex-col items-center gap-2 overflow-y-auto bg-[hsl(var(--rich))] py-3" aria-label="Servers">
      <Item id="@me" label="Direct messages" badge={dms}>
        <span className={cn("flex h-12 w-12 items-center justify-center overflow-hidden bg-[hsl(var(--sage))] transition-[border-radius]", active === "@me" ? "rounded-[16px]" : "rounded-[24px] group-hover:rounded-[16px]")}>
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className="h-full w-full object-cover" />
        </span>
      </Item>
      <span className="h-0.5 w-8 rounded bg-white/15" />
      {servers.map((srv) => {
        const u = serverUnread(s, srv.id);
        return (
          <Item key={srv.id} id={srv.id} label={srv.name} badge={u.mentions} unread={u.count > 0}>
            <ServerIcon server={srv} active={active === srv.id} />
          </Item>
        );
      })}
      <Tooltip>
        <TooltipTrigger asChild>
          <button onClick={onAdd} className="group flex h-12 w-12 items-center justify-center rounded-[24px] bg-white/10 transition-all hover:rounded-[16px] hover:bg-[hsl(var(--sage))] hover:text-white" aria-label="Create a server">
            <Plus className="h-6 w-6 text-[#9CC3A6] group-hover:text-white" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">Create a server</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <button onClick={onExplore} className="group flex h-12 w-12 items-center justify-center rounded-[24px] bg-white/10 transition-all hover:rounded-[16px] hover:bg-[hsl(var(--sage))]" aria-label="Find or join a server">
            <Compass className="h-6 w-6 text-[#9CC3A6] group-hover:text-white" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">Find or join a server</TooltipContent>
      </Tooltip>
    </nav>
  );
};

/* ------------------------------------------------------------------ user panel (bottom left) */

export const UserPanel = ({ state: s, muted, deaf, setMuted, setDeaf, onSettings, onVoice }: {
  state: CommunityState; muted: boolean; deaf: boolean; setMuted: (v: boolean) => void; setDeaf: (v: boolean) => void; onSettings: () => void; onVoice: (id: string) => void;
}) => {
  const me = s.users[s.me];
  const [open, setOpen] = useState(false);
  const voiceCh = Object.entries(s.voice).find(([, users]) => users.includes(s.me))?.[0];
  const ch = voiceCh ? s.channels[voiceCh] : undefined;
  const srv = ch ? s.servers.find((x) => x.id === ch.serverId) : undefined;
  return (
    <div className="shrink-0 border-t border-border bg-secondary/60">
      {ch && (
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <Signal className="h-4 w-4 text-[#4E9A62]" />
          <button className="min-w-0 flex-1 text-left" onClick={() => onVoice(ch.id)}>
            <p className="text-xs font-bold text-[#3F8352]">Voice connected</p>
            <p className="truncate text-xs text-muted-foreground">{ch.name} / {srv?.name}</p>
          </button>
          <button onClick={() => community.dispatch({ t: "voice", channel: null, user: s.me })} className="rounded-md p-1.5 hover:bg-background" aria-label="Disconnect from voice"><PhoneOff className="h-4 w-4" /></button>
        </div>
      )}
      <div className="flex items-center gap-1 px-2 py-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-background" aria-label="Set your status">
              <Avatar user={me} size={32} presence ring="ring-secondary" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{me.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{me.status || PRESENCE[me.presence].label}</span>
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="start" className="w-56 p-1.5">
            <PresencePicker state={s} onPick={() => setOpen(false)} />
            <div className="my-1 h-px bg-border" />
            <button onClick={() => { setOpen(false); onSettings(); }} className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-secondary">Edit profile and status</button>
          </PopoverContent>
        </Popover>
        <IconBtn label={muted ? "Unmute" : "Mute"} onClick={() => setMuted(!muted)} on={muted}>{muted ? <MicOff className="h-[18px] w-[18px]" /> : <Mic className="h-[18px] w-[18px]" />}</IconBtn>
        <IconBtn label={deaf ? "Undeafen" : "Deafen"} onClick={() => setDeaf(!deaf)} on={deaf}>{deaf ? <HeadphoneOff className="h-[18px] w-[18px]" /> : <Headphones className="h-[18px] w-[18px]" />}</IconBtn>
        <IconBtn label="Profile settings" onClick={onSettings}><Settings className="h-[18px] w-[18px]" /></IconBtn>
      </div>
    </div>
  );
};

const IconBtn = ({ label, onClick, children, on }: { label: string; onClick: () => void; children: React.ReactNode; on?: boolean }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button onClick={onClick} aria-label={label} aria-pressed={on} className={cn("rounded-md p-1.5 hover:bg-background", on ? "text-[hsl(var(--clay))]" : "text-muted-foreground hover:text-foreground")}>{children}</button>
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);

/* ------------------------------------------------------------------ channel sidebar */

export const ChannelSidebar = ({
  state: s, server, active, onPick, onInvite, onSettings, onCreateChannel, onLeave, footer,
}: {
  state: CommunityState; server: Server; active: string; onPick: (id: string) => void; onInvite: () => void; onSettings: () => void;
  onCreateChannel: (categoryId: string | null) => void; onLeave: () => void; footer: React.ReactNode;
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const admin = server.ownerId === s.me || memberRoles(s, server.id, s.me).some((r) => r.admin);
  const channels = Object.values(s.channels).filter((c) => c.serverId === server.id);
  const serverMuted = s.muted.includes(server.id);
  const groups = [{ id: null as string | null, name: "" }, ...server.categories].map((cat) => ({ cat, list: channels.filter((c) => c.categoryId === cat.id) }));

  return (
    <aside className="flex min-w-0 flex-1 flex-col bg-secondary/40 md:w-60 md:flex-none" aria-label={`${server.name} channels`}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4 text-left font-accent text-[17px] font-semibold hover:bg-secondary">
            <span className="truncate">{server.name}</span><ChevronDown className="h-4 w-4 shrink-0" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56" align="start">
          <DropdownMenuItem onClick={onInvite}><UserPlus className="mr-2 h-4 w-4" />Invite people</DropdownMenuItem>
          {admin && <DropdownMenuItem onClick={onSettings}><Settings className="mr-2 h-4 w-4" />Server settings</DropdownMenuItem>}
          {admin && <DropdownMenuItem onClick={() => onCreateChannel(null)}><Plus className="mr-2 h-4 w-4" />Create channel</DropdownMenuItem>}
          {admin && (
            <DropdownMenuItem onClick={() => {
              const name = window.prompt("Category name");
              if (name?.trim()) community.dispatch({ t: "createCategory", serverId: server.id, category: { id: uid("c_"), name: name.trim() } });
            }}><FolderPlus className="mr-2 h-4 w-4" />Create category</DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => community.dispatch({ t: "muteConv", conv: server.id, muted: !serverMuted })}>
            {serverMuted ? <Bell className="mr-2 h-4 w-4" /> : <BellOff className="mr-2 h-4 w-4" />}{serverMuted ? "Unmute server" : "Mute server"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => channels.forEach((c) => { const m = s.messages[c.id]; if (m?.length) community.dispatch({ t: "read", conv: c.id, ts: m[m.length - 1].ts }); })}>
            <Users className="mr-2 h-4 w-4" />Mark as read
          </DropdownMenuItem>
          {server.ownerId !== s.me && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onLeave}><LogOut className="mr-2 h-4 w-4" />Leave server</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {groups.map(({ cat, list }) => {
          if (!list.length && !cat.id) return null;
          const closed = cat.id ? collapsed[cat.id] : false;
          return (
            <div key={cat.id ?? "none"} className="pt-4">
              {cat.id && (
                <div className="group flex items-center px-1">
                  <button onClick={() => setCollapsed((c) => ({ ...c, [cat.id!]: !closed }))} className="flex flex-1 items-center gap-0.5 text-xs font-semibold text-muted-foreground hover:text-foreground" aria-expanded={!closed}>
                    <ChevronDown className={cn("h-3 w-3 transition-transform", closed && "-rotate-90")} />{cat.name}
                  </button>
                  {admin && <button onClick={() => onCreateChannel(cat.id)} className="text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100" aria-label={`Create channel in ${cat.name}`}><Plus className="h-4 w-4" /></button>}
                </div>
              )}
              {list.map((c) => {
                const u = unreadFor(s, c.id);
                const isActive = active === c.id;
                const muted = s.muted.includes(c.id) || serverMuted;
                if (closed && !isActive && !u.count) return null;
                const Icon = c.kind === "voice" ? Volume2 : c.kind === "announcement" ? Megaphone : Hash;
                const inVoice = s.voice[c.id] ?? [];
                return (
                  <div key={c.id}>
                    <div className="group relative">
                      {u.count > 0 && !isActive && !muted && c.kind !== "voice" && <span className="absolute -left-2 top-1/2 h-2 w-1 -translate-y-1/2 rounded-r-full bg-foreground" />}
                      <button
                        onClick={() => onPick(c.id)}
                        className={cn(
                          "mt-0.5 flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[15px]",
                          isActive ? "bg-primary/10 font-semibold text-foreground" : "hover:bg-secondary",
                          !isActive && (u.count && !muted && c.kind !== "voice" ? "font-semibold text-foreground" : "text-muted-foreground"),
                          muted && "opacity-60",
                        )}
                        aria-current={isActive ? "page" : undefined}
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0 opacity-70" />
                        <span className="truncate">{c.name}</span>
                        {u.mentions > 0 && <span className="ml-auto rounded-full bg-[hsl(var(--clay))] px-1.5 text-[11px] font-bold leading-4 text-white">{u.mentions}</span>}
                      </button>
                      {admin && !isActive && (
                        <button
                          onClick={() => { if (window.confirm(`Delete ${c.kind === "voice" ? "" : "#"}${c.name}? Its messages are removed too.`)) community.dispatch({ t: "deleteChannel", id: c.id }); }}
                          className="absolute right-1.5 top-1/2 hidden -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-destructive group-hover:block"
                          aria-label={`Delete ${c.name}`}
                        ><X className="h-3.5 w-3.5" /></button>
                      )}
                    </div>
                    {inVoice.length > 0 && (
                      <div className="mb-1 ml-7 space-y-0.5">
                        {inVoice.map((id) => (
                          <div key={id} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-sm text-muted-foreground">
                            <Avatar user={s.users[id]} size={22} />{s.users[id]?.name}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {footer}
    </aside>
  );
};

/* ------------------------------------------------------------------ DM sidebar */

export const DMSidebar = ({ state: s, active, onPick, onFriends, footer }: { state: CommunityState; active: string; onPick: (id: string) => void; onFriends: () => void; footer: React.ReactNode }) => {
  const [q, setQ] = useState("");
  const dms = [...s.dms]
    .map((d) => ({ d, last: (s.messages[d.id] ?? []).at(-1)?.ts ?? 0 }))
    .sort((a, b) => b.last - a.last)
    .filter(({ d }) => !q || convTitle(s, d.id).toLowerCase().includes(q.toLowerCase()));
  const pendingIn = s.pending.filter((p) => p.incoming).length;
  return (
    <aside className="flex min-w-0 flex-1 flex-col bg-secondary/40 md:w-60 md:flex-none" aria-label="Direct messages">
      <div className="flex h-14 shrink-0 items-center border-b border-border px-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a conversation" className="w-full rounded-lg bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring" aria-label="Find a conversation" />
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-2">
        <button onClick={onFriends} className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left font-semibold", active === "friends" ? "bg-primary/10" : "text-muted-foreground hover:bg-secondary")}>
          <Users className="h-5 w-5" />Friends
          {pendingIn > 0 && <span className="ml-auto rounded-full bg-[hsl(var(--clay))] px-1.5 text-[11px] font-bold leading-4 text-white">{pendingIn}</span>}
        </button>
        <p className="px-2 pb-1 pt-4 text-xs font-semibold text-muted-foreground">Direct messages</p>
        {dms.map(({ d }) => {
          const other = s.users[d.members.find((m) => m !== s.me) ?? ""];
          const u = unreadFor(s, d.id);
          return (
            <div key={d.id} className="group relative">
              <button onClick={() => onPick(d.id)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left", active === d.id ? "bg-primary/10" : "hover:bg-secondary", u.count ? "font-semibold" : "text-muted-foreground")} aria-current={active === d.id ? "page" : undefined}>
                <Avatar user={other} size={32} presence ring="ring-secondary" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-foreground">{other?.name}</span>
                  {other?.status && <span className="block truncate text-xs text-muted-foreground">{other.status}</span>}
                </span>
                {u.count > 0 && <span className="rounded-full bg-[hsl(var(--clay))] px-1.5 text-[11px] font-bold leading-4 text-white">{u.count}</span>}
              </button>
            </div>
          );
        })}
        {!dms.length && <p className="px-2 py-4 text-sm text-muted-foreground">{q ? "No conversation matches." : "No direct messages yet. Click someone's name and choose Message."}</p>}
      </div>
      {footer}
    </aside>
  );
};
