import { beforeEach, describe, expect, it } from "vitest";
import { sampleStrat } from "@/test/fixtures";
import { createStrat } from "./factory";
import type { CanvasObject } from "./schema";
import { redo, undo, useEditor } from "./store";

const st = () => useEditor.getState();
const objects = () => st().strat!.phases[st().phaseIndex].objects;
const agent = (id: string, x = 0.5): CanvasObject => ({ id, type: "agent", agentUuid: "a", team: "ally", x, y: 0.5, rotation: 0, scale: 1 });

describe("editor store", () => {
  beforeEach(() => {
    st().load(createStrat({ name: "Test", mapUuid: "m", side: "attack" }));
  });

  it("adds, undoes and redoes objects", () => {
    st().addObject(agent("a1"));
    st().addObject(agent("a2"));
    expect(objects().map((o) => o.id)).toEqual(["a1", "a2"]);
    undo();
    expect(objects().map((o) => o.id)).toEqual(["a1"]);
    undo();
    expect(objects()).toHaveLength(0);
    redo();
    redo();
    expect(objects().map((o) => o.id)).toEqual(["a1", "a2"]);
  });

  it("does not record selection or tool changes in history", () => {
    st().addObject(agent("a1"));
    st().select([]);
    st().setTool("pen");
    undo();
    expect(objects()).toHaveLength(0);
  });

  it("clears history when a strat is loaded", () => {
    st().addObject(agent("a1"));
    st().load(sampleStrat());
    expect(useEditor.temporal.getState().pastStates).toHaveLength(0);
  });

  it("new phases copy the current phase's objects with the same ids", () => {
    st().addObject(agent("a1", 0.2));
    st().addPhase();
    expect(st().phaseIndex).toBe(1);
    expect(objects().map((o) => o.id)).toEqual(["a1"]);
    st().updateObject("a1", { x: 0.8 });
    expect(st().strat!.phases[0].objects[0]).toMatchObject({ x: 0.2 });
    expect(st().strat!.phases[1].objects[0]).toMatchObject({ x: 0.8 });
  });

  it("keeps the phase index valid when phases are removed or undone", () => {
    st().addPhase();
    st().addPhase();
    expect(st().phaseIndex).toBe(2);
    st().removePhase(2);
    expect(st().phaseIndex).toBe(1);
    undo();
    undo();
    expect(st().strat!.phases).toHaveLength(2);
    expect(st().phaseIndex).toBeLessThan(2);
    st().removePhase(0);
    st().removePhase(0); // the last phase can't be removed
    expect(st().strat!.phases).toHaveLength(1);
  });

  it("duplicates with an offset and new ids, and reorders", () => {
    st().addObject(agent("a1"));
    st().addObject(agent("a2"));
    st().duplicateObjects(["a1"]);
    const copy = objects()[2];
    expect(copy.id).not.toBe("a1");
    expect(copy).toMatchObject({ type: "agent" });
    expect((copy as { x: number }).x).toBeGreaterThan(0.5);
    st().reorderObjects(["a2"], "back");
    expect(objects()[0].id).toBe("a2");
    st().reorderObjects(["a2"], "forward");
    expect(objects()[1].id).toBe("a2");
  });

  it("locks objects and refuses edits in read-only mode", () => {
    st().addObject(agent("a1"));
    st().toggleLock(["a1"]);
    expect(objects()[0].locked).toBe(true);
    st().load(sampleStrat(), { readOnly: true });
    const before = st().strat;
    st().addObject(agent("zz"));
    st().updateStrat({ name: "nope" });
    expect(st().strat).toBe(before);
  });
});
