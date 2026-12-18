"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import { Archive, Folder, FolderPlus, Inbox, Layers, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { StratFolder } from "@/lib/storage";
import { cn } from "@/lib/utils";

/** "all" | "unfiled" | "archived" | a folder id. Folder ids are UUIDs, so they never clash. */
export type LibraryView = string;
export const VIEW_ALL = "all";
export const VIEW_UNFILED = "unfiled";
export const VIEW_ARCHIVED = "archived";

/** Drag type for library cards, so chips only accept strats (not links or files). */
export const STRAT_DRAG_TYPE = "application/x-exo-strat";

export function FolderBar({
  folders,
  counts,
  view,
  onView,
  onCreate,
  onRename,
  onDelete,
  onDropStrat,
}: {
  folders: StratFolder[];
  /** Strat count per view key (see LibraryView). */
  counts: Map<string, number>;
  view: LibraryView;
  onView: (view: LibraryView) => void;
  onCreate: (name: string) => Promise<boolean>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<void>;
  /** A card was dropped on a chip (never "all"). */
  onDropStrat: (stratId: string, target: LibraryView) => void;
}) {
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);
  const [deleting, setDeleting] = useState<StratFolder | null>(null);
  const [saving, setSaving] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const dropProps = (target: LibraryView) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(STRAT_DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropTarget(target);
    },
    onDragLeave: () => setDropTarget((t) => (t === target ? null : t)),
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData(STRAT_DRAG_TYPE);
      setDropTarget(null);
      if (!id) return;
      e.preventDefault();
      onDropStrat(id, target);
    },
  });

  const chip = (key: LibraryView, label: ReactNode, icon: ReactNode, droppable: boolean, testId: string) => (
    <button
      key={key}
      type="button"
      data-testid={testId}
      onClick={() => onView(key)}
      {...(droppable ? dropProps(key) : {})}
      className={cn(
        "flex max-w-56 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm transition",
        view === key ? "border-primary bg-primary/15 text-primary" : "border-transparent bg-muted text-muted-foreground hover:text-foreground",
        dropTarget === key && "border-primary ring-2 ring-primary/40",
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
      <span className="text-xs opacity-60 tabular-nums">{counts.get(key) ?? 0}</span>
    </button>
  );

  const selectedFolder = folders.find((f) => f.id === view);

  const submitName = async () => {
    if (!naming || !naming.name.trim()) return;
    setSaving(true);
    const ok = naming.id ? await onRename(naming.id, naming.name.trim()) : await onCreate(naming.name.trim());
    setSaving(false);
    if (ok) setNaming(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="folder-bar">
      {chip(VIEW_ALL, "All", <Layers className="size-3.5 shrink-0" />, false, "view-all")}
      {chip(VIEW_UNFILED, "Unfiled", <Inbox className="size-3.5 shrink-0" />, true, "view-unfiled")}
      {folders.map((f) => chip(f.id, f.name, <Folder className="size-3.5 shrink-0" />, true, `folder-${f.name}`))}
      {selectedFolder && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Folder options" data-testid="folder-options">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => setNaming({ id: selectedFolder.id, name: selectedFolder.name })}>
              <Pencil /> Rename folder
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(selectedFolder)}>
              <Trash2 /> Delete folder
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setNaming({ id: null, name: "" })} data-testid="new-folder">
        <FolderPlus /> Folder
      </Button>
      <div className="ml-auto">{chip(VIEW_ARCHIVED, "Archived", <Archive className="size-3.5 shrink-0" />, true, "view-archived")}</div>

      <Dialog open={!!naming} onOpenChange={(o) => !o && setNaming(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{naming?.id ? "Rename folder" : "New folder"}</DialogTitle>
            <DialogDescription>Folders are shared with everyone in the team.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submitName();
            }}
          >
            <Input
              autoFocus
              aria-label="Folder name"
              placeholder="e.g. Ascent retakes"
              maxLength={40}
              value={naming?.name ?? ""}
              onChange={(e) => setNaming((n) => (n ? { ...n, name: e.target.value } : n))}
            />
            <DialogFooter>
              <Button type="submit" disabled={!naming?.name.trim() || saving} data-testid="save-folder">
                {naming?.id ? "Save" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete folder &ldquo;{deleting?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              No strats are deleted. The {counts.get(deleting?.id ?? "") ?? 0} strat{counts.get(deleting?.id ?? "") === 1 ? "" : "s"} in it move to Unfiled, and
              archived ones stay in Archived.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              data-testid="confirm-delete-folder"
              onClick={() => {
                const f = deleting;
                setDeleting(null);
                if (f) void onDelete(f.id);
              }}
            >
              Delete folder
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
