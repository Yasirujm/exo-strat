"use client";

import { EFFECT_COLORS, getAbilityShape } from "@/lib/game/abilityShapes";
import { SLOT_KEY, SLOT_ORDER, type GameAgent } from "@/lib/game/types";
import type { Team } from "@/lib/strat/schema";
import { DRAG_MIME, type DragPayload } from "./canvas/dnd";

/** HTML drag source: the map canvas reads the payload on drop. */
export function dragProps(payload: DragPayload, onStart?: () => void) {
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
      e.dataTransfer.effectAllowed = "copy";
      onStart?.();
    },
  };
}

/**
 * An agent's four abilities as drag sources. `team` pins the dropped abilities to a team
 * (used for an agent already on the map); without it the editor's current team is used.
 */
export function AgentAbilities({ agent, team }: { agent: GameAgent; team?: Team }) {
  return (
    <div className="space-y-2 rounded-lg border bg-background/40 p-2.5" data-testid="agent-abilities">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{agent.displayName}</p>
        <p className="text-xs text-muted-foreground">{agent.role?.displayName}</p>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {SLOT_ORDER.map((slot) => {
          const ab = agent.abilities.find((x) => x.slot === slot);
          if (!ab) return <div key={slot} />;
          const shape = getAbilityShape(ab.displayName);
          return (
            <button
              key={slot}
              type="button"
              title={`${ab.displayName}${shape ? "" : " (icon only)"}: drag onto the map`}
              data-testid={`ability-${ab.displayName}`}
              {...dragProps({ kind: "ability", agentUuid: agent.uuid, slot, team })}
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
  );
}
