"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, FileUp, HardDriveDownload, Loader2, LogOut, Pencil, Search, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Brand } from "@/components/Brand";
import { Disclaimer } from "@/components/Disclaimer";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FolderBar, VIEW_ALL, VIEW_ARCHIVED, VIEW_UNFILED, type LibraryView } from "@/components/library/FolderBar";
import { NewStratDialog } from "@/components/library/NewStratDialog";
import { StratCard } from "@/components/library/StratCard";
import { useMaps } from "@/lib/game/api";
import { importJsonFile } from "@/lib/export";
import { cloneStrat } from "@/lib/strat/factory";
import { getRepository, type StratFolder, type StratSummary } from "@/lib/storage";
import { getLocalRepository } from "@/lib/storage/indexedDb";
import { useLibraryEvents, useTeamLive } from "@/lib/realtime/teamLive";
import { leaveTeam, renameMe } from "@/lib/supabase/auth";
import { friendlyError } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { forgetLastTeam, useWorkspace } from "@/lib/workspace";

const ALL = "__all";

/** Which folder the library shows, kept per team for this tab so coming back from the editor keeps it. */
const viewKey = (teamId: string) => `exo:library-view:${teamId}`;
function savedView(teamId: string): LibraryView {
  try {
    return sessionStorage.getItem(viewKey(teamId)) ?? VIEW_ALL;
  } catch {
    return VIEW_ALL;
  }
}

/** Does a strat belong in this library view? Archived strats only show under Archived. */
function inView(s: StratSummary, view: LibraryView): boolean {
  if (view === VIEW_ARCHIVED) return s.archived;
  if (s.archived) return false;
  if (view === VIEW_ALL) return true;
  if (view === VIEW_UNFILED) return !s.folderId;
  return s.folderId === view;
}

