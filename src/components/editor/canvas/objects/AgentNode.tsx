"use client";

import { Circle, Group, Image as KImage, Text } from "react-konva";
import useImage from "use-image";
import type { AgentObject } from "@/lib/strat/schema";
import { MAP_SIZE } from "@/lib/game/coords";
import { rootProps, TEAM_COLORS, type NodeProps } from "./common";

export const AGENT_RADIUS = 17;

export function AgentNode({ obj, ctx }: NodeProps<AgentObject>) {
  const agent = ctx.agents.get(obj.agentUuid);
  const [img] = useImage(agent?.displayIconSmall ?? "", "anonymous");
  const r = AGENT_RADIUS;
  const ring = TEAM_COLORS[obj.team];

  return (
    <Group {...rootProps(obj, ctx)} x={obj.x * MAP_SIZE} y={obj.y * MAP_SIZE} scaleX={obj.scale} scaleY={obj.scale}>
      <Group rotation={-ctx.viewRotation}>
        <Circle radius={r + 2} fill="#0b0f17" stroke={ring} strokeWidth={3} shadowColor="black" shadowBlur={6} shadowOpacity={0.6} />
        <Group clipFunc={(c) => c.arc(0, 0, r, 0, Math.PI * 2)}>
          {img ? (
            <KImage image={img} x={-r} y={-r} width={r * 2} height={r * 2} />
          ) : (
            <Text text={agent?.displayName.slice(0, 2) ?? "?"} fontFamily={ctx.fontFamily} fill="white" fontStyle="bold" fontSize={14} x={-r} y={-7} width={r * 2} align="center" />
          )}
        </Group>
        {obj.label ? (
          <Text text={obj.label} fontFamily={ctx.fontFamily} y={r + 5} x={-60} width={120} align="center" fontSize={12} fontStyle="bold" fill="white" stroke="black" strokeWidth={3} fillAfterStrokeEnabled />
        ) : null}
      </Group>
    </Group>
  );
}
