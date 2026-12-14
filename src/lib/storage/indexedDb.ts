import { createStore, del, get, set, values, type UseStore } from "idb-keyval";
import { stratSchema, type Strat } from "@/lib/strat/schema";
import type { StratRepository } from "./repository";

/** Browser-local storage. Each idb-keyval store is its own database (one object store each). */
export class IndexedDbRepository implements StratRepository {
  private strats: UseStore;
  private thumbs: UseStore;
  private images: UseStore;

  constructor(prefix = "exo-strat") {
    this.strats = createStore(`${prefix}-strats`, "strats");
    this.thumbs = createStore(`${prefix}-thumbs`, "thumbs");
    this.images = createStore(`${prefix}-images`, "images");
  }

  async list(): Promise<Strat[]> {
    const all = await values<unknown>(this.strats);
    const valid: Strat[] = [];
    for (const raw of all) {
      const parsed = stratSchema.safeParse(raw);
      if (parsed.success) valid.push(parsed.data);
    }
    return valid.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async get(id: string): Promise<Strat | undefined> {
    const raw = await get(id, this.strats);
    const parsed = stratSchema.safeParse(raw);
    return parsed.success ? parsed.data : undefined;
  }

  async put(strat: Strat): Promise<void> {
    await set(strat.id, strat, this.strats);
  }

  async remove(id: string): Promise<void> {
    await Promise.all([del(id, this.strats), del(id, this.thumbs)]);
  }

  getThumbnail(id: string) {
    return get<string>(id, this.thumbs);
  }

  putThumbnail(id: string, dataUrl: string) {
    return set(id, dataUrl, this.thumbs);
  }

  getImage(id: string) {
    return get<Blob>(id, this.images);
  }

  putImage(id: string, blob: Blob) {
    return set(id, blob, this.images);
  }
}

let instance: StratRepository | undefined;

/** The app-wide repository. Swap the implementation here to change backends. */
export function getRepository(): StratRepository {
  instance ??= new IndexedDbRepository();
  return instance;
}
