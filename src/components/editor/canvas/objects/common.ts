import type Konva from "konva";
import type { GameAgent, GameMap } from "@/lib/game/types";
import type { CanvasObject } from "@/lib/strat/schema";
import type { Tool } from "@/lib/strat/store";

export const TEAM_COLORS = { ally: "#22d3ee", enemy: "#f43f5e" } as const;

/** Everything an object renderer needs besides the object itself. */
export interface RenderCtx {
  map: GameMap | undefined;
  agents: Map<string, GameAgent>;
  /** 0 or 180: content that must stay upright (icons, text) counter-rotates by this. */
  viewRotation: number;
  readOnly: boolean;
  tool: Tool;
  /** Canvas font (the page's Inter), resolved at runtime because canvas can't read CSS variables. */
  fontFamily: string;
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void;
}

/** Agents, abilities and comments can be grabbed with any tool except Pan and Eraser. */
export function isGrabbable(obj: CanvasObject): boolean {
  return obj.type === "agent" || obj.type === "ability" || obj.type === "comment";
}

export function canDrag(obj: CanvasObject, ctx: Pick<RenderCtx, "readOnly" | "tool">): boolean {
  if (ctx.readOnly || obj.locked) return false;
  if (ctx.tool === "select") return true;
  return isGrabbable(obj) && ctx.tool !== "pan" && ctx.tool !== "eraser";
}

export interface NodeProps<T extends CanvasObject> {
  obj: T;
  ctx: RenderCtx;
}

/** Props shared by every object's root group. `name="object"` lets the stage find objects by hit. */
export function rootProps(obj: CanvasObject, ctx: RenderCtx) {
  return {
    id: obj.id,
    name: "object",
    draggable: canDrag(obj, ctx),
    onDragEnd: ctx.onDragEnd,
  };
}
