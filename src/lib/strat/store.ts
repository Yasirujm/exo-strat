"use client";

import { create } from "zustand";
import { temporal } from "zundo";
import type { MapStyle } from "@/lib/game/mapStyles";
import { applyPatch, type StratPatch } from "@/lib/realtime/patch";
import { createPhase, newId } from "./factory";
import type { CanvasObject, IconKind, Phase, Strat, Team } from "./schema";

export type Tool =
  | "select"
  | "pan"
  | "pen"
  | "line"
  | "arrow"
  | "rect"
  | "circle"
  | "text"
  | "icon"
  | "lineup"
  | "comment"
  | "eraser";

export const PALETTE = ["#f8fafc", "#facc15", "#f97316", "#ef4444", "#ec4899", "#a855f7", "#3b82f6", "#22d3ee", "#22c55e"];

/** Any subset of fields of any object kind. */
export type ObjectPatch = Partial<Record<string, unknown>>;

interface EditorState {
  strat: Strat | null;
  readOnly: boolean;

  // View/UI state, not part of undo history.
  phaseIndex: number;
  selectedIds: string[];
  tool: Tool;
  iconKind: IconKind;
  color: string;
  strokeWidth: number;
  dashed: boolean;
  team: Team;
  showCallouts: boolean;
  /** Show floating comments on the map (a per-browser view preference). */
  showComments: boolean;
  /** Display name written on new comments. */
  authorName: string;
  flipView: boolean;
  /** How the minimap is drawn (a per-browser view preference, not saved in strats). */
  mapStyle: MapStyle;
  /** Bumped when phase changes should animate (playback / stepping). */
  animateToken: number;
  /** Phase playback running (see usePlayback). */
  playing: boolean;
  dirty: boolean;
  /** Last autosave failure (e.g. someone else saved first); null when saving works. */
  saveError: string | null;
  /** Connected to the strat's live co-editing channel (see useLiveStrat). */
  live: boolean;

  load(strat: Strat, opts?: { readOnly?: boolean }): void;
  updateStrat(patch: Partial<Pick<Strat, "name" | "side" | "tags" | "notes">>): void;

  addObject(obj: CanvasObject, opts?: { select?: boolean }): void;
  updateObject(id: string, patch: ObjectPatch): void;
  updateObjects(patches: { id: string; patch: ObjectPatch }[]): void;
  removeObjects(ids: string[]): void;
  duplicateObjects(ids: string[]): void;
  reorderObjects(ids: string[], dir: "forward" | "backward" | "front" | "back"): void;
  toggleLock(ids: string[]): void;

  setPhaseIndex(i: number, opts?: { animate?: boolean }): void;
  addPhase(): void;
  duplicatePhase(i: number): void;
  removePhase(i: number): void;
  renamePhase(i: number, name: string): void;
  movePhase(from: number, to: number): void;
  setPhaseNotes(i: number, notes: string): void;

  select(ids: string[]): void;
  setTool(tool: Tool): void;
  set<K extends keyof EditorUi>(key: K, value: EditorUi[K]): void;
  markSaved(): void;

  /** Apply a teammate's live change: not undoable, not "dirty", and merged into undo history. */
  applyRemote(patch: StratPatch): void;
}

type EditorUi = Pick<
  EditorState,
  "iconKind" | "color" | "strokeWidth" | "dashed" | "team" | "showCallouts" | "showComments" | "authorName" | "flipView" | "mapStyle"
>;

const NUDGE = 0.015;

function offsetObject(o: CanvasObject, d: number): CanvasObject {
  switch (o.type) {
    case "stroke":
      return { ...o, points: o.points.map((v) => v + d) };
    case "line":
    case "arrow":
      return { ...o, from: { x: o.from.x + d, y: o.from.y + d }, to: { x: o.to.x + d, y: o.to.y + d } };
    case "lineup":
      return { ...o, stand: { x: o.stand.x + d, y: o.stand.y + d }, aim: { x: o.aim.x + d, y: o.aim.y + d } };
    default:
      return { ...o, x: o.x + d, y: o.y + d };
  }
}

