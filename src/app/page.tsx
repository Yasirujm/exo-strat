"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, KeyRound, Loader2, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Brand } from "@/components/Brand";
import { Disclaimer } from "@/components/Disclaimer";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/Turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { joinTeam } from "@/lib/supabase/auth";
import { friendlyError } from "@/lib/supabase/client";
import { lastTeam, rememberLastTeam, useWorkspace, useWorkspaceBootstrap } from "@/lib/workspace";

function Landing() {
  useWorkspaceBootstrap();
  const router = useRouter();
  const params = useSearchParams();
  const { status, teams, isAdmin } = useWorkspace();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState<string | undefined>();
  const [captchaReset, setCaptchaReset] = useState(0);
  const onToken = useCallback((t: string | undefined) => setCaptcha(t), []);

  useEffect(() => {
    if (params.get("denied")) toast.error("You don't have access to that team (any more).");
  }, [params]);

  // Returning members go straight to their last team.
  useEffect(() => {
    if (status !== "ready" || params.get("stay") || params.get("denied")) return;
    const last = lastTeam();
    if (last && teams.some((t) => t.teamId === last)) router.replace(`/team/?t=${last}`);
  }, [status, teams, router, params]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const team = await joinTeam(code, name, captcha);
      rememberLastTeam(team.teamId);
      await useWorkspace.getState().refresh();
      toast.success(`Joined ${team.teamName}`);
      router.push(`/team/?t=${team.teamId}`);
    } catch (err) {
      toast.error(friendlyError(err));
      setCaptchaReset((n) => n + 1);
      setCaptcha(undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center px-4 py-3">
          <Brand />
          <Button variant="ghost" size="sm" className="ml-auto" asChild>
            <Link href="/admin/">
              <ShieldCheck /> Admin
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 items-start gap-8 px-4 py-10 md:grid-cols-2">
        <section className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight">Plan rounds together.</h1>
          <p className="text-muted-foreground">
            Exo Strat is your team&apos;s private Valorant playbook: maps, agents and utility, phases and lineups, all in
            one shared library.
          </p>
          <p className="text-sm text-muted-foreground">
            Ask your team admin for the team code. No account or email needed: this browser remembers that you joined.
          </p>
        </section>

        <div className="space-y-4">
          {status === "loading" || status === "idle" ? (
            <div className="flex justify-center py-10 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : (
            teams.length > 0 && (
              <div className="space-y-2 rounded-xl border bg-card p-4">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Users className="size-4" /> Your teams
                </p>
                {teams.map((t) => (
                  <Link
                    key={t.teamId}
                    href={`/team/?t=${t.teamId}`}
                    className="flex items-center justify-between rounded-lg border bg-background/40 px-3 py-2 text-sm hover:border-white/20"
                  >
                    <span>
                      <span className="font-medium">{t.teamName}</span>
                      <span className="ml-2 text-muted-foreground">as {t.displayName}</span>
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground" />
                  </Link>
                ))}
              </div>
            )
          )}
          {isAdmin && (
            <Link href="/admin/" className="block rounded-xl border border-primary/40 bg-primary/10 p-3 text-sm text-primary hover:bg-primary/15">
              You&apos;re signed in as the admin. Open the admin dashboard →
            </Link>
          )}

          <form onSubmit={join} className="space-y-4 rounded-xl border bg-card p-4" data-testid="join-form">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="size-4" /> {teams.length ? "Join another team" : "Join your team"}
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="code">Team code</Label>
              <Input
                id="code"
                autoComplete="off"
                spellCheck={false}
                placeholder="EXO-XXXX-XXXX-XXXX-XXXX-XXXX"
                className="font-mono uppercase"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                maxLength={64}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="display-name">Your name in the team</Label>
              <Input id="display-name" placeholder="e.g. Jett main" value={name} onChange={(e) => setName(e.target.value)} required maxLength={24} />
            </div>
            <Turnstile onToken={onToken} resetKey={captchaReset} />
            <Button type="submit" className="w-full" disabled={busy || !code.trim() || !name.trim() || (!!TURNSTILE_SITE_KEY && !captcha)}>
              {busy && <Loader2 className="animate-spin" />} Join team
            </Button>
          </form>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 pb-6">
        <Disclaimer />
      </footer>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Landing />
    </Suspense>
  );
}
