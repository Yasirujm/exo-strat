"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { ConflictError, DeletedError, getRepository } from "@/lib/storage";
import { friendlyError } from "@/lib/supabase/client";
import { redo, undo, useEditor, type Tool } from "@/lib/strat/store";
import { getCanvasHandle } from "./canvas/canvasHandle";

const THUMB_EVERY_MS = 30_000;

/** Autosave stops for good once the strat was deleted or a non-live conflict happened. */
function isSaveBlocked() {
  const e = useEditor.getState().saveError;
  return e === "conflict" || e === "deleted";
}

/** Someone deleted the open strat: stop saving (never resurrect it) and tell the user once. */
export function markStratDeleted(by?: string) {
  if (useEditor.getState().saveError === "deleted") return;
  useEditor.setState({ saveError: "deleted", dirty: false });
  toast.error(by ? `${by} deleted this strat.` : "This strat was deleted by someone in your team.", {
    description: "Your changes here won't be saved. Export it as JSON if you want to keep a copy.",
    duration: Infinity,
    id: "strat-deleted",
  });
}

/** Debounce while live (teammates already see edits instantly) vs. solo. */
const LIVE_SAVE_DELAY_MS = 3000;
const LIVE_SAVE_MAX_WAIT_MS = 15_000;
const SOLO_SAVE_DELAY_MS = 800;

let lastThumbAt = 0;
let saving: Promise<void> | null = null;

/**
 * Saves the current document (read from the store, so it's always the latest). Live co-editing
 * retries a revision conflict with forceSave: every editor has everyone's changes merged in.
 */
async function saveCurrent(): Promise<void> {
  if (saving) await saving.catch(() => undefined);
  const s = useEditor.getState();
  const strat = s.strat;
  if (!strat || !s.dirty || s.readOnly || isSaveBlocked()) return;
  const repo = getRepository();
  saving = (async () => {
    try {
      try {
        await repo.put(strat);
      } catch (e) {
        if (e instanceof ConflictError && useEditor.getState().live) await repo.forceSave(strat);
        else throw e;
      }
    } catch (e) {
      if (e instanceof DeletedError) {
        markStratDeleted();
      } else if (e instanceof ConflictError) {
        useEditor.setState({ saveError: "conflict" });
        toast.error("Someone else in the team saved this strat while you were editing.", {
          description: "Your latest changes weren't saved. Reload to get their version.",
          duration: Infinity,
          action: { label: "Reload", onClick: () => window.location.reload() },
        });
      } else {
        useEditor.setState({ saveError: friendlyError(e) });
        toast.error(`Couldn't save: ${friendlyError(e)}`, { id: "save-error" });
      }
      return;
    }
    // Only mark clean if nothing changed while the request was in flight.
    if (useEditor.getState().strat === strat) useEditor.getState().markSaved();
    if (useEditor.getState().saveError) useEditor.setState({ saveError: null });
    toast.dismiss("save-error");

    const handle = getCanvasHandle();
    if (handle && useEditor.getState().phaseIndex === 0 && Date.now() - lastThumbAt > THUMB_EVERY_MS) {
      lastThumbAt = Date.now();
      try {
        await repo.putThumbnail(strat.id, handle.exportPng(320, "image/webp"));
      } catch {
        // A thumbnail is best-effort.
      }
    }
  })();
  try {
    await saving;
  } finally {
    saving = null;
  }
}

/**
 * Debounced autosave of the open strat: 3 s after the last edit while live (never holding changes
 * longer than 15 s during continuous editing), 0.8 s otherwise. Saves straight away when leaving
 * the editor or switching away from the tab.
 */
export function useAutosave(enabled: boolean) {
  const strat = useEditor((s) => s.strat);
  const dirty = useEditor((s) => s.dirty);
  const firstDirtyAt = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !dirty || !strat || isSaveBlocked()) {
      if (!dirty) firstDirtyAt.current = null;
      return;
    }
    firstDirtyAt.current ??= Date.now();
    const delay = useEditor.getState().live
      ? Math.max(0, Math.min(LIVE_SAVE_DELAY_MS, firstDirtyAt.current + LIVE_SAVE_MAX_WAIT_MS - Date.now()))
      : SOLO_SAVE_DELAY_MS;
    const timer = setTimeout(() => void saveCurrent(), delay);
    return () => clearTimeout(timer);
  }, [strat, dirty, enabled]);

  // Save immediately when leaving the editor or hiding the tab.
  useEffect(() => {
    if (!enabled) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") void saveCurrent();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void saveCurrent();
    };
  }, [enabled]);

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
  comment: "C",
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
        // Hidden comments are left out, so Select all + Delete can't remove what isn't shown.
        const all = s.strat?.phases[s.phaseIndex].objects ?? [];
        return s.select(all.filter((o) => s.showComments || o.type !== "comment").map((o) => o.id));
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
