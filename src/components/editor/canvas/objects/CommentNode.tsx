"use client";

import { useMemo } from "react";
import Konva from "konva";
import { Circle, Group, Image as KImage, Line, Rect, Text } from "react-konva";
import useImage from "use-image";
import { MessageSquare } from "lucide";
import { MAP_SIZE } from "@/lib/game/coords";
import type { CommentObject } from "@/lib/strat/schema";
import { iconSvgDataUrl } from "../iconImages";
import { rootProps, type NodeProps } from "./common";

const PIN_R = 11;
const PAD = 7;
const GAP = 8; // space between the pin and the bubble's pointer
const TIP = 7; // pointer height
const MAX_W = 190;
const MIN_W = 70;
const BODY = 12;
const AUTHOR = 10;

/** Measure wrapped text offscreen (Konva needs a width to wrap). */
function measure(text: string, fontSize: number, fontFamily: string, fontStyle: string, width?: number) {
  const t = new Konva.Text({ text, fontSize, fontFamily, fontStyle, lineHeight: 1.25, width, wrap: "word" });
  const size = { width: t.width(), height: t.height() };
  t.destroy();
  return size;
}

/** A pin with a floating speech bubble above it (author, then the comment). */
export function CommentNode({ obj, ctx }: NodeProps<CommentObject>) {
  const iconUrl = useMemo(() => iconSvgDataUrl(MessageSquare, obj.color, 2.5), [obj.color]);
  const [icon] = useImage(iconUrl);
  const body = obj.text.trim() || "Empty comment";
  const author = obj.author?.trim() ?? "";

  const box = useMemo(() => {
    const natural = Math.max(measure(body, BODY, ctx.fontFamily, "normal").width, author ? measure(author, AUTHOR, ctx.fontFamily, "bold").width : 0);
    const w = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(natural) + 1));
    const authorH = author ? AUTHOR * 1.25 + 3 : 0;
    const bodyH = measure(body, BODY, ctx.fontFamily, "normal", w).height;
    return { w, authorH, h: authorH + bodyH + PAD * 2 };
  }, [body, author, ctx.fontFamily]);

  const left = -(box.w + PAD * 2) / 2;
  const bottom = -PIN_R - GAP; // the bubble's pointer tip sits here
  const top = bottom - TIP - box.h;

  return (
    <Group {...rootProps(obj, ctx)} x={obj.x * MAP_SIZE} y={obj.y * MAP_SIZE} rotation={obj.rotation} scaleX={obj.scale} scaleY={obj.scale}>
      <Group rotation={-ctx.viewRotation}>
        {/* Bubble */}
        <Rect x={left} y={top} width={box.w + PAD * 2} height={box.h} cornerRadius={6} fill="#0b0f17ee" stroke={obj.color} strokeWidth={1.5} shadowColor="black" shadowBlur={8} shadowOpacity={0.5} />
        <Line points={[-TIP, bottom - TIP, TIP, bottom - TIP, 0, bottom]} closed fill="#0b0f17ee" stroke={obj.color} strokeWidth={1.5} />
        {/* Cover the bubble border where the pointer joins it. */}
        <Rect x={-TIP + 1} y={bottom - TIP - 1.5} width={TIP * 2 - 2} height={2.5} fill="#0b0f17" />
        {author ? <Text x={left + PAD} y={top + PAD} width={box.w} text={author} fontFamily={ctx.fontFamily} fontSize={AUTHOR} fontStyle="bold" fill={obj.color} wrap="none" ellipsis /> : null}
        <Text
          x={left + PAD}
          y={top + PAD + box.authorH}
          width={box.w}
          text={body}
          fontFamily={ctx.fontFamily}
          fontSize={BODY}
          lineHeight={1.25}
          wrap="word"
          fill={obj.text.trim() ? "#f1f5f9" : "#94a3b8"}
          fontStyle={obj.text.trim() ? "normal" : "italic"}
        />
        {/* Pin */}
        <Circle radius={PIN_R} fill="#0b0f17" stroke={obj.color} strokeWidth={2} />
        {icon ? <KImage image={icon} x={-7} y={-7} width={14} height={14} /> : null}
      </Group>
    </Group>
  );
}
