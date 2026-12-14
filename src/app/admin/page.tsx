"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { Brand } from "@/components/Brand";
import { Disclaimer } from "@/components/Disclaimer";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/Turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInAdmin, signOut } from "@/lib/supabase/auth";
import { friendlyError } from "@/lib/supabase/client";
import { useWorkspace, useWorkspaceBootstrap } from "@/lib/workspace";

function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState<string | undefined>();
  const [captchaReset, setCaptchaReset] = useState(0);
  const onToken = useCallback((t: string | undefined) => setCaptcha(t), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await signInAdmin(username, password, captcha);
      await useWorkspace.getState().refresh();
    } catch (err) {
      toast.error(friendlyError(err));
      setPassword("");
      setCaptchaReset((n) => n + 1);
      setCaptcha(undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto mt-16 w-full max-w-sm space-y-4 rounded-xl border bg-card p-5" data-testid="admin-login">
      <div className="flex items-center gap-2">
        <ShieldCheck className="size-5 text-primary" />
        <h1 className="text-lg font-semibold">Admin sign-in</h1>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="username">Username or email</Label>
        <Input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </div>
      <Turnstile onToken={onToken} resetKey={captchaReset} />
      <Button type="submit" className="w-full" disabled={busy || (!!TURNSTILE_SITE_KEY && !captcha)}>
        {busy && <Loader2 className="animate-spin" />} Sign in
      </Button>
      <p className="text-xs text-muted-foreground">
        Players don&apos;t sign in here: they join with a team code on the <Link className="underline" href="/?stay=1">home page</Link>.
      </p>
    </form>
  );
}

export default function AdminPage() {
  useWorkspaceBootstrap();
  const { status, isAdmin } = useWorkspace();

  // Signing out of the admin account also ends this device's session.
  const logout = async () => {
    await signOut();
    await useWorkspace.getState().refresh();
  };

  useEffect(() => {
    document.title = "Admin · Exo Strat";
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center px-4 py-3">
          <Brand href="/?stay=1" />
          <span className="ml-3 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">Admin</span>
          {isAdmin && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={logout}>
              <LogOut /> Sign out
            </Button>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        {status !== "ready" ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : isAdmin ? (
          <AdminDashboard />
        ) : (
          <AdminLogin />
        )}
      </main>
      <Disclaimer />
    </div>
  );
}
