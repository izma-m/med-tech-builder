import { describe, expect, it } from "vitest";
import { reduce, unreadFor, canPost } from "@/community/store";
import { seedCommunity } from "@/community/seed";
import type { Message } from "@/community/types";

const msg = (over: Partial<Message> = {}): Message => ({ id: "x1", channelId: "hq_general", authorId: "u_hamza", content: "hi <@me>", ts: Date.now() + 1000, reactions: {}, ...over });

describe("community reducer", () => {
  it("sends once, even if the same action arrives twice (another tab)", () => {
    let s = seedCommunity();
    const before = s.messages.hq_general.length;
    s = reduce(s, { t: "send", msg: msg() });
    s = reduce(s, { t: "send", msg: msg() });
    expect(s.messages.hq_general.length).toBe(before + 1);
  });

  it("counts unread and mentions, and clears on read", () => {
    let s = reduce(seedCommunity(), { t: "read", conv: "hq_general", ts: Date.now() });
    s = reduce(s, { t: "send", msg: msg() });
    expect(unreadFor(s, "hq_general")).toEqual({ count: 1, mentions: 1 });
    s = reduce(s, { t: "read", conv: "hq_general", ts: Date.now() + 2000 });
    expect(unreadFor(s, "hq_general").count).toBe(0);
  });

  it("toggles reactions per user", () => {
    let s = reduce(seedCommunity(), { t: "send", msg: msg() });
    s = reduce(s, { t: "react", conv: "hq_general", id: "x1", emoji: "👍", user: "me" });
    expect(s.messages.hq_general.at(-1)!.reactions["👍"]).toEqual(["me"]);
    s = reduce(s, { t: "react", conv: "hq_general", id: "x1", emoji: "👍", user: "me" });
    expect(s.messages.hq_general.at(-1)!.reactions["👍"]).toBeUndefined();
  });

  it("edits, pins, deletes", () => {
    let s = reduce(seedCommunity(), { t: "send", msg: msg({ authorId: "me" }) });
    s = reduce(s, { t: "edit", conv: "hq_general", id: "x1", content: "changed", ts: 5 });
    s = reduce(s, { t: "pin", conv: "hq_general", id: "x1", pinned: true });
    const m = s.messages.hq_general.at(-1)!;
    expect([m.content, m.editedTs, m.pinned]).toEqual(["changed", 5, true]);
    s = reduce(s, { t: "delete", conv: "hq_general", id: "x1" });
    expect(s.messages.hq_general.some((x) => x.id === "x1")).toBe(false);
  });

  it("only admins post in announcement channels", () => {
    const s = seedCommunity();
    expect(canPost(s, "hq_ann")).toBe(false);
    expect(canPost(s, "hq_general")).toBe(true);
  });

  it("threads attach to their parent message", () => {
    let s = reduce(seedCommunity(), { t: "send", msg: msg() });
    s = reduce(s, { t: "thread", conv: "hq_general", thread: { id: "t1", channelId: "hq_general", parentId: "x1", name: "t", createdBy: "me" } });
    expect(s.messages.hq_general.at(-1)!.threadId).toBe("t1");
  });

  it("joins, leaves and moves between voice rooms", () => {
    let s = seedCommunity();
    s = reduce(s, { t: "join", serverId: "s_global", user: "me" });
    expect(s.serverOrder).toContain("s_global");
    s = reduce(s, { t: "leave", serverId: "s_global", user: "me" });
    expect(s.serverOrder).not.toContain("s_global");
    s = reduce(s, { t: "voice", channel: "hq_study", user: "me" });
    s = reduce(s, { t: "voice", channel: "hq_office", user: "me" });
    expect(s.voice.hq_study).not.toContain("me");
    expect(s.voice.hq_office).toContain("me");
  });

  it("friend requests: add, accept, remove", () => {
    let s = seedCommunity();
    s = reduce(s, { t: "friend", user: "u_wei", op: "add" });
    expect(s.pending.find((p) => p.id === "u_wei")?.incoming).toBe(false);
    s = reduce(s, { t: "friend", user: "u_wei", op: "accept" });
    expect(s.friends).toContain("u_wei");
    s = reduce(s, { t: "friend", user: "u_wei", op: "remove" });
    expect(s.friends).not.toContain("u_wei");
  });
});
