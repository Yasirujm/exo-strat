import { nanoid } from "nanoid";
import { STRAT_VERSION, type CanvasObject, type Phase, type Side, type Strat } from "./schema";

export const newId = () => nanoid(10);

export function createPhase(name: string, objects: CanvasObject[] = []): Phase {
  return { id: newId(), name, notes: "", objects };
}

export function createStrat(input: { name: string; mapUuid: string; side: Side; tags?: string[] }): Strat {
  const now = Date.now();
  return {
    id: newId(),
    version: STRAT_VERSION,
    name: input.name.trim() || "Untitled strat",
    mapUuid: input.mapUuid,
    side: input.side,
    tags: input.tags ?? [],
    notes: "",
    phases: [createPhase("Setup")],
    createdAt: now,
    updatedAt: now,
  };
}

/** Deep copy with fresh strat id (object ids are kept so phase animation still pairs them). */
export function cloneStrat(strat: Strat, overrides: Partial<Strat> = {}): Strat {
  const now = Date.now();
  return {
    ...structuredClone(strat),
    id: newId(),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}
