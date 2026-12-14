import type { SupabaseClient } from "@supabase/supabase-js";
import { stratSchema, type Strat } from "@/lib/strat/schema";
import type { StratRepository } from "./repository";

export const TEAM_BUCKET = "team-files";

/** Thrown when someone else saved the strat since we loaded it. */
export class ConflictError extends Error {
  constructor() {
    super("Someone else saved this strat first.");
    this.name = "ConflictError";
  }
}

export interface StratMeta {
  createdBy: string;
  updatedBy: string;
  revision: number;
}

interface StratRow {
  id: string;
  data: unknown;
  revision: number;
  created_by_name: string;
  updated_by_name: string;
}

/** A team's strats in Supabase. Every call is checked by RLS on the server. */
export class SupabaseRepository implements StratRepository {
  private meta = new Map<string, StratMeta>();
  /** Saves of one strat run one after another so revisions never race each other. */
  private queues = new Map<string, Promise<unknown>>();

  constructor(
    private sb: SupabaseClient,
    readonly teamId: string,
  ) {}

  getMeta(id: string): StratMeta | undefined {
    return this.meta.get(id);
  }

  private remember(row: StratRow): Strat | undefined {
    const parsed = stratSchema.safeParse(row.data);
    if (!parsed.success) return undefined;
    this.meta.set(row.id, { createdBy: row.created_by_name, updatedBy: row.updated_by_name, revision: row.revision });
    return parsed.data;
  }

  async list(): Promise<Strat[]> {
    const { data, error } = await this.sb
      .from("strats")
      .select("id, data, revision, created_by_name, updated_by_name")
      .eq("team_id", this.teamId)
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data as StratRow[]).map((r) => this.remember(r)).filter((s): s is Strat => !!s);
  }

  async get(id: string): Promise<Strat | undefined> {
    const { data, error } = await this.sb
      .from("strats")
      .select("id, data, revision, created_by_name, updated_by_name")
      .eq("team_id", this.teamId)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? this.remember(data as StratRow) : undefined;
  }

  put(strat: Strat): Promise<void> {
    const prev = this.queues.get(strat.id) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(() => this.save(strat));
    this.queues.set(strat.id, next);
    return next;
  }

  private async save(strat: Strat): Promise<void> {
    const known = this.meta.get(strat.id);
    const { data, error } = await this.sb.rpc("save_strat", {
      p_id: strat.id,
      p_team: this.teamId,
      p_data: strat,
      p_expected_revision: known?.revision ?? null,
    });
    if (error) {
      if (error.message.includes("strat_conflict")) throw new ConflictError();
      throw error;
    }
    this.meta.set(strat.id, { createdBy: known?.createdBy ?? "", updatedBy: known?.updatedBy ?? "", revision: data as number });
  }

  async remove(id: string): Promise<void> {
    const { error } = await this.sb.from("strats").delete().eq("team_id", this.teamId).eq("id", id);
    if (error) throw error;
    this.meta.delete(id);
    await this.sb.storage.from(TEAM_BUCKET).remove([this.thumbPath(id)]);
  }

  private thumbPath(id: string) {
    return `${this.teamId}/thumbs/${id}.webp`;
  }

  private imagePath(id: string) {
    return `${this.teamId}/images/${id}`;
  }

  /** Short-lived signed URL (the bucket is private). */
  async getThumbnail(id: string): Promise<string | undefined> {
    const { data } = await this.sb.storage.from(TEAM_BUCKET).createSignedUrl(this.thumbPath(id), 60 * 30);
    return data?.signedUrl;
  }

  async putThumbnail(id: string, dataUrl: string): Promise<void> {
    const blob = await (await fetch(dataUrl)).blob();
    const { error } = await this.sb.storage
      .from(TEAM_BUCKET)
      .upload(this.thumbPath(id), blob, { upsert: true, contentType: blob.type || "image/webp", cacheControl: "60" });
    if (error) throw error;
  }

  async getImage(id: string): Promise<Blob | undefined> {
    const { data } = await this.sb.storage.from(TEAM_BUCKET).download(this.imagePath(id));
    return data ?? undefined;
  }

  async putImage(id: string, blob: Blob): Promise<void> {
    const { error } = await this.sb.storage
      .from(TEAM_BUCKET)
      .upload(this.imagePath(id), blob, { upsert: true, contentType: blob.type || "image/jpeg" });
    if (error) throw error;
  }
}
