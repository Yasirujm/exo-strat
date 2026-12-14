"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { shareUrl } from "@/lib/strat/share";
import type { Strat } from "@/lib/strat/schema";

/** Some chat apps truncate very long links; warn past this length. */
const LONG_URL = 8000;

export function ShareDialog({ strat }: { strat: Strat }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = useMemo(() => (open ? shareUrl(strat, window.location.origin, process.env.NEXT_PUBLIC_BASE_PATH ?? "") : ""), [open, strat]);
  const hasUploads = strat.phases.some((p) => p.objects.some((o) => o.type === "lineup" && o.imageId));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it manually.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" data-testid="share-button">
          <Link2 /> Share
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share this strat</DialogTitle>
          <DialogDescription>
            The whole strat is stored inside the link, so it works without an account. Anyone with the link gets a
            read-only view and can import a copy into their own library. Later edits don&apos;t change links you&apos;ve
            already sent.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly value={url} onFocus={(e) => e.target.select()} data-testid="share-url" className="font-mono text-xs" />
          <Button onClick={copy} variant="secondary">
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Link length: {url.length.toLocaleString()} characters.
          {url.length > LONG_URL && " Some chat apps cut off links this long. Export JSON to share it as a file instead."}
          {hasUploads && " Uploaded lineup screenshots aren't included in the link (image URLs are)."}
        </p>
      </DialogContent>
    </Dialog>
  );
}
