import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Hash, Megaphone, Users, Pin, MessageSquareText, Search, Bell, BellOff, AtSign, X, ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Message } from "@/community/types";
import { community, useCommunity, uid } from "@/community/store";
import { plain } from "@/community/markdown";
import { useSettings } from "@/lib/settings";
import { Avatar, convTitle, dmFor } from "./common";
import { ServerRail, ChannelSidebar, DMSidebar, UserPanel } from "./Sidebar";
import { MessageList, Composer, ChannelIntro } from "./Chat";
import { MemberList, ProfileCard, ThreadPanel, SidePanel } from "./Panels";
import { FriendsView, VoiceRoom } from "./Home";
import { CreateServerDialog, CreateChannelDialog, InviteDialog, ExploreDialog, ServerSettingsDialog, UserSettingsDialog, QuickSwitcher } from "./Modals";

const LAST = "simie.community.last.v1";

export default function CommunityPage() {
  const s = useCommunity();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();

  /* ---------------- where am I */
  const remembered = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(LAST) || "{}") as Record<string, string>;
    } catch {
      return {};
    }
  }, []);
  const serverParam = params.get("s") ?? remembered.s ?? "s_hq";
  const serverId = serverParam === "@me" || !s.serverOrder.includes(serverParam) ? (serverParam === "@me" ? "@me" : s.serverOrder[0] ?? "@me") : serverParam;
  const server = serverId === "@me" ? null : s.servers.find((x) => x.id === serverId) ?? null;
  const firstText = (sid: string) => {
    const list = Object.values(s.channels).filter((c) => c.serverId === sid && c.kind !== "voice");
    const srv = s.servers.find((x) => x.id === sid);
    const order = [null, ...(srv?.categories.map((c) => c.id) ?? [])];
    list.sort((a, b) => order.indexOf(a.categoryId) - order.indexOf(b.categoryId));
    return list.find((c) => c.name === "general")?.id ?? list[0]?.id ?? "";
  };
  let conv = params.get("c") ?? (serverId === remembered.s ? remembered.c : undefined) ?? "";
  if (server && (!s.channels[conv] || s.channels[conv].serverId !== server.id)) conv = remembered[`c:${server.id}`] && s.channels[remembered[`c:${server.id}`]]?.serverId === server.id ? remembered[`c:${server.id}`] : firstText(server.id);
  if (!server && conv !== "friends" && !s.dms.some((d) => d.id === conv)) conv = "friends";
  const channel = s.channels[conv];
  const isVoice = channel?.kind === "voice";
  const threadId = params.get("t");
  const [highlight, setHighlight] = useState<string | null>(null);

  useEffect(() => {
    const next = { ...remembered, s: serverId, c: conv, [`c:${serverId}`]: conv };
    Object.assign(remembered, next);
    try {
      localStorage.setItem(LAST, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, [serverId, conv, remembered]);

  const go = useCallback(
    (sid: string | null, c?: string, extra: Record<string, string> = {}) => {
      const p: Record<string, string> = { s: sid ?? "@me" };
      if (c) p.c = c;
      setParams({ ...p, ...extra });
      setPanel(null);
      if (c) setMobileChat(true);
    },
    [setParams],
  );

  /* ---------------- my identity follows the profile name */
  useEffect(() => {
    const me = s.users[s.me];
    if (me && settings.name && me.name === "You") community.dispatch({ t: "profile", user: s.me, patch: { name: settings.name } });
  }, [settings.name, s.users, s.me]);

  /* ---------------- UI state */
  const [reply, setReply] = useState<Message | null>(null);
  const [showMembers, setShowMembers] = useState(true);
  const [panel, setPanel] = useState<null | "pins" | "threads" | "search">(null);
  const [query, setQuery] = useState("");
  const [profile, setProfile] = useState<{ id: string; rect: DOMRect } | null>(null);
  const [dialog, setDialog] = useState<null | "create" | "explore" | "invite" | "settings" | "me" | "switch">(null);
  const [newChannelIn, setNewChannelIn] = useState<string | null | undefined>(undefined);
  const [muted, setMuted] = useState(false);
  /** phones show the channel list or the conversation, not both */
  const [mobileChat, setMobileChat] = useState(() => params.has("c"));
  const [deaf, setDeaf] = useState(false);

  useEffect(() => setReply(null), [conv]);

  /* ---------------- Ctrl+K */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDialog("switch");
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  /* ---------------- toasts for mentions and DMs elsewhere */
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const all = new Set<string>();
    const fresh: Message[] = [];
    for (const [c, msgs] of Object.entries(s.messages))
      for (const m of msgs) {
        all.add(m.id);
        if (seen.current && !seen.current.has(m.id) && m.authorId !== s.me && c !== conv && c !== threadId) fresh.push(m);
      }
    seen.current = all;
    for (const m of fresh) {
      const ch = s.channels[m.channelId];
      const mention = m.content.includes(`<@${s.me}>`);
      const dm = m.channelId.startsWith("dm_");
      if (!mention && !dm) continue;
      if (s.muted.includes(m.channelId) || (ch && s.muted.includes(ch.serverId))) continue;
      toast(`${s.users[m.authorId]?.name}${ch ? ` in #${ch.name}` : ""}`, {
        description: plain(m.content, s).slice(0, 120),
        action: { label: "Open", onClick: () => (ch ? go(ch.serverId, ch.id) : go(null, m.channelId)) },
      });
    }
  }, [s, conv, threadId, go]);

  /* ---------------- tab title shows unread */
  useEffect(() => {
    const prev = document.title;
    document.title = `${convTitle(s, conv) || "Friends"} · Community · simie`;
    return () => {
      document.title = prev;
    };
  }, [s, conv]);

  const openProfile = (id: string, el: HTMLElement) => setProfile({ id, rect: el.getBoundingClientRect() });
  const openChannel = (id: string) => {
    const ch = s.channels[id];
    if (ch) go(ch.serverId, ch.id);
  };
  const openDM = (userId: string) => {
    const dm = dmFor(s, userId);
    community.dispatch({ t: "openDM", dm });
    setProfile(null);
    go(null, dm.id);
  };
  const startThread = (m: Message) => {
    const name = plain(m.content, s).slice(0, 40).trim() || "New thread";
    const id = uid("t_");
    community.dispatch({ t: "thread", conv: m.channelId, thread: { id, channelId: m.channelId, parentId: m.id, name, createdBy: s.me } });
    setParams({ s: serverId, c: conv, t: id });
  };
  const openThread = (id: string) => setParams({ s: serverId, c: conv, t: id });
  const jump = (c: string, msgId: string) => {
    const ch = s.channels[c];
    const t = s.threads[c];
    if (t) {
      setParams({ s: serverId, c: t.channelId, t: t.id });
    } else if (ch) setParams({ s: ch.serverId, c });
    else setParams({ s: "@me", c });
    setHighlight(msgId);
    setTimeout(() => setHighlight(null), 1700);
  };

  const ctx = { state: s, serverId: server?.id ?? null, onProfile: openProfile, onChannel: openChannel, onOpenThread: openThread, onStartThread: startThread };
  const userPanel = <UserPanel state={s} muted={muted} deaf={deaf} setMuted={setMuted} setDeaf={(v) => { setDeaf(v); if (v) setMuted(true); }} onSettings={() => setDialog("me")} onVoice={openChannel} />;
  const convMuted = s.muted.includes(conv);
  const dmOther = !server && conv !== "friends" ? s.users[s.dms.find((d) => d.id === conv)?.members.find((m) => m !== s.me) ?? ""] : undefined;

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <style>{`@keyframes simie-flash { 0%,30% { background: hsl(var(--clay-tint)); } 100% { background: transparent; } }`}</style>
      <div className={cn("min-w-0 md:flex md:flex-none", mobileChat ? "hidden" : "flex flex-1")}>
      <ServerRail state={s} active={serverId} onPick={(id) => { go(id === "@me" ? null : id); setMobileChat(false); }} onAdd={() => setDialog("create")} onExplore={() => setDialog("explore")} />

      {server ? (
        <ChannelSidebar
          state={s} server={server} active={conv}
          onPick={(id) => go(server.id, id)}
          onInvite={() => setDialog("invite")}
          onSettings={() => setDialog("settings")}
          onCreateChannel={(cat) => setNewChannelIn(cat)}
          onLeave={() => {
            community.dispatch({ t: "leave", serverId: server.id, user: s.me });
            toast(`You left ${server.name}`);
            go(s.serverOrder.find((x) => x !== server.id) ?? null);
          }}
          footer={userPanel}
        />
      ) : (
        <DMSidebar state={s} active={conv} onPick={(id) => go(null, id)} onFriends={() => go(null, "friends")} footer={userPanel} />
      )}
      </div>

      <div className={cn("min-w-0 flex-1 flex-col md:flex", mobileChat ? "flex" : "hidden")}>
      <button onClick={() => setMobileChat(false)} className="flex shrink-0 items-center gap-1 border-b border-border px-3 py-2 text-sm font-semibold text-muted-foreground md:hidden">
        <ChevronLeft className="h-4 w-4" />{server ? server.name : "Direct messages"}
      </button>
      <div className="flex min-h-0 flex-1">

      {/* main column */}
      {conv === "friends" && !server ? (
        <FriendsView state={s} onMessage={openDM} onProfile={openProfile} />
      ) : isVoice ? (
        <VoiceRoom state={s} channelId={conv} muted={muted} deaf={deaf} setMuted={setMuted} setDeaf={(v) => { setDeaf(v); if (v) setMuted(true); }} />
      ) : (
        <section className="flex min-w-0 flex-1 flex-col bg-background" aria-label={convTitle(s, conv)}>
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
            {dmOther ? (
              <><AtSign className="h-5 w-5 text-muted-foreground" /><Avatar user={dmOther} size={24} presence ring="ring-background" /><span className="font-semibold">{dmOther.name}</span></>
            ) : channel ? (
              <>
                {channel.kind === "announcement" ? <Megaphone className="h-5 w-5 text-muted-foreground" /> : <Hash className="h-5 w-5 text-muted-foreground" />}
                <span className="shrink-0 whitespace-nowrap font-semibold">{channel.name}</span>
                {channel.topic && <><span className="mx-1 h-5 w-px bg-border" /><span className="hidden truncate text-sm text-muted-foreground md:block">{channel.topic}</span></>}
              </>
            ) : null}
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              {channel && <HeaderBtn label="Threads" on={panel === "threads"} onClick={() => setPanel(panel === "threads" ? null : "threads")}><MessageSquareText /></HeaderBtn>}
              <HeaderBtn label={convMuted ? "Unmute channel" : "Mute channel"} on={convMuted} onClick={() => community.dispatch({ t: "muteConv", conv, muted: !convMuted })}>{convMuted ? <BellOff /> : <Bell />}</HeaderBtn>
              <HeaderBtn label="Pinned messages" on={panel === "pins"} onClick={() => setPanel(panel === "pins" ? null : "pins")}><Pin /></HeaderBtn>
              {server && <HeaderBtn label={showMembers ? "Hide member list" : "Show member list"} on={showMembers} onClick={() => setShowMembers(!showMembers)}><Users /></HeaderBtn>}
              <div className="relative ml-2 hidden md:block">
                <input
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setPanel(e.target.value ? "search" : panel === "search" ? null : panel); }}
                  onFocus={() => query && setPanel("search")}
                  placeholder={server ? `Search ${server.name}` : "Search"}
                  className="h-8 w-44 rounded-lg bg-secondary pl-2.5 pr-7 text-sm outline-none transition-[width] focus:w-60 focus:ring-2 focus:ring-ring"
                  aria-label="Search messages"
                />
                {query ? (
                  <button onClick={() => { setQuery(""); setPanel(null); }} className="absolute right-2 top-2" aria-label="Clear search"><X className="h-4 w-4 text-muted-foreground" /></button>
                ) : <Search className="pointer-events-none absolute right-2 top-2 h-4 w-4 text-muted-foreground" />}
              </div>
            </div>
          </header>
          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <MessageList {...ctx} conv={conv} highlight={highlight} onReply={setReply} intro={<ChannelIntro state={s} conv={conv} />} />
              <Composer
                conv={conv} state={s} serverId={server?.id ?? null}
                placeholder={dmOther ? `Message @${dmOther.name}` : channel ? `Message #${channel.name}` : "Message"}
                replyTo={reply} clearReply={() => setReply(null)}
              />
            </div>
            {threadId && s.threads[threadId] ? (
              <ThreadPanel {...ctx} threadId={threadId} onClose={() => setParams({ s: serverId, c: conv })} />
            ) : panel ? (
              <SidePanel kind={panel} state={s} conv={conv} serverId={server?.id ?? null} query={query} onClose={() => { setPanel(null); if (panel === "search") setQuery(""); }} onJump={jump} onOpenThread={openThread} />
            ) : server && showMembers ? (
              <MemberList state={s} serverId={server.id} onProfile={openProfile} />
            ) : null}
          </div>
        </section>
      )}
      </div>
      </div>

      {profile && <ProfileCard state={s} userId={profile.id} anchor={profile.rect} serverId={server?.id ?? null} onClose={() => setProfile(null)} onMessage={openDM} />}

      <CreateServerDialog open={dialog === "create"} onClose={() => setDialog(null)} state={s} onCreated={(sid, c) => go(sid, c)} />
      <ExploreDialog open={dialog === "explore"} onClose={() => setDialog(null)} state={s} onJoined={(sid) => go(sid)} />
      <InviteDialog server={dialog === "invite" ? server : null} onClose={() => setDialog(null)} />
      <ServerSettingsDialog server={dialog === "settings" ? server : null} state={s} onClose={() => setDialog(null)} onDeleted={() => go(null)} />
      <UserSettingsDialog open={dialog === "me"} onClose={() => setDialog(null)} state={s} />
      <QuickSwitcher open={dialog === "switch"} onClose={() => setDialog(null)} state={s} onGo={(sid, c) => go(sid, c)} />
      <CreateChannelDialog server={newChannelIn !== undefined ? server : null} categoryId={newChannelIn ?? null} onClose={() => setNewChannelIn(undefined)} onCreated={(id) => server && go(server.id, id)} />
    </div>
  );
}

const HeaderBtn = ({ label, on, onClick, children }: { label: string; on?: boolean; onClick: () => void; children: React.ReactNode }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button onClick={onClick} aria-label={label} aria-pressed={on} className={cn("rounded-md p-1.5 [&_svg]:h-5 [&_svg]:w-5", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>{children}</button>
    </TooltipTrigger>
    <TooltipContent side="bottom">{label}</TooltipContent>
  </Tooltip>
);
