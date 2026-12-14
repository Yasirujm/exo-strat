import LZString from "lz-string";
import { parseStrat, type CanvasObject, type Strat } from "./schema";

/** 4 decimals of a 0..1 coordinate is ~0.1px on the 1024px map: plenty, and much shorter links. */
const round = (n: number) => Math.round(n * 10000) / 10000;

function compactObject(o: CanvasObject): CanvasObject {
  switch (o.type) {
    case "stroke":
      return { ...o, points: o.points.map(round) };
    case "line":
    case "arrow":
      return { ...o, from: { x: round(o.from.x), y: round(o.from.y) }, to: { x: round(o.to.x), y: round(o.to.y) } };
    case "lineup": {
      // Uploaded screenshots live only in this browser's IndexedDB, so they cannot travel in a link.
      const { imageId: _drop, ...rest } = o;
      void _drop;
      return {
        ...rest,
        stand: { x: round(o.stand.x), y: round(o.stand.y) },
        aim: { x: round(o.aim.x), y: round(o.aim.y) },
      };
    }
    default:
      return { ...o, x: round(o.x), y: round(o.y) };
  }
}

export function compactStrat(strat: Strat): Strat {
  return { ...strat, phases: strat.phases.map((p) => ({ ...p, objects: p.objects.map(compactObject) })) };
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
