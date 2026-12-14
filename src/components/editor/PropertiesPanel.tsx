"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, Copy, ImageUp, Lock, LockOpen, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAgentIndex } from "@/lib/game/api";
import { getAbilityShape } from "@/lib/game/abilityShapes";
import { SLOT_ORDER } from "@/lib/game/types";
import { newId } from "@/lib/strat/factory";
import { ICON_KINDS, type CanvasObject, type LineupObject } from "@/lib/strat/schema";
import { useActiveObjects, useEditor, type ObjectPatch } from "@/lib/strat/store";
import { getRepository } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { consumeTextEdit } from "./canvas/canvasHandle";
import { MARKER_ICONS } from "./canvas/iconImages";
import { TEAM_COLORS } from "./canvas/objects/common";
import { AgentAbilities } from "./AgentAbilities";
import { CommittedInput, CommittedTextarea } from "./CommittedField";
import { ColorSwatches, StyleControls } from "./StyleControls";

const TYPE_LABEL: Record<CanvasObject["type"], string> = {
  agent: "Agent",
  ability: "Ability",
  stroke: "Drawing",
  line: "Line",
  arrow: "Arrow",
  shape: "Shape",
  text: "Text",
  icon: "Marker",
  lineup: "Lineup",
  comment: "Comment",
};

function hasColor(o: CanvasObject): o is Extract<CanvasObject, { color: string }> {
  return "color" in o;
}
function hasStroke(o: CanvasObject): o is Extract<CanvasObject, { width: number; dashed: boolean }> {
  return o.type === "stroke" || o.type === "line" || o.type === "arrow" || o.type === "shape";
}

export function PropertiesPanel() {
  const objects = useActiveObjects();
  const selectedIds = useEditor((s) => s.selectedIds);
  const readOnly = useEditor((s) => s.readOnly);
  const s = useEditor.getState;
  const selected = objects.filter((o) => selectedIds.includes(o.id));

  if (readOnly) return null;

  if (selected.length === 0) {
    return (
      <div className="space-y-4">
        <div>
          <p className="text-sm font-semibold">Drawing style</p>
          <p className="text-xs text-muted-foreground">Used for new lines, shapes, text and markers.</p>
        </div>
        <StyleControls />
        <Shortcuts />
      </div>
    );
  }

  const ids = selected.map((o) => o.id);
  const patchAll = (patch: ObjectPatch, filter: (o: CanvasObject) => boolean = () => true) =>
    s().updateObjects(selected.filter(filter).map((o) => ({ id: o.id, patch })));
  const first = selected[0];
  const allLocked = selected.every((o) => o.locked);
  const kinds = [...new Set(selected.map((o) => TYPE_LABEL[o.type]))];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          {selected.length === 1 ? TYPE_LABEL[first.type] : `${selected.length} objects`}
          {selected.length > 1 && <span className="ml-1 font-normal text-muted-foreground">({kinds.join(", ")})</span>}
        </p>
        <Button variant="ghost" size="icon-sm" aria-label="Clear selection" onClick={() => s().select([])}>
          <X />
        </Button>
      </div>

      {/* Object-specific fields (single selection) */}
      {selected.length === 1 && <SingleFields obj={first} />}

      {/* Shared fields */}
      {selected.some(hasColor) && (
        <Field label="Colour">
          <ColorSwatches
            value={(selected.find(hasColor) as { color: string }).color}
            onChange={(color) => {
              patchAll({ color }, hasColor);
              s().set("color", color);
            }}
          />
        </Field>
      )}
      {selected.some(hasStroke) && (
        <>
          <Field label={`Stroke width: ${(selected.find(hasStroke) as { width: number }).width}px`}>
            <Slider min={1} max={14} step={1} value={[(selected.find(hasStroke) as { width: number }).width]} onValueChange={([width]) => patchAll({ width }, hasStroke)} />
          </Field>
          <Check label="Dashed" checked={(selected.find(hasStroke) as { dashed: boolean }).dashed} onChange={(dashed) => patchAll({ dashed }, hasStroke)} />
        </>
      )}
      {selected.some((o) => o.type === "agent" || o.type === "ability") && (
        <Field label="Team">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm">
            {(["ally", "enemy"] as const).map((t) => {
              const on = selected.every((o) => !("team" in o) || o.team === t);
              return (
                <button key={t} type="button" onClick={() => patchAll({ team: t }, (o) => "team" in o)} className={cn("flex items-center justify-center gap-2 rounded-md py-1 capitalize", on ? "bg-background shadow" : "text-muted-foreground")}>
                  <span className="size-2 rounded-full" style={{ background: TEAM_COLORS[t] }} />
                  {t}
                </button>
              );
            })}
          </div>
        </Field>
      )}

      {/* Actions */}
      <div className="grid grid-cols-4 gap-1">
        <IconAction label="Duplicate (Ctrl+D)" onClick={() => s().duplicateObjects(ids)}>
          <Copy />
        </IconAction>
        <IconAction label={allLocked ? "Unlock" : "Lock"} onClick={() => s().toggleLock(ids)}>
          {allLocked ? <LockOpen /> : <Lock />}
        </IconAction>
        <IconAction label="Bring forward (])" onClick={() => s().reorderObjects(ids, "forward")}>
          <ChevronUp />
        </IconAction>
        <IconAction label="Send backward ([)" onClick={() => s().reorderObjects(ids, "backward")}>
          <ChevronDown />
        </IconAction>
        <IconAction label="Bring to front (Shift+])" onClick={() => s().reorderObjects(ids, "front")}>
          <ArrowUpToLine />
        </IconAction>
        <IconAction label="Send to back (Shift+[)" onClick={() => s().reorderObjects(ids, "back")}>
          <ArrowDownToLine />
        </IconAction>
        <Button
          variant="destructive"
          size="sm"
          className="col-span-2 h-9"
          onClick={() => s().removeObjects(selected.filter((o) => !o.locked).map((o) => o.id))}
        >
          <Trash2 /> Delete
        </Button>
      </div>
      {allLocked && <p className="text-xs text-muted-foreground">Locked objects can&apos;t be moved, resized or deleted.</p>}
    </div>
  );
}

