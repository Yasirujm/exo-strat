"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditorShell } from "@/components/editor/EditorShell";
import { getRepository } from "@/lib/storage";
import { useEditor } from "@/lib/strat/store";
import { friendlyError } from "@/lib/supabase/client";
import { useTeamGuard, useWorkspaceBootstrap } from "@/lib/workspace";

function EditorLoader() {
  useWorkspaceBootstrap();
  const params = useSearchParams();
  const teamId = params.get("t");
  const id = params.get("id");
  const { ready } = useTeamGuard(teamId);
  const [state, setState] = useState<{ status: "loading" | "ready" | "missing"; message?: string }>({ status: "loading" });

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setState({ status: "loading" });
    if (!id) {
      setState({ status: "missing" });
      return;
    }
    getRepository()
      .get(id)
      .then((strat) => {
        if (cancelled) return;
        if (!strat) return setState({ status: "missing" });
        useEditor.getState().load(strat);
        setState({ status: "ready" });
      })
      .catch((e) => !cancelled && setState({ status: "missing", message: friendlyError(e) }));
    return () => {
      cancelled = true;
    };
  }, [id, ready]);

  const libraryHref = `/team/?t=${teamId}`;

  if (!ready || state.status === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (state.status === "missing") {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 text-center">
        <p className="text-lg font-semibold">Strat not found</p>
        <p className="max-w-sm text-sm text-muted-foreground">{state.message ?? "It may have been deleted by someone in the team."}</p>
        <Button asChild>
          <Link href={libraryHref}>Back to library</Link>
        </Button>
      </div>
    );
  }
  return <EditorShell mode="edit" backHref={libraryHref} teamId={teamId!} />;
}

export default function EditorPage() {
  return (
    <Suspense>
      <EditorLoader />
    </Suspense>
  );
}