export const useEditor = create<EditorState>()(
  temporal(
    (set, get) => {
      /** Apply a change to the active phase's object list. */
      const editObjects = (fn: (objects: CanvasObject[]) => CanvasObject[]) => {
        const { strat, phaseIndex, readOnly } = get();
        if (!strat || readOnly) return;
        const phases = strat.phases.map((p, i) => (i === phaseIndex ? { ...p, objects: fn(p.objects) } : p));
        set({ strat: { ...strat, phases, updatedAt: Date.now() }, dirty: true });
      };

      const editPhases = (fn: (phases: Phase[]) => Phase[], phaseIndex?: number) => {
        const { strat, readOnly } = get();
        if (!strat || readOnly) return;
        const phases = fn(strat.phases);
        set({
          strat: { ...strat, phases, updatedAt: Date.now() },
          dirty: true,
          selectedIds: [],
          phaseIndex: Math.min(phaseIndex ?? get().phaseIndex, phases.length - 1),
        });
      };

      return {
        strat: null,
        readOnly: false,
        phaseIndex: 0,
        selectedIds: [],
        tool: "select",
        iconKind: "spike",
        color: PALETTE[1],
        strokeWidth: 4,
        dashed: false,
        team: "ally",
        showCallouts: true,
        showComments: true,
        authorName: "",
        flipView: false,
        mapStyle: "classic",
        animateToken: 0,
        playing: false,
        dirty: false,
        saveError: null,
        live: false,

        load(strat, opts) {
          set({
            strat,
            readOnly: !!opts?.readOnly,
            phaseIndex: 0,
            selectedIds: [],
            tool: "select",
            flipView: strat.side === "defense",
            playing: false,
            dirty: false,
            saveError: null,
          });
          useEditor.temporal.getState().clear();
        },

        updateStrat(patch) {
          const { strat, readOnly } = get();
          if (!strat || readOnly) return;
          set({ strat: { ...strat, ...patch, updatedAt: Date.now() }, dirty: true });
        },

        addObject(obj, opts) {
          editObjects((objs) => [...objs, obj]);
          if (opts?.select !== false) set({ selectedIds: [obj.id] });
        },

        updateObject(id, patch) {
          editObjects((objs) => objs.map((o) => (o.id === id ? ({ ...o, ...patch } as CanvasObject) : o)));
        },

        updateObjects(patches) {
          const byId = new Map(patches.map((p) => [p.id, p.patch]));
          editObjects((objs) => objs.map((o) => (byId.has(o.id) ? ({ ...o, ...byId.get(o.id) } as CanvasObject) : o)));
        },

        removeObjects(ids) {
          const gone = new Set(ids);
          editObjects((objs) => objs.filter((o) => !gone.has(o.id)));
          set({ selectedIds: get().selectedIds.filter((id) => !gone.has(id)) });
        },

        duplicateObjects(ids) {
          const wanted = new Set(ids);
          const copies: CanvasObject[] = [];
          editObjects((objs) => {
            for (const o of objs) if (wanted.has(o.id)) copies.push({ ...offsetObject(o, NUDGE), id: newId(), locked: false });
            return [...objs, ...copies];
          });
          set({ selectedIds: copies.map((c) => c.id) });
        },

        reorderObjects(ids, dir) {
          const moving = new Set(ids);
          editObjects((objs) => {
            const sel = objs.filter((o) => moving.has(o.id));
            const rest = objs.filter((o) => !moving.has(o.id));
            if (dir === "front") return [...rest, ...sel];
            if (dir === "back") return [...sel, ...rest];
            const out = [...objs];
            const order = dir === "forward" ? [...out.keys()].reverse() : [...out.keys()];
            for (const i of order) {
              const j = dir === "forward" ? i + 1 : i - 1;
              if (!moving.has(out[i].id) || j < 0 || j >= out.length || moving.has(out[j].id)) continue;
              [out[i], out[j]] = [out[j], out[i]];
            }
            return out;
          });
        },

        toggleLock(ids) {
          const wanted = new Set(ids);
          editObjects((objs) => {
            const lock = objs.some((o) => wanted.has(o.id) && !o.locked);
            return objs.map((o) => (wanted.has(o.id) ? { ...o, locked: lock } : o));
          });
        },

        setPhaseIndex(i, opts) {
          const { strat, phaseIndex, animateToken } = get();
          if (!strat) return;
          const next = Math.max(0, Math.min(strat.phases.length - 1, i));
          if (next === phaseIndex) return;
          set({
            phaseIndex: next,
            selectedIds: [],
            animateToken: opts?.animate ? animateToken + 1 : animateToken,
          });
        },

        addPhase() {
          const { strat, phaseIndex } = get();
          if (!strat) return;
          const current = strat.phases[phaseIndex];
          const phase = createPhase(`Phase ${strat.phases.length + 1}`, structuredClone(current.objects));
          editPhases((ps) => [...ps.slice(0, phaseIndex + 1), phase, ...ps.slice(phaseIndex + 1)], phaseIndex + 1);
        },

        duplicatePhase(i) {
          const { strat } = get();
          if (!strat) return;
          const src = strat.phases[i];
          const copy = { ...structuredClone(src), id: newId(), name: `${src.name} (copy)` };
          editPhases((ps) => [...ps.slice(0, i + 1), copy, ...ps.slice(i + 1)], i + 1);
        },

        removePhase(i) {
          const { strat, phaseIndex } = get();
          if (!strat || strat.phases.length <= 1) return;
          editPhases((ps) => ps.filter((_, j) => j !== i), i <= phaseIndex ? Math.max(0, phaseIndex - 1) : phaseIndex);
        },

        renamePhase(i, name) {
          const { strat, readOnly } = get();
          if (!strat || readOnly) return;
          const phases = strat.phases.map((p, j) => (j === i ? { ...p, name } : p));
          set({ strat: { ...strat, phases, updatedAt: Date.now() }, dirty: true });
        },

        movePhase(from, to) {
          const { strat } = get();
          if (!strat || to < 0 || to >= strat.phases.length || from === to) return;
          editPhases((ps) => {
            const out = [...ps];
            const [p] = out.splice(from, 1);
            out.splice(to, 0, p);
            return out;
          }, to);
        },

        setPhaseNotes(i, notes) {
          const { strat, readOnly } = get();
          if (!strat || readOnly) return;
          const phases = strat.phases.map((p, j) => (j === i ? { ...p, notes } : p));
          set({ strat: { ...strat, phases, updatedAt: Date.now() }, dirty: true });
        },

        select(ids) {
          set({ selectedIds: ids });
        },

        setTool(tool) {
          // Placing a comment while comments are hidden shows them again.
          set({ tool, selectedIds: tool === "select" ? get().selectedIds : [], ...(tool === "comment" ? { showComments: true } : {}) });
        },


        set(key, value) {
          set({ [key]: value } as Partial<EditorState>);
        },

        markSaved() {
          set({ dirty: false });
        },

        applyRemote(patch) {
          const { strat, phaseIndex, selectedIds } = get();
          if (!strat) return;
          const next = applyPatch(strat, patch);
          if (next === strat) return;
          const t = useEditor.temporal;
          const currentPhaseId = strat.phases[phaseIndex]?.id;
          t.getState().pause();
          set({ strat: next });
          t.getState().resume();
          // Rewrite undo/redo snapshots too, so undoing your own work never reverts theirs.
          const rewrite = <T extends { strat?: Strat | null }>(states: T[]): T[] =>
            states.map((st) => (st.strat ? { ...st, strat: applyPatch(st.strat, patch) } : st));
          t.setState({ pastStates: rewrite(t.getState().pastStates), futureStates: rewrite(t.getState().futureStates) });
          // Stay on the same phase even if phases were added/removed/reordered before it.
          const idx = next.phases.findIndex((p) => p.id === currentPhaseId);
          const newIndex = idx >= 0 ? idx : Math.min(phaseIndex, next.phases.length - 1);
          const live = new Set(next.phases[newIndex].objects.map((o) => o.id));
          set({ phaseIndex: newIndex, selectedIds: selectedIds.filter((id) => live.has(id)) });
        },

      };
    },
    {
      // Only the strat document is undoable; tool/selection/view changes are not.
      partialize: (s) => ({ strat: s.strat }),
      equality: (a, b) => a.strat === b.strat,
      limit: 150,
    },
  ),
);

/** Objects of the active phase (stable reference while unchanged). */
export function useActiveObjects(): CanvasObject[] {
  return useEditor((s) => s.strat?.phases[s.phaseIndex]?.objects ?? EMPTY);
}
const EMPTY: CanvasObject[] = [];

export function undo() {
  useEditor.temporal.getState().undo();
  clampAfterHistory();
}
export function redo() {
  useEditor.temporal.getState().redo();
  clampAfterHistory();
}

/** Undo can remove phases or objects: keep the phase index and selection valid. */
function clampAfterHistory() {
  const s = useEditor.getState();
  if (!s.strat) return;
  const phaseIndex = Math.min(s.phaseIndex, s.strat.phases.length - 1);
  const ids = new Set(s.strat.phases[phaseIndex].objects.map((o) => o.id));
  useEditor.setState({ phaseIndex, selectedIds: s.selectedIds.filter((id) => ids.has(id)), dirty: true });
}