function SingleFields({ obj }: { obj: CanvasObject }) {
  const update = (patch: ObjectPatch) => useEditor.getState().updateObject(obj.id, patch);
  const { index } = useAgentIndex();
  const textRef = useRef<HTMLTextAreaElement>(null);

  // Double-clicking text on the map (or creating it) focuses the text box.
  useEffect(() => {
    const focus = () => setTimeout(() => textRef.current?.select(), 30);
    if (consumeTextEdit(obj.id)) focus();
    const onEdit = (e: Event) => {
      if ((e as CustomEvent).detail === obj.id && consumeTextEdit(obj.id)) focus();
    };
    window.addEventListener("exo:edit-text", onEdit);
    return () => window.removeEventListener("exo:edit-text", onEdit);
  }, [obj.id]);

  switch (obj.type) {
    case "agent": {
      const agent = index.get(obj.agentUuid);
      return (
        <>
          <p className="text-sm text-muted-foreground">{agent?.displayName ?? "Unknown agent"}</p>
          <Field label="Label (e.g. player name)">
            <CommittedInput value={obj.label ?? ""} maxLength={24} onCommit={(label) => update({ label })} placeholder="Optional" />
          </Field>
          {agent && (
            <Field label="Utility (drag onto the map)">
              <AgentAbilities agent={agent} team={obj.team} />
            </Field>
          )}
        </>
      );
    }
    case "ability": {
      const ab = index.get(obj.agentUuid)?.abilities.find((a) => a.slot === obj.slot);
      const shape = ab ? getAbilityShape(ab.displayName) : undefined;
      return (
        <>
          <p className="text-sm text-muted-foreground">
            {index.get(obj.agentUuid)?.displayName}: {ab?.displayName}
          </p>
          {shape ? (
            <>
              <Check label="Show area of effect" checked={obj.showFootprint} onChange={(showFootprint) => update({ showFootprint })} />
              <p className="text-xs text-muted-foreground">Sizes are approximate. Drag the corner handles to resize{shape.kind !== "circle" ? " and the top handle to rotate" : ""}. Double-click it on the map to hide or show the area.</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">No area preset for this ability, so it shows as an icon.</p>
          )}
        </>
      );
    }
    case "text":
      return (
        <>
          <Field label="Text">
            <CommittedTextarea ref={textRef} rows={3} value={obj.text} onCommit={(text) => update({ text })} />
          </Field>
          <Field label={`Font size: ${obj.fontSize}`}>
            <Slider min={10} max={72} step={1} value={[obj.fontSize]} onValueChange={([fontSize]) => update({ fontSize })} />
          </Field>
        </>
      );
    case "shape":
      return <Check label="Filled" checked={obj.fill} onChange={(fill) => update({ fill })} />;
    case "icon":
      return (
        <Field label="Marker">
          <Select value={obj.icon} onValueChange={(icon) => update({ icon })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ICON_KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {MARKER_ICONS[k].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      );
    case "comment":
      return (
        <>
          <p className="text-xs text-muted-foreground">
            {obj.author ? `By ${obj.author}` : "Comment"}
            {obj.createdAt ? ` · ${new Date(obj.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : ""}
          </p>
          <Field label="Comment">
            <CommittedTextarea ref={textRef} rows={3} maxLength={500} value={obj.text} placeholder="Write a comment…" onCommit={(text) => update({ text })} />
          </Field>
          <p className="text-xs text-muted-foreground">Drag the comment to move it (with any tool except Pan and Eraser). Double-click it to edit it there. Hide or show all comments with the speech-bubble button in the top bar.</p>
        </>
      );
    case "lineup":
      return <LineupFields obj={obj} update={update} titleRef={textRef} />;
    default:
      return null;
  }
}

function LineupFields({ obj, update, titleRef }: { obj: LineupObject; update: (p: ObjectPatch) => void; titleRef: React.RefObject<HTMLTextAreaElement | null> }) {
  const { data: agentList } = useAgentIndex();
  const agent = agentList?.find((a) => a.uuid === obj.agentUuid);
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    if (obj.imageId) {
      getRepository()
        .getImage(obj.imageId)
        .then((blob) => {
          if (blob && !cancelled) {
            url = URL.createObjectURL(blob);
            setPreview(url);
          }
        });
    } else setPreview(null);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [obj.imageId]);

  const onUpload = async (file: File) => {
    const id = newId();
    await getRepository().putImage(id, await downscale(file));
    update({ imageId: id });
  };

  // External image URLs are no longer shown: the site's security policy only loads images from
  // the team's own storage (a remote image would also reveal viewers' IP addresses).
  const shown = preview;

  return (
    <>
      <Field label="Title">
        <CommittedTextarea ref={titleRef} rows={1} value={obj.title} placeholder="e.g. A Main smoke from spawn" onCommit={(title) => update({ title })} className="min-h-9" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Agent">
          <Select value={obj.agentUuid ?? ""} onValueChange={(agentUuid) => update({ agentUuid, slot: undefined })}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Agent" />
            </SelectTrigger>
            <SelectContent>
              {agentList?.map((a) => (
                <SelectItem key={a.uuid} value={a.uuid}>
                  {a.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Ability">
          <Select value={obj.slot ?? ""} onValueChange={(slot) => update({ slot })} disabled={!agent}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Ability" />
            </SelectTrigger>
            <SelectContent>
              {SLOT_ORDER.map((slot) => {
                const ab = agent?.abilities.find((a) => a.slot === slot);
                return ab ? (
                  <SelectItem key={slot} value={slot}>
                    {ab.displayName}
                  </SelectItem>
                ) : null;
              })}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="How to throw it">
        <CommittedTextarea rows={3} value={obj.notes} placeholder="Stand in the corner, aim at the antenna tip, jump-throw." onCommit={(notes) => update({ notes })} />
      </Field>
      <Field label="Screenshot">
        {shown ? (
          <div className="relative overflow-hidden rounded-md border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shown} alt="Lineup screenshot" className="max-h-48 w-full object-cover" />
            <Button size="icon-xs" variant="secondary" className="absolute top-1 right-1" aria-label="Remove screenshot" onClick={() => update({ imageId: undefined, imageUrl: undefined })}>
              <X />
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <Button variant="outline" size="sm" className="w-full" onClick={() => fileRef.current?.click()}>
              <ImageUp /> Upload image
            </Button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onUpload(f);
            e.target.value = "";
          }}
        />
        {obj.imageId && <p className="mt-1 text-xs text-muted-foreground">Visible to your team. Included in JSON exports, not in public links.</p>}
      </Field>
    </>
  );
}

/** Keep uploads small: longest side 1280px, JPEG. */
async function downscale(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="accent-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button variant="outline" size="icon" className="h-9 w-full" aria-label={label} title={label} onClick={onClick}>
      {children}
    </Button>
  );
}

function Shortcuts() {
  const rows: [string, string][] = [
    ["V H P L A R O T M U C E", "Tools"],
    ["Drag empty map", "Move around (Select tool)"],
    ["Space + drag", "Move around (any tool)"],
    ["Shift + drag", "Box-select"],
    ["Wheel / pinch", "Zoom"],
    ["F", "Fit map"],
    ["← →", "Previous / next phase"],
    ["Enter", "Play phases"],
    ["Ctrl+Z / Ctrl+Shift+Z", "Undo / redo"],
    ["Ctrl+D", "Duplicate"],
    ["Double-click ability", "Hide / show its area"],
    ["Del", "Delete"],
    ["X", "Switch ally / enemy"],
    ["Esc", "Back to select"],
  ];
  return (
    <div className="space-y-1.5 border-t pt-3">
      <p className="text-xs font-medium text-muted-foreground">Shortcuts</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt>
              <kbd className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">{k}</kbd>
            </dt>
            <dd className="text-muted-foreground">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
