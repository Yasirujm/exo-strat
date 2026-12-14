"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { TeamLibrary } from "@/components/library/TeamLibrary";
import { useTeamGuard, useWorkspaceBootstrap } from "@/lib/workspace";

function TeamPage() {
  useWorkspaceBootstrap();
  const teamId = useSearchParams().get("t");
  const { ready, teamName } = useTeamGuard(teamId);
  if (!ready || !teamId) {
    return (
      <div className="flex h-dvh items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  return <TeamLibrary key={teamId} teamId={teamId} teamName={teamName} />;
}

export default function Page() {
  return (
    <Suspense>
      <TeamPage />
    </Suspense>
  );
}
