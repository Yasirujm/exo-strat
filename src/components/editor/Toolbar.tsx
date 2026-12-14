"use client";

import {
  ArrowUpRight,
  Circle,
  Crosshair,
  Eraser,
  Hand,
  MapPin,
  MessageSquarePlus,
  Minus,
  MousePointer2,
  Pencil,
  Square,
  Type,
  type LucideIcon,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ICON_KINDS } from "@/lib/strat/schema";
import { useEditor, type Tool } from "@/lib/strat/store";
import { cn } from "@/lib/utils";
import { iconSvgDataUrl, MARKER_ICONS } from "./canvas/iconImages";
import { TOOL_KEYS } from "./hooks";
import { StyleControls } from "./StyleControls";

const TOOLS: { tool: Tool; icon: LucideIcon; label: string }[] = [
  { tool: "select", icon: MousePointer2, label: "Select / move" },
  { tool: "pan", icon: Hand, label: "Pan (or hold Space)" },
  { tool: "pen", icon: Pencil, label: "Pen" },
  { tool: "line", icon: Minus, label: "Line" },
  { tool: "arrow", icon: ArrowUpRight, label: "Arrow" },
  { tool: "rect", icon: Square, label: "Rectangle (Shift = square)" },
  { tool: "circle", icon: Circle, label: "Ellipse (Shift = circle)" },
  { tool: "text", icon: Type, label: "Text" },
  { tool: "icon", icon: MapPin, label: "Marker" },
  { tool: "lineup", icon: Crosshair, label: "Lineup (drag from stand spot to aim spot)" },
  { tool: "comment", icon: MessageSquarePlus, label: "Comment (click to pin a note)" },
  { tool: "eraser", icon: Eraser, label: "Eraser (click or drag over objects)" },
];

export function Toolbar() {
  const active = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const iconKind = useEditor((s) => s.iconKind);
  const color = useEditor((s) => s.color);
  const set = useEditor((s) => s.set);

  return (
    <div className="flex flex-col items-center gap-1 rounded-xl border bg-card/95 p-1.5 shadow-lg backdrop-blur" role="toolbar" aria-label="Tools">
      {TOOLS.map(({ tool, icon: Icon, label }) => {
        const button = (
          <button
            type="button"
            aria-label={label}
            aria-pressed={active === tool}
            data-testid={`tool-${tool}`}
            onClick={() => setTool(tool)}
            className={cn(
              "flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              active === tool && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
            )}
          >
            <Icon className="size-[18px]" />
          </button>
        );
        if (tool === "icon") {
          return (
            <Popover key={tool}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild onClick={() => setTool("icon")}>
                    {button}
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {label} <kbd className="ml-1 opacity-70">{TOOL_KEYS[tool]}</kbd>
                </TooltipContent>
              </Tooltip>
              <PopoverContent side="right" align="start" className="w-56 p-2">
                <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">Marker</p>
                <div className="grid grid-cols-4 gap-1">
                  {ICON_KINDS.map((k) => {
                    const I = MARKER_ICONS[k];
                    return (
                      <button
                        key={k}
                        type="button"
                        title={I.label}
                        onClick={() => set("iconKind", k)}
                        className={cn("flex h-10 items-center justify-center rounded-md hover:bg-muted", iconKind === k && "bg-muted ring-1 ring-primary")}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img alt={I.label} className="size-5" src={iconSvgDataUrl(I.node, color)} />
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
          );
        }
        return (
          <Tooltip key={tool}>
            <TooltipTrigger asChild>{button}</TooltipTrigger>
            <TooltipContent side="right">
              {label} {TOOL_KEYS[tool] && <kbd className="ml-1 opacity-70">{TOOL_KEYS[tool]}</kbd>}
            </TooltipContent>
          </Tooltip>
        );
      })}
      <div className="my-1 h-px w-7 bg-border" />
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Colour and stroke" className="flex size-9 items-center justify-center rounded-lg hover:bg-muted">
            <span className="size-5 rounded-full ring-2 ring-white/30" style={{ background: color }} />
          </button>
        </PopoverTrigger>
        <PopoverContent side="right" align="end" className="w-64">
          <StyleControls />
        </PopoverContent>
      </Popover>
    </div>
  );
}

