import { useEffect, useMemo, useState } from "react";
import { CircuitBoard, NotebookPen, Hash, Volume2, Megaphone, Search, Users, Trash2, Copy, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { Channel, ChannelKind, CommunityState, Embed, Presence, Server } from "@/community/types";
import { community, uid } from "@/community/store";
import { library, encodeCircuit } from "@/circuit/editor";
import { PRESETS } from "@/circuit/presets";
import { notebook } from "@/notebook/store";
import { ENTRY_TYPES, isAssessed, weightedScore } from "@/notebook/model";
import { Avatar, PRESENCE, ServerIcon, convTitle } from "./common";

const COLOURS = ["#3B5142", "#5B7563", "#4E6E8E", "#9A5B3C", "#7B5E96", "#B8584A", "#3E8E96", "#B8962E"];

/* ------------------------------------------------------------------ share a circuit / entry */

export const ShareDialog = ({ kind, onClose, onPick }: { kind: null | "circuit" | "entry"; onClose: () => void; onPick: (e: Embed) => void }) => {
  const saved = kind === "circuit" ? library.list() : [];
  const working = kind === "circuit" ? library.working() : null;
  const entries = kind === "entry" ? notebook.list() : [];
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{kind === "circuit" ? "Share a circuit" : "Share a notebook entry"}</DialogTitle>
          <DialogDescription>
            {kind === "circuit" ? "Anyone in the chat can open it in the circuit builder and run it." : "Shares the title, course and your self-assessed score. The entry itself keeps its own visibility setting."}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] space-y-1 overflow-y-auto">
          {kind === "circuit" && (
            <>
              {working && (
                <ShareRow icon={<CircuitBoard className="h-4 w-4" />} title={working.name || "Untitled circuit"} sub={`Open in the builder now · ${working.circuit.parts.length} parts`}
                  onClick={() => onPick({ kind: "circuit", title: working.name || "Untitled circuit", code: encodeCircuit(working.circuit), parts: working.circuit.parts.length })} />
              )}
              {saved.map((c) => (
                <ShareRow key={c.id} icon={<CircuitBoard className="h-4 w-4" />} title={c.name} sub={`Saved ${new Date(c.updatedAt).toLocaleDateString()} · ${c.circuit.parts.length} parts`}
                  onClick={() => onPick({ kind: "circuit", title: c.name, code: encodeCircuit(c.circuit), parts: c.circuit.parts.length })} />
              ))}
              <p className="px-2 pb-1 pt-3 text-xs font-semibold text-muted-foreground">Lab circuits</p>
              {PRESETS.map((p) => {
                const c = p.build();
                return <ShareRow key={p.id} icon={<CircuitBoard className="h-4 w-4" />} title={p.title} sub={p.course} onClick={() => onPick({ kind: "circuit", title: p.title, code: encodeCircuit(c), parts: c.parts.length })} />;
              })}
            </>
          )}
          {kind === "entry" &&
            (entries.length ? (
              entries.map((e) => (
                <ShareRow key={e.id} icon={<NotebookPen className="h-4 w-4" />} title={e.title || "Untitled entry"} sub={`${ENTRY_TYPES.find((t) => t.id === e.type)?.label} · ${e.header.course || "No course"}`}
                  onClick={() => onPick({ kind: "entry", title: e.title || "Untitled entry", course: e.header.course, entryType: ENTRY_TYPES.find((t) => t.id === e.type)?.label ?? "", score: isAssessed(e) ? Math.round(weightedScore(e.scores)) : undefined })} />
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">You have no notebook entries yet. Start one from the Notebook page.</p>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
};

const ShareRow = ({ icon, title, sub, onClick }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void }) => (
  <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-secondary">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-[hsl(var(--rich))]">{icon}</span>
    <span className="min-w-0">
      <span className="block truncate font-semibold">{title}</span>
      <span className="block truncate text-xs text-muted-foreground">{sub}</span>
    </span>
  </button>
);

/* ------------------------------------------------------------------ create server */

const TEMPLATES: { id: string; label: string; hint: string; cats: { name: string; channels: [string, ChannelKind][] }[] }[] = [
  { id: "study", label: "Study group", hint: "A few friends revising together", cats: [{ name: "Text", channels: [["general", "text"], ["questions", "text"], ["resources", "text"]] }, { name: "Voice", channels: [["Study room", "voice"]] }] },
  { id: "course", label: "Course", hint: "For a class with an instructor and TAs", cats: [{ name: "Course", channels: [["announcements", "announcement"], ["general", "text"], ["assignments", "text"], ["resources", "text"]] }, { name: "Labs", channels: [["lab-help", "text"], ["lab-reports", "text"]] }, { name: "Voice", channels: [["Lecture", "voice"], ["Lab group", "voice"]] }] },
  { id: "project", label: "Project team", hint: "An FYP or competition team", cats: [{ name: "Project", channels: [["build-log", "text"], ["schematics", "text"], ["parts", "text"], ["meeting-notes", "text"]] }, { name: "Voice", channels: [["Bench", "voice"]] }] },
  { id: "blank", label: "Start from scratch", hint: "One text and one voice channel", cats: [{ name: "Text", channels: [["general", "text"]] }, { name: "Voice", channels: [["General", "voice"]] }] },
];

export const CreateServerDialog = ({ open, onClose, onCreated, state: s }: { open: boolean; onClose: () => void; onCreated: (serverId: string, channelId: string) => void; state: CommunityState }) => {
  const [step, setStep] = useState<"template" | "name">("template");
  const [tpl, setTpl] = useState(TEMPLATES[0]);
  const [name, setName] = useState("");
  const [colour, setColour] = useState(COLOURS[1]);
  useEffect(() => {
    if (open) {
      setStep("template");
      setName(`${s.users[s.me]?.name.split(" ")[0] ?? "My"}'s server`);
    }
  }, [open, s]);

  const create = () => {
    const id = uid("s_");
    const admin = uid("r_");
    const member = uid("r_");
    const channels: Channel[] = [];
    const categories = tpl.cats.map((c) => {
      const cat = { id: uid("c_"), name: c.name };
      c.channels.forEach(([n, k]) => channels.push({ id: uid("ch"), serverId: id, categoryId: cat.id, name: n, kind: k, postRoles: k === "announcement" ? [admin] : undefined }));
      return cat;
    });
    const server: Server = {
      id, name: name.trim() || "New server", colour, icon: (name.trim() || "N").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase(),
      ownerId: s.me, invite: `${(name.trim() || "server").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 16)}-${Math.random().toString(36).slice(2, 6)}`,
      categories, roles: [{ id: admin, name: "Admin", colour: "#9A5B3C", hoist: true, admin: true }, { id: member, name: "Member", colour: "", hoist: false }],
      members: { [s.me]: [admin] },
    };
    community.dispatch({ t: "createServer", server, channels });
    const first = channels.find((c) => c.kind !== "voice")!;
    community.dispatch({ t: "send", msg: { id: uid(), channelId: first.id, authorId: "simie", content: `Welcome to **${server.name}**! Invite classmates with the code \`${server.invite}\` (server menu → Invite people).`, ts: Date.now(), reactions: {} } });
    onCreated(id, first.id);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        {step === "template" ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-center font-accent text-2xl">Create a server</DialogTitle>
              <DialogDescription className="text-center">A server is where you and your classmates talk. Pick a starting point.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              {TEMPLATES.map((t) => (
                <button key={t.id} onClick={() => { setTpl(t); setStep("name"); }} className="flex w-full items-center justify-between rounded-xl border border-border px-4 py-3 text-left hover:bg-secondary">
                  <span><b>{t.label}</b><span className="block text-sm text-muted-foreground">{t.hint}</span></span>
                  <span className="text-muted-foreground">›</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-center font-accent text-2xl">Name your server</DialogTitle>
              <DialogDescription className="text-center">You can change these later in server settings.</DialogDescription>
            </DialogHeader>
            <div className="flex justify-center">
              <ServerIcon server={{ id: "", name, colour, icon: (name.trim() || "N").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase(), ownerId: "", categories: [], roles: [], members: {}, invite: "" }} size={72} active />
            </div>
            <div className="flex justify-center gap-1.5">
              {COLOURS.map((c) => (
                <button key={c} onClick={() => setColour(c)} className={cn("h-6 w-6 rounded-full ring-offset-2 ring-offset-background", colour === c && "ring-2 ring-ring")} style={{ background: c }} aria-label={`Colour ${c}`} />
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="srv-name">Server name</Label>
              <Input id="srv-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus onKeyDown={(e) => e.key === "Enter" && create()} />
            </div>
            <DialogFooter className="sm:justify-between">
              <Button variant="ghost" onClick={() => setStep("template")}>Back</Button>
              <Button onClick={create}>Create server</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

/* ------------------------------------------------------------------ create channel */

export const CreateChannelDialog = ({ server, categoryId, onClose, onCreated }: { server: Server | null; categoryId: string | null; onClose: () => void; onCreated: (id: string) => void }) => {
  const [kind, setKind] = useState<ChannelKind>("text");
  const [name, setName] = useState("");
  const [cat, setCat] = useState<string | null>(categoryId);
  useEffect(() => {
    setName("");
    setKind("text");
    setCat(categoryId);
  }, [server, categoryId]);
  const clean = kind === "voice" ? name.trim() : name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9_-]/g, "");
  const create = () => {
    if (!server || !clean) return;
    const id = uid("ch");
    const admin = server.roles.find((r) => r.admin)?.id;
    community.dispatch({ t: "createChannel", channel: { id, serverId: server.id, categoryId: cat, name: clean, kind, postRoles: kind === "announcement" && admin ? [admin] : undefined } });
    onCreated(id);
    onClose();
  };
  return (
    <Dialog open={!!server} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Create channel</DialogTitle></DialogHeader>
        <div className="space-y-2">
          {([["text", Hash, "Text", "Messages, images, circuits and notebook entries"], ["announcement", Megaphone, "Announcement", "Only admins post; everyone reads"], ["voice", Volume2, "Voice", "Hang out with voice and screen share"]] as const).map(([k, Icon, label, hint]) => (
            <button key={k} onClick={() => setKind(k)} className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left", kind === k ? "border-primary bg-secondary" : "border-border hover:bg-secondary/50")}>
              <Icon className="h-5 w-5 text-muted-foreground" />
              <span><b>{label}</b><span className="block text-xs text-muted-foreground">{hint}</span></span>
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ch-name">Channel name</Label>
          <Input id="ch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "voice" ? "Study room" : "new-channel"} autoFocus onKeyDown={(e) => e.key === "Enter" && create()} />
          {kind !== "voice" && name && clean !== name && <p className="text-xs text-muted-foreground">Will be created as #{clean}</p>}
        </div>
        {server && server.categories.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="ch-cat">Category</Label>
            <select id="ch-cat" value={cat ?? ""} onChange={(e) => setCat(e.target.value || null)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="">No category</option>
              {server.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={create} disabled={!clean}>Create channel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/* ------------------------------------------------------------------ invite */

export const InviteDialog = ({ server, onClose }: { server: Server | null; onClose: () => void }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [server]);
  const link = server ? `simie.io/invite/${server.invite}` : "";
  return (
    <Dialog open={!!server} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Invite friends to {server?.name}</DialogTitle>
          <DialogDescription>Send them this invite code. They paste it into “Join a server”.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-xl border border-border bg-secondary/50 p-1.5 pl-3">
          <code className="flex-1 truncate font-mono text-sm">{link}</code>
          <Button size="sm" onClick={() => { navigator.clipboard?.writeText(server?.invite ?? ""); setCopied(true); }}>
            {copied ? <><Check className="mr-1 h-4 w-4" />Copied</> : <><Copy className="mr-1 h-4 w-4" />Copy code</>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ------------------------------------------------------------------ explore / join */

export const ExploreDialog = ({ open, onClose, state: s, onJoined }: { open: boolean; onClose: () => void; state: CommunityState; onJoined: (serverId: string) => void }) => {
  const [code, setCode] = useState("");
  const [q, setQ] = useState("");
  const others = s.servers.filter((x) => !s.serverOrder.includes(x.id) && (!q || x.name.toLowerCase().includes(q.toLowerCase())));
  const join = (srv: Server) => {
    community.dispatch({ t: "join", serverId: srv.id, user: s.me });
    const general = Object.values(s.channels).find((c) => c.serverId === srv.id && c.kind === "text");
    if (general) community.dispatch({ t: "send", msg: { id: uid(), channelId: general.id, authorId: s.me, content: `<@${s.me}> joined the server.`, ts: Date.now(), reactions: {}, system: true } });
    toast.success(`Joined ${srv.name}`);
    onJoined(srv.id);
    onClose();
  };
  const byCode = () => {
    const c = code.trim().replace(/^.*invite\//, "");
    const srv = s.servers.find((x) => x.invite === c);
    if (!srv) return toast.error("That invite code doesn't match a server", { description: "Check the spelling, or ask for a new code." });
    if (s.serverOrder.includes(srv.id)) {
      onJoined(srv.id);
      onClose();
      return;
    }
    join(srv);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-accent text-2xl">Find your community</DialogTitle>
          <DialogDescription>Join with an invite code, or browse public servers.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code, e.g. global-bme" onKeyDown={(e) => e.key === "Enter" && byCode()} aria-label="Invite code" />
          <Button onClick={byCode} disabled={!code.trim()}>Join server</Button>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search public servers" className="pl-9" aria-label="Search public servers" />
        </div>
        <div className="max-h-[40vh] space-y-2 overflow-y-auto">
          {others.map((srv) => (
            <div key={srv.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
              <ServerIcon server={srv} size={44} active />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{srv.name}</p>
                <p className="line-clamp-2 text-sm text-muted-foreground">{srv.description}</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Users className="h-3 w-3" />{Object.keys(srv.members).length} members</p>
              </div>
              <Button size="sm" onClick={() => join(srv)}>Join</Button>
            </div>
          ))}
          {!others.length && <p className="py-6 text-center text-sm text-muted-foreground">You've joined every public server{q ? " that matches" : ""}.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ------------------------------------------------------------------ server settings */

export const ServerSettingsDialog = ({ server, state: s, onClose, onDeleted }: { server: Server | null; state: CommunityState; onClose: () => void; onDeleted: () => void }) => {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [icon, setIcon] = useState("");
  const [colour, setColour] = useState("");
  const [roleName, setRoleName] = useState("");
  const [roleColour, setRoleColour] = useState(COLOURS[2]);
  const [confirm, setConfirm] = useState("");
  useEffect(() => {
    if (!server) return;
    setName(server.name);
    setDesc(server.description ?? "");
    setIcon(server.icon);
    setColour(server.colour);
    setConfirm("");
  }, [server?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!server) return null;
  const live = s.servers.find((x) => x.id === server.id) ?? server;
  const owner = live.ownerId === s.me;
  const save = () => {
    community.dispatch({ t: "updateServer", id: live.id, patch: { name: name.trim() || live.name, description: desc, icon: icon.trim().slice(0, 3) || live.icon, colour } });
    toast.success("Server settings saved");
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{live.name}: server settings</DialogTitle></DialogHeader>
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="roles">Roles</TabsTrigger>
            <TabsTrigger value="members">Members</TabsTrigger>
            {owner && <TabsTrigger value="danger">Delete</TabsTrigger>}
          </TabsList>
          <TabsContent value="overview" className="space-y-3">
            <div className="flex items-center gap-4">
              <ServerIcon server={{ ...live, icon: icon || live.icon, colour }} size={72} active />
              <div className="flex flex-wrap gap-1.5">
                {COLOURS.map((c) => <button key={c} onClick={() => setColour(c)} className={cn("h-6 w-6 rounded-full ring-offset-2 ring-offset-background", colour === c && "ring-2 ring-ring")} style={{ background: c }} aria-label={`Colour ${c}`} />)}
              </div>
            </div>
            <div className="grid grid-cols-[1fr_120px] gap-3">
              <div className="space-y-1.5"><Label htmlFor="ss-name">Name</Label><Input id="ss-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="ss-icon">Icon text</Label><Input id="ss-icon" value={icon} maxLength={3} onChange={(e) => setIcon(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="ss-desc">Description</Label><Textarea id="ss-desc" value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} /></div>
            <p className="text-sm text-muted-foreground">Invite code: <code className="font-mono">{live.invite}</code></p>
            <Button onClick={save}>Save changes</Button>
          </TabsContent>
          <TabsContent value="roles" className="space-y-3">
            <div className="space-y-1.5">
              {live.roles.map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
                  <span className="h-3.5 w-3.5 rounded-full" style={{ background: r.colour || "hsl(var(--muted-foreground))" }} />
                  <span className="flex-1 font-semibold" style={{ color: r.colour || undefined }}>{r.name}</span>
                  <span className="text-xs text-muted-foreground">{Object.values(live.members).filter((ids) => ids.includes(r.id)).length} members</span>
                  <label className="flex items-center gap-1.5 text-xs">Admin<Switch checked={!!r.admin} onCheckedChange={(v) => community.dispatch({ t: "updateServer", id: live.id, patch: { roles: live.roles.map((x) => (x.id === r.id ? { ...x, admin: v } : x)) } })} /></label>
                  <label className="flex items-center gap-1.5 text-xs">Show separately<Switch checked={r.hoist} onCheckedChange={(v) => community.dispatch({ t: "updateServer", id: live.id, patch: { roles: live.roles.map((x) => (x.id === r.id ? { ...x, hoist: v } : x)) } })} /></label>
                </div>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1.5"><Label htmlFor="new-role">New role</Label><Input id="new-role" value={roleName} onChange={(e) => setRoleName(e.target.value)} placeholder="Lab partner" /></div>
              <div className="flex gap-1 pb-2">{COLOURS.slice(2, 7).map((c) => <button key={c} onClick={() => setRoleColour(c)} className={cn("h-6 w-6 rounded-full ring-offset-2 ring-offset-background", roleColour === c && "ring-2 ring-ring")} style={{ background: c }} aria-label={`Role colour ${c}`} />)}</div>
              <Button disabled={!roleName.trim()} onClick={() => { community.dispatch({ t: "updateServer", id: live.id, patch: { roles: [...live.roles, { id: uid("r_"), name: roleName.trim(), colour: roleColour, hoist: true }] } }); setRoleName(""); }}><Plus className="mr-1 h-4 w-4" />Add role</Button>
            </div>
          </TabsContent>
          <TabsContent value="members" className="max-h-[50vh] space-y-1 overflow-y-auto">
            {Object.entries(live.members).map(([uidv, roles]) => {
              const u = s.users[uidv];
              if (!u) return null;
              return (
                <div key={uidv} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-secondary/50">
                  <Avatar user={u} size={32} />
                  <span className="flex-1 truncate font-semibold">{u.name}{live.ownerId === uidv && <span className="ml-1 text-xs text-[hsl(var(--clay))]">owner</span>}</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    {live.roles.map((r) => {
                      const has = roles.includes(r.id);
                      return (
                        <button key={r.id} onClick={() => community.dispatch({ t: "setRoles", serverId: live.id, user: uidv, roles: has ? roles.filter((x) => x !== r.id) : [...roles, r.id] })}
                          className={cn("rounded-full border px-2 py-0.5 text-xs", has ? "border-transparent bg-secondary font-semibold" : "border-dashed border-border text-muted-foreground")} aria-pressed={has}>
                          {r.name}
                        </button>
                      );
                    })}
                  </div>
                  {uidv !== s.me && uidv !== live.ownerId && (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => community.dispatch({ t: "leave", serverId: live.id, user: uidv })}>Remove</Button>
                  )}
                </div>
              );
            })}
          </TabsContent>
          {owner && (
            <TabsContent value="danger" className="space-y-3">
              <p className="text-sm">Deleting <b>{live.name}</b> removes every channel and message in it. This can't be undone.</p>
              <div className="space-y-1.5"><Label htmlFor="del-name">Type the server name to confirm</Label><Input id="del-name" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
              <Button variant="destructive" disabled={confirm !== live.name} onClick={() => { community.dispatch({ t: "deleteServer", id: live.id }); onDeleted(); onClose(); toast(`Deleted ${live.name}`); }}>
                <Trash2 className="mr-1 h-4 w-4" />Delete server
              </Button>
            </TabsContent>
          )}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};

/* ------------------------------------------------------------------ my profile */

export const UserSettingsDialog = ({ open, onClose, state: s }: { open: boolean; onClose: () => void; state: CommunityState }) => {
  const me = s.users[s.me];
  const [name, setName] = useState(me.name);
  const [status, setStatus] = useState(me.status ?? "");
  const [about, setAbout] = useState(me.about ?? "");
  const [pronouns, setPronouns] = useState(me.pronouns ?? "");
  const [colour, setColour] = useState(me.colour);
  useEffect(() => {
    if (!open) return;
    setName(me.name);
    setStatus(me.status ?? "");
    setAbout(me.about ?? "");
    setPronouns(me.pronouns ?? "");
    setColour(me.colour);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Your community profile</DialogTitle><DialogDescription>This is what other people see when they click your name.</DialogDescription></DialogHeader>
        <div className="flex items-center gap-4">
          <Avatar user={{ ...me, name, colour }} size={64} />
          <div className="flex flex-wrap gap-1.5">{["#28382C", ...COLOURS].map((c) => <button key={c} onClick={() => setColour(c)} className={cn("h-6 w-6 rounded-full ring-offset-2 ring-offset-background", colour === c && "ring-2 ring-ring")} style={{ background: c }} aria-label={`Avatar colour ${c}`} />)}</div>
        </div>
        <div className="grid grid-cols-[1fr_110px] gap-3">
          <div className="space-y-1.5"><Label htmlFor="us-name">Display name</Label><Input id="us-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="us-pro">Pronouns</Label><Input id="us-pro" value={pronouns} onChange={(e) => setPronouns(e.target.value)} placeholder="she/her" /></div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="us-status">Custom status</Label><Input id="us-status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Debugging my ECG amp 🔧" /></div>
        <div className="space-y-1.5"><Label htmlFor="us-about">About me</Label><Textarea id="us-about" value={about} onChange={(e) => setAbout(e.target.value)} rows={3} placeholder="Semester, interests, what you're building" /></div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { community.dispatch({ t: "profile", user: s.me, patch: { name: name.trim() || me.name, status: status.trim() || undefined, about, pronouns, colour } }); onClose(); toast.success("Profile saved"); }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const PresencePicker = ({ state: s, onPick }: { state: CommunityState; onPick?: () => void }) => (
  <div className="space-y-0.5">
    {(Object.keys(PRESENCE) as Presence[]).map((p) => (
      <button key={p} onClick={() => { community.dispatch({ t: "presence", user: s.me, presence: p }); onPick?.(); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-secondary">
        <span className={cn("h-2.5 w-2.5 rounded-full", PRESENCE[p].dot)} />{p === "offline" ? "Invisible" : PRESENCE[p].label}
        {s.users[s.me].presence === p && <Check className="ml-auto h-4 w-4" />}
      </button>
    ))}
  </div>
);

/* ------------------------------------------------------------------ quick switcher (Ctrl+K) */

export const QuickSwitcher = ({ open, onClose, state: s, onGo }: { open: boolean; onClose: () => void; state: CommunityState; onGo: (serverId: string | null, conv: string) => void }) => {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  useEffect(() => {
    if (open) setQ("");
  }, [open]);
  const items = useMemo(() => {
    const out: { key: string; label: string; sub: string; serverId: string | null; conv: string; icon: React.ReactNode }[] = [];
    for (const c of Object.values(s.channels)) {
      if (!s.serverOrder.includes(c.serverId)) continue;
      const srv = s.servers.find((x) => x.id === c.serverId);
      out.push({ key: c.id, label: c.name, sub: srv?.name ?? "", serverId: c.serverId, conv: c.id, icon: c.kind === "voice" ? <Volume2 className="h-4 w-4" /> : <Hash className="h-4 w-4" /> });
    }
    for (const d of s.dms) out.push({ key: d.id, label: convTitle(s, d.id), sub: "Direct message", serverId: null, conv: d.id, icon: <Avatar user={s.users[d.members.find((m) => m !== s.me) ?? ""]} size={18} /> });
    const ql = q.toLowerCase().replace(/^[#@]/, "");
    return out.filter((x) => !ql || x.label.toLowerCase().includes(ql) || x.sub.toLowerCase().includes(ql)).slice(0, 12);
  }, [s, q]);
  useEffect(() => setSel(0), [q]);
  const go = (i: number) => {
    const it = items[i];
    if (!it) return;
    onGo(it.serverId, it.conv);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg p-4">
        <DialogHeader className="sr-only"><DialogTitle>Jump to a conversation</DialogTitle></DialogHeader>
        <Input
          autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Where would you like to go?" className="h-12 text-lg" aria-label="Search channels and messages"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(items.length - 1, i + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
            if (e.key === "Enter") go(sel);
          }}
        />
        <div className="max-h-[50vh] overflow-y-auto" role="listbox">
          {items.map((it, i) => (
            <button key={it.key} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(i)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left", i === sel && "bg-secondary")}>
              <span className="text-muted-foreground">{it.icon}</span>
              <span className="font-semibold">{it.label}</span>
              <span className="ml-auto text-xs text-muted-foreground">{it.sub}</span>
            </button>
          ))}
          {!items.length && <p className="py-6 text-center text-sm text-muted-foreground">Nothing called “{q}”.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Tip: Ctrl+K opens this from anywhere in Community.</p>
      </DialogContent>
    </Dialog>
  );
};
