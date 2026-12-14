"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type Konva from "konva";
import type { TextObject } from "@/lib/strat/schema";
import { useEditor } from "@/lib/strat/store";

/**
 * Edit a text object in place: an HTML textarea laid over the (hidden) Konva text node.
 * Enter or clicking away saves, Shift+Enter adds a line, Esc cancels. Saving an empty text deletes it.
 */
export function InlineTextEditor({
  stage,
  obj,
  viewScale,
  onClose,
}: {
  stage: Konva.Stage;
  obj: TextObject;
  viewScale: number;
  onClose: () => void;
}) {
  const [value, setValue] = useState(obj.text);
  const [center, setCenter] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);

  // Measure the text node (before hiding it), then hide it while the textarea stands in for it.
  useLayoutEffect(() => {
    let node: Konva.Node | undefined;
    let frame = 0;
    // A freshly created text may not be in the Konva tree yet: retry on the next frames.
    const attach = (tries: number) => {
      node = stage.findOne(`#${obj.id}`);
      if (!node) {
        if (tries > 0) frame = requestAnimationFrame(() => attach(tries - 1));
        return;
      }
      node.visible(true);
      const r = node.getClientRect();
      setCenter({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
      node.visible(false);
      node.getLayer()?.batchDraw();
    };
    attach(10);
    return () => {
      cancelAnimationFrame(frame);
      if (node) {
        node.visible(true);
        node.getLayer()?.batchDraw();
      }
    };
  }, [stage, obj.id, obj.x, obj.y, viewScale]);

  // Focus after the click that opened the editor has finished: the browser's default mousedown
  // handling would otherwise move focus back to the page and close the editor immediately.
  const ready = useRef(false);
  useEffect(() => {
    if (!center) return;
    const t = setTimeout(() => {
      ready.current = true;
      ref.current?.focus();
      ref.current?.select();
    }, 0);
    return () => clearTimeout(t);
  }, [center === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const s = useEditor.getState();
    if (save) {
      if (!value.trim()) s.removeObjects([obj.id]);
      else if (value !== obj.text) s.updateObject(obj.id, { text: value });
    }
    onClose();
  };

  if (!center) return null;
  const lines = value.split("\n");
  const fontSize = obj.fontSize * obj.scale * viewScale;

  return (
    <textarea
      ref={ref}
      aria-label="Edit text"
      data-testid="inline-text-editor"
      value={value}
      rows={lines.length}
      cols={Math.max(4, ...lines.map((l) => l.length + 1))}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => ready.current && finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute z-30 -translate-x-1/2 -translate-y-1/2 resize-none overflow-hidden rounded-md border border-primary bg-black/60 px-1 text-center leading-[1.15] font-bold outline-none"
      style={{ left: center.x, top: center.y, fontSize, color: obj.color }}
    />
  );
}
