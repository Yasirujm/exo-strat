"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Copy, MoreHorizontal, Pause, Pencil, Play, Plus, Trash2, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useEditor } from "@/lib/strat/store";
import { cn } from "@/lib/utils";

export function PhaseBar({ playing, onPlayToggle }: { playing: boolean; onPlayToggle: () => void }) {
  const phases = useEditor((s) => s.strat?.phases ?? []);
  const phaseIndex = useEditor((s) => s.phaseIndex);
  const readOnly = useEditor((s) => s.readOnly);
  const st = useEditor.getState;
  const [renaming, setRenaming] = useState<number | null>(null);

  return (
    <div className="flex items-center gap-1 rounded-xl border bg-card/95 p-1 shadow-lg backdrop-blur" data-testid="phase-bar">
      <Button variant="ghost" size="icon-sm" aria-label="Previous phase" disabled={phaseIndex === 0} onClick={() => st().setPhaseIndex(phaseIndex - 1, { animate: true })}>
        <ChevronLeft />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={playing ? "Pause" : "Play through phases"} disabled={phases.length < 2} onClick={onPlayToggle}>
        {playing ? <Pause /> : <Play />}
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Next phase" disabled={phaseIndex >= phases.length - 1} onClick={() => st().setPhaseIndex(phaseIndex + 1, { animate: true })}>
        <ChevronRight />
      </Button>
      <div className="mx-1 h-5 w-px bg-border" />

      <div className="scroll-thin flex max-w-[60vw] items-center gap-1 overflow-x-auto">
        {phases.map((p, i) => (
          <div
            key={p.id}
            className={cn(
              "group flex shrink-0 items-center rounded-lg text-sm transition",
              i === phaseIndex ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {renaming === i ? (
              <input
                autoFocus
                defaultValue={p.name}
                maxLength={40}
                className="w-28 rounded-md bg-background px-2 py-1 text-foreground outline-none"
                onBlur={(e) => {
                  st().renamePhase(i, e.target.value.trim() || p.name);
                  setRenaming(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") setRenaming(null);
                }}
              />
            ) : (
              <button
                type="button"
                className="px-2.5 py-1"
                data-testid={`phase-tab-${i}`}
                onClick={() => st().setPhaseIndex(i, { animate: Math.abs(i - phaseIndex) === 1 })}
                onDoubleClick={() => !readOnly && setRenaming(i)}
              >
                <span className="mr-1 opacity-60">{i + 1}.</span>
                {p.name}
              </button>
            )}
            {!readOnly && i === phaseIndex && renaming !== i && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="Phase options" className="mr-1 rounded p-0.5 opacity-80 hover:bg-black/15">
                    <MoreHorizontal className="size-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" side="top">
                  <DropdownMenuItem onClick={() => setRenaming(i)}>
                    <Pencil /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => st().duplicatePhase(i)}>
                    <Copy /> Duplicate
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={i === 0} onClick={() => st().movePhase(i, i - 1)}>
                    <ArrowLeft /> Move left
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={i === phases.length - 1} onClick={() => st().movePhase(i, i + 1)}>
                    <ArrowRight /> Move right
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" disabled={phases.length <= 1} onClick={() => st().removePhase(i)}>
                    <Trash2 /> Delete phase
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        ))}
      </div>

      {!readOnly && (
        <Button variant="ghost" size="sm" onClick={() => st().addPhase()} title="New phase (copies the current one)" data-testid="add-phase">
          <Plus /> Phase
        </Button>
      )}
    </div>
  );
}
