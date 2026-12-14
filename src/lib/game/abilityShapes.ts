/**
 * Real-scale footprints for abilities, in metres. Hand-kept and approximate: valorant-api.com
 * does not publish ability sizes. Every placed ability can be resized in the editor, so these
 * only need to be a good starting point. Abilities missing here render as a plain icon.
 *
 * Geometry convention (before rotation):
 *  - circle: centred on the drop point
 *  - wall:   centred on the drop point, runs horizontally
 *  - line:   starts at the drop point, runs "up" (towards -y)
 *  - cone:   apex at the drop point, opens "up"
 *  - lane:   two parallel walls starting at the drop point, running "up" (Neon Fast Lane)
 *  - cross:  plus-shaped walls centred on the drop point (Deadlock Barrier Mesh)
 */

export type EffectKind =
  | "smoke"
  | "damage"
  | "flash"
  | "recon"
  | "slow"
  | "stun"
  | "heal"
  | "wall"
  | "trap"
  | "zone";

export type AbilityShape =
  | { kind: "circle"; radius: number; effect: EffectKind }
  | { kind: "wall"; length: number; width: number; effect: EffectKind }
  | { kind: "line"; length: number; width: number; effect: EffectKind }
  | { kind: "cone"; length: number; angle: number; effect: EffectKind }
  | { kind: "lane"; length: number; width: number; effect: EffectKind }
  | { kind: "cross"; length: number; effect: EffectKind };

export const EFFECT_COLORS: Record<EffectKind, string> = {
  smoke: "#cbd5e1",
  damage: "#f97316",
  flash: "#facc15",
  recon: "#22d3ee",
  slow: "#a78bfa",
  stun: "#e879f9",
  heal: "#4ade80",
  wall: "#93c5fd",
  trap: "#f87171",
  zone: "#fb7185",
};

const c = (radius: number, effect: EffectKind): AbilityShape => ({ kind: "circle", radius, effect });
const w = (length: number, effect: EffectKind = "wall", width = 1): AbilityShape => ({ kind: "wall", length, width, effect });
const l = (length: number, width: number, effect: EffectKind): AbilityShape => ({ kind: "line", length, width, effect });
const k = (length: number, angle: number, effect: EffectKind): AbilityShape => ({ kind: "cone", length, angle, effect });

/** Keyed by lower-case ability display name. */
const SHAPES: Record<string, AbilityShape> = {
  // Astra
  "nova pulse": c(4.75, "stun"),
  nebula: c(4.75, "smoke"),
  "gravity well": c(4.75, "slow"),
  "cosmic divide": w(100, "smoke"),
  // Breach
  "fault line": l(55, 6, "stun"),
  aftershock: c(3.5, "damage"),
  "rolling thunder": k(32, 60, "stun"),
  // Brimstone
  "stim beacon": c(6, "heal"),
  incendiary: c(4.5, "damage"),
  "sky smoke": c(4.15, "smoke"),
  "orbital strike": c(9, "damage"),
  // Chamber
  rendezvous: c(13, "zone"),
  trademark: c(10, "trap"),
  // Clove
  ruse: c(4.5, "smoke"),
  meddle: c(6, "slow"),
  // Cypher
  "cyber cage": c(3.6, "smoke"),
  trapwire: w(8, "trap", 0.4),
  // Deadlock
  "sonic sensor": k(12, 90, "trap"),
  "barrier mesh": { kind: "cross", length: 10.8, effect: "wall" },
  gravnet: c(6.5, "slow"),
  annihilation: l(40, 1.5, "trap"),
  // Fade
  seize: c(7, "slow"),
  haunt: c(30, "recon"),
  prowler: l(25, 3, "recon"),
  nightfall: k(40, 50, "recon"),
  // Gekko
  dizzy: k(15, 90, "flash"),
  "mosh pit": c(5.5, "damage"),
  thrash: c(7, "stun"),
  // Harbor
  "high tide": w(60, "wall"),
  "storm surge": c(7, "slow"),
  cove: c(4.5, "smoke"),
  reckoning: l(35, 14, "stun"),
  // Iso
  undercut: l(20, 2, "slow"),
  "kill contract": l(35, 8, "zone"),
  contingency: w(14, "wall"),
  // Jett
  cloudburst: c(3.35, "smoke"),
  // KAY/O
  "frag/ment": c(4, "damage"),
  "zero/point": c(15, "recon"),
  "null/cmd": c(42, "zone"),
  // Killjoy
  nanoswarm: c(4, "damage"),
  alarmbot: c(5.5, "trap"),
  turret: k(40, 100, "trap"),
  lockdown: c(32.5, "stun"),
  // Neon
  "relay bolt": c(4.75, "stun"),
  "fast lane": { kind: "lane", length: 45, width: 4.5, effect: "wall" },
  // Omen
  paranoia: l(30, 8, "flash"),
  "dark cover": c(4.1, "smoke"),
  // Phoenix
  blaze: w(20, "damage"),
  "hot hands": c(4.5, "damage"),
  // Raze
  "blast pack": c(3.5, "damage"),
  "paint shells": c(7, "damage"),
  showstopper: c(7, "damage"),
  // Sage
  "slow orb": c(7, "slow"),
  "barrier orb": w(10.5, "wall"),
  // Skye
  regrowth: c(18, "heal"),
  // Sova
  "shock bolt": c(4, "damage"),
  "recon bolt": c(30, "recon"),
  "hunter's fury": l(66, 2, "damage"),
  // Tejo
  "guided salvo": c(4.5, "damage"),
  "special delivery": c(5, "stun"),
  armageddon: l(40, 10, "damage"),
  // Viper
  "poison cloud": c(4.5, "smoke"),
  "toxic screen": w(50, "smoke"),
  "snake bite": c(4.5, "damage"),
  "viper's pit": c(20, "smoke"),
  // Vyse
  shear: w(6, "wall"),
  razorvine: c(6, "slow"),
  "steel garden": c(32, "zone"),
  // Waylay
  saturate: l(10, 5, "slow"),
  "convergent paths": l(30, 10, "slow"),
};

export function getAbilityShape(abilityName: string): AbilityShape | undefined {
  return SHAPES[abilityName.toLowerCase()];
}

/** Shapes that make sense to rotate (circles look the same at any angle). */
export function isDirectional(shape: AbilityShape | undefined): boolean {
  return !!shape && shape.kind !== "circle";
}
