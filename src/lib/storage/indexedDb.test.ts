import { describe, expect, it } from "vitest";
import { sampleStrat } from "@/test/fixtures";
import { IndexedDbRepository } from "./indexedDb";

describe("IndexedDbRepository", () => {
  it("saves, lists newest first, and deletes strats with their thumbnails", async () => {
    const repo = new IndexedDbRepository(`test-${Math.random()}`);
    const older = { ...sampleStrat(), updatedAt: 1 };
    const newer = { ...sampleStrat(), name: "Newer", updatedAt: 2 };
    await repo.put(older);
    await repo.put(newer);
    await repo.putThumbnail(older.id, "data:image/png;base64,AAA");

    expect((await repo.list()).map((s) => s.name)).toEqual(["Newer", "A split"]);
    expect(await repo.get(older.id)).toEqual(older);

    await repo.remove(older.id);
    expect(await repo.get(older.id)).toBeUndefined();
    expect(await repo.getThumbnail(older.id)).toBeUndefined();
    expect(await repo.list()).toHaveLength(1);
  });

  it("ignores corrupt records instead of failing the whole library", async () => {
    const repo = new IndexedDbRepository(`test-${Math.random()}`);
    await repo.put(sampleStrat());
    await repo.put({ id: "broken" } as never);
    expect(await repo.list()).toHaveLength(1);
  });
});
