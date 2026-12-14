"use client";

import { useEffect, useRef } from "react";
import { getRepository } from "@/lib/storage/indexedDb";
import { redo, undo, useEditor, type Tool } from "@/lib/strat/store";
import { getCanvasHandle } from "./canvas/canvasHandle";

/** Debounced save of the open strat (plus a library thumbnail) whenever it changes. */
export function useAutosave(enabled: boolean) {
  const strat = useEditor((s) => s.strat);
  const dirty = useEditor((s) => s.dirty);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled || !strat || !dirty) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const repo = getRepository();
      await repo.put(strat);
      useEditor.getState().markSaved();
      try {
        const handle = getCanvasHandle();
        if (handle && useEditor.getState().phaseIndex === 0) await repo.putThumbnail(strat.id, handle.exportPng(320));
      } catch {
        // A thumbnail is best-effort (e.g. images still loading).
      }
    }, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [strat, dirty, enabled]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
}

export const TOOL_KEYS: Partial<Record<Tool, string>> = {
  select: "V",
  pan: "H",
  pen: "P",
  line: "L",
  arrow: "A",
  rect: "R",
  circle: "O",
  text: "T",
  icon: "M",
  lineup: "U",
  eraser: "E",
};

const KEY_TO_TOOL = Object.fromEntries(Object.entries(TOOL_KEYS).map(([t, k]) => [k!.toLowerCase(), t as Tool]));

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

export function useEditorShortcuts(opts: { readOnly: boolean; onPlayToggle: () => void }) {
  const { readOnly, onPlayToggle } = opts;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const s = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Phase navigation and view work in read-only mode too.
      if (e.key === "ArrowRight" && !mod) return (e.preventDefault(), s.setPhaseIndex(s.phaseIndex + 1, { animate: true }));
      if (e.key === "ArrowLeft" && !mod) return (e.preventDefault(), s.setPhaseIndex(s.phaseIndex - 1, { animate: true }));
      if (key === "f" && !mod) return getCanvasHandle()?.fit();
      if ((key === "=" || key === "+") && !mod) return getCanvasHandle()?.zoomBy(1.2);
      if (key === "-" && !mod) return getCanvasHandle()?.zoomBy(1 / 1.2);
      if (key === "enter" && !mod) return onPlayToggle();
      if (readOnly) return;

      if (mod && key === "z") return (e.preventDefault(), e.shiftKey ? redo() : undo());
      if (mod && key === "y") return (e.preventDefault(), redo());
      if (mod && key === "d") return (e.preventDefault(), s.duplicateObjects(s.selectedIds));
      if (mod && key === "a") {
        e.preventDefault();
        return s.select(s.strat?.phases[s.phaseIndex].objects.map((o) => o.id) ?? []);
      }
      if (mod) return;

      if (e.key === "Delete" || e.key === "Backspace") {
        const locked = new Set(s.strat?.phases[s.phaseIndex].objects.filter((o) => o.locked).map((o) => o.id));
        return s.removeObjects(s.selectedIds.filter((id) => !locked.has(id)));
      }
      if (e.key === "Escape") {
        if (s.tool !== "select") return s.setTool("select");
        return s.select([]);
      }
      if (e.key === "]") return s.reorderObjects(s.selectedIds, e.shiftKey ? "front" : "forward");
      if (e.key === "[") return s.reorderObjects(s.selectedIds, e.shiftKey ? "back" : "backward");
      if (key === "x") return s.set("team", s.team === "ally" ? "enemy" : "ally");
      const tool = KEY_TO_TOOL[key];
      if (tool) s.setTool(tool);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, onPlayToggle]);
}

/** Steps through phases with animation; returns [playing, toggle]. */
export function usePlayback(): [boolean, () => void, (v: boolean) => void] {
  const playing = useEditor((s) => s.playing);
  const setPlaying = (v: boolean) => useEditor.setState({ playing: v });

  useEffect(() => {
    if (!playing) return;
    const s = useEditor.getState();
    const count = s.strat?.phases.length ?? 0;
    if (count < 2) {
      useEditor.setState({ playing: false });
      return;
    }
    // Starting at the last phase restarts from the first.
    if (s.phaseIndex >= count - 1) useEditor.setState({ phaseIndex: 0, selectedIds: [] });
    const id = setInterval(() => {
      const st = useEditor.getState();
      const n = st.strat?.phases.length ?? 0;
      if (st.phaseIndex >= n - 1) {
        useEditor.setState({ playing: false });
        return;
      }
      st.setPhaseIndex(st.phaseIndex + 1, { animate: true });
    }, 1500);
    return () => clearInterval(id);
  }, [playing]);

  return [playing, () => setPlaying(!useEditor.getState().playing), setPlaying];
}
