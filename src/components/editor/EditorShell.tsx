"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "zustand";
import { toast } from "sonner";
import {
  ChevronLeft,
  Download,
  FileJson,
  FlipVertical2,
  Images,
  Loader2,
  Maximize,
  MessageSquare,
  MessageSquareOff,
  Moon,
  PanelRight,
  Redo2,
  Tags,
  Undo2,
  ZoomIn,
  ZoomOut,
  Image as ImageIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMap } from "@/lib/game/api";
import { exportAllPhasesPng, exportCurrentPhasePng, exportJson } from "@/lib/export";
import { colorFor, useLiveStrat } from "@/lib/realtime/liveStrat";
import { TAB_ID, useTeamLive } from "@/lib/realtime/teamLive";
import { redo, undo, useEditor } from "@/lib/strat/store";
import { useWorkspace } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { AgentPanel } from "./AgentPanel";
import { getCanvasHandle } from "./canvas/canvasHandle";
import { markStratDeleted, useAutosave, useEditorShortcuts, usePlayback } from "./hooks";
import { CommittedInput } from "./CommittedField";
import { LivePeers } from "./LivePeers";
import { NotesPanel } from "./NotesPanel";
import { PhaseBar } from "./PhaseBar";
import { PropertiesPanel } from "./PropertiesPanel";
import { ShareDialog } from "./ShareDialog";
import { Toolbar } from "./Toolbar";

// Konva touches `window`, so the canvas only renders in the browser.
const MapCanvas = dynamic(() => import("./canvas/MapCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-muted-foreground">
      <Loader2 className="size-5 animate-spin" />
    </div>
  ),
});

const MAP_STYLE_KEY = "exo-strat:map-style";
const SHOW_COMMENTS_KEY = "exo-strat:show-comments";

