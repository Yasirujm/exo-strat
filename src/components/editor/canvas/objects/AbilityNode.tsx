"use client";

import { Arc, Circle, Group, Image as KImage, Line, Rect } from "react-konva";
import useImage from "use-image";
import { EFFECT_COLORS, getAbilityShape, type AbilityShape } from "@/lib/game/abilityShapes";
import { MAP_SIZE, metersToMap } from "@/lib/game/coords";
import type { GameMap } from "@/lib/game/types";
import type { AbilityObject } from "@/lib/strat/schema";
import { rootProps, TEAM_COLORS, type NodeProps } from "./common";

const BADGE_R = 12;

function Footprint({ shape, map }: { shape: AbilityShape; map: GameMap | undefined }) {
  const px = (m: number) => metersToMap(m, map) * MAP_SIZE;
  const color = EFFECT_COLORS[shape.effect];
  const style = { fill: color, opacity: 1, stroke: color, strokeWidth: 1.5, listening: true } as const;
  const fillOpacity = shape.effect === "smoke" ? 0.45 : 0.28;

  switch (shape.kind) {
    case "circle":
      return <Circle radius={px(shape.radius)} {...style} fill={hexA(color, fillOpacity)} />;
    case "wall": {
      const len = px(shape.length);
      const wid = Math.max(px(shape.width), 3);
      return <Rect x={-len / 2} y={-wid / 2} width={len} height={wid} {...style} fill={hexA(color, 0.6)} cornerRadius={wid / 2} />;
    }
    case "line": {
      const len = px(shape.length);
      const wid = Math.max(px(shape.width), 3);
      return <Rect x={-wid / 2} y={-len} width={wid} height={len} {...style} fill={hexA(color, fillOpacity)} />;
    }
    case "cone": {
      const len = px(shape.length);
      // Arc's 0deg points along +x; rotate so the cone opens towards -y ("up").
      return <Arc innerRadius={0} outerRadius={len} angle={shape.angle} rotation={-90 - shape.angle / 2} {...style} fill={hexA(color, fillOpacity)} />;
    }
    case "lane": {
      const len = px(shape.length);
      const half = px(shape.width) / 2;
      return (
        <Group>
          <Rect x={-half} y={-len} width={half * 2} height={len} fill={hexA(color, 0.12)} />
          <Line points={[-half, 0, -half, -len]} stroke={color} strokeWidth={4} />
          <Line points={[half, 0, half, -len]} stroke={color} strokeWidth={4} />
        </Group>
      );
    }
    case "cross": {
      const half = px(shape.length) / 2;
      return (
        <Group>
          <Line points={[-half, 0, half, 0]} stroke={color} strokeWidth={5} lineCap="round" />
          <Line points={[0, -half, 0, half]} stroke={color} strokeWidth={5} lineCap="round" />
        </Group>
      );
    }
  }
}

/** #rrggbb + alpha -> rgba() */
function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function AbilityNode({ obj, ctx }: NodeProps<AbilityObject>) {
  const agent = ctx.agents.get(obj.agentUuid);
  const ability = agent?.abilities.find((a) => a.slot === obj.slot);
  const shape = ability ? getAbilityShape(ability.displayName) : undefined;
  const [img] = useImage(ability?.displayIcon ?? "", "anonymous");
  const ring = TEAM_COLORS[obj.team];
  const badgeColor = shape ? EFFECT_COLORS[shape.effect] : "#94a3b8";

  return (
    <Group
      {...rootProps(obj, ctx)}
      x={obj.x * MAP_SIZE}
      y={obj.y * MAP_SIZE}
      rotation={obj.rotation}
      scaleX={obj.scale}
      scaleY={obj.scale}
    >
      {shape && obj.showFootprint ? <Footprint shape={shape} map={ctx.map} /> : null}
      {/* Badge keeps a constant size and stays upright whatever the footprint's scale/rotation. */}
      <Group scaleX={1 / obj.scale} scaleY={1 / obj.scale} rotation={-obj.rotation - ctx.viewRotation}>
        <Circle radius={BADGE_R + 1.5} fill="#0b0f17" stroke={ring} strokeWidth={2} />
        <Circle radius={BADGE_R - 1} fill={hexA(badgeColor, 0.35)} />
        {img ? <KImage image={img} x={-BADGE_R + 3} y={-BADGE_R + 3} width={(BADGE_R - 3) * 2} height={(BADGE_R - 3) * 2} /> : null}
      </Group>
    </Group>
  );
}
