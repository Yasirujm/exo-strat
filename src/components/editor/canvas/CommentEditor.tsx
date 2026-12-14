"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type Konva from "konva";
import type { CommentObject } from "@/lib/strat/schema";
import { useEditor } from "@/lib/strat/store";

/**
 * Write or edit a comment in place: an HTML card above the comment's pin, standing in for the
 * (hidden) Konva bubble. Enter or clicking away saves, Shift+Enter adds a line, Esc cancels.
 * Saving an empty comment deletes it.
 */
export function CommentEditor({ stage, obj, viewScale, onClose }: { stage: Konva.Stage; obj: CommentObject; viewScale: number; onClose: () => void }) {
  const [value, setValue] = useState(obj.text);
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const ready = useRef(false);

  // Find the pin on screen, then hide the Konva comment while the card stands in for it.
  useLayoutEffect(() => {
    let node: Konva.Node | undefined;
    let frame = 0;
    const attach = (tries: number) => {
      node = stage.findOne(`#${obj.id}`);
      if (!node) {
        if (tries > 0) frame = requestAnimationFrame(() => attach(tries - 1));
        return;
      }
      setPin(node.getAbsolutePosition());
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

  // Focus once the click that opened the editor has finished (see InlineTextEditor).
  useEffect(() => {
    if (!pin) return;
    const t = setTimeout(() => {
      ready.current = true;
      ref.current?.focus();
      ref.current?.select();
    }, 0);
    return () => clearTimeout(t);
  }, [pin === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const s = useEditor.getState();
    const text = value.trim();
    if (save && !text) s.removeObjects([obj.id]);
    else if (save && text !== obj.text) s.updateObject(obj.id, { text });
    else if (!save && !obj.text.trim()) s.removeObjects([obj.id]); // cancelling a brand-new comment
    onClose();
  };

  if (!pin) return null;

  return (
    <div
      className="absolute z-30 w-60 -translate-x-1/2 -translate-y-full rounded-lg border bg-card p-2 shadow-xl"
      style={{ left: pin.x, top: pin.y - 14, borderColor: obj.color }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {obj.author && (
        <p className="mb-1 truncate text-[11px] font-semibold" style={{ color: obj.color }}>
          {obj.author}
        </p>
      )}
      <textarea
        ref={ref}
        aria-label="Comment"
        data-testid="comment-editor"
        value={value}
        rows={3}
        maxLength={500}
        placeholder="Write a comment…"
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
        className="w-full resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
      <p className="text-[10px] text-muted-foreground">Enter to save · Shift+Enter new line · Esc to cancel</p>
    </div>
  );
}
