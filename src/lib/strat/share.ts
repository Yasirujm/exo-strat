import LZString from "lz-string";
import { parseStrat, type CanvasObject, type Strat } from "./schema";

/** 4 decimals of a 0..1 coordinate is ~0.1px on the 1024px map: plenty, and much shorter links. */
const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Rounds an object's coordinates. `keepImages: false` (public links) also drops uploaded lineup
 * screenshots: they live in the team's private storage, which public viewers can't read.
 */
export function compactObject(o: CanvasObject, opts: { keepImages?: boolean } = {}): CanvasObject {
  switch (o.type) {
    case "stroke":
      return { ...o, points: o.points.map(round) };
    case "line":
    case "arrow":
      return { ...o, from: { x: round(o.from.x), y: round(o.from.y) }, to: { x: round(o.to.x), y: round(o.to.y) } };
    case "lineup": {
      const stand = { x: round(o.stand.x), y: round(o.stand.y) };
      const aim = { x: round(o.aim.x), y: round(o.aim.y) };
      if (opts.keepImages) return { ...o, stand, aim };
      const { imageId: _drop, ...rest } = o;
      void _drop;
      return { ...rest, stand, aim };
    }
    default:
      return { ...o, x: round(o.x), y: round(o.y) };
  }
}

export function compactStrat(strat: Strat): Strat {
  return { ...strat, phases: strat.phases.map((p) => ({ ...p, objects: p.objects.map((o) => compactObject(o)) })) };
}

export function encodeStrat(strat: Strat): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(compactStrat(strat)));
}

/** Throws if the payload is corrupt or not a valid strat. */
export function decodeStrat(encoded: string): Strat {
  const json = LZString.decompressFromEncodedURIComponent(encoded);
  if (!json) throw new Error("This share link is damaged or incomplete.");
  return parseStrat(JSON.parse(json));
}

export function shareUrl(strat: Strat, origin: string, basePath = ""): string {
  return `${origin}${basePath}/view/#${encodeStrat(strat)}`;
}
