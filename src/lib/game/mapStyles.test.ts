import { describe, expect, it } from "vitest";
import { recolorPixelsDark } from "./mapStyles";

const px = (...rgba: number[]) => new Uint8ClampedArray(rgba);

describe("dark map style", () => {
  it("turns the grey floor dark teal and white outlines cyan", () => {
    const floor = px(120, 120, 120, 255);
    const line = px(255, 255, 255, 255);
    recolorPixelsDark(floor);
    recolorPixelsDark(line);
    expect(Math.max(floor[0], floor[1], floor[2])).toBeLessThan(70);
    expect(floor[2]).toBeGreaterThan(floor[0]); // bluish
    expect([...line.slice(0, 3)]).toEqual([45, 226, 210]);
  });

  it("gives bomb sites their own tint and keeps alpha", () => {
    const site = px(150, 150, 110, 200);
    recolorPixelsDark(site);
    expect([...site]).toEqual([24, 84, 88, 200]);
  });

  it("leaves transparent pixels alone", () => {
    const clear = px(10, 20, 30, 0);
    recolorPixelsDark(clear);
    expect([...clear]).toEqual([10, 20, 30, 0]);
  });
});
