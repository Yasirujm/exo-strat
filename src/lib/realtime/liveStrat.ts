"use client";

import { useEffect, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getRepository } from "@/lib/storage";
import { compactObject } from "@/lib/strat/share";
import { stratSchema, type Strat } from "@/lib/strat/schema";
import { useEditor } from "@/lib/strat/store";
import { getSupabase } from "@/lib/supabase/client";
import { applyPatch, diffStrat, type StratPatch } from "./patch";

export type LiveStatus = "connecting" | "live" | "offline";

const PEER_COLORS = ["#f97316", "#22d3ee", "#a855f7", "#22c55e", "#f43f5e", "#eab308", "#3b82f6", "#ec4899"];
export function colorFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PEER_COLORS[h % PEER_COLORS.length];
}

/** Edits made within this window go out as one message (e.g. drop + rotate, or a burst of typing). */
const SEND_DELAY_MS = 150;
/** A tab hidden this long leaves the channel, so it stops receiving (and being billed for) patches. */
const HIDDEN_DISCONNECT_MS = 2 * 60 * 1000;
/** End-to-end tests shorten the delay via window.__EXO_HIDDEN_DISCONNECT_MS. */
const hiddenDisconnectMs = () =>
  (typeof window !== "undefined" && (window as unknown as { __EXO_HIDDEN_DISCONNECT_MS?: number }).__EXO_HIDDEN_DISCONNECT_MS) || HIDDEN_DISCONNECT_MS;

/** Round coordinates in patched objects (~0.1 px on the map): smaller messages, same result. */
export function compactPatch(patch: StratPatch): StratPatch {
  if (!patch.objects) return patch;
  const objects: NonNullable<StratPatch["objects"]> = {};
  for (const [phaseId, change] of Object.entries(patch.objects)) {
    objects[phaseId] = change.upsert ? { ...change, upsert: change.upsert.map((o) => compactObject(o, { keepImages: true })) } : change;
  }
  return { ...patch, objects };
}

/**
 * Live co-editing of one strat over the private channel `strat:<team>:<strat>`.
 *
 * Message budget: one small patch per batch of local edits (delivered to the other editors), and
 * one catch-up exchange when someone joins. No presence here (the team channel already has it), no
 * cursors, no save notices.
 *
 * - Local edits are diffed against the last state sent/received and broadcast as object-level
 *   patches; teammates apply them with `applyRemote` (merged, not undoable, merged into history).
 * - Joining or coming back: merge the saved copy, then ask a connected teammate for anything newer.
 * - The database only lets members of that team join the channel.
 */