function IconButton({ label, onClick, disabled, active, children }: { label: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick} className={cn(active && "bg-muted text-primary")}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Editor layout shared by the editor (mode "edit") and the shared-link viewer (mode "view"). */
export function EditorShell({
  mode,
  viewActions,
  backHref = "/?stay=1",
  teamId,
}: {
  mode: "edit" | "view";
  viewActions?: React.ReactNode;
  /** Where "Library" goes: the team library in the editor, home in the public viewer. */
  backHref?: string;
  teamId?: string;
}) {
  const readOnly = mode === "view";
  const strat = useEditor((s) => s.strat)!;
  const phaseIndex = useEditor((s) => s.phaseIndex);
  const showCallouts = useEditor((s) => s.showCallouts);
  const showComments = useEditor((s) => s.showComments);
  const commentCount = useEditor((s) => s.strat?.phases[s.phaseIndex]?.objects.filter((o) => o.type === "comment").length ?? 0);
  const flipView = useEditor((s) => s.flipView);
  const mapStyle = useEditor((s) => s.mapStyle);
  const dirty = useEditor((s) => s.dirty);
  const saveError = useEditor((s) => s.saveError);
  const set = useEditor((s) => s.set);
  const canUndo = useStore(useEditor.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useEditor.temporal, (s) => s.futureStates.length > 0);
  const { map } = useMap(strat.mapUuid);
  const [tab, setTab] = useState(readOnly ? "notes" : "agents");
  const [panelOpen, setPanelOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [playing, togglePlay] = usePlayback();

  useAutosave(!readOnly);

  // ---- Live collaboration (team workspaces only) ----
  const router = useRouter();
  const myName = useWorkspace((s) => s.teams.find((t) => t.teamId === teamId)?.displayName ?? (s.isAdmin ? "Admin" : ""));
  const live = useLiveStrat({ teamId, stratId: strat.id, enabled: !readOnly && !!teamId && !!myName, onDeleted: markStratDeleted });
  // "Who's here" comes from team presence (one presence channel per tab, not two).
  const teamPresence = useMemo(() => (myName ? { name: myName, stratId: strat.id } : null), [myName, strat.id]);
  const { online } = useTeamLive(readOnly ? null : (teamId ?? null), teamPresence, {
    onRemoved: () => {
      toast.error("You were removed from this team.");
      router.replace("/?denied=1");
    },
  });
  const peers = useMemo(
    () =>
      online
        .filter((p) => p.stratId === strat.id && !p.key.endsWith(`:${TAB_ID}`))
        .map((p) => ({ key: p.key, name: p.name, color: colorFor(p.name) })),
    [online, strat.id],
  );
  useEditorShortcuts({ readOnly, onPlayToggle: togglePlay });

  // New comments are signed with this member's team display name.
  useEffect(() => set("authorName", myName), [myName, set]);

  // Debug/test hook: lets end-to-end tests and the browser console inspect editor state.
  useEffect(() => {
    (window as unknown as { __exo?: unknown }).__exo = { editor: useEditor, canvas: getCanvasHandle };
  }, []);

  // Map style is a per-browser preference.
  useEffect(() => {
    const saved = localStorage.getItem(MAP_STYLE_KEY);
    if (saved === "dark" || saved === "classic") set("mapStyle", saved);
  }, [set]);
  // Showing comments is a per-browser preference too.
  useEffect(() => {
    if (localStorage.getItem(SHOW_COMMENTS_KEY) === "0") set("showComments", false);
  }, [set]);
  useEffect(() => {
    localStorage.setItem(SHOW_COMMENTS_KEY, showComments ? "1" : "0");
  }, [showComments]);
  const toggleComments = () => {
    const s = useEditor.getState();
    if (showComments) {
      // Hidden comments can't stay selected (they would still be moved or deleted).
      const objects = s.strat?.phases[s.phaseIndex]?.objects ?? [];
      const comments = new Set(objects.filter((o) => o.type === "comment").map((o) => o.id));
      s.select(s.selectedIds.filter((id) => !comments.has(id)));
    }
    set("showComments", !showComments);
  };
  const toggleMapStyle = () => {
    const next = mapStyle === "dark" ? "classic" : "dark";
    set("mapStyle", next);
    localStorage.setItem(MAP_STYLE_KEY, next);
  };

  // Collapse the side panel by default on small screens.
  useEffect(() => {
    if (window.innerWidth < 1024) setPanelOpen(false);
  }, []);

  const run = async (fn: () => void | Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-dvh flex-col bg-background">
      {/* Top bar */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href={backHref}>
            <ChevronLeft /> <span className="hidden sm:inline">Library</span>
          </Link>
        </Button>
        <div className="h-5 w-px bg-border" />
        {readOnly ? (
          <h1 className="min-w-0 truncate text-sm font-semibold">{strat.name}</h1>
        ) : (
          <CommittedInput
            aria-label="Strat name"
            value={strat.name}
            onCommit={(name) => useEditor.getState().updateStrat({ name })}
            className="h-8 w-40 border-transparent bg-transparent font-semibold shadow-none hover:border-input sm:w-56 dark:bg-transparent"
          />
        )}
        <span className="hidden text-sm text-muted-foreground md:inline">{map?.displayName ?? "…"}</span>
        {readOnly ? (
          <span className={cn("rounded-full px-2 py-0.5 text-xs capitalize", strat.side === "attack" ? "bg-rose-500/15 text-rose-300" : "bg-sky-500/15 text-sky-300")}>{strat.side}</span>
        ) : (
          <div className="flex rounded-lg bg-muted p-0.5 text-xs" role="radiogroup" aria-label="Side">
            {(["attack", "defense"] as const).map((side) => (
              <button
                key={side}
                type="button"
                role="radio"
                aria-checked={strat.side === side}
                onClick={() => {
                  useEditor.getState().updateStrat({ side });
                  set("flipView", side === "defense");
                }}
                className={cn("rounded-md px-2 py-1 capitalize", strat.side === side ? (side === "attack" ? "bg-rose-500/25 text-rose-200" : "bg-sky-500/25 text-sky-200") : "text-muted-foreground")}
              >
                {side}
              </button>
            ))}
          </div>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {!readOnly && (
            <>
              <span className="mr-2 hidden text-xs text-muted-foreground lg:inline" aria-live="polite" data-testid="save-status">
                {saveError === "deleted" ? (
                  <span className="text-destructive">Deleted</span>
                ) : saveError ? (
                  <span className="text-destructive">Not saved</span>
                ) : dirty ? (
                  "Saving…"
                ) : (
                  "Saved"
                )}
              </span>
              {teamId && <LivePeers status={live.status} peers={peers} />}
              <IconButton label="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo}>
                <Undo2 />
              </IconButton>
              <IconButton label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}>
                <Redo2 />
              </IconButton>
              <div className="mx-1 h-5 w-px bg-border" />
            </>
          )}
          <IconButton label={mapStyle === "dark" ? "Classic map colours" : "Dark map"} active={mapStyle === "dark"} onClick={toggleMapStyle}>
            <Moon />
          </IconButton>
          <IconButton label="Callout names" active={showCallouts} onClick={() => set("showCallouts", !showCallouts)}>
            <Tags />
          </IconButton>
          <IconButton
            label={`${showComments ? "Hide" : "Show"} comments${commentCount ? ` (${commentCount} in this phase)` : ""}`}
            active={showComments}
            onClick={toggleComments}
          >
            {showComments ? <MessageSquare /> : <MessageSquareOff />}
          </IconButton>
          <span className="hidden sm:contents">
            <IconButton label="Flip map 180°" active={flipView} onClick={() => set("flipView", !flipView)}>
              <FlipVertical2 />
            </IconButton>
            <IconButton label="Zoom out (-)" onClick={() => getCanvasHandle()?.zoomBy(1 / 1.25)}>
              <ZoomOut />
            </IconButton>
            <IconButton label="Zoom in (+)" onClick={() => getCanvasHandle()?.zoomBy(1.25)}>
              <ZoomIn />
            </IconButton>
          </span>
          <IconButton label="Fit map (F)" onClick={() => getCanvasHandle()?.fit()}>
            <Maximize />
          </IconButton>
          <div className="mx-1 h-5 w-px bg-border" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : <Download />} <span className="hidden sm:inline">Export</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Image</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => run(() => exportCurrentPhasePng(strat, phaseIndex))}>
                <ImageIcon /> This phase (PNG)
              </DropdownMenuItem>
              <DropdownMenuItem disabled={strat.phases.length < 2} onClick={() => run(() => exportAllPhasesPng(strat))}>
                <Images /> All phases on one sheet (PNG)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>File</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => run(() => exportJson(strat))}>
                <FileJson /> Strat file (.json)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {readOnly ? viewActions : <ShareDialog strat={strat} teamId={teamId} />}
          <IconButton label={panelOpen ? "Hide side panel" : "Show side panel"} active={panelOpen} onClick={() => setPanelOpen(!panelOpen)}>
            <PanelRight />
          </IconButton>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* Canvas area */}
        <main className="relative min-w-0 flex-1 bg-[radial-gradient(ellipse_at_center,oklch(0.2_0.015_250),oklch(0.13_0.01_250))]">
          <MapCanvas readOnly={readOnly} />
          {!readOnly && (
            <div className="absolute top-3 left-3 z-10">
              <Toolbar />
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
            <div className="pointer-events-auto">
              <PhaseBar playing={playing} onPlayToggle={togglePlay} />
            </div>
          </div>
        </main>

        {/* Side panel */}
        {panelOpen && (
          <aside className="absolute inset-y-0 right-0 z-20 flex w-[min(340px,100vw)] flex-col border-l bg-card/98 shadow-2xl backdrop-blur lg:static lg:shadow-none">
            <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-0">
              <TabsList className="m-2 grid w-auto grid-cols-3">
                {!readOnly && <TabsTrigger value="agents">Agents</TabsTrigger>}
                {!readOnly && <TabsTrigger value="properties">Properties</TabsTrigger>}
                <TabsTrigger value="notes" className={cn(readOnly && "col-span-3")}>
                  Notes
                </TabsTrigger>
              </TabsList>
              <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-4">
                {!readOnly && (
                  <>
                    <TabsContent value="agents">
                      <AgentPanel />
                    </TabsContent>
                    <TabsContent value="properties">
                      <PropertiesPanel />
                    </TabsContent>
                  </>
                )}
                <TabsContent value="notes">
                  <NotesPanel />
                </TabsContent>
              </div>
            </Tabs>
          </aside>
        )}
      </div>
    </div>
  );
}
