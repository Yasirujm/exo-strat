"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, KeyRound, Loader2, Plus, RefreshCw, Trash2, UserMinus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createTeam,
  deleteTeam,
  listMembers,
  listTeams,
  purgeStaleDevices,
  removeMember,
  rotateTeamCode,
  type AdminMember,
  type AdminTeam,
} from "@/lib/supabase/admin";
import { friendlyError } from "@/lib/supabase/client";

const fmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Shows a freshly issued team code. It can't be shown again: only its hash is stored. */
function CodeDialog({ code, teamName, onClose }: { code: string | null; teamName: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog open={!!code} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Team code for {teamName}</DialogTitle>
          <DialogDescription>
            Send this to your players privately (e.g. a DM). <strong>It&apos;s shown only once</strong>: Exo Strat stores
            only a scrambled version. If it&apos;s lost or leaks, rotate it to issue a new one.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly value={code ?? ""} className="font-mono" data-testid="team-code" onFocus={(e) => e.target.select()} />
          <Button
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(code ?? "");
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>I&apos;ve saved it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TeamRow({ team, onChanged, onCode }: { team: AdminTeam; onChanged: () => void; onCode: (code: string, name: string) => void }) {
  const [members, setMembers] = useState<AdminMember[] | null>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<"rotate" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);

  const loadMembers = useCallback(async () => {
    try {
      setMembers(await listMembers(team.id));
    } catch (e) {
      toast.error(friendlyError(e));
    }
  }, [team.id]);

  useEffect(() => {
    if (open) void loadMembers();
  }, [open, loadMembers]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <div className="rounded-xl border bg-card" data-testid="admin-team">
      <div className="flex flex-wrap items-center gap-2 p-4">
        <div className="mr-auto min-w-0">
          <p className="truncate font-semibold">{team.name}</p>
          <p className="text-xs text-muted-foreground">
            {team.memberCount} member{team.memberCount === 1 ? "" : "s"} · {team.stratCount} strat{team.stratCount === 1 ? "" : "s"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setOpen(!open)}>
          <Users /> Members
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/team/?t=${team.id}`}>
            <ExternalLink /> Open
          </Link>
        </Button>
        <Button variant="outline" size="sm" onClick={() => setConfirm("rotate")}>
          <RefreshCw /> New code
        </Button>
        <Button variant="destructive" size="sm" onClick={() => setConfirm("delete")} aria-label={`Delete ${team.name}`}>
          <Trash2 />
        </Button>
      </div>

      {open && (
        <div className="border-t px-4 py-3">
          {members === null ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No one has joined yet.</p>
          ) : (
            <ul className="divide-y">
              {members.map((m) => (
                <li key={m.userId} className="flex items-center gap-3 py-2 text-sm" data-testid="admin-member">
                  <span className="font-medium">{m.displayName}</span>
                  <span className="text-xs text-muted-foreground">
                    joined {fmt.format(new Date(m.joinedAt))} · last seen {fmt.format(new Date(m.lastSeenAt))}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto text-destructive"
                    onClick={() =>
                      run(async () => {
                        await removeMember(team.id, m.userId);
                        toast.success(`Removed ${m.displayName}`);
                        await loadMembers();
                        onChanged();
                      })
                    }
                  >
                    <UserMinus /> Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Removing a member logs that device out of the team straight away. They&apos;d need the code to come back.</p>
        </div>
      )}

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "rotate" ? `Issue a new code for ${team.name}?` : `Delete ${team.name}?`}</DialogTitle>
            <DialogDescription>
              {confirm === "rotate"
                ? "The old code stops working and every current member is removed. Send the new code to the players who should stay."
                : "This permanently deletes the team, all its strats, screenshots and memberships. It can't be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (confirm === "rotate") {
                    const code = await rotateTeamCode(team.id);
                    onCode(code, team.name);
                  } else {
                    await deleteTeam(team.id);
                    toast.success(`Deleted ${team.name}`);
                  }
                  onChanged();
                })
              }
            >
              {busy && <Loader2 className="animate-spin" />}
              {confirm === "rotate" ? "Issue new code" : "Delete team"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminDashboard() {
  const [teams, setTeams] = useState<AdminTeam[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<{ code: string; name: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      setTeams(await listTeams());
    } catch (e) {
      toast.error(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { code } = await createTeam(name);
      setIssued({ code, name: name.trim() });
      setName("");
      await reload();
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Teams</h1>
        <p className="text-sm text-muted-foreground">Create a team to get its join code. Players join with the code and a display name.</p>
      </div>

      <form onSubmit={create} className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4">
        <div className="min-w-56 flex-1 space-y-1.5">
          <Label htmlFor="team-name">New team name</Label>
          <Input id="team-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Exo Main" />
        </div>
        <Button type="submit" disabled={busy || !name.trim()} data-testid="create-team">
          {busy ? <Loader2 className="animate-spin" /> : <Plus />} Create team
        </Button>
      </form>

      {teams === null ? (
        <div className="flex justify-center py-10 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : teams.length === 0 ? (
        <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No teams yet.</p>
      ) : (
        <div className="space-y-3">
          {teams.map((t) => (
            <TeamRow key={t.id} team={t} onChanged={reload} onCode={(code, n) => setIssued({ code, name: n })} />
          ))}
        </div>
      )}

      <div className="flex items-center gap-3 rounded-xl border bg-card/50 p-4 text-sm">
        <KeyRound className="size-4 text-muted-foreground" />
        <span className="text-muted-foreground">
          Devices that left or were removed stay as empty anonymous accounts. Clear out ones older than a day.
        </span>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={async () => {
            try {
              const n = await purgeStaleDevices();
              toast.success(`Cleared ${n} old device${n === 1 ? "" : "s"}`);
            } catch (e) {
              toast.error(friendlyError(e));
            }
          }}
        >
          Clean up
        </Button>
      </div>

      <CodeDialog code={issued?.code ?? null} teamName={issued?.name ?? ""} onClose={() => setIssued(null)} />
    </div>
  );
}
