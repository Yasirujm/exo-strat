"use client";

import { useMemo } from "react";
import { Circle, Group, Image as KImage, Line, Text } from "react-konva";
import useImage from "use-image";
import { Crosshair } from "lucide";
import { MAP_SIZE } from "@/lib/game/coords";
import type { IconObject, LineupObject } from "@/lib/strat/schema";
import { iconSvgDataUrl, MARKER_ICONS } from "../iconImages";
import { rootProps, type NodeProps } from "./common";

export function IconNode({ obj, ctx }: NodeProps<IconObject>) {
  const url = useMemo(() => iconSvgDataUrl(MARKER_ICONS[obj.icon].node, obj.color), [obj.icon, obj.color]);
  const [img] = useImage(url);
  const r = 15;
  return (
    <Group
      {...rootProps(obj, ctx)}
      x={obj.x * MAP_SIZE}
      y={obj.y * MAP_SIZE}
      rotation={obj.rotation}
      scaleX={obj.scale}
      scaleY={obj.scale}
    >
      <Group rotation={-ctx.viewRotation}>
        <Circle radius={r} fill="#0b0f17e6" stroke={obj.color} strokeWidth={2} />
        {img ? <KImage image={img} x={-r + 5} y={-r + 5} width={(r - 5) * 2} height={(r - 5) * 2} /> : null}
      </Group>
    </Group>
  );
}

export function LineupNode({ obj, ctx }: NodeProps<LineupObject>) {
  const agent = obj.agentUuid ? ctx.agents.get(obj.agentUuid) : undefined;
  const ability = agent?.abilities.find((a) => a.slot === obj.slot);
  const [abilityImg] = useImage(ability?.displayIcon ?? "", "anonymous");
  const aimUrl = useMemo(() => iconSvgDataUrl(Crosshair, obj.color, 2.5), [obj.color]);
  const [aimImg] = useImage(aimUrl);

  const sx = obj.stand.x * MAP_SIZE;
  const sy = obj.stand.y * MAP_SIZE;
  const ax = obj.aim.x * MAP_SIZE;
  const ay = obj.aim.y * MAP_SIZE;

  return (
    <Group {...rootProps(obj, ctx)}>
      <Line points={[sx, sy, ax, ay]} stroke={obj.color} strokeWidth={2} dash={[6, 5]} hitStrokeWidth={14} />
      {/* Aim point */}
      <Group x={ax} y={ay} rotation={-ctx.viewRotation}>
        <Circle radius={11} fill="#0b0f17cc" />
        {aimImg ? <KImage image={aimImg} x={-10} y={-10} width={20} height={20} /> : null}
      </Group>
      {/* Stand point */}
      <Group x={sx} y={sy} rotation={-ctx.viewRotation}>
        <Circle radius={11} fill="#0b0f17" stroke={obj.color} strokeWidth={2.5} />
        {abilityImg ? (
          <KImage image={abilityImg} x={-7} y={-7} width={14} height={14} />
        ) : (
          <Circle radius={3.5} fill={obj.color} />
        )}
        {obj.title ? (
          <Text text={obj.title} fontFamily={ctx.fontFamily} x={-70} y={14} width={140} align="center" fontSize={11} fontStyle="bold" fill="white" stroke="black" strokeWidth={3} fillAfterStrokeEnabled />
        ) : null}
      </Group>
    </Group>
  );
}
