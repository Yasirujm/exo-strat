import { z } from "zod";

// No runtime code generation: keeps zod compatible with the strict CSP (no unsafe-eval).
z.config({ jitless: true });

/**
 * Strat data model. All positions are normalised to 0..1 of the minimap image so a strat renders
 * identically at any canvas size. Lengths (stroke width, font size, icon size) are in "map pixels"
 * of the 1024px world (see MAP_SIZE).
 */

export const STRAT_VERSION = 1;

const num = z.number().finite();
const point = z.object({ x: num, y: num });

const base = {
  id: z.string().min(1),
  locked: z.boolean().optional(),
};

/** Shared transform for objects that sit at one point. */
const placed = {
  ...base,
  x: num,
  y: num,
  rotation: num.default(0),
  scale: num.default(1),
};

export const teamSchema = z.enum(["ally", "enemy"]);
export type Team = z.infer<typeof teamSchema>;

export const agentObject = z.object({
  ...placed,
  type: z.literal("agent"),
  agentUuid: z.string(),
  team: teamSchema,
  label: z.string().optional(),
});

export const abilityObject = z.object({
  ...placed,
  type: z.literal("ability"),
  agentUuid: z.string(),
  slot: z.enum(["Ability1", "Ability2", "Grenade", "Ultimate"]),
  team: teamSchema,
  showFootprint: z.boolean().default(true),
});

const strokeStyle = {
  color: z.string(),
  width: num,
  dashed: z.boolean().default(false),
};

export const strokeObject = z.object({
  ...base,
  type: z.literal("stroke"),
  points: z.array(num), // flat [x0, y0, x1, y1, ...], normalised
  ...strokeStyle,
});

export const lineObject = z.object({
  ...base,
  type: z.enum(["line", "arrow"]),
  from: point,
  to: point,
  ...strokeStyle,
});

export const shapeObject = z.object({
  ...placed,
  type: z.literal("shape"),
  shape: z.enum(["rect", "circle"]),
  w: num, // normalised
  h: num,
  color: z.string(),
  width: num,
  dashed: z.boolean().default(false),
  fill: z.boolean().default(false),
});

export const textObject = z.object({
  ...placed,
  type: z.literal("text"),
  text: z.string(),
  color: z.string(),
  fontSize: num.default(22),
});

export const ICON_KINDS = ["spike", "danger", "eye", "timer", "skull", "crosshair", "flag", "footsteps"] as const;
export const iconObject = z.object({
  ...placed,
  type: z.literal("icon"),
  icon: z.enum(ICON_KINDS),
  color: z.string(),
});
export type IconKind = (typeof ICON_KINDS)[number];

/** A floating comment pinned to a map spot. Hidden from view with the top bar's comments toggle. */
export const commentObject = z.object({
  ...placed,
  type: z.literal("comment"),
  text: z.string().default(""),
  color: z.string(),
  author: z.string().optional(), // the writer's team display name
  createdAt: num.optional(),
});

export const lineupObject = z.object({
  ...base,
  type: z.literal("lineup"),
  stand: point,
  aim: point,
  agentUuid: z.string().optional(),
  slot: z.enum(["Ability1", "Ability2", "Grenade", "Ultimate"]).optional(),
  title: z.string().default(""),
  notes: z.string().default(""),
  imageUrl: z.string().optional(), // external screenshot URL (travels in share links)
  imageId: z.string().optional(), // uploaded screenshot, stored locally in IndexedDB
  color: z.string(),
});

export const canvasObject = z.discriminatedUnion("type", [
  agentObject,
  abilityObject,
  strokeObject,
  lineObject,
  shapeObject,
  textObject,
  iconObject,
  lineupObject,
  commentObject,
]);

export const phaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  notes: z.string().default(""),
  objects: z.array(canvasObject),
});

export const sideSchema = z.enum(["attack", "defense"]);

export const stratSchema = z.object({
  id: z.string(),
  version: z.literal(STRAT_VERSION),
  name: z.string(),
  mapUuid: z.string(),
  side: sideSchema,
  tags: z.array(z.string()).default([]),
  notes: z.string().default(""),
  phases: z.array(phaseSchema).min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export type AgentObject = z.infer<typeof agentObject>;
export type AbilityObject = z.infer<typeof abilityObject>;
export type StrokeObject = z.infer<typeof strokeObject>;
export type LineObject = z.infer<typeof lineObject>;
export type ShapeObject = z.infer<typeof shapeObject>;
export type TextObject = z.infer<typeof textObject>;
export type IconObject = z.infer<typeof iconObject>;
export type LineupObject = z.infer<typeof lineupObject>;
export type CommentObject = z.infer<typeof commentObject>;
export type CanvasObject = z.infer<typeof canvasObject>;
export type Phase = z.infer<typeof phaseSchema>;
export type Side = z.infer<typeof sideSchema>;
export type Strat = z.infer<typeof stratSchema>;

/** Objects positioned by a single x/y (can be rotated/scaled by the transformer). */
export type PlacedObject = AgentObject | AbilityObject | ShapeObject | TextObject | IconObject | CommentObject;
export function isPlaced(o: CanvasObject): o is PlacedObject {
  return o.type === "agent" || o.type === "ability" || o.type === "shape" || o.type === "text" || o.type === "icon" || o.type === "comment";
}

export function parseStrat(data: unknown): Strat {
  return stratSchema.parse(data);
}
