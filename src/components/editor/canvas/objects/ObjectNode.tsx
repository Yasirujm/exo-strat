"use client";

import { memo } from "react";
import type { CanvasObject } from "@/lib/strat/schema";
import { AbilityNode } from "./AbilityNode";
import { AgentNode } from "./AgentNode";
import { CommentNode } from "./CommentNode";
import type { RenderCtx } from "./common";
import { LineNode, ShapeNode, StrokeNode, TextNode } from "./DrawingNodes";
import { IconNode, LineupNode } from "./MarkerNodes";

/** Dispatches a canvas object to its Konva renderer. */
export const ObjectNode = memo(function ObjectNode({ obj, ctx }: { obj: CanvasObject; ctx: RenderCtx }) {
  switch (obj.type) {
    case "agent":
      return <AgentNode obj={obj} ctx={ctx} />;
    case "ability":
      return <AbilityNode obj={obj} ctx={ctx} />;
    case "stroke":
      return <StrokeNode obj={obj} ctx={ctx} />;
    case "line":
    case "arrow":
      return <LineNode obj={obj} ctx={ctx} />;
    case "shape":
      return <ShapeNode obj={obj} ctx={ctx} />;
    case "text":
      return <TextNode obj={obj} ctx={ctx} />;
    case "icon":
      return <IconNode obj={obj} ctx={ctx} />;
    case "lineup":
      return <LineupNode obj={obj} ctx={ctx} />;
    case "comment":
      return <CommentNode obj={obj} ctx={ctx} />;
  }
});
