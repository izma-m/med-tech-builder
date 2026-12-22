import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Reply, SmilePlus, MessageSquareText, Pencil, Trash2, Pin, Copy, PlusCircle, Smile, SendHorizontal, X,
  CircuitBoard, NotebookPen, ImagePlus, Lock, Hash, Megaphone, Link2,
} from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Attachment, CommunityState, Embed, Message } from "@/community/types";
import { community, uid, nameColour, canPost, useTyping, memberRoles } from "@/community/store";
import { Markdown, EMOJI, QUICK_REACTIONS, plain } from "@/community/markdown";
import { respond } from "@/community/bot";
import { Avatar, BotTag, stamp, timeOf, dayLabel } from "./common";
import { ShareDialog } from "./Modals";

/* ------------------------------------------------------------------ helpers */

const GROUP_MS = 7 * 60_000;

export interface ChatCtx {
  state: CommunityState;
  serverId: string | null;
  onProfile: (userId: string, el: HTMLElement) => void;
  onChannel: (channelId: string) => void;
  onOpenThread?: (threadId: string) => void;
  onStartThread?: (m: Message) => void;
}

const isAdmin = (s: CommunityState, serverId: string | null) => {
  if (!serverId) return false;
  const server = s.servers.find((x) => x.id === serverId);
  if (!server) return false;
  return server.ownerId === s.me || memberRoles(s, serverId, s.me).some((r) => r.admin);
};

/* ------------------------------------------------------------------ embeds and attachments */

