"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEditor } from "@/lib/strat/store";
import { cn } from "@/lib/utils";

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-notes">
      <ReactMarkdown
        components={{
          a: (props) => <a {...props} target="_blank" rel="noreferrer noopener" />,
          img: () => null,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

function MarkdownField({ label, value, onChange, placeholder, readOnly }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; readOnly: boolean }) {
  const [mode, setMode] = useState<"write" | "preview">(readOnly ? "preview" : "write");
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">{label}</Label>
        {!readOnly && (
          <div className="flex gap-0.5 rounded-md bg-muted p-0.5 text-[11px]">
            {(["write", "preview"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={cn("rounded px-1.5 py-0.5 capitalize", mode === m ? "bg-background" : "text-muted-foreground")}>
                {m}
              </button>
            ))}
          </div>
        )}
      </div>
      {mode === "write" && !readOnly ? (
        <Textarea rows={6} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="font-mono text-xs" />
      ) : value.trim() ? (
        <div className="rounded-md border bg-background/40 p-2.5">
          <Markdown>{value}</Markdown>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">No notes.</p>
      )}
    </div>
  );
}

export function NotesPanel() {
  const strat = useEditor((s) => s.strat);
  const phaseIndex = useEditor((s) => s.phaseIndex);
  const readOnly = useEditor((s) => s.readOnly);
  const st = useEditor.getState;
  const [tagDraft, setTagDraft] = useState("");
  if (!strat) return null;
  const phase = strat.phases[phaseIndex];

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase();
    if (t && !strat.tags.includes(t)) st().updateStrat({ tags: [...strat.tags, t] });
    setTagDraft("");
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">Tags</Label>
        <div className="flex flex-wrap gap-1">
          {strat.tags.map((t) => (
            <span key={t} className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
              {t}
              {!readOnly && (
                <button type="button" aria-label={`Remove tag ${t}`} onClick={() => st().updateStrat({ tags: strat.tags.filter((x) => x !== t) })}>
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
          {strat.tags.length === 0 && readOnly && <span className="text-xs text-muted-foreground italic">None</span>}
        </div>
        {!readOnly && (
          <Input
            placeholder="Add a tag: rush, eco, retake… (Enter)"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag();
              }
            }}
            onBlur={addTag}
          />
        )}
      </div>

      <MarkdownField
        key={`strat-${readOnly}`}
        label="Strat notes (markdown)"
        value={strat.notes}
        readOnly={readOnly}
        placeholder={"## Plan\n- Default, then fake A\n- **Sova** recon at 1:20\n\n## If it fails\n- Rotate B through mid"}
        onChange={(notes) => st().updateStrat({ notes })}
      />
      <MarkdownField
        key={`phase-${phase.id}-${readOnly}`}
        label={`Phase notes: ${phase.name}`}
        value={phase.notes}
        readOnly={readOnly}
        placeholder="What happens in this phase, timings, calls…"
        onChange={(notes) => st().setPhaseNotes(phaseIndex, notes)}
      />
    </div>
  );
}
