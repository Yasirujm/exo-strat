"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMaps } from "@/lib/game/api";
import { createStrat } from "@/lib/strat/factory";
import type { Side } from "@/lib/strat/schema";
import { toast } from "sonner";
import { getRepository } from "@/lib/storage";
import { friendlyError } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

/** `folderId`: the folder the library is showing, so the new strat lands where the user is looking. */
export function NewStratDialog({ teamId, folderId = null }: { teamId: string; folderId?: string | null }) {
  const router = useRouter();
  const { data: maps, isLoading, error } = useMaps();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [mapUuid, setMapUuid] = useState<string | null>(null);
  const [side, setSide] = useState<Side>("attack");
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (!mapUuid) return;
    setSaving(true);
    const map = maps?.find((m) => m.uuid === mapUuid);
    const strat = createStrat({ name: name || `${map?.displayName ?? "New"} ${side}`, mapUuid, side });
    try {
      const repo = getRepository();
      await repo.put(strat);
      if (folderId) await repo.setStratFolder(strat.id, folderId).catch(() => undefined);
      router.push(`/editor/?t=${teamId}&id=${strat.id}`);
    } catch (e) {
      toast.error(friendlyError(e));
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="new-strat">
          <Plus /> New strat
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New strat</DialogTitle>
          <DialogDescription>Pick a map and side. You can rename it at any time.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="strat-name">Name</Label>
            <Input id="strat-name" placeholder="e.g. A split with double smoke" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>

          <div className="space-y-1.5">
            <Label>Side</Label>
            <div className="grid max-w-xs grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm">
              {(["attack", "defense"] as const).map((s) => (
                <button key={s} type="button" onClick={() => setSide(s)} className={cn("rounded-md py-1.5 capitalize", side === s ? (s === "attack" ? "bg-rose-500/25 text-rose-200" : "bg-sky-500/25 text-sky-200") : "text-muted-foreground")}>
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Map</Label>
            {isLoading && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading maps…
              </p>
            )}
            {error && <p className="text-sm text-destructive">Couldn&apos;t load maps from valorant-api.com. Check your connection.</p>}
            <div className="scroll-thin grid max-h-[46vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
              {maps?.map((m) => (
                <button
                  key={m.uuid}
                  type="button"
                  data-testid={`map-${m.displayName}`}
                  onClick={() => setMapUuid(m.uuid)}
                  className={cn("group relative h-20 overflow-hidden rounded-lg border-2 text-left transition", mapUuid === m.uuid ? "border-primary" : "border-transparent hover:border-white/30")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img crossOrigin="anonymous" src={m.listViewIcon ?? m.splash ?? ""} alt="" className="absolute inset-0 size-full object-cover opacity-70 transition group-hover:opacity-90" />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
                  <span className="absolute bottom-1.5 left-2 text-sm font-semibold text-white">{m.displayName}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={create} disabled={!mapUuid || saving} data-testid="create-strat">
            {saving && <Loader2 className="animate-spin" />} Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
