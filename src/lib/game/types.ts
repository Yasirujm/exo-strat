/** Shapes of the valorant-api.com data we use (trimmed to the fields the app reads). */

export interface GameCallout {
  regionName: string;
  superRegionName: string;
  location: { x: number; y: number; z?: number };
}

export interface GameMap {
  uuid: string;
  displayName: string;
  tacticalDescription: string | null;
  displayIcon: string | null; // top-down minimap, 1024x1024
  listViewIcon: string | null;
  splash: string | null;
  xMultiplier: number;
  yMultiplier: number;
  xScalarToAdd: number;
  yScalarToAdd: number;
  callouts: GameCallout[] | null;
}

export type AbilitySlot = "Ability1" | "Ability2" | "Grenade" | "Ultimate";

export interface GameAbility {
  slot: AbilitySlot | "Passive";
  displayName: string;
  description: string;
  displayIcon: string | null;
}

export interface GameRole {
  uuid: string;
  displayName: string;
  displayIcon: string;
}

export interface GameAgent {
  uuid: string;
  displayName: string;
  displayIcon: string;
  displayIconSmall: string;
  role: GameRole | null;
  abilities: GameAbility[];
  backgroundGradientColors: string[];
}

/** Keyboard order shown in the UI: C, Q, E, X. */
export const SLOT_ORDER: AbilitySlot[] = ["Grenade", "Ability1", "Ability2", "Ultimate"];
export const SLOT_KEY: Record<AbilitySlot, string> = {
  Grenade: "C",
  Ability1: "Q",
  Ability2: "E",
  Ultimate: "X",
};
