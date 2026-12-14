"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { LiveStatus } from "@/lib/realtime/liveStrat";
import { cn } from "@/lib/utils";

export interface LivePeer {
  key: string;
  name: string;
  color: string;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/** Who else has this strat open, plus the live connection state. */
export function LivePeers({ status, peers }: { status: LiveStatus; peers: LivePeer[] }) {
  return (
    <div className="mr-1 flex items-center gap-1.5" data-testid="live-peers">
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={cn(
              "flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px]",
              status === "live" ? "bg-emerald-500/15 text-emerald-300" : status === "connecting" ? "bg-muted text-muted-foreground" : "bg-amber-500/15 text-amber-300",
            )}
            data-testid="live-status"
          >
            <span className={cn("size-1.5 rounded-full", status === "live" ? "animate-pulse bg-emerald-400" : status === "connecting" ? "bg-muted-foreground" : "bg-amber-400")} />
            {status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Offline"}
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {status === "live"
            ? "Changes from teammates in this strat appear as they make them."
            : status === "offline"
              ? "Not connected for live editing. Your changes still save; teammates see them after a reload."
              : "Connecting to live editing…"}
        </TooltipContent>
      </Tooltip>
      <div className="flex -space-x-1.5">
        {peers.slice(0, 5).map((p) => (
          <Tooltip key={p.key}>
            <TooltipTrigger asChild>
              <span
                className="flex size-6 items-center justify-center rounded-full border-2 border-background text-[10px] font-semibold text-black"
                style={{ background: p.color }}
                data-testid="live-peer"
              >
                {initials(p.name)}
              </span>
            </TooltipTrigger>
            <TooltipContent>{p.name} is here</TooltipContent>
          </Tooltip>
        ))}
        {peers.length > 5 && (
          <span className="flex size-6 items-center justify-center rounded-full border-2 border-background bg-muted text-[10px]">+{peers.length - 5}</span>
        )}
      </div>
    </div>
  );
}
