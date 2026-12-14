import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCommittedText } from "./useCommittedText";

// Lets React's act() work outside a test renderer.
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setup(initial = "") {
  const commits: string[] = [];
  let field!: ReturnType<typeof useCommittedText>;
  let setExternal!: (v: string) => void;
  function Probe() {
    const [value, setValue] = useState(initial);
    setExternal = setValue;
    field = useCommittedText(value, (v) => {
      commits.push(v);
      setValue(v);
    });
    return null;
  }
  const el = document.createElement("div");
  const root = createRoot(el);
  act(() => root.render(createElement(Probe)));
  const type = (v: string) => act(() => field.onChange({ target: { value: v } }));
  return { commits, type, field: () => field, setExternal, root };
}

describe("useCommittedText", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("commits once after a typing pause, not per keystroke", () => {
    const t = setup();
    t.type("W");
    t.type("Wa");
    t.type("Wait");
    expect(t.commits).toEqual([]);
    expect(t.field().value).toBe("Wait");
    act(() => vi.advanceTimersByTime(400));
    expect(t.commits).toEqual(["Wait"]);
  });

  it("commits immediately on blur and on unmount", () => {
    const t = setup();
    t.type("A");
    act(() => t.field().onBlur());
    expect(t.commits).toEqual(["A"]);
    t.type("AB");
    act(() => t.root.unmount());
    expect(t.commits).toEqual(["A", "AB"]);
  });

  it("follows outside changes (undo, teammates) when not mid-edit", () => {
    const t = setup("one");
    act(() => t.setExternal("two"));
    expect(t.field().value).toBe("two");
    expect(t.commits).toEqual([]);
  });
});
