"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Crosshair, FileUp, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Disclaimer } from "@/components/Disclaimer";
import { NewStratDialog } from "@/components/library/NewStratDialog";
import { StratCard } from "@/components/library/StratCard";
import { useMaps } from "@/lib/game/api";
import { importJsonFile } from "@/lib/export";
import { cloneStrat } from "@/lib/strat/factory";
import type { Strat } from "@/lib/strat/schema";
import { getRepository } from "@/lib/storage/indexedDb";
import { cn } from "@/lib/utils";

const ALL = "__all";

export default function LibraryPage() {
  const router = useRouter();
  const { data: maps } = useMaps();
  const [strats, setStrats] = useState<Strat[] | null>(null);
  const [query, setQuery] = useState("");
  const [mapFilter, setMapFilter] = useState(ALL);
  const [sideFilter, setSideFilter] = useState<"all" | "attack" | "defense">("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(() => getRepository().list().then(setStrats), []);
  useEffect(() => {
    void reload();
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

  const repo = getRepository();

  const onImport = async (file: File) => {
    try {
      const strat = await importJsonFile(file);
      toast.success(`Imported "${strat.name}"`);
      router.push(`/editor/?id=${strat.id}`);
    } catch {
      toast.error("That file isn't a valid Exo Strat export.");
    }
  };

  return (
    <div className="min-h-dvh">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Crosshair className="size-5" />
            </span>
            <span className="text-lg font-bold tracking-tight">Exo Strat</span>
          </div>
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
                if (f) void onImport(f);
                e.target.value = "";
              }}
            />
            <NewStratDialog />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Your strats</h1>
          <p className="text-sm text-muted-foreground">Saved in this browser. Use Share inside a strat to send it to your team.</p>
        </div>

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
            <span className="flex size-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Crosshair className="size-6" />
            </span>
            <p className="text-lg font-semibold">Plan your first round</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Pick a map, drop agents and utility, draw your routes and split the round into phases. Then share it with
              your team in one link.
            </p>
            <NewStratDialog />
          </div>
        ) : visible.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No strats match these filters.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((s) => (
              <StratCard
                key={s.id}
                strat={s}
                map={mapById.get(s.mapUuid)}
                onDuplicate={async () => {
                  await repo.put(cloneStrat(s, { name: `${s.name} (copy)` }));
                  await reload();
                }}
                onRename={async (name) => {
                  await repo.put({ ...s, name, updatedAt: Date.now() });
                  await reload();
                }}
                onDelete={async () => {
                  await repo.remove(s.id);
                  await reload();
                  toast.success("Strat deleted");
                }}
              />
            ))}
          </div>
        )}
      </main>

      <footer className="mx-auto max-w-6xl px-4 pt-8 pb-6">
        <Disclaimer />
      </footer>
    </div>
  );
}
