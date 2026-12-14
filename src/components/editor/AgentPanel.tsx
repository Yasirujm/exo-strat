"use client";

import { useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAgents } from "@/lib/game/api";
import { getAbilityShape, EFFECT_COLORS } from "@/lib/game/abilityShapes";
import { SLOT_KEY, SLOT_ORDER, type GameAgent } from "@/lib/game/types";
import { useEditor } from "@/lib/strat/store";
import { cn } from "@/lib/utils";
import { DRAG_MIME, type DragPayload } from "./canvas/dnd";
import { TEAM_COLORS } from "./canvas/objects/common";

const ROLES = ["Controller", "Duelist", "Initiator", "Sentinel"] as const;

/** HTML drag source: the map canvas reads the payload on drop. */
function dragProps(payload: DragPayload, onStart?: () => void) {
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
      e.dataTransfer.effectAllowed = "copy";
      onStart?.();
    },
  };
}

export function AgentPanel() {
  const { data: agents, isLoading, error } = useAgents();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<string | null>(null);
  const [activeUuid, setActiveUuid] = useState<string | null>(null);
  const team = useEditor((s) => s.team);
  const set = useEditor((s) => s.set);

  const filtered = useMemo(
    () =>
      (agents ?? []).filter(
        (a) => (!role || a.role?.displayName === role) && a.displayName.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [agents, role, query],
  );
  const active: GameAgent | undefined = agents?.find((a) => a.uuid === activeUuid);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Team toggle */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm" role="radiogroup" aria-label="Team">
        {(["ally", "enemy"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={team === t}
            onClick={() => set("team", t)}
            className={cn("flex items-center justify-center gap-2 rounded-md py-1.5 capitalize transition", team === t ? "bg-background shadow" : "text-muted-foreground hover:text-foreground")}
          >
            <span className="size-2.5 rounded-full" style={{ background: TEAM_COLORS[t] }} />
            {t}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Search agents" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
      </div>

      <div className="flex flex-wrap gap-1">
        {ROLES.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(role === r ? null : r)}
            className={cn("rounded-full border px-2.5 py-0.5 text-xs transition", role === r ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
          >
            {r}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading agents…
        </div>
      )}
      {error && <p className="text-sm text-destructive">Couldn&apos;t load agents from valorant-api.com. Check your connection.</p>}

      <div className="grid grid-cols-5 gap-1.5">
        {filtered.map((a) => {
          return (
            <button
              key={a.uuid}
              type="button"
              title={`${a.displayName}: drag onto the map. Click to show abilities.`}
              data-testid={`agent-${a.displayName}`}
              {...dragProps({ kind: "agent", agentUuid: a.uuid }, () => setActiveUuid(a.uuid))}
              onClick={() => setActiveUuid(a.uuid)}
              className={cn(
                "group relative aspect-square cursor-grab overflow-hidden rounded-lg bg-muted ring-offset-1 ring-offset-card transition hover:ring-2 hover:ring-white/40 active:cursor-grabbing",
                activeUuid === a.uuid && "ring-2 ring-primary",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img crossOrigin="anonymous" src={a.displayIconSmall} alt={a.displayName} className="size-full object-cover" draggable={false} />
            </button>
          );
        })}
      </div>

      {active ? (
        <div className="space-y-2 rounded-lg border bg-background/40 p-2.5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">{active.displayName}</p>
            <p className="text-xs text-muted-foreground">{active.role?.displayName}</p>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {SLOT_ORDER.map((slot) => {
              const ab = active.abilities.find((x) => x.slot === slot);
              if (!ab) return <div key={slot} />;
              const shape = getAbilityShape(ab.displayName);
              return (
                <button
                  key={slot}
                  type="button"
                  title={`${ab.displayName}${shape ? "" : " (icon only)"}: drag onto the map`}
                  data-testid={`ability-${ab.displayName}`}
                  {...dragProps({ kind: "ability", agentUuid: active.uuid, slot })}
                  className="flex cursor-grab flex-col items-center gap-1 rounded-lg border bg-muted/60 p-1.5 transition hover:bg-muted active:cursor-grabbing"
                >
                  <span className="relative flex size-8 items-center justify-center rounded-md" style={{ background: shape ? EFFECT_COLORS[shape.effect] + "33" : undefined }}>
                    {ab.displayIcon && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img crossOrigin="anonymous" src={ab.displayIcon} alt="" className="size-6" draggable={false} />
                    )}
                    <kbd className="absolute -right-1 -bottom-1 rounded bg-background px-1 text-[9px] leading-tight text-muted-foreground">{SLOT_KEY[slot]}</kbd>
                  </span>
                  <span className="line-clamp-1 w-full text-center text-[10px] leading-tight">{ab.displayName}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Click an agent to see their abilities.</p>
      )}

      <p className="text-xs text-muted-foreground">
        Drag agents and abilities onto the map. Once placed, drag them to move them, with any tool except Pan and Eraser.
      </p>
    </div>
  );
}
