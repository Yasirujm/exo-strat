"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";

/**
 * Realtime channels, designed to send as few messages as possible (Supabase counts every message
 * sent and every copy delivered):
 *
 *   team:<id>   presence only (who's online / which strat they have open) + rare member_removed.
 *               Presence only sends on join, leave or when someone opens another strat.
 *   lib:<id>    strat_saved / strat_deleted / strat_filed / folders_changed, joined ONLY by library pages (see useLibraryEvents).
 *               Editors never receive save notices.
 *
 * All channels are private: the database only lets team members (or the admin) join.
 */

export interface TeamPresence {
  key: string;
  userId: string;
  name: string;
  /** Strat this tab has open in the editor, if any. */
  stratId: string | null;
}

/** Identifies this browser tab in presence, so the editor can leave itself out of "who's here". */
export const TAB_ID = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());

async function sessionUserId(): Promise<string | undefined> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id;
}

/** Presence on the team channel; `onRemoved` fires if this device is removed from the team. */
export function useTeamLive(teamId: string | null, me: { name: string; stratId?: string | null } | null, opts: { onRemoved?: () => void } = {}) {
  const [online, setOnline] = useState<TeamPresence[]>([]);
  const onRemovedRef = useRef(opts.onRemoved);
  onRemovedRef.current = opts.onRemoved;
  const channelRef = useRef<RealtimeChannel | null>(null);
  const meRef = useRef(me);
  meRef.current = me;

  useEffect(() => {
    if (!teamId || !me) return;
    const sb = getSupabase();
    let channel: RealtimeChannel | null = null;
    let cancelled = false;

    (async () => {
      const userId = await sessionUserId();
      if (!userId || cancelled) return;
      await sb.realtime.setAuth();
      if (cancelled) return;
      channel = sb.channel(`team:${teamId}`, { config: { private: true, presence: { key: `${userId}:${TAB_ID}` } } });
      channelRef.current = channel;
      channel
        .on("broadcast", { event: "member_removed" }, ({ payload }) => {
          if (payload?.user_id === userId) onRemovedRef.current?.();
        })
        .on("presence", { event: "sync" }, () => {
          const state = channel!.presenceState<{ userId: string; name: string; stratId: string | null }>();
          setOnline(
            Object.entries(state).flatMap(([key, metas]) =>
              metas[0] ? [{ key, userId: metas[0].userId, name: metas[0].name, stratId: metas[0].stratId ?? null }] : [],
            ),
          );
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && meRef.current) {
            void channel!.track({ userId, name: meRef.current.name, stratId: meRef.current.stratId ?? null });
          }
        });
    })();

    return () => {
      cancelled = true;
      channelRef.current = null;
      if (channel) void sb.removeChannel(channel);
      setOnline([]);
    };
    // Re-join only when the team or name changes; a different open strat is re-tracked below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, me?.name]);

  // Opening another strat updates presence in place (one message) instead of re-joining.
  const stratId = me?.stratId ?? null;
  useEffect(() => {
    const ch = channelRef.current;
    const current = meRef.current;
    if (!ch || !current) return;
    void sessionUserId().then((userId) => {
      if (userId) void ch.track({ userId, name: current.name, stratId });
    });
  }, [stratId]);

  return { online };
}

export interface LibraryEvents {
  onStratSaved?: (e: { id: string; revision: number; by: string }) => void;
  onStratDeleted?: (e: { id: string }) => void;
  /** Moved to another folder, archived or restored. Carries the new values. */
  onStratFiled?: (e: { id: string; folder_id: string | null; archived: boolean }) => void;
  /** A folder was created, renamed or deleted. */
  onFoldersChanged?: () => void;
}

/** Save/delete/filing notices for library pages (lib:<team>). Carries ids only, never strat content. */
export function useLibraryEvents(teamId: string | null, handlers: LibraryEvents) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!teamId) return;
    const sb = getSupabase();
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    (async () => {
      await sb.realtime.setAuth();
      if (cancelled) return;
      channel = sb
        .channel(`lib:${teamId}`, { config: { private: true } })
        .on("broadcast", { event: "strat_saved" }, ({ payload }) => ref.current.onStratSaved?.(payload))
        .on("broadcast", { event: "strat_deleted" }, ({ payload }) => ref.current.onStratDeleted?.(payload))
        .on("broadcast", { event: "strat_filed" }, ({ payload }) => ref.current.onStratFiled?.(payload))
        .on("broadcast", { event: "folders_changed" }, () => ref.current.onFoldersChanged?.())
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void sb.removeChannel(channel);
    };
  }, [teamId]);
}
