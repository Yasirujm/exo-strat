import type { AbilitySlot } from "@/lib/game/types";
import type { Team } from "@/lib/strat/schema";

/** MIME type for HTML drags from the agent/ability panels onto the canvas. */
export const DRAG_MIME = "application/x-exo-strat";

/** `team` is set when dragging from a placed agent's abilities; otherwise the editor's team is used. */
export type DragPayload =
  | { kind: "agent"; agentUuid: string }
  | { kind: "ability"; agentUuid: string; slot: AbilitySlot; team?: Team };
