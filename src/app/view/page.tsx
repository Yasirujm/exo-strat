"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Import, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EditorShell } from "@/components/editor/EditorShell";
import { repositoryFor } from "@/lib/storage";
import { cloneStrat } from "@/lib/strat/factory";
import { decodeStrat } from "@/lib/strat/share";
import { useEditor } from "@/lib/strat/store";
import { friendlyError } from "@/lib/supabase/client";
import { useWorkspace, useWorkspaceBootstrap } from "@/lib/workspace";

/** Public read-only view of a strat carried in the URL hash: /view/#<lz-compressed strat>. */
export default function ViewPage() {
  useWorkspaceBootstrap();
  const router = useRouter();
  const teams = useWorkspace((s) => s.teams);
  const [state, setState] = useState<{ status: "loading" | "ready" } | { status: "error"; message: string }>({ status: "loading" });

  useEffect(() => {
    const read = () => {
      const hash = window.location.hash.slice(1);
      if (!hash) return setState({ status: "error", message: "This link doesn't contain a strat." });
      try {
        useEditor.getState().load(decodeStrat(hash), { readOnly: true });
        setState({ status: "ready" });
      } catch (e) {
        setState({ status: "error", message: e instanceof Error && e.message.startsWith("This") ? e.message : "This share link is damaged or from an incompatible version." });
      }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const importInto = async (teamId: string, teamName: string) => {
    const strat = useEditor.getState().strat;
    if (!strat) return;
    try {
      const copy = cloneStrat(strat);
      await repositoryFor(teamId).put(copy);
      toast.success(`Saved to ${teamName}`);
      router.push(`/editor/?t=${teamId}&id=${copy.id}`);
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  if (state.status === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 text-center">
        <p className="text-lg font-semibold">Can&apos;t open this strat</p>
        <p className="max-w-sm text-sm text-muted-foreground">{state.message}</p>
        <Button asChild>
          <Link href="/">Go home</Link>
        </Button>
      </div>
    );
  }

  const importButton =
    teams.length === 0 ? null : teams.length === 1 ? (
      <Button size="sm" onClick={() => importInto(teams[0].teamId, teams[0].teamName)} data-testid="import-shared">
        <Import /> <span className="hidden sm:inline">Import to {teams[0].teamName}</span>
        <span className="sm:hidden">Import</span>
      </Button>
    ) : (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" data-testid="import-shared">
            <Import /> Import
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Import into</DropdownMenuLabel>
          {teams.map((t) => (
            <DropdownMenuItem key={t.teamId} onClick={() => importInto(t.teamId, t.teamName)}>
              {t.teamName}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );

  return <EditorShell mode="view" viewActions={importButton} />;
}
