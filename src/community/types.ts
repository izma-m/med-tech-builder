/** Discord-style community model. Every change is an Action, so a server backend can replay the same reducer. */

export type Presence = "online" | "idle" | "dnd" | "offline";

export interface User {
  id: string;
  name: string;
  handle: string;
  /** avatar background colour */
  colour: string;
  presence: Presence;
  status?: string;
  about?: string;
  pronouns?: string;
  university?: string;
  bot?: boolean;
}

export interface Role {
  id: string;
  name: string;
  colour: string;
  /** shown as its own group in the member list */
  hoist: boolean;
  admin?: boolean;
}

export type ChannelKind = "text" | "voice" | "announcement";

export interface Channel {
  id: string;
  serverId: string;
  categoryId: string | null;
  name: string;
  kind: ChannelKind;
  topic?: string;
  /** only these roles can post (announcement channels) */
  postRoles?: string[];
  slowmode?: number;
}

export interface Category {
  id: string;
  name: string;
}

export interface Server {
  id: string;
  name: string;
  colour: string;
  /** short text shown on the icon */
  icon: string;
  ownerId: string;
  categories: Category[];
  roles: Role[];
  /** userId → role ids */
  members: Record<string, string[]>;
  invite: string;
  description?: string;
}

export interface Attachment {
  name: string;
  /** data: URL for images in the local build */
  url?: string;
  size: number;
  type: string;
}

/** simie objects shared into chat render as cards. */
export type Embed =
  | { kind: "circuit"; title: string; code: string; parts: number }
  | { kind: "entry"; title: string; course: string; entryType: string; score?: number }
  | { kind: "link"; title: string; url: string; description?: string };

export interface Message {
  id: string;
  channelId: string;
  authorId: string;
  content: string;
  ts: number;
  editedTs?: number;
  replyTo?: string;
  reactions: Record<string, string[]>;
  pinned?: boolean;
  attachments?: Attachment[];
  embeds?: Embed[];
  /** a thread hangs off this message */
  threadId?: string;
  system?: boolean;
}

export interface Thread {
  id: string;
  channelId: string;
  parentId: string;
  name: string;
  createdBy: string;
  archived?: boolean;
}

export interface DM {
  id: string;
  members: string[];
}

export interface CommunityState {
  version: 1;
  me: string;
  users: Record<string, User>;
  servers: Server[];
  channels: Record<string, Channel>;
  threads: Record<string, Thread>;
  /** keyed by channel, thread or DM id */
  messages: Record<string, Message[]>;
  dms: DM[];
  friends: string[];
  pending: { id: string; incoming: boolean }[];
  /** last time I read each conversation */
  reads: Record<string, number>;
  /** voice channel → connected users */
  voice: Record<string, string[]>;
  muted: string[];
  /** servers whose notifications I muted */
  serverOrder: string[];
}

export type Action =
  | { t: "send"; msg: Message }
  | { t: "edit"; conv: string; id: string; content: string; ts: number }
  | { t: "delete"; conv: string; id: string }
  | { t: "react"; conv: string; id: string; emoji: string; user: string }
  | { t: "pin"; conv: string; id: string; pinned: boolean }
  | { t: "read"; conv: string; ts: number }
  | { t: "thread"; thread: Thread; conv: string }
  | { t: "createServer"; server: Server; channels: Channel[] }
  | { t: "updateServer"; id: string; patch: Partial<Server> }
  | { t: "deleteServer"; id: string }
  | { t: "createChannel"; channel: Channel }
  | { t: "updateChannel"; id: string; patch: Partial<Channel> }
  | { t: "deleteChannel"; id: string }
  | { t: "createCategory"; serverId: string; category: Category }
  | { t: "join"; serverId: string; user: string }
  | { t: "leave"; serverId: string; user: string }
  | { t: "setRoles"; serverId: string; user: string; roles: string[] }
  | { t: "presence"; user: string; presence: Presence; status?: string }
  | { t: "profile"; user: string; patch: Partial<User> }
  | { t: "voice"; channel: string | null; user: string }
  | { t: "openDM"; dm: DM }
  | { t: "friend"; user: string; op: "add" | "accept" | "remove" }
  | { t: "muteConv"; conv: string; muted: boolean }
  | { t: "reorder"; order: string[] };
