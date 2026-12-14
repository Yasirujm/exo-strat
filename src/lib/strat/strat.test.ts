import { describe, expect, it } from "vitest";
import { ASCENT, sampleStrat } from "@/test/fixtures";
import { gameToMap, mapToGame, metersToMap } from "@/lib/game/coords";
import { getAbilityShape } from "@/lib/game/abilityShapes";
import { parseStrat } from "./schema";
import { compactStrat, decodeStrat, encodeStrat, shareUrl } from "./share";

describe("strat schema", () => {
  it("round-trips every object type through JSON + validation", () => {
    const strat = sampleStrat();
    expect(parseStrat(JSON.parse(JSON.stringify(strat)))).toEqual(strat);
  });

  it("rejects malformed data", () => {
    expect(() => parseStrat({ name: "x" })).toThrow();
    const bad = sampleStrat() as unknown as { phases: { objects: { type: string }[] }[] };
    bad.phases[0].objects[0].type = "spaceship";
    expect(() => parseStrat(bad)).toThrow();
  });

  it("requires at least one phase", () => {
    expect(() => parseStrat({ ...sampleStrat(), phases: [] })).toThrow();
  });
});

describe("share links", () => {
  it("decode(encode(strat)) equals the compacted strat", () => {
    const strat = sampleStrat();
    expect(decodeStrat(encodeStrat(strat))).toEqual(compactStrat(strat));
  });

  it("rounds coordinates and drops local-only uploads", () => {
    const decoded = decodeStrat(encodeStrat(sampleStrat()));
    const stroke = decoded.phases[0].objects.find((o) => o.type === "stroke");
    const lineup = decoded.phases[0].objects.find((o) => o.type === "lineup");
    expect(stroke && stroke.type === "stroke" && stroke.points[2]).toBe(0.1235);
    expect(lineup && lineup.type === "lineup" && lineup.imageId).toBeUndefined();
    expect(lineup && lineup.type === "lineup" && lineup.imageUrl).toBe("https://example.com/a.png");
  });

  it("builds a /view/ URL with the payload in the hash", () => {
    const url = shareUrl(sampleStrat(), "https://exo.example");
    expect(url.startsWith("https://exo.example/view/#")).toBe(true);
    expect(decodeStrat(url.split("#")[1]).name).toBe("A split");
  });

  it("throws a readable error for damaged links", () => {
    expect(() => decodeStrat("not-a-real-payload")).toThrow();
    const good = encodeStrat(sampleStrat());
    expect(() => decodeStrat(good.slice(0, good.length / 2))).toThrow();
  });
});

describe("map coordinates", () => {
  it("places Ascent's callouts inside the minimap", () => {
    for (const c of ASCENT.callouts!) {
      const p = gameToMap(c.location, ASCENT);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(1);
    }
  });

  it("mapToGame inverts gameToMap", () => {
    const loc = { x: 1234.5, y: -987.6 };
    const back = mapToGame(gameToMap(loc, ASCENT), ASCENT);
    expect(back.x).toBeCloseTo(loc.x, 3);
    expect(back.y).toBeCloseTo(loc.y, 3);
  });

  it("converts metres using the map multiplier (1 m = 100 game units)", () => {
    expect(metersToMap(10, ASCENT)).toBeCloseTo(1000 * 0.00007, 10);
    // Fallback when map data isn't loaded yet.
    expect(metersToMap(10, undefined)).toBeGreaterThan(0);
  });

  it("has footprints for common smokes", () => {
    expect(getAbilityShape("Sky Smoke")?.kind).toBe("circle");
    expect(getAbilityShape("Toxic Screen")?.kind).toBe("wall");
    expect(getAbilityShape("Not an ability")).toBeUndefined();
  });
});
