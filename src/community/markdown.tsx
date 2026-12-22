import { Fragment, useState, type ReactNode } from "react";
import type { CommunityState } from "./types";

/** Discord-flavoured markdown: **bold** *italic* __underline__ ~~strike~~ ||spoiler|| `code` ```blocks``` > quotes, <@user> <#channel> @everyone, links, :emoji:. */

export const EMOJI: Record<string, string> = {
  smile: "😄", grin: "😁", joy: "😂", sweat_smile: "😅", wink: "😉", thinking: "🤔", eyes: "👀", wave: "👋", pray: "🙏",
  thumbsup: "👍", "+1": "👍", thumbsdown: "👎", clap: "👏", fire: "🔥", heart: "❤️", tada: "🎉", rocket: "🚀", check: "✅",
  x: "❌", warning: "⚠️", zap: "⚡", bulb: "💡", brain: "🧠", 100: "💯", facepalm: "🤦", sob: "😭", skull: "💀", heart_pulse: "💓",
  stethoscope: "🩺", syringe: "💉", microscope: "🔬", wrench: "🔧", battery: "🔋", books: "📚", star: "⭐", sparkles: "✨",
};

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "🔥", "👀", "🙏", "✅", "🧠", "💯", "🤔", "😭"];

const Spoiler = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={() => setOpen(true)}
      onKeyDown={(e) => e.key === "Enter" && setOpen(true)}
      className={open ? "rounded bg-black/10 px-0.5" : "cursor-pointer rounded bg-[hsl(var(--rich))] px-0.5 text-transparent select-none"}
      aria-label={open ? undefined : "Spoiler, click to reveal"}
    >
      {children}
    </span>
  );
};

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(~~[^~\n]+~~)|(\|\|[^|\n]+\|\|)|(\*[^*\n]+\*)|(\b_[^_\n]+_\b)|(<@[\w]+>)|(<#[\w]+>)|(@everyone|@here)|(https?:\/\/[^\s<>()]+[^\s<>().,!?;:])|(:[a-z0-9_+]+:)/g;

interface Ctx {
  state: CommunityState;
  onMention?: (userId: string, el: HTMLElement) => void;
  onChannel?: (channelId: string) => void;
}

const inline = (text: string, ctx: Ctx, key = 0): ReactNode[] => {
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  INLINE.lastIndex = 0;
  const re = new RegExp(INLINE.source, "g");
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${m.index}`;
    if (m[1]) out.push(<code key={k} className="rounded bg-secondary px-1 py-0.5 font-mono text-[0.86em]">{t.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={k}>{inline(t.slice(2, -2), ctx, key + 1)}</strong>);
    else if (m[3]) out.push(<u key={k}>{inline(t.slice(2, -2), ctx, key + 1)}</u>);
    else if (m[4]) out.push(<s key={k}>{inline(t.slice(2, -2), ctx, key + 1)}</s>);
    else if (m[5]) out.push(<Spoiler key={k}>{inline(t.slice(2, -2), ctx, key + 1)}</Spoiler>);
    else if (m[6] || m[7]) out.push(<em key={k}>{inline(t.slice(1, -1), ctx, key + 1)}</em>);
    else if (m[8]) {
      const id = t.slice(2, -1);
      const u = ctx.state.users[id];
      out.push(
        <button
          key={k}
          onClick={(e) => ctx.onMention?.(id, e.currentTarget)}
          className="rounded bg-[hsl(var(--blue-tint))] px-1 font-semibold text-[hsl(var(--blue))] hover:bg-[hsl(var(--blue))] hover:text-white"
        >
          @{u ? u.name : "unknown"}
        </button>,
      );
    } else if (m[9]) {
      const id = t.slice(2, -1);
      const c = ctx.state.channels[id];
      out.push(
        <button key={k} onClick={() => ctx.onChannel?.(id)} className="rounded bg-[hsl(var(--blue-tint))] px-1 font-semibold text-[hsl(var(--blue))] hover:bg-[hsl(var(--blue))] hover:text-white">
          #{c ? c.name : "deleted-channel"}
        </button>,
      );
    } else if (m[10]) out.push(<span key={k} className="rounded bg-[hsl(var(--blue-tint))] px-1 font-semibold text-[hsl(var(--blue))]">{t}</span>);
    else if (m[11]) out.push(<a key={k} href={t} target="_blank" rel="noreferrer noopener" className="text-[hsl(var(--blue))] underline underline-offset-2 break-all">{t}</a>);
    else if (m[12]) out.push(EMOJI[t.slice(1, -1)] ?? t);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
};

export const Markdown = ({ text, ...ctx }: { text: string } & Ctx) => {
  const blocks: ReactNode[] = [];
  const parts = text.split(/```/);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      const nl = part.indexOf("\n");
      const lang = nl > -1 && /^[\w+-]{1,12}$/.test(part.slice(0, nl).trim()) ? part.slice(0, nl).trim() : "";
      const code = lang ? part.slice(nl + 1) : part.replace(/^\n/, "");
      blocks.push(
        <pre key={`c${i}`} className="my-1 max-w-full overflow-x-auto rounded-lg border border-border bg-secondary/80 p-2.5 font-mono text-[12.5px] leading-relaxed text-[hsl(var(--rich))]">
          {lang && <span className="mb-1 block text-[10px] font-bold uppercase text-[hsl(var(--olive))]">{lang}</span>}
          {code.replace(/\n$/, "")}
        </pre>,
      );
      return;
    }
    const lines = part.split("\n");
    let quote: string[] = [];
    const flush = (k: string) => {
      if (!quote.length) return;
      blocks.push(
        <blockquote key={k} className="my-0.5 border-l-4 border-[hsl(var(--olive))]/50 pl-2.5">
          {quote.map((q, j) => (
            <Fragment key={j}>{inline(q, ctx, j)}{j < quote.length - 1 && <br />}</Fragment>
          ))}
        </blockquote>,
      );
      quote = [];
    };
    lines.forEach((line, j) => {
      if (line.startsWith("> ")) {
        quote.push(line.slice(2));
        return;
      }
      flush(`q${i}-${j}`);
      if (j === 0 && i > 0 && line === "") return;
      if (j === lines.length - 1 && line === "" && i < parts.length - 1) return;
      blocks.push(
        <Fragment key={`l${i}-${j}`}>
          {inline(line, ctx, j)}
          {j < lines.length - 1 && <br />}
        </Fragment>,
      );
    });
    flush(`q${i}-end`);
  });
  return <>{blocks}</>;
};

/** Plain-text preview of a message (for replies and notifications). */
export const plain = (text: string, state: CommunityState) =>
  text
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/<@(\w+)>/g, (_, id) => `@${state.users[id]?.name ?? "unknown"}`)
    .replace(/<#(\w+)>/g, (_, id) => `#${state.channels[id]?.name ?? "channel"}`)
    .replace(/[*_~|`]/g, "")
    .replace(/\n+/g, " ");