const EmbedCard = ({ e }: { e: Embed }) => {
  if (e.kind === "circuit")
    return (
      <div className="mt-1.5 flex max-w-md items-center gap-3 rounded-xl border border-border border-l-4 border-l-[hsl(var(--sage))] bg-card p-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-secondary text-[hsl(var(--rich))]"><CircuitBoard className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-muted-foreground">Circuit · {e.parts} parts</p>
          <p className="truncate font-semibold text-foreground">{e.title}</p>
        </div>
        {e.code ? (
          <Link to={`/app/circuits?c=${e.code}`} className="shrink-0 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90">
            Open in builder
          </Link>
        ) : null}
      </div>
    );
  if (e.kind === "entry")
    return (
      <div className="mt-1.5 flex max-w-md items-center gap-3 rounded-xl border border-border border-l-4 border-l-[hsl(var(--clay))] bg-card p-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--clay-tint))] text-[hsl(var(--clay))]"><NotebookPen className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-muted-foreground">Notebook entry · {e.entryType}{e.course ? ` · ${e.course}` : ""}</p>
          <p className="truncate font-semibold text-foreground">{e.title}</p>
        </div>
        {typeof e.score === "number" && <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">{e.score}%</span>}
      </div>
    );
  return (
    <a href={e.url} target="_blank" rel="noreferrer noopener" className="mt-1.5 block max-w-md rounded-xl border border-border border-l-4 border-l-[hsl(var(--blue))] bg-card p-3 hover:bg-secondary/40">
      <p className="flex items-center gap-1.5 font-semibold text-[hsl(var(--blue))]"><Link2 className="h-3.5 w-3.5" />{e.title}</p>
      {e.description && <p className="mt-0.5 text-sm text-muted-foreground">{e.description}</p>}
    </a>
  );
};

const Attachments = ({ items }: { items: Attachment[] }) => (
  <div className="mt-1.5 flex flex-wrap gap-2">
    {items.map((a, i) =>
      a.url && a.type.startsWith("image/") ? (
        <a key={i} href={a.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-border">
          <img src={a.url} alt={a.name} className="max-h-72 max-w-[min(420px,100%)] object-contain" />
        </a>
      ) : (
        <a key={i} href={a.url} download={a.name} className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm hover:bg-secondary/40">
          <span className="font-semibold text-[hsl(var(--blue))]">{a.name}</span>
          <span className="text-xs text-muted-foreground">{(a.size / 1024).toFixed(0)} KB</span>
        </a>
      ),
    )}
  </div>
);

/* ------------------------------------------------------------------ emoji picker */

export const EmojiPicker = ({ onPick }: { onPick: (e: string) => void }) => {
  const [q, setQ] = useState("");
  const all = useMemo(() => [...new Set([...QUICK_REACTIONS, ...Object.values(EMOJI)])], []);
  const named = Object.entries(EMOJI).filter(([k]) => k.includes(q.toLowerCase()));
  const list = q ? [...new Set(named.map(([, v]) => v))] : all;
  return (
    <div className="w-64">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an emoji" className="mb-2 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring" />
      <div className="grid max-h-48 grid-cols-8 gap-0.5 overflow-y-auto">
        {list.map((e) => (
          <button key={e} onClick={() => onPick(e)} className="rounded-md p-1 text-xl hover:bg-secondary" aria-label={`React with ${e}`}>{e}</button>
        ))}
        {!list.length && <p className="col-span-8 py-3 text-center text-xs text-muted-foreground">No emoji called “{q}”</p>}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ one message */

interface ItemProps extends ChatCtx {
  m: Message;
  conv: string;
  grouped: boolean;
  highlight?: boolean;
  editing: boolean;
  setEditing: (id: string | null) => void;
  onReply: (m: Message) => void;
  inThread?: boolean;
}

const MessageItem = ({ m, conv, grouped, highlight, editing, setEditing, onReply, inThread, ...ctx }: ItemProps) => {
  const { state: s, serverId } = ctx;
  const author = s.users[m.authorId];
  const mine = m.authorId === s.me;
  const admin = isAdmin(s, serverId);
  const colour = nameColour(s, serverId, m.authorId);
  const mentionsMe = m.content.includes(`<@${s.me}>`) || m.content.includes("@everyone");
  const parent = m.replyTo ? (s.messages[conv] ?? []).find((x) => x.id === m.replyTo) : undefined;
  const thread = m.threadId ? s.threads[m.threadId] : undefined;
  const threadMsgs = thread ? s.messages[thread.id] ?? [] : [];
  const [draft, setDraft] = useState(m.content);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => setDraft(m.content), [editing, m.content]);

  const react = (emoji: string) => community.dispatch({ t: "react", conv, id: m.id, emoji, user: s.me });
  const saveEdit = () => {
    const t = draft.trim();
    if (!t) community.dispatch({ t: "delete", conv, id: m.id });
    else if (t !== m.content) community.dispatch({ t: "edit", conv, id: m.id, content: t, ts: Date.now() });
    setEditing(null);
  };

  if (m.system)
    return (
      <div className="flex items-center gap-3 px-4 py-1 text-sm text-muted-foreground">
        <span className="w-10 text-center">→</span>
        <span><Markdown text={m.content} state={s} onChannel={ctx.onChannel} onMention={ctx.onProfile} /> <span className="text-xs">{stamp(m.ts)}</span></span>
      </div>
    );

  return (
    <div
      id={`msg-${m.id}`}
      className={cn(
        "group relative px-4 transition-colors hover:bg-secondary/40",
        grouped ? "py-0.5" : "mt-3 py-0.5",
        mentionsMe && "border-l-2 border-[hsl(var(--clay))] bg-[hsl(var(--clay-tint))]/50 hover:bg-[hsl(var(--clay-tint))]/70",
        highlight && "animate-[simie-flash_1.6s_ease-out]",
      )}
    >
      {parent && (
        <button
          onClick={() => document.getElementById(`msg-${parent.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
          className="ml-[52px] flex max-w-[calc(100%-52px)] items-center gap-1.5 truncate pb-0.5 text-left text-[13px] text-muted-foreground before:mr-1 before:h-2 before:w-6 before:shrink-0 before:-translate-x-1 before:translate-y-1 before:rounded-tl-md before:border-l-2 before:border-t-2 before:border-border hover:text-foreground"
        >
          <Avatar user={s.users[parent.authorId]} size={16} />
          <span className="font-semibold" style={{ color: nameColour(s, serverId, parent.authorId) }}>{s.users[parent.authorId]?.name}</span>
          <span className="truncate">{plain(parent.content, s).slice(0, 120)}</span>
        </button>
      )}
      <div className="flex gap-3">
        <div className="w-10 shrink-0">
          {grouped ? (
            <span className="invisible block pt-1 text-right text-[10px] text-muted-foreground group-hover:visible">{timeOf(m.ts)}</span>
          ) : (
            <button onClick={(e) => ctx.onProfile(m.authorId, e.currentTarget)} className="mt-0.5 block rounded-full focus-visible:ring-2 focus-visible:ring-ring">
              <Avatar user={author} size={40} />
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {!grouped && (
            <div className="flex items-baseline gap-2">
              <button onClick={(e) => ctx.onProfile(m.authorId, e.currentTarget)} className="font-semibold hover:underline" style={{ color: colour }}>
                {author?.name ?? "Deleted user"}
              </button>
              {author?.bot && <BotTag />}
              <span className="text-xs text-muted-foreground">{stamp(m.ts)}</span>
              {m.pinned && <Pin className="h-3 w-3 text-[hsl(var(--clay))]" aria-label="Pinned" />}
            </div>
          )}
          {editing ? (
            <div className="my-1">
              <textarea
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    saveEdit();
                  }
                  if (e.key === "Escape") setEditing(null);
                }}
                rows={Math.min(8, draft.split("\n").length + 1)}
                className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-[15px] outline-none focus:ring-2 focus:ring-ring"
              />
              <p className="text-xs text-muted-foreground">Escape to <button className="text-[hsl(var(--blue))] hover:underline" onClick={() => setEditing(null)}>cancel</button> · Enter to <button className="text-[hsl(var(--blue))] hover:underline" onClick={saveEdit}>save</button></p>
            </div>
          ) : (
            <div className="whitespace-pre-wrap break-words text-[15px] leading-[1.45] text-foreground">
              <Markdown text={m.content} state={s} onChannel={ctx.onChannel} onMention={ctx.onProfile} />
              {m.editedTs && <span className="ml-1 text-[10px] text-muted-foreground" title={stamp(m.editedTs)}>(edited)</span>}
            </div>
          )}
          {m.attachments?.length ? <Attachments items={m.attachments} /> : null}
          {m.embeds?.map((e, i) => <EmbedCard key={i} e={e} />)}
          {Object.keys(m.reactions).length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {Object.entries(m.reactions).map(([emoji, users]) => {
                const minePicked = users.includes(s.me);
                return (
                  <Tooltip key={emoji}>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => react(emoji)}
                        className={cn(
                          "flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-sm",
                          minePicked ? "border-[hsl(var(--blue))] bg-[hsl(var(--blue-tint))]" : "border-transparent bg-secondary hover:border-border",
                        )}
                        aria-pressed={minePicked}
                      >
                        <span>{emoji}</span>
                        <span className={cn("text-xs font-semibold", minePicked ? "text-[hsl(var(--blue))]" : "text-muted-foreground")}>{users.length}</span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{users.map((u) => (u === s.me ? "You" : s.users[u]?.name)).join(", ")} reacted with {emoji}</TooltipContent>
                  </Tooltip>
                );
              })}
              <Popover>
                <PopoverTrigger asChild>
                  <button className="rounded-lg bg-secondary px-1.5 py-0.5 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100" aria-label="Add reaction"><SmilePlus className="h-4 w-4" /></button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-2"><EmojiPicker onPick={react} /></PopoverContent>
              </Popover>
            </div>
          )}
          {thread && !inThread && (
            <button onClick={() => ctx.onOpenThread?.(thread.id)} className="mt-1.5 flex max-w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left hover:bg-secondary/40 sm:max-w-md">
              <MessageSquareText className="h-4 w-4 shrink-0 text-[hsl(var(--sage))]" />
              <span className="truncate font-semibold">{thread.name}</span>
              <span className="shrink-0 text-xs font-semibold text-[hsl(var(--blue))]">{threadMsgs.length} {threadMsgs.length === 1 ? "message" : "messages"} ›</span>
            </button>
          )}
        </div>
      </div>

      {/* hover toolbar */}
      {!editing && (
        <div className={cn("absolute -top-4 right-4 z-10 hidden items-center rounded-lg border border-border bg-card shadow-sm group-hover:flex group-focus-within:flex", pickerOpen && "flex")}>
          {QUICK_REACTIONS.slice(0, 3).map((e) => (
            <button key={e} onClick={() => react(e)} className="px-1.5 py-1 text-base hover:bg-secondary" aria-label={`React with ${e}`}>{e}</button>
          ))}
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <button className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Add reaction"><SmilePlus className="h-4 w-4" /></button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" align="end"><EmojiPicker onPick={(e) => { react(e); setPickerOpen(false); }} /></PopoverContent>
          </Popover>
          <Tip label="Reply"><button onClick={() => onReply(m)} className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Reply"><Reply className="h-4 w-4" /></button></Tip>
          {!inThread && ctx.onStartThread && !m.threadId && !conv.startsWith("dm_") && (
            <Tip label="Create thread"><button onClick={() => ctx.onStartThread!(m)} className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Create thread"><MessageSquareText className="h-4 w-4" /></button></Tip>
          )}
          {mine && <Tip label="Edit"><button onClick={() => setEditing(m.id)} className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Edit"><Pencil className="h-4 w-4" /></button></Tip>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="More">⋯</button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(admin || mine || conv.startsWith("dm_")) && (
                <DropdownMenuItem onClick={() => community.dispatch({ t: "pin", conv, id: m.id, pinned: !m.pinned })}><Pin className="mr-2 h-4 w-4" />{m.pinned ? "Unpin message" : "Pin message"}</DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => { navigator.clipboard?.writeText(m.content); toast.success("Copied text"); }}><Copy className="mr-2 h-4 w-4" />Copy text</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { navigator.clipboard?.writeText(`${location.href.split("#")[0]}#msg-${m.id}`); toast.success("Copied message link"); }}><Link2 className="mr-2 h-4 w-4" />Copy message link</DropdownMenuItem>
              {(mine || admin) && (
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => { community.dispatch({ t: "delete", conv, id: m.id }); toast("Message deleted"); }}>
                  <Trash2 className="mr-2 h-4 w-4" />Delete message
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
};

const Tip = ({ label, children }: { label: string; children: ReactNode }) => (
  <Tooltip>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);

/* ------------------------------------------------------------------ message list */

export const MessageList = ({
  conv, intro, highlight, onReply, inThread, ...ctx
}: ChatCtx & { conv: string; intro: ReactNode; highlight?: string | null; onReply: (m: Message) => void; inThread?: boolean }) => {
  const s = ctx.state;
  const msgs = s.messages[conv] ?? [];
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [editing, setEditing] = useState<string | null>(null);
  // the read marker when the conversation was opened, so "New messages" stays put while reading
  const [readAt, setReadAt] = useState(() => s.reads[conv] ?? 0);

  useEffect(() => {
    setReadAt(community.get().reads[conv] ?? 0);
    atBottom.current = true;
  }, [conv]);

  // mark read whenever new messages arrive while open
  const lastTs = msgs.length ? msgs[msgs.length - 1].ts : 0;
  useEffect(() => {
    if (lastTs && document.visibilityState === "visible") community.dispatch({ t: "read", conv, ts: lastTs });
  }, [conv, lastTs]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (highlight) {
      document.getElementById(`msg-${highlight}`)?.scrollIntoView({ block: "center" });
      return;
    }
    if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [conv, msgs.length, highlight]);

  // stay pinned to the bottom when content grows (reactions, images loading)
  useEffect(() => {
    const el = scroller.current;
    const inner = el?.firstElementChild?.parentElement;
    if (!el || !inner || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [conv, msgs.length]);

  // ↑ in an empty composer edits my last message
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d !== conv) return;
      const last = [...msgs].reverse().find((m) => m.authorId === s.me && !m.system);
      if (last) setEditing(last.id);
    };
    window.addEventListener("simie:edit-last", h);
    return () => window.removeEventListener("simie:edit-last", h);
  }, [conv, msgs, s.me]);

  const firstUnread = msgs.findIndex((m) => m.ts > readAt && m.authorId !== s.me);

  return (
    <div
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      }}
      className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-4"
    >
      <div className="px-4 pb-2 pt-10">{intro}</div>
      {msgs.map((m, i) => {
        const prev = msgs[i - 1];
        const newDay = !prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString();
        const unread = i === firstUnread;
        const grouped = !!prev && !newDay && !unread && !m.replyTo && !prev.system && !m.system && prev.authorId === m.authorId && m.ts - prev.ts < GROUP_MS;
        return (
          <Fragment key={m.id}>
            {newDay && (
              <div className="mx-4 my-3 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <span className="h-px flex-1 bg-border" />{dayLabel(m.ts)}<span className="h-px flex-1 bg-border" />
              </div>
            )}
            {unread && (
              <div className="relative mx-4 my-2 h-px bg-[hsl(var(--clay))]">
                <span className="absolute -top-2 right-0 rounded bg-[hsl(var(--clay))] px-1.5 text-[10px] font-bold uppercase text-white">New</span>
              </div>
            )}
            <MessageItem m={m} conv={conv} grouped={grouped} highlight={highlight === m.id} editing={editing === m.id} setEditing={setEditing} onReply={onReply} inThread={inThread} {...ctx} />
          </Fragment>
        );
      })}
    </div>
  );
};

/* ------------------------------------------------------------------ composer */

const SLASH = [
  { cmd: "/share-circuit", hint: "Share a circuit from the builder" },
  { cmd: "/share-entry", hint: "Share a notebook entry" },
  { cmd: "/shrug", hint: "Append ¯\\_(ツ)_/¯" },
  { cmd: "/spoiler", hint: "Hide your message as a spoiler" },
  { cmd: "/help", hint: "Formatting and commands" },
];

const HELP_TEXT = "**Formatting**: \\*\\*bold\\*\\*, \\*italic\\*, \\_\\_underline\\_\\_, \\~\\~strike\\~\\~, \\|\\|spoiler\\|\\|, \\`code\\`, \\`\\`\\`code block\\`\\`\\`, > quote, :emoji:\n**Mentions**: @name for people, #channel for channels\n**Keys**: Enter sends, Shift+Enter adds a line, ↑ edits your last message, Ctrl+K jumps anywhere\n**Commands**: /share-circuit, /share-entry, /shrug, /spoiler";

export const Composer = ({
  conv, state: s, serverId, placeholder, replyTo, clearReply, compact,
}: {
  conv: string; state: CommunityState; serverId: string | null; placeholder: string;
  replyTo: Message | null; clearReply: () => void; compact?: boolean;
}) => {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [embeds, setEmbeds] = useState<Embed[]>([]);
  const [share, setShare] = useState<null | "circuit" | "entry">(null);
  const [sel, setSel] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const typing = useTyping(conv, s.me);
  const allowed = canPost(s, conv) || !s.channels[conv];

  useEffect(() => {
    setText("");
    setFiles([]);
    setEmbeds([]);
  }, [conv]);
  useEffect(() => {
    if (replyTo) ta.current?.focus();
  }, [replyTo]);
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  /* autocomplete: @people, #channels, :emoji, /commands */
  const members = useMemo(() => {
    const server = serverId ? s.servers.find((x) => x.id === serverId) : null;
    const ids = server ? Object.keys(server.members) : s.dms.find((d) => d.id === conv)?.members ?? Object.keys(s.users);
    return ids.map((id) => s.users[id]).filter(Boolean);
  }, [s, serverId, conv]);
  const token = /(^|\s)([@#:/][\w.+-]*)$/.exec(text)?.[2] ?? "";
  type Sug = { label: ReactNode; insert: string; key: string };
  const suggestions: Sug[] = useMemo(() => {
    if (!token) return [];
    const q = token.slice(1).toLowerCase();
    if (token[0] === "@")
      return [
        ...members
          .filter((u) => u.id !== s.me && (u.name.toLowerCase().includes(q) || u.handle.includes(q)))
          .slice(0, 8)
          .map((u) => ({ key: u.id, insert: `<@${u.id}> `, label: <span className="flex items-center gap-2"><Avatar user={u} size={22} />{u.name}<span className="text-xs text-muted-foreground">{u.handle}</span></span> })),
        ...("everyone".startsWith(q) && serverId ? [{ key: "everyone", insert: "@everyone ", label: <span>@everyone <span className="text-xs text-muted-foreground">notify everyone here</span></span> }] : []),
      ];
    if (token[0] === "#" && serverId)
      return Object.values(s.channels)
        .filter((c) => c.serverId === serverId && c.kind !== "voice" && c.name.includes(q))
        .slice(0, 8)
        .map((c) => ({ key: c.id, insert: `<#${c.id}> `, label: <span className="flex items-center gap-1.5"><Hash className="h-4 w-4 text-muted-foreground" />{c.name}</span> }));
    if (token[0] === ":" && q.length >= 2)
      return Object.entries(EMOJI)
        .filter(([k]) => k.startsWith(q))
        .slice(0, 8)
        .map(([k, v]) => ({ key: k, insert: `${v} `, label: <span>{v} :{k}:</span> }));
    if (token[0] === "/" && text.trim() === token)
      return SLASH.filter((c) => c.cmd.startsWith(token)).map((c) => ({ key: c.cmd, insert: `${c.cmd} `, label: <span><b>{c.cmd}</b> <span className="text-xs text-muted-foreground">{c.hint}</span></span> }));
    return [];
  }, [token, members, s, serverId, text]);
  useEffect(() => setSel(0), [token]);

  const pick = (sug: Sug) => {
    setText((t) => t.slice(0, t.length - token.length) + sug.insert);
    ta.current?.focus();
  };

  const send = () => {
    let content = text.trim();
    if (content === "/help") {
      community.dispatch({ t: "send", msg: { id: uid(), channelId: conv, authorId: "simie", content: HELP_TEXT, ts: Date.now(), reactions: {}, system: false } });
      setText("");
      return;
    }
    if (content.startsWith("/share-circuit")) { setShare("circuit"); setText(""); return; }
    if (content.startsWith("/share-entry")) { setShare("entry"); setText(""); return; }
    if (content.startsWith("/shrug")) content = `${content.slice(6).trim()} ¯\\_(ツ)_/¯`.trim();
    if (content.startsWith("/spoiler ")) content = `||${content.slice(9).trim()}||`;
    if (!content && !files.length && !embeds.length) return;
    const msg: Message = {
      id: uid(), channelId: conv, authorId: s.me, content, ts: Date.now(), reactions: {},
      replyTo: replyTo?.id, attachments: files.length ? files : undefined, embeds: embeds.length ? embeds : undefined,
    };
    community.dispatch({ t: "send", msg });
    respond(community.get(), msg);
    setText("");
    setFiles([]);
    setEmbeds([]);
    clearReply();
    window.dispatchEvent(new CustomEvent("simie:sent", { detail: conv }));
  };

  const onFiles = (list: FileList | null) => {
    if (!list) return;
    for (const f of Array.from(list).slice(0, 4)) {
      if (f.size > 1.5 * 1024 * 1024) {
        toast.error(`${f.name} is over 1.5 MB`, { description: "Files are stored in this browser for now, so keep them small." });
        continue;
      }
      const r = new FileReader();
      r.onload = () => setFiles((x) => [...x, { name: f.name, size: f.size, type: f.type || "application/octet-stream", url: String(r.result) }]);
      r.readAsDataURL(f);
    }
  };

  if (!allowed)
    return (
      <div className="mx-4 mb-5 flex items-center gap-2 rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground">
        <Lock className="h-4 w-4" />You can't send messages in this channel. Only admins post here.
      </div>
    );

  return (
    <div className={cn("relative shrink-0 px-4", compact ? "pb-3" : "pb-5")}>
      {suggestions.length > 0 && (
        <div className="absolute bottom-full left-4 right-4 z-20 mb-1 overflow-hidden rounded-xl border border-border bg-card p-1 shadow-lg" role="listbox">
          {suggestions.map((x, i) => (
            <button
              key={x.key}
              role="option"
              aria-selected={i === sel}
              onMouseEnter={() => setSel(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(x); }}
              className={cn("flex w-full items-center rounded-lg px-2 py-1.5 text-left text-sm", i === sel && "bg-secondary")}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm focus-within:ring-2 focus-within:ring-ring">
        {replyTo && (
          <div className="flex items-center justify-between bg-secondary px-3 py-1.5 text-sm text-muted-foreground">
            <span>Replying to <b className="text-foreground">{s.users[replyTo.authorId]?.name}</b></span>
            <button onClick={clearReply} aria-label="Cancel reply" className="rounded-full p-0.5 hover:bg-background"><X className="h-4 w-4" /></button>
          </div>
        )}
        {(files.length > 0 || embeds.length > 0) && (
          <div className="flex flex-wrap gap-2 border-b border-border p-2">
            {files.map((f, i) => (
              <span key={i} className="relative flex items-center gap-2 rounded-lg bg-secondary p-1.5 pr-7 text-xs">
                {f.type.startsWith("image/") && f.url ? <img src={f.url} alt="" className="h-12 w-12 rounded object-cover" /> : null}
                {f.name}
                <button onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full p-0.5 hover:bg-background" aria-label={`Remove ${f.name}`}><X className="h-3 w-3" /></button>
              </span>
            ))}
            {embeds.map((e, i) => (
              <span key={`e${i}`} className="relative flex items-center gap-2 rounded-lg bg-secondary p-2 pr-7 text-xs font-semibold">
                {e.kind === "circuit" ? <CircuitBoard className="h-4 w-4" /> : <NotebookPen className="h-4 w-4" />}{e.title}
                <button onClick={() => setEmbeds((x) => x.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full p-0.5 hover:bg-background" aria-label="Remove"><X className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-end gap-1 px-2 py-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="mb-0.5 rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Attach or share"><PlusCircle className="h-5 w-5" /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top">
              <DropdownMenuItem onClick={() => fileInput.current?.click()}><ImagePlus className="mr-2 h-4 w-4" />Upload a file</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShare("circuit")}><CircuitBoard className="mr-2 h-4 w-4" />Share a circuit</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShare("entry")}><NotebookPen className="mr-2 h-4 w-4" />Share a notebook entry</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
          <textarea
            ref={ta}
            value={text}
            rows={1}
            aria-label={placeholder}
            placeholder={placeholder}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault();
                onFiles(e.clipboardData.files);
              }
            }}
            onChange={(e) => {
              setText(e.target.value);
              if (Date.now() - lastTyping.current > 2500) {
                lastTyping.current = Date.now();
                community.typing(conv, s.me);
              }
            }}
            onKeyDown={(e) => {
              if (suggestions.length) {
                if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => (i + 1) % suggestions.length); return; }
                if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
                if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); pick(suggestions[sel]); return; }
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
              if (e.key === "ArrowUp" && !text) {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("simie:edit-last", { detail: conv }));
              }
              if (e.key === "Escape" && replyTo) clearReply();
            }}
            className="max-h-[220px] min-h-[36px] flex-1 resize-none bg-transparent px-1 py-2 text-[15px] leading-5 outline-none placeholder:text-muted-foreground"
          />
          <Popover>
            <PopoverTrigger asChild>
              <button className="mb-0.5 rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Emoji"><Smile className="h-5 w-5" /></button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" side="top" align="end"><EmojiPicker onPick={(e) => { setText((t) => t + e); ta.current?.focus(); }} /></PopoverContent>
          </Popover>
          <button
            onClick={send}
            disabled={!text.trim() && !files.length && !embeds.length}
            className="mb-0.5 rounded-full bg-primary p-1.5 text-primary-foreground transition-opacity disabled:opacity-30"
            aria-label="Send"
          >
            <SendHorizontal className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="h-5 pt-1 text-xs text-muted-foreground" aria-live="polite">
        {typing.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="flex gap-0.5">
              {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: `${i * 0.15}s` }} />)}
            </span>
            <b className="text-foreground">{typing.map((u) => s.users[u]?.name).join(", ")}</b> {typing.length > 1 ? "are" : "is"} typing…
          </span>
        )}
      </div>
      <ShareDialog
        kind={share}
        onClose={() => setShare(null)}
        onPick={(e) => { setEmbeds((x) => [...x, e]); setShare(null); ta.current?.focus(); }}
      />
    </div>
  );
};

/* ------------------------------------------------------------------ channel intro */

export const ChannelIntro = ({ state: s, conv }: { state: CommunityState; conv: string }) => {
  const ch = s.channels[conv];
  const dm = s.dms.find((d) => d.id === conv);
  if (dm) {
    const other = s.users[dm.members.find((m) => m !== s.me) ?? ""];
    return (
      <div>
        <Avatar user={other} size={80} />
        <h2 className="mt-3 font-accent text-3xl font-semibold">{other?.name}</h2>
        <p className="text-sm text-muted-foreground">{other?.handle}</p>
        <p className="mt-3 text-muted-foreground">This is the start of your direct messages with <b className="text-foreground">{other?.name}</b>.</p>
      </div>
    );
  }
  if (!ch) return null;
  const Icon = ch.kind === "announcement" ? Megaphone : Hash;
  return (
    <div>
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary"><Icon className="h-9 w-9 text-[hsl(var(--rich))]" /></span>
      <h2 className="mt-3 font-accent text-3xl font-semibold">Welcome to #{ch.name}!</h2>
      <p className="mt-1 text-muted-foreground">{ch.topic ?? `This is the start of the #${ch.name} channel.`}</p>
    </div>
  );
};
