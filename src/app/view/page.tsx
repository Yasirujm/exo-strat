"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Import, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EditorShell } from "@/components/editor/EditorShell";
import { cloneStrat } from "@/lib/strat/factory";
import { decodeStrat } from "@/lib/strat/share";
import { useEditor } from "@/lib/strat/store";
import { getRepository } from "@/lib/storage/indexedDb";

/** Read-only view of a strat carried in the URL hash: /view/#<lz-compressed strat>. */
export default function ViewPage() {
  const router = useRouter();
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

  const importCopy = async () => {
    const strat = useEditor.getState().strat;
    if (!strat) return;
    const copy = cloneStrat(strat, { name: strat.name });
    await getRepository().put(copy);
    toast.success("Saved to your library");
    router.push(`/editor/?id=${copy.id}`);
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
          <Link href="/">Go to library</Link>
        </Button>
      </div>
    );
  }
  return (
    <EditorShell
      mode="view"
      viewActions={
        <Button size="sm" onClick={importCopy} data-testid="import-shared">
          <Import /> <span className="hidden sm:inline">Import to my library</span>
          <span className="sm:hidden">Import</span>
        </Button>
      }
    />
  );
}