export function TeamLibrary({ teamId, teamName }: { teamId: string; teamName: string }) {
  const router = useRouter();
  const { data: maps } = useMaps();
  const me = useWorkspace((s) => s.teams.find((t) => t.teamId === teamId));
  const isAdmin = useWorkspace((s) => s.isAdmin);
  const [strats, setStrats] = useState<StratSummary[] | null>(null);
  const [folders, setFolders] = useState<StratFolder[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [view, setViewState] = useState<LibraryView>(VIEW_ALL);
  const [query, setQuery] = useState("");
  const [mapFilter, setMapFilter] = useState(ALL);
  const [sideFilter, setSideFilter] = useState<"all" | "attack" | "defense">("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [localCount, setLocalCount] = useState(0);
  const [renaming, setRenaming] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [newName, setNewName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const repo = getRepository();

  /** Full list: card fields only (no strat JSON), so it's a few KB however big the strats are. */
  const reload = useCallback(async () => {
    try {
      setStrats(await repo.listSummaries());
    } catch (e) {
      toast.error(friendlyError(e));
      setStrats([]);
    }
  }, [repo]);

  const reloadFolders = useCallback(async () => {
    try {
      setFolders(await repo.listFolders());
      setFoldersLoaded(true);
    } catch {
      // Folders are optional chrome; the strat list still works without them.
    }
  }, [repo]);

  const setView = useCallback(
    (v: LibraryView) => {
      setViewState(v);
      try {
        sessionStorage.setItem(viewKey(teamId), v);
      } catch {
        // Private mode: the view just isn't remembered.
      }
    },
    [teamId],
  );
  useEffect(() => setViewState(savedView(teamId)), [teamId]);

  /** Local copy of a filing change (ours, or a teammate's via strat_filed). */
  const fileLocal = useCallback(
    (id: string, change: Partial<Pick<StratSummary, "folderId" | "archived">>) =>
      setStrats((list) => list && list.map((x) => (x.id === id ? { ...x, ...change } : x))),
    [],
  );

  // ---- Live: update single cards when teammates save/delete; show who has which strat open ----
  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  /** Re-fetch one card, at most once a second per strat, and only if it's actually newer. */
  const refreshOne = useCallback(
    (id: string, revision?: number) => {
      if (pending.current.has(id)) return;
      pending.current.set(
        id,
        setTimeout(async () => {
          pending.current.delete(id);
          const known = strats?.find((x) => x.id === id);
          if (known && revision !== undefined && known.revision >= revision) return;
          try {
            const summary = await repo.getSummary(id);
            setStrats((list) => {
              const rest = (list ?? []).filter((x) => x.id !== id);
              return summary ? [summary, ...rest].sort((a, b) => b.updatedAt - a.updatedAt) : rest;
            });
          } catch {
            // Next save notice or a reload will catch up.
          }
        }, 1000),
      );
    },
    [repo, strats],
  );
  const removeLocal = useCallback((id: string) => setStrats((list) => (list ?? []).filter((x) => x.id !== id)), []);
  useLibraryEvents(teamId, {
    onStratSaved: (e) => refreshOne(e.id, e.revision),
    onStratDeleted: (e) => removeLocal(e.id),
    onStratFiled: (e) => {
      if (strats?.some((x) => x.id === e.id)) fileLocal(e.id, { folderId: e.folder_id ?? null, archived: !!e.archived });
      else refreshOne(e.id);
    },
    onFoldersChanged: () => void reloadFolders(),
  });
  useEffect(() => {
    const timers = pending.current;
    return () => timers.forEach((t) => clearTimeout(t));
  }, []);

  const presenceMe = useMemo(() => {
    const name = me?.displayName ?? (isAdmin ? "Admin" : "");
    return name ? { name, stratId: null } : null;
  }, [me?.displayName, isAdmin]);
  const { online } = useTeamLive(teamId, presenceMe, {
    onRemoved: () => {
      toast.error("You were removed from this team.");
      forgetLastTeam();
      router.replace("/?denied=1");
    },
  });
  const editorsByStrat = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of online) {
      if (!p.stratId) continue;
      const names = m.get(p.stratId) ?? [];
      if (!names.includes(p.name)) names.push(p.name);
      m.set(p.stratId, names);
    }
    return m;
  }, [online]);
  const onlineNames = useMemo(() => [...new Set(online.map((p) => p.name))], [online]);

  useEffect(() => {
    void reload();
    void reloadFolders();
    getLocalRepository()
      .list()
      .then((l) => setLocalCount(l.length))
      .catch(() => setLocalCount(0));
  }, [reload, reloadFolders]);

  // A folder deleted elsewhere: its strats are Unfiled now, and we stop showing it.
  const folderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);
  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const isFolderView = view !== VIEW_ALL && view !== VIEW_UNFILED && view !== VIEW_ARCHIVED;
  const currentFolderId = isFolderView ? view : null;
  useEffect(() => {
    if (foldersLoaded && isFolderView && !folderIds.has(view)) setView(VIEW_ALL);
  }, [foldersLoaded, isFolderView, folderIds, view, setView]);

  const counts = useMemo(() => {
    const m = new Map<string, number>([
      [VIEW_ALL, 0],
      [VIEW_UNFILED, 0],
      [VIEW_ARCHIVED, 0],
    ]);
    for (const s of strats ?? []) {
      if (s.archived) {
        m.set(VIEW_ARCHIVED, m.get(VIEW_ARCHIVED)! + 1);
        continue;
      }
      m.set(VIEW_ALL, m.get(VIEW_ALL)! + 1);
      const key = s.folderId && folderIds.has(s.folderId) ? s.folderId : VIEW_UNFILED;
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    return m;
  }, [strats, folderIds]);

  /** Move (and un-archive, so it shows up where it was sent). */
  const moveStrat = async (id: string, folderId: string | null) => {
    const s = strats?.find((x) => x.id === id);
    if (!s) return;
    try {
      if (s.folderId !== folderId) await repo.setStratFolder(id, folderId);
      if (s.archived) await repo.setStratArchived(id, false);
      fileLocal(id, { folderId, archived: false });
      toast.success(`Moved "${s.name}" to ${folderId ? (folderById.get(folderId)?.name ?? "folder") : "Unfiled"}`);
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  const archiveStrat = async (id: string, archived: boolean) => {
    const s = strats?.find((x) => x.id === id);
    if (!s || s.archived === archived) return;
    try {
      await repo.setStratArchived(id, archived);
      fileLocal(id, { archived });
      if (archived) {
        toast.success(`Archived "${s.name}"`, { action: { label: "Undo", onClick: () => void archiveStrat(id, false) } });
      } else {
        toast.success(`Restored "${s.name}"`);
      }
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  const mapById = useMemo(() => new Map((maps ?? []).map((m) => [m.uuid, m])), [maps]);
  const allTags = useMemo(() => [...new Set((strats ?? []).flatMap((s) => s.tags))].sort(), [strats]);
  const usedMaps = useMemo(() => [...new Set((strats ?? []).map((s) => s.mapUuid))], [strats]);

  const inScope = (strats ?? []).filter((s) => inView(s, view));
  const visible = inScope.filter((s) => {
    const q = query.trim().toLowerCase();
    const mapName = mapById.get(s.mapUuid)?.displayName.toLowerCase() ?? "";
    return (
      (!q || s.name.toLowerCase().includes(q) || mapName.includes(q) || s.tags.some((t) => t.includes(q))) &&
      (mapFilter === ALL || s.mapUuid === mapFilter) &&
      (sideFilter === "all" || s.side === sideFilter) &&
      (!tagFilter || s.tags.includes(tagFilter))
    );
  });

  const editorHref = (id: string) => `/editor/?t=${teamId}&id=${id}`;

  /** Full strat, only when a card action needs it (duplicate, rename, export, public link). */
  const loadFull = async (id: string) => {
    const full = await repo.get(id);
    if (!full) throw new Error("not_found");
    return full;
  };

  const onImportFile = async (file: File) => {
    try {
      const strat = await importJsonFile(file);
      if (currentFolderId) await repo.setStratFolder(strat.id, currentFolderId).catch(() => undefined);
      toast.success(`Imported "${strat.name}"`);
      router.push(editorHref(strat.id));
    } catch (e) {
      toast.error(e instanceof SyntaxError ? "That file isn't a valid Exo Strat export." : friendlyError(e));
    }
  };

  /** One-time move of strats saved in this browser (before team workspaces) into the team. */
  const importFromBrowser = async () => {
    const local = getLocalRepository();
    const list = await local.list();
    let n = 0;
    for (const s of list) {
      const copy = cloneStrat(s);
      for (const p of copy.phases) {
        for (const o of p.objects) {
          if (o.type === "lineup" && o.imageId) {
            const blob = await local.getImage(o.imageId);
            if (blob) await repo.putImage(o.imageId, blob);
          }
        }
      }
      await repo.put(copy);
      n++;
    }
    toast.success(`Imported ${n} strat${n === 1 ? "" : "s"} into ${teamName}. They're still in this browser too.`);
    setLocalCount(0);
    await reload();
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Brand href="/?stay=1" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="ml-1" data-testid="team-menu">
                <Users /> {teamName} <ChevronDown className="opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>{me ? `You're ${me.displayName}` : "Viewing as admin"}</DropdownMenuLabel>
              {me && (
                <DropdownMenuItem
                  onClick={() => {
                    setNewName(me.displayName);
                    setRenaming(true);
                  }}
                >
                  <Pencil /> Change my name
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link href="/?stay=1">
                  <Users /> Switch or join team
                </Link>
              </DropdownMenuItem>
              {isAdmin && (
                <DropdownMenuItem asChild>
                  <Link href="/admin/">
                    <ShieldCheck /> Admin dashboard
                  </Link>
                </DropdownMenuItem>
              )}
              {me && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setConfirmLeave(true)}>
                    <LogOut /> Leave team
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <FileUp /> <span className="hidden sm:inline">Import .json</span>
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onImportFile(f);
                e.target.value = "";
              }}
            />
            <NewStratDialog teamId={teamId} folderId={currentFolderId} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{teamName} strats</h1>
          <p className="text-sm text-muted-foreground">
            Shared with everyone in the team. Changes save automatically and show up live.
            {onlineNames.length > 0 && (
              <span className="ml-2 inline-flex items-center gap-1.5 text-emerald-300" data-testid="online-now">
                <span className="size-1.5 rounded-full bg-emerald-400" /> Online: {onlineNames.join(", ")}
              </span>
            )}
          </p>
        </div>

        {localCount > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
            <HardDriveDownload className="size-4 text-primary" />
            <span>
              This browser has {localCount} strat{localCount === 1 ? "" : "s"} saved from before team workspaces.
            </span>
            <Button size="sm" className="ml-auto" onClick={() => void importFromBrowser()}>
              Import into {teamName}
            </Button>
          </div>
        )}

        {strats && (strats.length > 0 || folders.length > 0) && (
          <FolderBar
            folders={folders}
            counts={counts}
            view={view}
            onView={setView}
            onCreate={async (name) => {
              try {
                const id = await repo.createFolder(name);
                await reloadFolders();
                setView(id);
                return true;
              } catch (e) {
                toast.error(friendlyError(e));
                return false;
              }
            }}
            onRename={async (id, name) => {
              try {
                await repo.renameFolder(id, name);
                await reloadFolders();
                return true;
              } catch (e) {
                toast.error(friendlyError(e));
                return false;
              }
            }}
            onDelete={async (id) => {
              try {
                await repo.deleteFolder(id);
                setStrats((list) => list && list.map((x) => (x.folderId === id ? { ...x, folderId: null } : x)));
                setFolders((list) => list.filter((f) => f.id !== id));
                setView(VIEW_ALL);
                toast.success("Folder deleted. Its strats are in Unfiled.");
              } catch (e) {
                toast.error(friendlyError(e));
              }
            }}
            onDropStrat={(id, target) => {
              if (target === VIEW_ARCHIVED) void archiveStrat(id, true);
              else if (target === VIEW_UNFILED) void moveStrat(id, null);
              else if (target !== VIEW_ALL) void moveStrat(id, target);
            }}
          />
        )}

        {strats && strats.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search name, map or tag" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
            </div>
            <Select value={mapFilter} onValueChange={setMapFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All maps</SelectItem>
                {usedMaps.map((id) => (
                  <SelectItem key={id} value={id}>
                    {mapById.get(id)?.displayName ?? "Unknown map"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex rounded-lg bg-muted p-0.5 text-sm">
              {(["all", "attack", "defense"] as const).map((s) => (
                <button key={s} type="button" onClick={() => setSideFilter(s)} className={cn("rounded-md px-2.5 py-1 capitalize", sideFilter === s ? "bg-background shadow" : "text-muted-foreground")}>
                  {s}
                </button>
              ))}
            </div>
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTagFilter(tagFilter === t ? null : t)}
                className={cn("rounded-full border px-2.5 py-0.5 text-xs", tagFilter === t ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
              >
                #{t}
              </button>
            ))}
          </div>
        )}

        {strats === null ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : strats.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-16 text-center">
            <p className="text-lg font-semibold">No strats yet</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Pick a map, drop agents and utility, draw your routes and split the round into phases. Everyone in{" "}
              {teamName} sees it straight away.
            </p>
            <NewStratDialog teamId={teamId} />
          </div>
        ) : inScope.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground" data-testid="empty-view">
            {view === VIEW_ARCHIVED
              ? "Nothing archived. Archive old strats from a card's menu to tidy the library without deleting them."
              : view === VIEW_UNFILED
                ? "Every strat is in a folder."
                : view === VIEW_ALL
                  ? "Every strat is archived. Open Archived to see them."
                  : "This folder is empty. Drag a strat onto it, or use Move to in a card's menu."}
          </p>
        ) : visible.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No strats match these filters.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((s) => (
              <StratCard
                key={s.id}
                strat={s}
                href={editorHref(s.id)}
                editors={editorsByStrat.get(s.id)}
                map={mapById.get(s.mapUuid)}
                loadFull={() => loadFull(s.id)}
                folders={folders}
                folderName={view === VIEW_ALL || view === VIEW_ARCHIVED ? folderById.get(s.folderId ?? "")?.name : undefined}
                onMove={(folderId) => void moveStrat(s.id, folderId)}
                onArchive={(archived) => void archiveStrat(s.id, archived)}
                onDuplicate={async () => {
                  try {
                    const copy = cloneStrat(await loadFull(s.id), { name: `${s.name} (copy)` });
                    await repo.put(copy);
                    // The copy goes next to the original (not archived, so it's visible).
                    if (s.folderId) await repo.setStratFolder(copy.id, s.folderId).catch(() => undefined);
                    refreshOne(copy.id);
                  } catch (e) {
                    toast.error(friendlyError(e));
                  }
                }}
                onRename={async (name) => {
                  try {
                    const full = await loadFull(s.id);
                    await repo.put({ ...full, name, updatedAt: Date.now() });
                    refreshOne(s.id);
                  } catch (e) {
                    toast.error(friendlyError(e));
                  }
                }}
                onDelete={async () => {
                  try {
                    await repo.remove(s.id);
                    removeLocal(s.id);
                    toast.success("Strat deleted");
                  } catch (e) {
                    toast.error(friendlyError(e));
                  }
                }}
              />
            ))}
          </div>
        )}
      </main>

      <Disclaimer />

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Your name in {teamName}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await renameMe(teamId, newName);
                await useWorkspace.getState().refresh();
                setRenaming(false);
              } catch (err) {
                toast.error(friendlyError(err));
              }
            }}
          >
            <Input autoFocus value={newName} maxLength={24} onChange={(e) => setNewName(e.target.value)} />
            <DialogFooter>
              <Button type="submit" disabled={!newName.trim()}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmLeave} onOpenChange={setConfirmLeave}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave {teamName}?</DialogTitle>
            <DialogDescription>You&apos;ll need the team code again to rejoin. The team&apos;s strats stay with the team.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmLeave(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                try {
                  await leaveTeam(teamId);
                  forgetLastTeam();
                  await useWorkspace.getState().refresh();
                  router.replace("/?stay=1");
                } catch (err) {
                  toast.error(friendlyError(err));
                }
              }}
            >
              Leave team
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
