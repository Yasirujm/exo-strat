"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditorShell } from "@/components/editor/EditorShell";
import { getRepository } from "@/lib/storage/indexedDb";
import { useEditor } from "@/lib/strat/store";

function EditorLoader() {
  const id = useSearchParams().get("id");
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    if (!id) {
      setState("missing");
      return;
    }
    getRepository()
      .get(id)
      .then((strat) => {
        if (cancelled) return;
        if (!strat) return setState("missing");
        useEditor.getState().load(strat);
        setState("ready");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (state === "missing") {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 text-center">
        <p className="text-lg font-semibold">Strat not found</p>
        <p className="max-w-sm text-sm text-muted-foreground">It may have been deleted, or it was saved in a different browser. Strats are stored in the browser that made them.</p>
        <Button asChild>
          <Link href="/">Back to library</Link>
        </Button>
      </div>
    );
  }
  return <EditorShell mode="edit" />;
}

export default function EditorPage() {
  return (
    <Suspense>
      <EditorLoader />
    </Suspense>
  );
}
