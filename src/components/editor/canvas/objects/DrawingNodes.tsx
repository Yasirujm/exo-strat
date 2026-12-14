"use client";

import { useLayoutEffect, useRef } from "react";
import type Konva from "konva";
import { Arrow, Ellipse, Group, Line, Rect, Text } from "react-konva";
import { MAP_SIZE } from "@/lib/game/coords";
import type { LineObject, ShapeObject, StrokeObject, TextObject } from "@/lib/strat/schema";
import { rootProps, type NodeProps } from "./common";

const dash = (dashed: boolean, w: number) => (dashed ? [w * 2.5, w * 2] : undefined);

export function StrokeNode({ obj, ctx }: NodeProps<StrokeObject>) {
  return (
    <Group {...rootProps(obj, ctx)}>
      <Line
        points={obj.points.map((v) => v * MAP_SIZE)}
        stroke={obj.color}
        strokeWidth={obj.width}
        dash={dash(obj.dashed, obj.width)}
        tension={0.4}
        lineCap="round"
        lineJoin="round"
        hitStrokeWidth={Math.max(16, obj.width + 10)}
      />
    </Group>
  );
}

export function LineNode({ obj, ctx }: NodeProps<LineObject>) {
  const points = [obj.from.x * MAP_SIZE, obj.from.y * MAP_SIZE, obj.to.x * MAP_SIZE, obj.to.y * MAP_SIZE];
  const common = {
    points,
    stroke: obj.color,
    strokeWidth: obj.width,
    dash: dash(obj.dashed, obj.width),
    lineCap: "round" as const,
    hitStrokeWidth: Math.max(16, obj.width + 10),
  };
  return (
    <Group {...rootProps(obj, ctx)}>
      {obj.type === "arrow" ? (
        <Arrow {...common} fill={obj.color} pointerLength={obj.width * 3 + 4} pointerWidth={obj.width * 3 + 4} />
      ) : (
        <Line {...common} />
      )}
    </Group>
  );
}

export function ShapeNode({ obj, ctx }: NodeProps<ShapeObject>) {
  const w = obj.w * MAP_SIZE;
  const h = obj.h * MAP_SIZE;
  const style = {
    stroke: obj.color,
    strokeWidth: obj.width,
    dash: dash(obj.dashed, obj.width),
    // Unfilled shapes get a near-invisible fill so they can still be grabbed by their inside.
    fill: obj.fill ? obj.color + "40" : "rgba(0,0,0,0.001)",
    strokeScaleEnabled: false,
  };
  return (
    <Group {...rootProps(obj, ctx)} x={obj.x * MAP_SIZE} y={obj.y * MAP_SIZE} rotation={obj.rotation}>
      {obj.shape === "rect" ? (
        <Rect x={-w / 2} y={-h / 2} width={w} height={h} cornerRadius={4} {...style} />
      ) : (
        <Ellipse radiusX={w / 2} radiusY={h / 2} {...style} />
      )}
    </Group>
  );
}

export function TextNode({ obj, ctx }: NodeProps<TextObject>) {
  const ref = useRef<Konva.Text>(null);
  // Centre the text on its anchor so flipping the view rotates it in place.
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.offsetX(t.width() / 2);
    t.offsetY(t.height() / 2);
  }, [obj.text, obj.fontSize, ctx.fontFamily]);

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
        <Text
          ref={ref}
          text={obj.text || " "}
          fontFamily={ctx.fontFamily}
          fontSize={obj.fontSize}
          fontStyle="bold"
          fill={obj.color}
          stroke="#05070b"
          strokeWidth={Math.max(2, obj.fontSize / 7)}
          fillAfterStrokeEnabled
          lineHeight={1.15}
        />
      </Group>
    </Group>
  );
}
