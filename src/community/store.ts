import { useEffect, useState, useSyncExternalStore } from "react";
import type { Action, CommunityState, Message } from "./types";
import { seedCommunity } from "./seed";

/* ------------------------------------------------------------------ reducer */

const mapConv = (s: CommunityState, conv: string, fn: (m: Message[]) => Message[]): CommunityState => ({
  ...s,
  messages: { ...s.messages, [conv]: fn(s.messages[conv] ?? []) },
});

export const reduce = (s: CommunityState, a: Action): CommunityState => {
  switch (a.t) {
    case "send":
      if ((s.messages[a.msg.channelId] ?? []).some((m) => m.id === a.msg.id)) return s;
      return mapConv(s, a.msg.channelId, (m) => [...m, a.msg]);
    case "edit":
      return mapConv(s, a.conv, (m) => m.map((x) => (x.id === a.id ? { ...x, content: a.content, editedTs: a.ts } : x)));
    case "delete":
      return mapConv(s, a.conv, (m) => m.filter((x) => x.id !== a.id));
    case "react":
      return mapConv(s, a.conv, (m) =>
        m.map((x) => {
          if (x.id !== a.id) return x;
          const users = x.reactions[a.emoji] ?? [];
          const next = users.includes(a.user) ? users.filter((u) => u !== a.user) : [...users, a.user];
          const reactions = { ...x.reactions, [a.emoji]: next };
          if (!next.length) delete reactions[a.emoji];
          return { ...x, reactions };
        }),
      );
    case "pin":
      return mapConv(s, a.conv, (m) => m.map((x) => (x.id === a.id ? { ...x, pinned: a.pinned } : x)));
    case "read":
      return (s.reads[a.conv] ?? 0) >= a.ts ? s : { ...s, reads: { ...s.reads, [a.conv]: a.ts } };
    case "thread":
      return mapConv({ ...s, threads: { ...s.threads, [a.thread.id]: a.thread } }, a.conv, (m) =>
        m.map((x) => (x.id === a.thread.parentId ? { ...x, threadId: a.thread.id } : x)),
      );
    case "createServer": {
      const channels = { ...s.channels };
      a.channels.forEach((c) => (channels[c.id] = c));
      return { ...s, servers: [...s.servers, a.server], channels, serverOrder: [...s.serverOrder, a.server.id] };
    }
    case "updateServer":
      return { ...s, servers: s.servers.map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)) };
    case "deleteServer":
      return { ...s, servers: s.servers.filter((x) => x.id !== a.id), serverOrder: s.serverOrder.filter((x) => x !== a.id) };
    case "createChannel":
      return { ...s, channels: { ...s.channels, [a.channel.id]: a.channel } };
    case "updateChannel":
      return { ...s, channels: { ...s.channels, [a.id]: { ...s.channels[a.id], ...a.patch } } };
    case "deleteChannel": {
      const channels = { ...s.channels };
      delete channels[a.id];
      return { ...s, channels };
    }
    case "createCategory":
      return { ...s, servers: s.servers.map((x) => (x.id === a.serverId ? { ...x, categories: [...x.categories, a.category] } : x)) };
    case "join":
      return {
        ...s,
        servers: s.servers.map((x) => (x.id === a.serverId ? { ...x, members: { ...x.members, [a.user]: x.members[a.user] ?? [] } } : x)),
        serverOrder: s.serverOrder.includes(a.serverId) || a.user !== s.me ? s.serverOrder : [...s.serverOrder, a.serverId],
      };
    case "leave":
      return {
        ...s,
        servers: s.servers.map((x) => {
          if (x.id !== a.serverId) return x;
          const members = { ...x.members };
          delete members[a.user];
          return { ...x, members };
        }),
        serverOrder: a.user === s.me ? s.serverOrder.filter((x) => x !== a.serverId) : s.serverOrder,
      };
    case "setRoles":
      return { ...s, servers: s.servers.map((x) => (x.id === a.serverId ? { ...x, members: { ...x.members, [a.user]: a.roles } } : x)) };
    case "presence":
      return { ...s, users: { ...s.users, [a.user]: { ...s.users[a.user], presence: a.presence, status: a.status ?? s.users[a.user].status } } };
    case "profile":
      return { ...s, users: { ...s.users, [a.user]: { ...s.users[a.user], ...a.patch } } };
    case "voice": {
      const voice: CommunityState["voice"] = {};
      for (const [ch, users] of Object.entries(s.voice)) voice[ch] = users.filter((u) => u !== a.user);
      if (a.channel) voice[a.channel] = [...(voice[a.channel] ?? []), a.user];
      return { ...s, voice };
    }
    case "openDM":
      return s.dms.some((d) => d.id === a.dm.id) ? s : { ...s, dms: [a.dm, ...s.dms] };
    case "friend": {
      if (a.op === "remove") return { ...s, friends: s.friends.filter((f) => f !== a.user), pending: s.pending.filter((p) => p.id !== a.user) };
      if (a.op === "accept") return { ...s, friends: [...new Set([...s.friends, a.user])], pending: s.pending.filter((p) => p.id !== a.user) };
      return s.friends.includes(a.user) ? s : { ...s, pending: [...s.pending.filter((p) => p.id !== a.user), { id: a.user, incoming: false }] };
    }
    case "muteConv":
      return { ...s, muted: a.muted ? [...new Set([...s.muted, a.conv])] : s.muted.filter((c) => c !== a.conv) };
    case "reorder":
      return { ...s, serverOrder: a.order };
  }
};

