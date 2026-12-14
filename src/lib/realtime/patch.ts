import type { CanvasObject, Phase, Strat } from "@/lib/strat/schema";

/**
 * Object-level change set exchanged between people editing the same strat live.
 *
 * - meta: strat-level fields that changed.
 * - phases: when the phase list changed: every phase header (id, name, notes) in order, plus the
 *   ids deleted. Phases the sender didn't know about (added concurrently) are kept, at the end.
 *   New ids are created empty; their objects arrive in `objects`.
 * - objects: per phase id, objects added/changed (`upsert`), removed ids, and the full order only
 *   when existing objects were reordered (plain additions just append, so concurrent additions by
 *   two people both survive).
 */
export interface StratPatch {
  meta?: Partial<Pick<Strat, "name" | "side" | "tags" | "notes">>;
  phases?: { headers: { id: string; name: string; notes: string }[]; removed?: string[] };
  objects?: Record<string, { upsert?: CanvasObject[]; remove?: string[]; order?: string[] }>;
}

const META_KEYS = ["name", "side", "tags", "notes"] as const;

const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function diffObjects(prev: CanvasObject[], next: CanvasObject[]) {
  const before = new Map(prev.map((o) => [o.id, o]));
  const after = new Set(next.map((o) => o.id));
  const upsert = next.filter((o) => {
    const old = before.get(o.id);
    return !old || (old !== o && !sameJson(old, o));
  });
  const remove = prev.filter((o) => !after.has(o.id)).map((o) => o.id);
  // Reorder of surviving objects? (Pure appends/removals don't need an explicit order.)
  const survivingBefore = prev.filter((o) => after.has(o.id)).map((o) => o.id);
  const survivingAfter = next.filter((o) => before.has(o.id)).map((o) => o.id);
  const reordered = survivingBefore.some((id, i) => survivingAfter[i] !== id);
  const out: { upsert?: CanvasObject[]; remove?: string[]; order?: string[] } = {};
  if (upsert.length) out.upsert = upsert;
  if (remove.length) out.remove = remove;
  if (reordered) out.order = next.map((o) => o.id);
  return Object.keys(out).length ? out : null;
}

/** What changed from `prev` to `next`, or null if nothing did. */
export function diffStrat(prev: Strat, next: Strat): StratPatch | null {
  if (prev === next) return null;
  const patch: StratPatch = {};

  const meta: StratPatch["meta"] = {};
  for (const k of META_KEYS) if (!sameJson(prev[k], next[k])) (meta as Record<string, unknown>)[k] = next[k];
  if (Object.keys(meta).length) patch.meta = meta;

  const phaseHeader = (p: Phase) => ({ id: p.id, name: p.name, notes: p.notes });
  if (!sameJson(prev.phases.map(phaseHeader), next.phases.map(phaseHeader))) {
    const nextIds = new Set(next.phases.map((p) => p.id));
    const removed = prev.phases.filter((p) => !nextIds.has(p.id)).map((p) => p.id);
    patch.phases = { headers: next.phases.map(phaseHeader), ...(removed.length ? { removed } : {}) };
  }

  const prevById = new Map(prev.phases.map((p) => [p.id, p]));
  const objects: NonNullable<StratPatch["objects"]> = {};
  for (const p of next.phases) {
    const old = prevById.get(p.id);
    if (old?.objects === p.objects) continue;
    const d = diffObjects(old?.objects ?? [], p.objects);
    if (d) objects[p.id] = d;
  }
  if (Object.keys(objects).length) patch.objects = objects;

  return Object.keys(patch).length ? patch : null;
}

function applyObjects(list: CanvasObject[], change: NonNullable<StratPatch["objects"]>[string]): CanvasObject[] {
  let out = list;
  if (change.remove?.length) {
    const gone = new Set(change.remove);
    out = out.filter((o) => !gone.has(o.id));
  }
  if (change.upsert?.length) {
    const incoming = new Map(change.upsert.map((o) => [o.id, o]));
    out = out.map((o) => incoming.get(o.id) ?? o);
    const present = new Set(out.map((o) => o.id));
    for (const o of change.upsert) if (!present.has(o.id)) out = [...out, o];
  }
  if (change.order) {
    const rank = new Map(change.order.map((id, i) => [id, i]));
    // Objects the sender didn't know about (concurrent additions) keep their place at the end.
    out = [...out].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
  }
  return out;
}

/** Applies a patch. Unchanged phases and objects keep their identity (cheap re-renders). */
export function applyPatch(strat: Strat, patch: StratPatch): Strat {
  let phases = strat.phases;

  if (patch.phases) {
    const existing = new Map(phases.map((p) => [p.id, p]));
    const removed = new Set(patch.phases.removed ?? []);
    const listed = new Set(patch.phases.headers.map((h) => h.id));
    const ordered = patch.phases.headers
      .filter((h) => !removed.has(h.id))
      .map((h) => {
        const p = existing.get(h.id);
        if (!p) return { id: h.id, name: h.name, notes: h.notes, objects: [] };
        return p.name === h.name && p.notes === h.notes ? p : { ...p, name: h.name, notes: h.notes };
      });
    // Phases the sender didn't know about (added here concurrently) survive, at the end.
    const unknown = phases.filter((p) => !listed.has(p.id) && !removed.has(p.id));
    const merged = [...ordered, ...unknown];
    if (merged.length > 0) phases = merged; // never leave a strat without phases
  }

  if (patch.objects) {
    phases = phases.map((p) => {
      const change = patch.objects![p.id];
      return change ? { ...p, objects: applyObjects(p.objects, change) } : p;
    });
  }

  const meta = patch.meta ?? {};
  if (phases === strat.phases && Object.keys(meta).length === 0) return strat;
  return { ...strat, ...meta, phases, updatedAt: Date.now() };
}
