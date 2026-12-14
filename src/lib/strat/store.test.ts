import { beforeEach, describe, expect, it } from "vitest";
import { sampleStrat } from "@/test/fixtures";
import { createStrat } from "./factory";
import { parseStrat, type CanvasObject } from "./schema";
import { redo, undo, useEditor } from "./store";

const st = () => useEditor.getState();
const objects = () => st().strat!.phases[st().phaseIndex].objects;
const agent = (id: string, x = 0.5): CanvasObject => ({ id, type: "agent", agentUuid: "a", team: "ally", x, y: 0.5, rotation: 0, scale: 1 });

describe("editor store", () => {
  beforeEach(() => {
    st().load(createStrat({ name: "Test", mapUuid: "m", side: "attack" }));
  });

  it("stores floating comments, and placing one shows hidden comments", () => {
    const comment: CanvasObject = { id: "c1", type: "comment", text: "Rotate B after flash", color: "#facc15", author: "Jett", createdAt: 1, x: 0.4, y: 0.4, rotation: 0, scale: 1 };
    st().addObject(comment);
    st().duplicateObjects(["c1"]);
    expect(objects()[1]).toMatchObject({ type: "comment", text: "Rotate B after flash", author: "Jett" });
    expect(objects()[1].id).not.toBe("c1");
    expect(() => parseStrat(st().strat)).not.toThrow();

    st().set("showComments", false);
    st().setTool("comment");
    expect(st().showComments).toBe(true);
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

  it("applies a teammate's live change without undo or dirty, and undo keeps it", () => {
    st().addObject(agent("mine", 0.1));
    st().markSaved();
    const phaseId = st().strat!.phases[0].id;
    st().applyRemote({ objects: { [phaseId]: { upsert: [agent("theirs", 0.7)] } } });
    expect(objects().map((o) => o.id)).toEqual(["mine", "theirs"]);
    expect(st().dirty).toBe(false);
    undo(); // undoes MY add only
    expect(objects().map((o) => o.id)).toEqual(["theirs"]);
    redo();
    expect(objects().map((o) => o.id)).toEqual(["mine", "theirs"]);
  });

  it("stays on the same phase when a teammate inserts one before it", () => {
    st().addPhase(); // now on phase index 1
    const current = st().strat!.phases[1];
    const first = st().strat!.phases[0];
    st().applyRemote({
      phases: { headers: [{ id: "new", name: "Pre-round", notes: "" }, ...st().strat!.phases.map((p) => ({ id: p.id, name: p.name, notes: p.notes }))] },
    });
    expect(st().strat!.phases.map((p) => p.id)).toEqual(["new", first.id, current.id]);
    expect(st().strat!.phases[st().phaseIndex].id).toBe(current.id);
  });
});
