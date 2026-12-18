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

/** The strat no longer exists (someone deleted it). */
export class DeletedError extends Error {
  constructor() {
    super("This strat was deleted.");
    this.name = "DeletedError";
  }
}

export interface StratMeta {
  createdBy: string;
  updatedBy: string;
  revision: number;
}

/** What a library card needs. Fetched without the strat JSON, so listing a library is a few KB. */
export interface StratSummary {
  id: string;
  name: string;
  mapUuid: string;
  side: "attack" | "defense";
  tags: string[];
  phaseCount: number;
  objectCount: number;
  updatedAt: number;
  updatedBy: string;
  revision: number;
  /** Library folder; null = Unfiled. Not part of the strat JSON. */
  folderId: string | null;
  archived: boolean;
}

/** A named library folder, shared by the whole team. */
export interface StratFolder {
  id: string;
  name: string;
}

interface SummaryRow {
  id: string;
  name: string;
  map_uuid: string;
  side: string;
  tags: string[];
  phase_count: number;
  object_count: number;
  updated_at: string;
  updated_by_name: string;
  revision: number;
  folder_id: string | null;
  archived: boolean;
}

const SUMMARY_COLUMNS = "id, name, map_uuid, side, tags, phase_count, object_count, updated_at, updated_by_name, revision, folder_id, archived";

function toSummary(r: SummaryRow): StratSummary {
  return {
    id: r.id,
    name: r.name,
    mapUuid: r.map_uuid,
    side: r.side === "defense" ? "defense" : "attack",
    tags: r.tags ?? [],
    phaseCount: r.phase_count,
    objectCount: r.object_count,
    updatedAt: Date.parse(r.updated_at),
    updatedBy: r.updated_by_name,
    revision: r.revision,
    folderId: r.folder_id ?? null,
    archived: !!r.archived,
  };
}

/** Signed thumbnail URLs are reused for this long so cards don't re-download images. */
const THUMB_URL_TTL_S = 60 * 60;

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
  private thumbUrls = new Map<string, { url: string; expires: number }>();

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

  /** Library listing: card fields only, newest first. */
  async listSummaries(): Promise<StratSummary[]> {
    const { data, error } = await this.sb
      .from("strats")
      .select(SUMMARY_COLUMNS)
      .eq("team_id", this.teamId)
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data as SummaryRow[]).map(toSummary);
  }

  async getSummary(id: string): Promise<StratSummary | undefined> {
    const { data, error } = await this.sb.from("strats").select(SUMMARY_COLUMNS).eq("team_id", this.teamId).eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? toSummary(data as SummaryRow) : undefined;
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

  /**
   * Save over whatever is stored now. Only for live co-editing, where every editor already has the
   * others' changes merged in, so a revision conflict just means someone else saved first.
   * Never re-creates a strat that was deleted.
   */
  async forceSave(strat: Strat): Promise<void> {
    const { data, error } = await this.sb.rpc("strat_revision", { p_team: this.teamId, p_id: strat.id });
    if (error) throw error;
    if (data === null || data === undefined) throw new DeletedError();
    const known = this.meta.get(strat.id);
    this.meta.set(strat.id, { createdBy: known?.createdBy ?? "", updatedBy: known?.updatedBy ?? "", revision: data as number });
    await this.put(strat);
  }

  async remove(id: string): Promise<void> {
    const { error } = await this.sb.from("strats").delete().eq("team_id", this.teamId).eq("id", id);
    if (error) throw error;
    this.meta.delete(id);
    this.thumbUrls.delete(id);
    await this.sb.storage.from(TEAM_BUCKET).remove([this.thumbPath(id)]);
  }

  // ---- Library folders and archive. Filing never touches the strat JSON or its revision. ----

  async listFolders(): Promise<StratFolder[]> {
    const { data, error } = await this.sb.from("strat_folders").select("id, name").eq("team_id", this.teamId).order("name");
    if (error) throw error;
    return (data as StratFolder[]).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
  }

  async createFolder(name: string): Promise<string> {
    const { data, error } = await this.sb.rpc("create_folder", { p_team: this.teamId, p_name: name });
    if (error) throw error;
    return data as string;
  }

  async renameFolder(id: string, name: string): Promise<void> {
    const { error } = await this.sb.rpc("rename_folder", { p_team: this.teamId, p_folder: id, p_name: name });
    if (error) throw error;
  }

  /** Its strats go back to Unfiled. */
  async deleteFolder(id: string): Promise<void> {
    const { error } = await this.sb.rpc("delete_folder", { p_team: this.teamId, p_folder: id });
    if (error) throw error;
  }

  /** null = Unfiled. */
  async setStratFolder(stratId: string, folderId: string | null): Promise<void> {
    const { error } = await this.sb.rpc("set_strat_folder", { p_team: this.teamId, p_id: stratId, p_folder: folderId });
    if (error) throw error;
  }

  async setStratArchived(stratId: string, archived: boolean): Promise<void> {
    const { error } = await this.sb.rpc("set_strat_archived", { p_team: this.teamId, p_id: stratId, p_archived: archived });
    if (error) throw error;
  }

  private thumbPath(id: string) {
    return `${this.teamId}/thumbs/${id}.webp`;
  }

  private imagePath(id: string) {
    return `${this.teamId}/images/${id}`;
  }

  /** Signed URL (the bucket is private), cached so re-renders don't create new URLs/downloads. */
  async getThumbnail(id: string): Promise<string | undefined> {
    const cached = this.thumbUrls.get(id);
    if (cached && cached.expires > Date.now()) return cached.url;
    const { data } = await this.sb.storage.from(TEAM_BUCKET).createSignedUrl(this.thumbPath(id), THUMB_URL_TTL_S);
    if (!data?.signedUrl) return undefined;
    this.thumbUrls.set(id, { url: data.signedUrl, expires: Date.now() + (THUMB_URL_TTL_S - 60) * 1000 });
    return data.signedUrl;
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
