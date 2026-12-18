"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, Check, Copy, FileJson, Folder, FolderInput, Inbox, Link2, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { GameMap } from "@/lib/game/types";
import { exportJson } from "@/lib/export";
import type { Strat } from "@/lib/strat/schema";
import { shareUrl } from "@/lib/strat/share";
import { getRepository, type StratFolder, type StratSummary } from "@/lib/storage";
import { STRAT_DRAG_TYPE } from "./FolderBar";
import { cn } from "@/lib/utils";

const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

export function StratCard({
  strat,
  map,
  onDuplicate,
  onRename,
  onDelete,
  href,
  editors,
  loadFull,
  folders,
  folderName,
  onMove,
  onArchive,
}: {
  strat: StratSummary;
  map: GameMap | undefined;
  onDuplicate: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  href: string;
  /** Teammates who have this strat open right now. */
  editors?: string[];
  /** Loads the full strat, only when an action needs it (export, public link). */
  loadFull: () => Promise<Strat>;
  /** The team's folders, for "Move to". */
  folders: StratFolder[];
  /** Shown on the card when the library shows more than one folder. */
  folderName?: string;
  /** null = Unfiled. */
  onMove: (folderId: string | null) => void;
  onArchive: (archived: boolean) => void;
}) {
  const [thumb, setThumb] = useState<string | undefined>();
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draftName, setDraftName] = useState(strat.name);
  const updatedBy = strat.updatedBy;
  const objectCount = strat.objectCount;

  // Fetched once per card: live saves don't re-download thumbnails (they refresh on next visit).
  useEffect(() => {
    getRepository().getThumbnail(strat.id).then(setThumb);
  }, [strat.id]);

  const copyLink = async () => {
    try {
      const full = await loadFull();
      await navigator.clipboard.writeText(shareUrl(full, window.location.origin, process.env.NEXT_PUBLIC_BASE_PATH ?? ""));
      toast.success("Public link copied. Anyone with it can view this strat.");
    } catch {
      toast.error("Couldn't copy. Open the strat and use Share.");
    }
  };

  return (
    <div
      className="group relative overflow-hidden rounded-xl border bg-card transition hover:border-white/20"
      data-testid="strat-card"
      onDragStart={(e) => {
        e.dataTransfer.setData(STRAT_DRAG_TYPE, strat.id);
        e.dataTransfer.effectAllowed = "copyMove";
      }}
    >
      <Link href={href} className="block">
        <div className="relative aspect-[4/3] overflow-hidden bg-[#0d121a]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img crossOrigin="anonymous"
            src={thumb ?? map?.displayIcon ?? ""}
            alt=""
            className="size-full object-contain p-2 transition group-hover:scale-[1.03]"
          />
          <span className={cn("absolute top-3 left-3 rounded-full px-2 py-0.5 text-[11px] leading-4 font-medium capitalize backdrop-blur", strat.side === "attack" ? "bg-rose-500/25 text-rose-200" : "bg-sky-500/25 text-sky-200")}>
            {strat.side}
          </span>
          {editors && editors.length > 0 && (
            <span
              className="absolute bottom-2 left-2 flex max-w-[85%] items-center gap-1.5 truncate rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] text-emerald-200 backdrop-blur"
              data-testid="card-editors"
            >
              <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
              {editors.join(", ")} {editors.length === 1 ? "is" : "are"} in here
            </span>
          )}
        </div>
        <div className="space-y-1 p-3">
          <p className="truncate font-semibold">{strat.name}</p>
          {folderName && (
            <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground" data-testid="card-folder">
              <Folder className="size-3 shrink-0" /> {folderName}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {map?.displayName ?? "Unknown map"} · {strat.phaseCount} phase{strat.phaseCount === 1 ? "" : "s"} · {objectCount} object{objectCount === 1 ? "" : "s"}
          </p>
          <p className="truncate text-[11px] text-muted-foreground" data-testid="card-edited">
            {updatedBy ? (
              <>
                Edited by <span className="text-foreground/80">{updatedBy}</span> · {dateFmt.format(strat.updatedAt)}
              </>
            ) : (
              <>Updated {dateFmt.format(strat.updatedAt)}</>
            )}
          </p>
          {strat.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {strat.tags.slice(0, 4).map((t) => (
                <span key={t} className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
      </Link>

      <div className="absolute top-2 right-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="icon-sm" aria-label="Strat options" className="opacity-90">
              <MoreVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setRenaming(true)}>
              <Pencil /> Rename
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onDuplicate}>
              <Copy /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem onClick={copyLink}>
              <Link2 /> Copy public link
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => loadFull().then(exportJson).catch(() => toast.error("Couldn't export this strat."))}>
              <FileJson /> Export .json
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger data-testid="move-to">
                <FolderInput /> Move to
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                <DropdownMenuItem disabled={!strat.folderId && !strat.archived} onClick={() => onMove(null)}>
                  <Inbox /> Unfiled {!strat.folderId && <Check className="ml-auto" />}
                </DropdownMenuItem>
                {folders.length > 0 && <DropdownMenuSeparator />}
                {folders.map((f) => (
                  <DropdownMenuItem key={f.id} disabled={strat.folderId === f.id && !strat.archived} onClick={() => onMove(f.id)}>
                    <Folder /> <span className="truncate">{f.name}</span> {strat.folderId === f.id && <Check className="ml-auto" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuItem onClick={() => onArchive(!strat.archived)} data-testid="archive-toggle">
              {strat.archived ? (
                <>
                  <ArchiveRestore /> Restore from archive
                </>
              ) : (
                <>
                  <Archive /> Archive
                </>
              )}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename strat</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onRename(draftName.trim() || strat.name);
              setRenaming(false);
            }}
            className="space-y-4"
          >
            <Input autoFocus value={draftName} onChange={(e) => setDraftName(e.target.value)} maxLength={80} />
            <DialogFooter>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{strat.name}&rdquo;?</DialogTitle>
            <DialogDescription>This deletes it for everyone in the team. Public links you already sent keep working, because they carry their own copy.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
