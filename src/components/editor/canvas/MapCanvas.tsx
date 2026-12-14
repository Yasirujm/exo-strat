"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Konva from "konva";
import { Arrow, Circle, Ellipse, Group, Image as KImage, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import useImage from "use-image";
import { getAbilityShape, isDirectional } from "@/lib/game/abilityShapes";
import { useAgentIndex, useMap } from "@/lib/game/api";
import { gameToMap, MAP_SIZE } from "@/lib/game/coords";
import { styledMapImage } from "@/lib/game/mapStyles";
import { newId } from "@/lib/strat/factory";
import { isPlaced, type CanvasObject, type LineObject, type LineupObject } from "@/lib/strat/schema";
import { useActiveObjects, useEditor, type ObjectPatch } from "@/lib/strat/store";
import { requestTextEdit, setCanvasHandle } from "./canvasHandle";
import { DRAG_MIME, type DragPayload } from "./dnd";
import { canDrag, isGrabbable, type RenderCtx } from "./objects/common";
import { ObjectNode } from "./objects/ObjectNode";
import { CommentEditor } from "./CommentEditor";
import { InlineTextEditor } from "./InlineTextEditor";

type Pt = { x: number; y: number };
type Draft =
  | { type: "stroke"; points: number[] }
  | { type: "line" | "arrow"; from: Pt; to: Pt }
  | { type: "rect" | "circle"; from: Pt; to: Pt }
  | { type: "lineup"; from: Pt; to: Pt };


const MIN_SCALE = 0.15;
const COMMENT_COLOR = "#facc15";
const MAX_SCALE = 10;

function findObjectId(node: Konva.Node | null, stage: Konva.Stage): string | null {
  let n: Konva.Node | null = node;
  while (n && n !== stage) {
    if (n.hasName("object")) return n.id();
    n = n.getParent();
  }
  return null;
}

function isTransformerPart(node: Konva.Node): boolean {
  let n: Konva.Node | null = node;
  while (n) {
    if (n instanceof Konva.Transformer) return true;
    n = n.getParent();
  }
  return false;
}

/** Read a Konva node's (possibly dragged/transformed) state back into a strat patch. */
function patchFromNode(obj: CanvasObject, node: Konva.Node): ObjectPatch {
  const dx = node.x() / MAP_SIZE;
  const dy = node.y() / MAP_SIZE;
  switch (obj.type) {
    case "stroke":
      node.position({ x: 0, y: 0 });
      return { points: obj.points.map((v, i) => v + (i % 2 === 0 ? dx : dy)) };
    case "line":
    case "arrow":
      node.position({ x: 0, y: 0 });
      return { from: { x: obj.from.x + dx, y: obj.from.y + dy }, to: { x: obj.to.x + dx, y: obj.to.y + dy } };
    case "lineup":
      node.position({ x: 0, y: 0 });
      return { stand: { x: obj.stand.x + dx, y: obj.stand.y + dy }, aim: { x: obj.aim.x + dx, y: obj.aim.y + dy } };
    case "shape": {
      const patch = { x: dx, y: dy, rotation: node.rotation(), w: obj.w * Math.abs(node.scaleX()), h: obj.h * Math.abs(node.scaleY()) };
      node.scale({ x: 1, y: 1 });
      return patch;
    }
    default:
      return { x: dx, y: dy, rotation: node.rotation(), scale: Math.abs(node.scaleX()) };
  }
}

export default function MapCanvas({ readOnly = false }: { readOnly?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const worldRef = useRef<Konva.Group>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const mapImageRef = useRef<Konva.Image>(null);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const stageReady = size.w > 0;
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [marquee, setMarquee] = useState<{ from: Pt; to: Pt } | null>(null);
  /** Live position of an endpoint handle being dragged (committed on drag end). */
  const [override, setOverride] = useState<CanvasObject | null>(null);
  /** Text object being edited in place on the map. */
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);

  const spaceDown = useRef(false);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const pointers = useRef(new Map<number, Pt>());
  const pinch = useRef<{ dist: number; center: Pt } | null>(null);
  const erasing = useRef(false);
  const fitted = useRef(false);

  const strat = useEditor((s) => s.strat);
  const objects = useActiveObjects();
  const phaseIndex = useEditor((s) => s.phaseIndex);
  const animateToken = useEditor((s) => s.animateToken);
  useEffect(() => setEditingTextId(null), [phaseIndex]);
  const selectedIds = useEditor((s) => s.selectedIds);
  const tool = useEditor((s) => s.tool);
  const showCallouts = useEditor((s) => s.showCallouts);
  const showComments = useEditor((s) => s.showComments);
  const flipView = useEditor((s) => s.flipView);
  const mapStyle = useEditor((s) => s.mapStyle);

  const { map } = useMap(strat?.mapUuid);
  const { index: agents } = useAgentIndex();
  const [mapImg] = useImage(map?.displayIcon ?? "", "anonymous");
  const mapSource = useMemo(() => (mapImg ? styledMapImage(mapImg, mapStyle) : undefined), [mapImg, mapStyle]);
  const viewRotation = flipView ? 180 : 0;

  const objectsRef = useRef(objects);
  objectsRef.current = objects;

  // ---------- view: size, fit, zoom ----------

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const scale = (Math.min(w, h) / MAP_SIZE) * 0.96;
    setView({ scale, x: (w - MAP_SIZE * scale) / 2, y: (h - MAP_SIZE * scale) / 2 });
  }, []);

  useEffect(() => {
    if (size.w > 0 && !fitted.current) {
      fitted.current = true;
      fit();
    }
  }, [size, fit]);

  const zoomAt = useCallback((center: Pt, factor: number) => {
    const v = viewRef.current;
    const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, v.scale * factor));
    const k = scale / v.scale;
    setView({ scale, x: center.x - (center.x - v.x) * k, y: center.y - (center.y - v.y) * k });
  }, []);

  // Imperative handle for toolbar / export / autosave thumbnails.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    setCanvasHandle({
      stage,
      fit,
      zoomBy: (f) => {
        const el = containerRef.current;
        if (el) zoomAt({ x: el.clientWidth / 2, y: el.clientHeight / 2 }, f);
      },
      exportPng: (width = MAP_SIZE, mimeType = "image/png") => {
        const tr = trRef.current;
        const img = mapImageRef.current;
        tr?.visible(false);
        const rect = img ? img.getClientRect() : { x: 0, y: 0, width: stage.width(), height: stage.height() };
        const url = stage.toDataURL({ ...rect, pixelRatio: width / rect.width, mimeType, quality: 0.82 });
        tr?.visible(true);
        return url;
      },
    });
    return () => setCanvasHandle(null);
    // The Stage only mounts once the container has a size, so re-run when that happens.
  }, [fit, zoomAt, stageReady]);

  // Space bar = temporary pan.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e)) {
        spaceDown.current = true;
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // ---------- helpers ----------

  const worldPointer = (): Pt | null => {
    const p = worldRef.current?.getRelativePointerPosition();
    return p ? { x: p.x / MAP_SIZE, y: p.y / MAP_SIZE } : null;
  };

  const commitNodes = useCallback((ids: string[]) => {
    const stage = stageRef.current;
    if (!stage) return;
    const byId = new Map(objectsRef.current.map((o) => [o.id, o]));
    const patches: { id: string; patch: ObjectPatch }[] = [];
    for (const id of ids) {
      const node = stage.findOne(`#${id}`);
      const obj = byId.get(id);
      if (node && obj) patches.push({ id, patch: patchFromNode(obj, node) });
    }
    if (patches.length) useEditor.getState().updateObjects(patches);
  }, []);

  const onObjectDragEnd = useCallback(
    (e: Konva.KonvaEventObject<DragEvent>) => {
      const id = e.target.id();
      const sel = useEditor.getState().selectedIds;
      commitNodes(sel.includes(id) ? sel : [id]);
    },
    [commitNodes],
  );

  // Canvas text can't use CSS variables: resolve the page font (Inter) once it has loaded.
  const [fontFamily, setFontFamily] = useState("Inter, system-ui, sans-serif");
  useEffect(() => {
    let alive = true;
    document.fonts.ready.then(() => {
      if (alive) setFontFamily(getComputedStyle(document.body).fontFamily || "Inter, system-ui, sans-serif");
    });
    return () => {
      alive = false;
    };
  }, []);

  const ctx: RenderCtx = useMemo(
    () => ({ map, agents, viewRotation, readOnly, tool, fontFamily, onDragEnd: onObjectDragEnd }),
    [map, agents, viewRotation, readOnly, tool, fontFamily, onObjectDragEnd],
  );

  // ---------- transformer ----------

  useEffect(() => {
    const tr = trRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    const showTr = !readOnly && tool === "select";
    const sel = objects.filter((o) => selectedIds.includes(o.id));
    const nodes = showTr ? sel.map((o) => stage.findOne(`#${o.id}`)).filter((n): n is Konva.Node => !!n) : [];
    tr.nodes(nodes);

    const anyLocked = sel.some((o) => o.locked);
    const allPlaced = sel.length > 0 && sel.every(isPlaced);
    const anyShape = sel.some((o) => o.type === "shape");
    const rotatable = sel.every((o) => {
      if (o.type === "shape" || o.type === "text" || o.type === "icon") return true;
      if (o.type === "ability") {
        const ab = agents.get(o.agentUuid)?.abilities.find((a) => a.slot === o.slot);
        return isDirectional(ab ? getAbilityShape(ab.displayName) : undefined);
      }
      return false;
    });
    tr.rotateEnabled(allPlaced && rotatable && !anyLocked);
    tr.resizeEnabled(allPlaced && !anyLocked);
    tr.keepRatio(!anyShape);
    tr.enabledAnchors(anyShape && sel.length === 1 ? ["top-left", "top-center", "top-right", "middle-right", "middle-left", "bottom-left", "bottom-center", "bottom-right"] : ["top-left", "top-right", "bottom-left", "bottom-right"]);
    tr.getLayer()?.batchDraw();
  }, [selectedIds, objects, tool, readOnly, agents]);

  // ---------- phase playback animation ----------

  const prevPhase = useRef({ index: phaseIndex, token: animateToken, objects });
  useLayoutEffect(() => {
    const prev = prevPhase.current;
    const stage = stageRef.current;
    if (stage && prev.index !== phaseIndex && prev.token !== animateToken) {
      const before = new Map(prev.objects.map((o) => [o.id, o]));
      for (const o of objects) {
        const node = stage.findOne(`#${o.id}`);
        if (!node) continue;
        const old = before.get(o.id);
        if (!old) {
          node.opacity(0);
          new Konva.Tween({ node, duration: 0.45, opacity: 1 }).play();
        } else if (isPlaced(o) && isPlaced(old) && (old.x !== o.x || old.y !== o.y || old.rotation !== o.rotation)) {
          node.position({ x: old.x * MAP_SIZE, y: old.y * MAP_SIZE });
          node.rotation(old.rotation);
          new Konva.Tween({
            node,
            duration: 0.7,
            x: o.x * MAP_SIZE,
            y: o.y * MAP_SIZE,
            rotation: o.rotation,
            easing: Konva.Easings.EaseInOut,
          }).play();
        } else if (JSON.stringify(old) !== JSON.stringify(o)) {
          node.opacity(0.2);
          new Konva.Tween({ node, duration: 0.45, opacity: 1 }).play();
        }
      }
    }
    prevPhase.current = { index: phaseIndex, token: animateToken, objects };
  }, [phaseIndex, animateToken, objects]);

  // ---------- pointer interaction ----------

  const placeAt = (p: Pt, payload: DragPayload) => {
    const s = useEditor.getState();
    if (payload.kind === "agent") {
      s.addObject({ id: newId(), type: "agent", agentUuid: payload.agentUuid, team: s.team, x: p.x, y: p.y, rotation: 0, scale: 1 }, { select: false });
    } else {
      s.addObject(
        {
          id: newId(),
          type: "ability",
          agentUuid: payload.agentUuid,
          slot: payload.slot,
          team: payload.team ?? s.team,
          x: p.x,
          y: p.y,
          // Directional abilities start pointing "up" on screen.
          rotation: s.flipView ? 180 : 0,
          scale: 1,
          showFootprint: true,
        },
        { select: false },
      );
    }
  };

  const eraseAtPointer = () => {
    const stage = stageRef.current;
    const pos = stage?.getPointerPosition();
    if (!stage || !pos) return;
    const hit = stage.getIntersection(pos);
    const id = hit ? findObjectId(hit, stage) : null;
    if (!id) return;
    const obj = objectsRef.current.find((o) => o.id === id);
    if (obj && !obj.locked) useEditor.getState().removeObjects([id]);
  };

  const onPointerDown = (e: Konva.KonvaEventObject<PointerEvent>) => {
    const stage = stageRef.current;
    if (!stage) return;
    const evt = e.evt;
    pointers.current.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });

    if (pointers.current.size === 2) {
      // Second finger: switch to pinch zoom and drop whatever the first finger started.
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      setDraft(null);
      setMarquee(null);
      stage.find(".object").forEach((n) => n.isDragging() && n.stopDrag());
      return;
    }

    const s = useEditor.getState();
    const panTool = s.tool === "pan" || readOnly;
    if (evt.button === 1 || spaceDown.current || panTool) {
      // In read-only mode objects aren't interactive, so any drag pans.
      if (!(panTool && evt.button === 2)) {
        pan.current = { x: evt.clientX, y: evt.clientY };
        setPanning(true);
      }
      return;
    }
    if (evt.button !== 0) return;

    const p = worldPointer();
    if (!p) return;

    // Agents and abilities can be grabbed with any drawing tool: let Konva drag them instead.
    if (s.tool !== "select" && s.tool !== "eraser") {
      const hitId = findObjectId(e.target, stage);
      const hit = hitId ? objectsRef.current.find((o) => o.id === hitId) : undefined;
      if (hit && canDrag(hit, { readOnly, tool: s.tool })) return;
    }

    switch (s.tool) {
      case "select": {
        if (isTransformerPart(e.target)) return;
        const id = findObjectId(e.target, stage);
        if (id) {
          if (evt.shiftKey) s.select(s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id]);
          else if (!s.selectedIds.includes(id)) s.select([id]);
        } else if (evt.shiftKey) {
          // Shift + drag on empty space: box-select.
          const sp = stage.getRelativePointerPosition();
          if (sp) setMarquee({ from: sp, to: sp });
        } else {
          // Drag on empty space: move around the map. (A plain click still clears the selection.)
          s.select([]);
          pan.current = { x: evt.clientX, y: evt.clientY };
          setPanning(true);
        }
        return;
      }
      case "pen":
        setDraft({ type: "stroke", points: [p.x, p.y] });
        return;
      case "line":
      case "arrow":
      case "rect":
      case "circle":
      case "lineup":
        setDraft({ type: s.tool, from: p, to: p });
        return;
      case "text": {
        const id = newId();
        s.addObject({ id, type: "text", text: "Text", color: s.color, fontSize: 22, x: p.x, y: p.y, rotation: 0, scale: 1 });
        s.setTool("select");
        s.select([id]);
        setEditingTextId(id);
        return;
      }
      case "comment": {
        const id = newId();
        s.addObject({ id, type: "comment", text: "", color: COMMENT_COLOR, author: s.authorName || undefined, createdAt: Date.now(), x: p.x, y: p.y, rotation: 0, scale: 1 });
        s.setTool("select");
        s.select([id]);
        setEditingCommentId(id);
        return;
      }
      case "icon":
        s.addObject({ id: newId(), type: "icon", icon: s.iconKind, color: s.color, x: p.x, y: p.y, rotation: 0, scale: 1 }, { select: false });
        return;
      case "eraser":
        erasing.current = true;
        eraseAtPointer();
        return;
    }
  };

  const onPointerMove = (e: Konva.KonvaEventObject<PointerEvent>) => {
    const evt = e.evt;
    if (pointers.current.has(evt.pointerId)) pointers.current.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });

    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const rect = containerRef.current!.getBoundingClientRect();
      const local = { x: center.x - rect.left, y: center.y - rect.top };
      const v = viewRef.current;
      setView({ ...v, x: v.x + center.x - pinch.current.center.x, y: v.y + center.y - pinch.current.center.y });
      viewRef.current = { ...v, x: v.x + center.x - pinch.current.center.x, y: v.y + center.y - pinch.current.center.y };
      zoomAt(local, dist / pinch.current.dist);
      pinch.current = { dist, center };
      return;
    }

    if (pan.current) {
      const v = viewRef.current;
      setView({ ...v, x: v.x + evt.clientX - pan.current.x, y: v.y + evt.clientY - pan.current.y });
      pan.current = { x: evt.clientX, y: evt.clientY };
      return;
    }

    if (erasing.current) {
      eraseAtPointer();
      return;
    }

    if (marquee) {
      const sp = stageRef.current?.getRelativePointerPosition();
      if (sp) setMarquee({ ...marquee, to: sp });
      return;
    }

    if (!draft) return;
    const p = worldPointer();
    if (!p) return;
    if (draft.type === "stroke") {
      const n = draft.points.length;
      const minStep = 2 / MAP_SIZE;
      if (Math.hypot(p.x - draft.points[n - 2], p.y - draft.points[n - 1]) < minStep) return;
      setDraft({ ...draft, points: [...draft.points, p.x, p.y] });
    } else {
      setDraft({ ...draft, to: p });
    }
  };

  const onPointerUp = (e: Konva.KonvaEventObject<PointerEvent>) => {
    pointers.current.delete(e.evt.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    pan.current = null;
    setPanning(false);
    erasing.current = false;

    const s = useEditor.getState();

    if (marquee) {
      const stage = stageRef.current!;
      const box = {
        x: Math.min(marquee.from.x, marquee.to.x),
        y: Math.min(marquee.from.y, marquee.to.y),
        width: Math.abs(marquee.to.x - marquee.from.x),
        height: Math.abs(marquee.to.y - marquee.from.y),
      };
      setMarquee(null);
      if (box.width * view.scale > 4 || box.height * view.scale > 4) {
        const hits = objectsRef.current
          .filter((o) => {
            const node = stage.findOne(`#${o.id}`);
            return node && Konva.Util.haveIntersection(box, node.getClientRect({ relativeTo: stage }));
          })
          .map((o) => o.id);
        s.select(e.evt.shiftKey ? [...new Set([...s.selectedIds, ...hits])] : hits);
      }
      return;
    }

    if (!draft) return;
    setDraft(null);
    const style = { color: s.color, width: s.strokeWidth, dashed: s.dashed };
    if (draft.type === "stroke") {
      if (draft.points.length >= 4) s.addObject({ id: newId(), type: "stroke", points: draft.points, ...style }, { select: false });
      return;
    }
    const { from, to } = draft;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (dist < 0.006) return;
    if (draft.type === "line" || draft.type === "arrow") {
      s.addObject({ id: newId(), type: draft.type, from, to, ...style }, { select: false });
    } else if (draft.type === "lineup") {
      const id = newId();
      s.addObject({ id, type: "lineup", stand: from, aim: to, title: "", notes: "", color: s.color });
      s.setTool("select");
      s.select([id]);
    } else {
      let w = Math.abs(to.x - from.x);
      let h = Math.abs(to.y - from.y);
      if (e.evt.shiftKey) w = h = Math.max(w, h);
      s.addObject(
        {
          id: newId(),
          type: "shape",
          shape: draft.type,
          x: from.x + (Math.sign(to.x - from.x) * w) / 2,
          y: from.y + (Math.sign(to.y - from.y) * h) / 2,
          w,
          h,
          rotation: 0,
          scale: 1,
          fill: false,
          ...style,
        },
        { select: false },
      );
    }
  };

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const pos = stageRef.current?.getPointerPosition();
    if (!pos) return;
    const intensity = e.evt.ctrlKey ? 0.02 : 0.0015; // trackpad pinch arrives as ctrl+wheel
    zoomAt(pos, Math.exp(-e.evt.deltaY * intensity));
  };

  const onDblClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = stageRef.current;
    if (!stage || readOnly) return;
    const id = findObjectId(e.target, stage);
    const obj = id ? objectsRef.current.find((o) => o.id === id) : undefined;
    if (id && obj?.type === "text" && !obj.locked) setEditingTextId(id);
    if (id && obj?.type === "comment" && !obj.locked) setEditingCommentId(id);
    // Lineup fields live in the Properties tab; focus them there if it is open.
    if (id && obj?.type === "lineup") requestTextEdit(id);
    // Double-click an ability to hide its area of effect; again to show it.
    if (id && obj?.type === "ability") {
      const ab = agents.get(obj.agentUuid)?.abilities.find((a) => a.slot === obj.slot);
      if (ab && getAbilityShape(ab.displayName)) useEditor.getState().updateObject(id, { showFootprint: !obj.showFootprint });
    }
  };

  // HTML drag-and-drop from the agent/ability panels.
  const onDrop = (e: React.DragEvent) => {
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw || readOnly) return;
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    stage.setPointersPositions(e.nativeEvent);
    const p = worldPointer();
    if (p) placeAt(p, JSON.parse(raw) as DragPayload);
  };

  // ---------- endpoint handles (single selected line / arrow / lineup) ----------

  const single = selectedIds.length === 1 ? objects.find((o) => o.id === selectedIds[0]) : undefined;
  const editable = !readOnly && tool === "select" && single && !single.locked && (single.type === "line" || single.type === "arrow" || single.type === "lineup") ? single : undefined;
  const handleObj = (override && editable && override.id === editable.id ? override : editable) as LineObject | LineupObject | undefined;

  const endpointHandles = () => {
    if (!handleObj) return null;
    const isLineup = handleObj.type === "lineup";
    const a = isLineup ? handleObj.stand : handleObj.from;
    const b = isLineup ? handleObj.aim : handleObj.to;
    const keys = isLineup ? (["stand", "aim"] as const) : (["from", "to"] as const);
    const r = 7 / view.scale;
    return [a, b].map((pt, i) => (
      <Circle
        key={keys[i]}
        x={pt.x * MAP_SIZE}
        y={pt.y * MAP_SIZE}
        radius={r}
        fill="white"
        stroke="#0ea5e9"
        strokeWidth={2 / view.scale}
        draggable
        onDragMove={(ev) => {
          const np = { x: ev.target.x() / MAP_SIZE, y: ev.target.y() / MAP_SIZE };
          setOverride({ ...handleObj, [keys[i]]: np } as CanvasObject);
        }}
        onDragEnd={(ev) => {
          const np = { x: ev.target.x() / MAP_SIZE, y: ev.target.y() / MAP_SIZE };
          setOverride(null);
          useEditor.getState().updateObject(handleObj.id, { [keys[i]]: np });
        }}
      />
    ));
  };

  // ---------- render ----------

  const withOverride = override ? objects.map((o) => (o.id === override.id ? override : o)) : objects;
  const visible = showComments ? withOverride : withOverride.filter((o) => o.type !== "comment");
  // Two layers: drawings (boxes, lines, pen, text, markers, lineups) first, then agents, abilities
  // and comments on top, so a box drawn around an agent never covers it or steals its drag.
  // Bring forward / send backward still order objects within each layer.
  const rendered = [...visible.filter((o) => !isGrabbable(o)), ...visible.filter(isGrabbable)];
  const cursor = panning
    ? "grabbing"
    : readOnly || tool === "pan"
      ? "grab"
      : tool === "select"
        ? "default"
        : tool === "eraser"
          ? "not-allowed"
          : tool === "text"
            ? "text"
            : tool === "comment"
              ? "copy"
            : "crosshair";

  const callouts = useMemo(() => {
    if (!map?.callouts) return [];
    return map.callouts.map((c) => {
      const p = gameToMap(c.location, map);
      const prefix = ["A", "B", "C"].includes(c.superRegionName) && c.regionName !== c.superRegionName ? `${c.superRegionName} ` : "";
      return { key: `${c.superRegionName}-${c.regionName}-${p.x}`, x: p.x * MAP_SIZE, y: p.y * MAP_SIZE, text: prefix + c.regionName };
    });
  }, [map]);

  const draftNode = () => {
    if (!draft) return null;
    const s = useEditor.getState();
    const dash = s.dashed ? [s.strokeWidth * 2.5, s.strokeWidth * 2] : undefined;
    const px = (p: Pt) => [p.x * MAP_SIZE, p.y * MAP_SIZE];
    switch (draft.type) {
      case "stroke":
        return <Line points={draft.points.map((v) => v * MAP_SIZE)} stroke={s.color} strokeWidth={s.strokeWidth} dash={dash} tension={0.4} lineCap="round" lineJoin="round" />;
      case "line":
        return <Line points={[...px(draft.from), ...px(draft.to)]} stroke={s.color} strokeWidth={s.strokeWidth} dash={dash} lineCap="round" />;
      case "arrow":
        return <Arrow points={[...px(draft.from), ...px(draft.to)]} stroke={s.color} fill={s.color} strokeWidth={s.strokeWidth} dash={dash} pointerLength={s.strokeWidth * 3 + 4} pointerWidth={s.strokeWidth * 3 + 4} />;
      case "lineup":
        return (
          <Group>
            <Line points={[...px(draft.from), ...px(draft.to)]} stroke={s.color} strokeWidth={2} dash={[6, 5]} />
            <Circle x={draft.from.x * MAP_SIZE} y={draft.from.y * MAP_SIZE} radius={10} stroke={s.color} strokeWidth={2.5} />
            <Circle x={draft.to.x * MAP_SIZE} y={draft.to.y * MAP_SIZE} radius={8} stroke={s.color} strokeWidth={2} />
          </Group>
        );
      case "rect":
      case "circle": {
        const x = Math.min(draft.from.x, draft.to.x) * MAP_SIZE;
        const y = Math.min(draft.from.y, draft.to.y) * MAP_SIZE;
        const w = Math.abs(draft.to.x - draft.from.x) * MAP_SIZE;
        const h = Math.abs(draft.to.y - draft.from.y) * MAP_SIZE;
        return draft.type === "rect" ? (
          <Rect x={x} y={y} width={w} height={h} stroke={s.color} strokeWidth={s.strokeWidth} dash={dash} cornerRadius={4} />
        ) : (
          <Ellipse x={x + w / 2} y={y + h / 2} radiusX={w / 2} radiusY={h / 2} stroke={s.color} strokeWidth={s.strokeWidth} dash={dash} />
        );
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      style={{ cursor, touchAction: "none" }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) e.preventDefault();
      }}
      onDrop={onDrop}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="map-canvas"
    >
      {size.w > 0 && (
        <Stage
          ref={stageRef}
          width={size.w}
          height={size.h}
          scaleX={view.scale}
          scaleY={view.scale}
          x={view.x}
          y={view.y}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          onDblClick={onDblClick}
          onDblTap={onDblClick as never}
        >
          <Layer>
            <Group ref={worldRef} x={MAP_SIZE / 2} y={MAP_SIZE / 2} offsetX={MAP_SIZE / 2} offsetY={MAP_SIZE / 2} rotation={viewRotation}>
              <Rect width={MAP_SIZE} height={MAP_SIZE} fill="#0d121a" cornerRadius={12} listening={false} />
              {mapSource ? <KImage ref={mapImageRef} image={mapSource} width={MAP_SIZE} height={MAP_SIZE} /> : <Rect ref={mapImageRef as never} width={MAP_SIZE} height={MAP_SIZE} listening={false} />}
              {showCallouts &&
                callouts.map((c) => (
                  <Text
                    key={c.key}
                    x={c.x}
                    y={c.y}
                    text={c.text}
                    width={140}
                    offsetX={70}
                    offsetY={6}
                    align="center"
                    fontSize={12}
                    fontFamily={fontFamily}
                    fontStyle="600"
                    fill="#e2e8f0"
                    opacity={0.75}
                    stroke="#020617"
                    strokeWidth={3}
                    fillAfterStrokeEnabled
                    rotation={-viewRotation}
                    listening={false}
                  />
                ))}
              {rendered.map((o) => (
                <ObjectNode key={o.id} obj={o} ctx={ctx} />
              ))}
              {draftNode()}
              {endpointHandles()}
            </Group>
            <Transformer
              ref={trRef}
              rotateAnchorOffset={24}
              anchorSize={9}
              anchorCornerRadius={2}
              borderStroke="#0ea5e9"
              anchorStroke="#0ea5e9"
              ignoreStroke
              flipEnabled={false}
              boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 8 || Math.abs(newBox.height) < 8 ? oldBox : newBox)}
              onTransformEnd={() => commitNodes(useEditor.getState().selectedIds)}
            />
            {marquee && (
              <Rect
                x={Math.min(marquee.from.x, marquee.to.x)}
                y={Math.min(marquee.from.y, marquee.to.y)}
                width={Math.abs(marquee.to.x - marquee.from.x)}
                height={Math.abs(marquee.to.y - marquee.from.y)}
                fill="rgba(14,165,233,0.12)"
                stroke="#0ea5e9"
                strokeWidth={1 / view.scale}
                listening={false}
              />
            )}
          </Layer>
        </Stage>
      )}
      {editingTextId && stageRef.current && (() => {
        const t = objects.find((o) => o.id === editingTextId);
        return t?.type === "text" ? (
          <InlineTextEditor key={t.id} stage={stageRef.current} obj={t} viewScale={view.scale} onClose={() => setEditingTextId(null)} />
        ) : null;
      })()}
      {editingCommentId && showComments && stageRef.current && (() => {
        const c = objects.find((o) => o.id === editingCommentId);
        return c?.type === "comment" ? (
          <CommentEditor key={c.id} stage={stageRef.current} obj={c} viewScale={view.scale} onClose={() => setEditingCommentId(null)} />
        ) : null;
      })()}
    </div>
  );
}
