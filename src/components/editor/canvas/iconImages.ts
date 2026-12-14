import { Bomb, Crosshair, Eye, Flag, Footprints, Skull, Timer, TriangleAlert, type IconNode } from "lucide";
import type { IconKind } from "@/lib/strat/schema";

/** Lucide icons used as map markers. Rendered to SVG data URLs (same-origin, so PNG export works). */
export const MARKER_ICONS: Record<IconKind, { node: IconNode; label: string }> = {
  spike: { node: Bomb, label: "Spike" },
  danger: { node: TriangleAlert, label: "Danger" },
  eye: { node: Eye, label: "Watch / info" },
  timer: { node: Timer, label: "Timing" },
  skull: { node: Skull, label: "Kill / trade" },
  crosshair: { node: Crosshair, label: "Angle to hold" },
  flag: { node: Flag, label: "Objective" },
  footsteps: { node: Footprints, label: "Footsteps / noise" },
};

function toAttrs(attrs: Record<string, string | number | undefined>): string {
  return Object.entries(attrs)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join(" ");
}

export function iconSvgDataUrl(node: IconNode, color: string, strokeWidth = 2.25): string {
  const body = node.map(([tag, attrs]) => `<${tag} ${toAttrs(attrs as Record<string, string>)}/>`).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" ` +
    `stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
