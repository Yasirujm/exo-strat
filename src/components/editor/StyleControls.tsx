"use client";

import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { PALETTE, useEditor } from "@/lib/strat/store";
import { cn } from "@/lib/utils";

export function ColorSwatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {PALETTE.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Colour ${c}`}
          onClick={() => onChange(c)}
          className={cn("size-6 rounded-full ring-offset-2 ring-offset-popover transition", value.toLowerCase() === c ? "ring-2 ring-primary" : "ring-1 ring-white/20 hover:scale-110")}
          style={{ background: c }}
        />
      ))}
      <label className="relative size-6 cursor-pointer overflow-hidden rounded-full ring-1 ring-white/20" title="Custom colour">
        <span className="absolute inset-0 bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" />
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 opacity-0" />
      </label>
    </div>
  );
}

/** Default style for new drawings (colour, stroke width, dashed). */
export function StyleControls() {
  const color = useEditor((s) => s.color);
  const strokeWidth = useEditor((s) => s.strokeWidth);
  const dashed = useEditor((s) => s.dashed);
  const set = useEditor((s) => s.set);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">Colour</Label>
        <ColorSwatches value={color} onChange={(c) => set("color", c)} />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">Stroke width: {strokeWidth}px</Label>
        <Slider min={1} max={14} step={1} value={[strokeWidth]} onValueChange={([v]) => set("strokeWidth", v)} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="accent-primary" checked={dashed} onChange={(e) => set("dashed", e.target.checked)} />
        Dashed lines
      </label>
    </div>
  );
}