/* ------------------------------------------------------------------ transport */

/**
 * Where actions go. The browser build keeps everything in localStorage and syncs
 * open tabs with a BroadcastChannel. A Supabase transport would insert each action
 * and apply the ones that arrive over Realtime with the same `reduce`.
 */
export interface Transport {
  load(): CommunityState;
  persist(s: CommunityState): void;
  publish(a: Action | Ephemeral): void;
  subscribe(fn: (a: Action | Ephemeral) => void): () => void;
}

/** Not stored: typing indicators and similar. */
export type Ephemeral = { t: "typing"; conv: string; user: string; at: number };

const KEY = "simie.community.v1";

const localTransport = (): Transport => {
  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel("simie-community");
  } catch {
    bc = null;
  }
  return {
    load: () => {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          const s = JSON.parse(raw) as CommunityState;
          if (s.version === 1) return s;
        }
      } catch {
        /* fall through to seed */
      }
      return seedCommunity();
    },
    persist: (s) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(s));
      } catch {
        /* storage full: keep going in memory */
      }
    },
    publish: (a) => bc?.postMessage(a),
    subscribe: (fn) => {
      const h = (e: MessageEvent) => fn(e.data);
      bc?.addEventListener("message", h);
      return () => bc?.removeEventListener("message", h);
    },
  };
};

/* ------------------------------------------------------------------ store */

const transport = localTransport();
let state: CommunityState | null = null;
const listeners = new Set<() => void>();
const ephemeralListeners = new Set<(e: Ephemeral) => void>();

const get = () => (state ??= transport.load());

/** a sent message ends that author's typing indicator */
const stopTyping = (a: Action) => {
  if (a.t === "send") ephemeralListeners.forEach((l) => l({ t: "typing", conv: a.msg.channelId, user: a.msg.authorId, at: 0 }));
};

const apply = (a: Action) => {
  stopTyping(a);
  state = reduce(get(), a);
  transport.persist(state);
  listeners.forEach((l) => l());
};

transport.subscribe((a) => {
  if (a.t === "typing") ephemeralListeners.forEach((l) => l(a));
  else {
    stopTyping(a as Action);
    state = reduce(get(), a as Action);
    listeners.forEach((l) => l());
  }
});

export const community = {
  get,
  dispatch: (a: Action) => {
    apply(a);
    transport.publish(a);
  },
  typing: (conv: string, user: string) => {
    const e: Ephemeral = { t: "typing", conv, user, at: Date.now() };
    transport.publish(e);
    ephemeralListeners.forEach((l) => l(e));
  },
  onEphemeral: (fn: (e: Ephemeral) => void) => {
    ephemeralListeners.add(fn);
    return () => ephemeralListeners.delete(fn);
  },
  reset: () => {
    state = seedCommunity();
    transport.persist(state);
    listeners.forEach((l) => l());
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useCommunity = () => useSyncExternalStore(subscribe, get, get);

/** Who is typing in a conversation (excluding me), cleared after 6 s of silence. */
export const useTyping = (conv: string | null, me: string) => {
  const [who, setWho] = useState<Record<string, number>>({});
  useEffect(() => {
    setWho({});
    if (!conv) return;
    const off = community.onEphemeral((e) => {
      if (e.conv !== conv || e.user === me) return;
      setWho((w) => {
        const next = { ...w };
        if (e.at) next[e.user] = e.at;
        else delete next[e.user];
        return next;
      });
    });
    const t = setInterval(() => setWho((w) => Object.fromEntries(Object.entries(w).filter(([, at]) => Date.now() - at < 6000))), 1000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [conv, me]);
  return Object.keys(who);
};

export const uid = (p = "m") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/* ------------------------------------------------------------------ selectors */

export const unreadFor = (s: CommunityState, conv: string) => {
  const read = s.reads[conv] ?? 0;
  const msgs = s.messages[conv] ?? [];
  let count = 0, mentions = 0;
  for (const m of msgs) {
    if (m.ts <= read || m.authorId === s.me) continue;
    count++;
    if (m.content.includes(`<@${s.me}>`) || m.content.includes("@everyone")) mentions++;
  }
  return { count, mentions };
};

export const memberRoles = (s: CommunityState, serverId: string, userId: string) => {
  const server = s.servers.find((x) => x.id === serverId);
  if (!server) return [];
  const ids = server.members[userId] ?? [];
  return server.roles.filter((r) => ids.includes(r.id));
};

export const nameColour = (s: CommunityState, serverId: string | null, userId: string) => {
  if (!serverId) return undefined;
  return memberRoles(s, serverId, userId).find((r) => r.colour)?.colour;
};

export const canPost = (s: CommunityState, channelId: string) => {
  const ch = s.channels[channelId];
  if (!ch || !ch.postRoles?.length) return true;
  const server = s.servers.find((x) => x.id === ch.serverId);
  if (!server) return true;
  if (server.ownerId === s.me) return true;
  const mine = server.members[s.me] ?? [];
  return ch.postRoles.some((r) => mine.includes(r)) || server.roles.some((r) => r.admin && mine.includes(r.id));
};
