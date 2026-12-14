import type { AbilitySlot } from "@/lib/game/types";

/** MIME type for HTML drags from the agent/ability panels onto the canvas. */
export const DRAG_MIME = "application/x-exo-strat";

export type DragPayload =
  | { kind: "agent"; agentUuid: string }
  | { kind: "ability"; agentUuid: string; slot: AbilitySlot };
