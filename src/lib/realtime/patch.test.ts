import { describe, expect, it } from "vitest";
import { sampleStrat } from "@/test/fixtures";
import type { CanvasObject, Strat } from "@/lib/strat/schema";
import { compactStrat } from "@/lib/strat/share";
import { compactPatch } from "./liveStrat";
import { applyPatch, diffStrat } from "./patch";

const agent = (id: string, x = 0.5): CanvasObject => ({ id, type: "agent", agentUuid: "a", team: "ally", x, y: 0.5, rotation: 0, scale: 1 });
const withObjects = (s: Strat, phase: number, objects: CanvasObject[]): Strat => ({
  ...s,
  phases: s.phases.map((p, i) => (i === phase ? { ...p, objects } : p)),
});

describe("strat patches", () => {
  it("returns null when nothing changed", () => {
    const s = sampleStrat();
    expect(diffStrat(s, s)).toBeNull();
    expect(diffStrat(s, structuredClone(s))).toBeNull();
  });

  it("round-trips: applying diff(a, b) to a gives b", () => {
    const a = sampleStrat();
    let b = withObjects(a, 0, [...a.phases[0].objects.slice(1), agent("new")]);
    b = { ...b, name: "Renamed", tags: ["x"], phases: [...b.phases, { id: "p3", name: "Retake", notes: "", objects: [agent("r1")] }] };
    const patch = diffStrat(a, b)!;
    const c = applyPatch(a, patch);
    expect(c.name).toBe("Renamed");
    expect(c.phases).toEqual(b.phases);
  });

  it("sends only what changed", () => {
    const a = sampleStrat();
    const moved = { ...a.phases[0].objects[0], x: 0.9 } as CanvasObject;
    const b = withObjects(a, 0, a.phases[0].objects.map((o, i) => (i === 0 ? moved : o)));
    const patch = diffStrat(a, b)!;
    expect(patch.meta).toBeUndefined();
    expect(patch.phases).toBeUndefined();
    expect(patch.objects).toEqual({ [a.phases[0].id]: { upsert: [moved] } });
  });

  it("merges concurrent edits to different objects", () => {
    const base = withObjects(sampleStrat(), 0, [agent("a1", 0.1), agent("a2", 0.2)]);
    const mine = withObjects(base, 0, [agent("a1", 0.8), agent("a2", 0.2)]);
    const theirs = withObjects(base, 0, [agent("a1", 0.1), agent("a2", 0.9), agent("b1")]);
    const merged = applyPatch(mine, diffStrat(base, theirs)!);
    expect(merged.phases[0].objects.map((o) => [o.id, (o as { x: number }).x])).toEqual([
      ["a1", 0.8],
      ["a2", 0.9],
      ["b1", 0.5],
    ]);
  });

  it("keeps both people's additions when they add at the same time", () => {
    const base = withObjects(sampleStrat(), 0, [agent("a1")]);
    const mine = withObjects(base, 0, [agent("a1"), agent("mine")]);
    const theirs = withObjects(base, 0, [agent("a1"), agent("theirs")]);
    const merged = applyPatch(mine, diffStrat(base, theirs)!);
    expect(merged.phases[0].objects.map((o) => o.id).sort()).toEqual(["a1", "mine", "theirs"]);
  });

  it("applies removals and reorders", () => {
    const base = withObjects(sampleStrat(), 0, [agent("a"), agent("b"), agent("c")]);
    const next = withObjects(base, 0, [agent("c"), agent("a")]);
    const patch = diffStrat(base, next)!;
    expect(patch.objects![base.phases[0].id]).toMatchObject({ remove: ["b"], order: ["c", "a"] });
    expect(applyPatch(base, patch).phases[0].objects.map((o) => o.id)).toEqual(["c", "a"]);
  });

  it("deletes and renames phases", () => {
    const a = sampleStrat();
    const b = { ...a, phases: [{ ...a.phases[1], name: "Execute!" }] };
    const c = applyPatch(a, diffStrat(a, b)!);
    expect(c.phases.map((p) => p.name)).toEqual(["Execute!"]);
    expect(c.phases[0].objects).toBe(a.phases[1].objects); // untouched objects keep identity
  });

  it("never applies a patch that would leave no phases", () => {
    const a = sampleStrat();
    const ids = a.phases.map((p) => p.id);
    expect(applyPatch(a, { phases: { headers: [], removed: ids } }).phases).toHaveLength(2);
  });

  it("keeps a phase added concurrently by someone else", () => {
    const base = sampleStrat();
    const mine = { ...base, phases: [...base.phases, { id: "mine", name: "Mine", notes: "", objects: [] }] };
    const theirs = { ...base, phases: [...base.phases, { id: "theirs", name: "Theirs", notes: "", objects: [agent("t")] }] };
    const merged = applyPatch(mine, diffStrat(base, theirs)!);
    expect(merged.phases.map((p) => p.id)).toEqual([...base.phases.map((p) => p.id), "theirs", "mine"]);
    expect(merged.phases.find((p) => p.id === "theirs")!.objects.map((o) => o.id)).toEqual(["t"]);
  });

  it("live patches round coordinates but keep lineup screenshots (public links drop them)", () => {
    const base = sampleStrat();
    const lineup = base.phases[0].objects.find((o) => o.type === "lineup")!;
    const moved = { ...base.phases[0].objects[0], x: 0.123456789 } as CanvasObject;
    const next = withObjects(base, 0, [moved, { ...lineup, title: "Changed" } as CanvasObject]);
    const patch = compactPatch(diffStrat(base, next)!);
    const upserts = patch.objects![base.phases[0].id].upsert!;
    expect((upserts.find((o) => o.id === moved.id) as { x: number }).x).toBe(0.1235);
    expect(upserts.find((o) => o.type === "lineup")).toMatchObject({ imageId: "local-blob", title: "Changed" });
    expect(compactStrat(base).phases[0].objects.find((o) => o.type === "lineup")).not.toHaveProperty("imageId");
  });
});
