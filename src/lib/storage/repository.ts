import type { Strat } from "@/lib/strat/schema";

/**
 * Storage boundary. The app only talks to this interface, so a cloud backend (e.g. Supabase with
 * accounts and live editing) can be added later as another implementation without touching the UI.
 */
export interface StratRepository {
  list(): Promise<Strat[]>;
  get(id: string): Promise<Strat | undefined>;
  put(strat: Strat): Promise<void>;
  remove(id: string): Promise<void>;

  /** Small PNG data URL used for library cards. */
  getThumbnail(id: string): Promise<string | undefined>;
  putThumbnail(id: string, dataUrl: string): Promise<void>;

  /** Uploaded lineup screenshots. */
  getImage(id: string): Promise<Blob | undefined>;
  putImage(id: string, blob: Blob): Promise<void>;
}
