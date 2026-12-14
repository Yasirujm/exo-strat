import Link from "next/link";
import { Crosshair } from "lucide-react";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Crosshair className="size-5" />
      </span>
      <span className="text-lg font-bold tracking-tight">Exo Strat</span>
    </Link>
  );
}