export function useLiveStrat(opts: { teamId: string | undefined; stratId: string | undefined; enabled: boolean; onDeleted: () => void }) {
  const { teamId, stratId, enabled, onDeleted } = opts;
  const [status, setStatus] = useState<LiveStatus>("connecting");

  useEffect(() => {
    if (!enabled || !teamId || !stratId) {
      setStatus("offline");
      return;
    }
    const sb = getSupabase();
    const loaded = useEditor.getState().strat;
    if (!loaded) return;

    let channel: RealtimeChannel | null = null;
    let live = false;
    let disposed = false;
    /** The document as last sent to / received from the team. Local diffs are taken against it. */
    let base: Strat = loaded;
    /** What we had when we (re)joined: catch-up answers are merged relative to it. */
    let syncBase: Strat = loaded;
    let synced = false;
    /** Fresh id per (re)join, so teammates answer every catch-up request. */
    let requestId = "";
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
    const answered = new Set<string>();

    const setLive = (v: boolean) => {
      live = v;
      useEditor.setState({ live: v });
      setStatus(v ? "live" : "offline");
    };

    const flush = () => {
      timer = null;
      const current = useEditor.getState().strat;
      if (!current || !live || !channel) return;
      const patch = diffStrat(base, current);
      base = current;
      if (patch) void channel.send({ type: "broadcast", event: "patch", payload: { patch: compactPatch(patch) } });
    };

    const unsubscribeStore = useEditor.subscribe((s, prev) => {
      if (s.strat !== prev.strat && !timer) timer = setTimeout(flush, SEND_DELAY_MS);
    });

    const applyIncoming = (patch: StratPatch) => {
      // Same patch to the document and to our diff base: the next local diff then contains only
      // our own unsent edits, so their change is never echoed back.
      useEditor.getState().applyRemote(patch);
      base = applyPatch(base, patch);
    };

    /** Nobody answered the catch-up (everyone else left, having saved): merge the saved copy. */
    const catchUpFromSaved = async () => {
      if (synced || disposed) return;
      synced = true;
      try {
        const saved = await getRepository().get(stratId);
        if (!saved) return onDeleted();
        const patch = diffStrat(syncBase, saved);
        if (patch) applyIncoming(patch);
      } catch {
        // Offline: the next save or rejoin catches up.
      }
    };

    const connect = async (opts: { rejoin?: boolean } = {}) => {
      await sb.realtime.setAuth();
      if (disposed || channel) return;
      synced = false;
      requestId = crypto.randomUUID();
      syncBase = useEditor.getState().strat ?? base;
      const ch = sb.channel(`strat:${teamId}:${stratId}`, { config: { private: true, broadcast: { self: false } } });
      channel = ch;
      ch.on("broadcast", { event: "patch" }, ({ payload }) => {
        if (payload?.patch) applyIncoming(payload.patch as StratPatch);
      })
        .on("broadcast", { event: "strat_deleted" }, () => onDeleted())
        .on("broadcast", { event: "sync_request" }, ({ payload }) => {
          const requester = payload?.from as string | undefined;
          if (!requester || !useEditor.getState().strat) return;
          // Random delay: usually exactly one teammate answers (the others see the answer).
          setTimeout(() => {
            if (answered.has(requester) || channel !== ch) return;
            answered.add(requester);
            void ch.send({ type: "broadcast", event: "sync_state", payload: { to: requester, strat: useEditor.getState().strat } });
          }, Math.random() * 300);
        })
        .on("broadcast", { event: "sync_state" }, ({ payload }) => {
          if (payload?.to) answered.add(payload.to);
          if (payload?.to !== requestId || synced) return;
          synced = true;
          if (fallbackTimer) clearTimeout(fallbackTimer);
          const parsed = stratSchema.safeParse(payload.strat);
          if (!parsed.success) return;
          const patch = diffStrat(syncBase, parsed.data);
          if (patch) applyIncoming(patch);
        })
        .subscribe((s) => {
          if (disposed || channel !== ch) return;
          if (s === "SUBSCRIBED") {
            setLive(true);
            void ch.send({ type: "broadcast", event: "sync_request", payload: { from: requestId } });
            // Coming back after a while: if no teammate answers, they've all left; use the saved copy.
            if (opts.rejoin) fallbackTimer = setTimeout(() => void catchUpFromSaved(), 1500);
            if (!timer) timer = setTimeout(flush, SEND_DELAY_MS); // edits made while connecting
          } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
            setLive(false);
          }
        });
    };

    const disconnect = () => {
      if (timer) {
        clearTimeout(timer);
        flush();
      }
      setLive(false);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (channel) void sb.removeChannel(channel);
      channel = null;
    };

    /**
     * Back from a long absence: rejoin and get what changed from a connected teammate (their live
     * copy is newer than the saved one), falling back to the saved copy if nobody is there.
     */
    const reconnect = () => connect({ rejoin: true });

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (!hiddenTimer) hiddenTimer = setTimeout(disconnect, hiddenDisconnectMs());
      } else {
        if (hiddenTimer) clearTimeout(hiddenTimer);
        hiddenTimer = null;
        if (!channel && !disposed) {
          setStatus("connecting");
          void reconnect();
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    void connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (hiddenTimer) clearTimeout(hiddenTimer);
      unsubscribeStore();
      disconnect();
    };
    // onDeleted is stable for the editor's lifetime (module function).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, stratId, enabled]);

  return { status };
}
