import { createPhase, createStrat } from "@/lib/strat/factory";
import type { CanvasObject, Strat } from "@/lib/strat/schema";
import type { GameMap } from "@/lib/game/types";

/** Ascent calibration values as published by valorant-api.com (2026-12-14). */
export const ASCENT: GameMap = {
  uuid: "7eaecc1b-4337-bbf6-6ab9-04b8f06b3319",
  displayName: "Ascent",
  tacticalDescription: "A/B Sites",
  displayIcon: null,
  listViewIcon: null,
  splash: null,
  xMultiplier: 0.00007,
  yMultiplier: -0.00007,
  xScalarToAdd: 0.813895,
  yScalarToAdd: 0.573242,
  callouts: [{ regionName: "Tree", superRegionName: "A", location: { x: 3980.9062, y: -5938.758, z: 400 } }],
};

export function sampleObjects(): CanvasObject[] {
  return [
    { id: "ag1", type: "agent", agentUuid: "agent-uuid", team: "ally", x: 0.4, y: 0.6, rotation: 0, scale: 1, label: "Tenz" },
    { id: "ab1", type: "ability", agentUuid: "agent-uuid", slot: "Ability2", team: "ally", x: 0.5, y: 0.5, rotation: 45, scale: 1.2, showFootprint: true },
    { id: "st1", type: "stroke", points: [0.1, 0.1, 0.123456789, 0.2, 0.3, 0.3], color: "#ffffff", width: 4, dashed: false },
    { id: "ar1", type: "arrow", from: { x: 0.2, y: 0.2 }, to: { x: 0.4, y: 0.25 }, color: "#facc15", width: 3, dashed: true },
    { id: "sh1", type: "shape", shape: "rect", x: 0.6, y: 0.6, w: 0.1, h: 0.05, rotation: 0, scale: 1, color: "#f00", width: 2, dashed: false, fill: true },
    { id: "tx1", type: "text", text: "Wait for flash", color: "#fff", fontSize: 22, x: 0.3, y: 0.3, rotation: 0, scale: 1 },
    { id: "ic1", type: "icon", icon: "spike", color: "#f97316", x: 0.7, y: 0.7, rotation: 0, scale: 1 },
    {
      id: "lu1",
      type: "lineup",
      stand: { x: 0.8, y: 0.8 },
      aim: { x: 0.6, y: 0.5 },
      agentUuid: "agent-uuid",
      slot: "Grenade",
      title: "Heaven smoke",
      notes: "Jump throw",
      imageId: "local-blob",
      imageUrl: "https://example.com/a.png",
      color: "#22d3ee",
    },
  ];
}

export function sampleStrat(): Strat {
  const strat = createStrat({ name: "A split", mapUuid: ASCENT.uuid, side: "attack", tags: ["split"] });
  strat.phases = [createPhase("Setup", sampleObjects()), createPhase("Execute", sampleObjects())];
  return strat;
}
