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
import { NewStratDialog } from "@/components/library/NewStratDialog";
import { StratCard } from "@/components/library/StratCard";
import { useMaps } from "@/lib/game/api";
import { importJsonFile } from "@/lib/export";
import { cloneStrat } from "@/lib/strat/factory";
import type { Strat } from "@/lib/strat/schema";
import { getRepository } from "@/lib/storage";
import { getLocalRepository } from "@/lib/storage/indexedDb";
import { leaveTeam, renameMe } from "@/lib/supabase/auth";
import { friendlyError } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { forgetLastTeam, useWorkspace } from "@/lib/workspace";

const ALL = "__all";

export function TeamLibrary({ teamId, teamName }: { teamId: string; teamName: string }) {
  const router = useRouter();
  const { data: maps } = useMaps();
  const me = useWorkspace((s) => s.teams.find((t) => t.teamId === teamId));
  const isAdmin = useWorkspace((s) => s.isAdmin);
  const [strats, setStrats] = useState<Strat[] | null>(null);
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

  const reload = useCallback(async () => {
    try {
      setStrats(await repo.list());
    } catch (e) {
      toast.error(friendlyError(e));
      setStrats([]);
    }
  }, [repo]);

  useEffect(() => {
    void reload();
    getLocalRepository()
      .list()
      .then((l) => setLocalCount(l.length))
      .catch(() => setLocalCount(0));
  }, [reload]);

  const mapById = useMemo(() => new Map((maps ?? []).map((m) => [m.uuid, m])), [maps]);
  const allTags = useMemo(() => [...new Set((strats ?? []).flatMap((s) => s.tags))].sort(), [strats]);
  const usedMaps = useMemo(() => [...new Set((strats ?? []).map((s) => s.mapUuid))], [strats]);

  const visible = (strats ?? []).filter((s) => {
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

  const onImportFile = async (file: File) => {
    try {
      const strat = await importJsonFile(file);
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
    <div className="min-h-dvh">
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
            <NewStratDialog teamId={teamId} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{teamName} strats</h1>
          <p className="text-sm text-muted-foreground">Shared with everyone in the team. Changes save automatically.</p>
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
        ) : visible.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No strats match these filters.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((s) => (
              <StratCard
                key={s.id}
                strat={s}
                href={editorHref(s.id)}
                updatedBy={repo.getMeta(s.id)?.updatedBy}
                map={mapById.get(s.mapUuid)}
                onDuplicate={async () => {
                  try {
                    await repo.put(cloneStrat(s, { name: `${s.name} (copy)` }));
                    await reload();
                  } catch (e) {
                    toast.error(friendlyError(e));
                  }
                }}
                onRename={async (name) => {
                  try {
                    await repo.put({ ...s, name, updatedAt: Date.now() });
                    await reload();
                  } catch (e) {
                    toast.error(friendlyError(e));
                  }
                }}
                onDelete={async () => {
                  try {
                    await repo.remove(s.id);
                    await reload();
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

      <footer className="mx-auto max-w-6xl px-4 pt-8 pb-6">
        <Disclaimer />
      </footer>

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
