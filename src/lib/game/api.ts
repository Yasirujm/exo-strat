"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { GameAgent, GameMap } from "./types";

const API = "https://valorant-api.com/v1";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`valorant-api.com request failed (${res.status})`);
  const body = (await res.json()) as { status: number; data: T };
  return body.data;
}

/** Only maps with bomb sites and a minimap are plannable (drops TDM, Range, Skirmish). */
export function isPlannableMap(m: GameMap): boolean {
  return Boolean(m.displayIcon) && Boolean(m.tacticalDescription) && m.xMultiplier !== 0;
}

export async function fetchMaps(): Promise<GameMap[]> {
  const maps = await getJson<GameMap[]>(`${API}/maps`);
  return maps.filter(isPlannableMap).sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function fetchAgents(): Promise<GameAgent[]> {
  const agents = await getJson<GameAgent[]>(`${API}/agents?isPlayableCharacter=true`);
  return agents.sort((a, b) => a.displayName.localeCompare(b.displayName));
}

const DAY = 24 * 60 * 60 * 1000;

export function useMaps() {
  return useQuery({ queryKey: ["maps"], queryFn: fetchMaps, staleTime: DAY, gcTime: DAY });
}

export function useAgents() {
  return useQuery({ queryKey: ["agents"], queryFn: fetchAgents, staleTime: DAY, gcTime: DAY });
}

export function useMap(uuid: string | undefined) {
  const q = useMaps();
  return { ...q, map: q.data?.find((m) => m.uuid === uuid) };
}

/** Lookup table agentUuid -> agent (stable reference while the data is unchanged). */
export function useAgentIndex() {
  const q = useAgents();
  const index = useMemo(() => new Map<string, GameAgent>((q.data ?? []).map((a) => [a.uuid, a])), [q.data]);
  return { ...q, index };
}
