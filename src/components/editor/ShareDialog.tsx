"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Globe, Link2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { shareUrl } from "@/lib/strat/share";
import type { Strat } from "@/lib/strat/schema";

/** Some chat apps truncate very long links; warn past this length. */
const LONG_URL = 8000;
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function CopyRow({ value, testId }: { value: string; testId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} onFocus={(e) => e.target.select()} data-testid={testId} className="font-mono text-xs" />
      <Button
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            toast.error("Couldn't copy. Select the link and copy it manually.");
          }
        }}
      >
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export function ShareDialog({ strat, teamId }: { strat: Strat; teamId?: string }) {
  const [open, setOpen] = useState(false);
  const [showPublic, setShowPublic] = useState(false);
  const teamUrl = teamId && open ? `${window.location.origin}${BASE}/editor/?t=${teamId}&id=${strat.id}` : "";
  const publicUrl = useMemo(() => (open && showPublic ? shareUrl(strat, window.location.origin, BASE) : ""), [open, showPublic, strat]);
  const hasUploads = strat.phases.some((p) => p.objects.some((o) => o.type === "lineup" && o.imageId));

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setShowPublic(false);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" data-testid="share-button">
          <Link2 /> Share
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share this strat</DialogTitle>
          <DialogDescription>Everyone in your team already sees it in the team library.</DialogDescription>
        </DialogHeader>

        {teamId && (
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Users className="size-4" /> Team link
            </p>
            <CopyRow value={teamUrl} testId="team-url" />
            <p className="text-xs text-muted-foreground">Opens this strat for team members only. Anyone else is turned away.</p>
          </div>
        )}

        <div className="space-y-2 border-t pt-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Globe className="size-4" /> Public read-only link
          </p>
          {showPublic ? (
            <>
              <CopyRow value={publicUrl} testId="share-url" />
              <p className="text-xs text-muted-foreground">
                <strong>Anyone with this link can view this strat</strong>, without joining your team. The link contains a
                copy of the strat as it is now; later edits don&apos;t change it, and it reveals nothing else about your
                team. Length: {publicUrl.length.toLocaleString()} characters.
                {publicUrl.length > LONG_URL && " Some chat apps cut off links this long. Export JSON instead."}
                {hasUploads && " Uploaded lineup screenshots aren't included."}
              </p>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setShowPublic(true)} data-testid="make-public-link">
              Create public link
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
