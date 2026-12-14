import type { GameMap } from "./types";

/** Minimap images from valorant-api.com are 1024x1024; the canvas world uses that size. */
export const MAP_SIZE = 1024;

/** Fallback scale (normalised units per game unit) for a map without calibration data. */
const DEFAULT_MULTIPLIER = 0.00007;

/**
 * Game world position (Unreal units, 1 unit = 1 cm) -> normalised minimap position (0..1).
 * valorant-api.com's documented formula: note the x/y swap.
 */
export function gameToMap(loc: { x: number; y: number }, map: GameMap): { x: number; y: number } {
  return {
    x: loc.y * map.xMultiplier + map.xScalarToAdd,
    y: loc.x * map.yMultiplier + map.yScalarToAdd,
  };
}

/** Normalised minimap position (0..1) -> game world position. Inverse of gameToMap. */
export function mapToGame(p: { x: number; y: number }, map: GameMap): { x: number; y: number } {
  return {
    x: (p.y - map.yScalarToAdd) / map.yMultiplier,
    y: (p.x - map.xScalarToAdd) / map.xMultiplier,
  };
}

/** Normalised length of `meters` on this map (the multiplier is uniform on both axes). */
export function metersToMap(meters: number, map: GameMap | undefined): number {
  const mult = map && map.xMultiplier !== 0 ? Math.abs(map.xMultiplier) : DEFAULT_MULTIPLIER;
  return meters * 100 * mult;
}
