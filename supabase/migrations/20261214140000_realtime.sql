-- Live collaboration over Supabase Realtime, using PRIVATE channels only.
--
-- Topics:
--   team:<team uuid>                   library updates + who is online / in which strat
--   strat:<team uuid>:<strat id>       live co-editing of one strat (patches, presence, sync)
--
-- Realtime checks these policies on realtime.messages when a client joins a private channel, so
-- only members of the team (or the super admin) can receive, send or appear in presence.

create function public.can_access_realtime_topic(p_topic text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_team text;
begin
  if p_topic ~ '^team:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_team := substr(p_topic, 6);
  elsif p_topic ~ '^strat:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[A-Za-z0-9_-]{1,40}$' then
    v_team := split_part(p_topic, ':', 2);
  else
    return false;
  end if;
  return public.can_access_team(v_team::uuid);
end;
$$;

revoke execute on function public.can_access_realtime_topic(text) from public, anon;
grant execute on function public.can_access_realtime_topic(text) to authenticated;

create policy team_realtime_receive on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.can_access_realtime_topic((select realtime.topic()))
  );

create policy team_realtime_send on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.can_access_realtime_topic((select realtime.topic()))
  );

-- Server-side announcement of saved / deleted strats to the team channel. Carries no strat
-- content: clients refetch through the normal RLS-protected API.
create function public.notify_strat_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform realtime.send(
      jsonb_build_object('id', old.id),
      'strat_deleted', 'team:' || old.team_id::text, true
    );
    return old;
  end if;
  perform realtime.send(
    jsonb_build_object('id', new.id, 'revision', new.revision, 'by', new.updated_by_name),
    'strat_saved', 'team:' || new.team_id::text, true
  );
  return new;
end;
$$;

revoke execute on function public.notify_strat_change() from public, anon, authenticated;

create trigger strats_notify
  after insert or update or delete on public.strats
  for each row execute function public.notify_strat_change();

-- Lets a live session that hit a revision conflict fetch the current revision cheaply.
create function public.strat_revision(p_team uuid, p_id text) returns integer
language sql stable security definer set search_path = ''
as $$
  select s.revision from public.strats s
  where s.id = p_id and s.team_id = p_team and public.can_access_team(p_team);
$$;

revoke execute on function public.strat_revision(uuid, text) from public, anon;
grant execute on function public.strat_revision(uuid, text) to authenticated;

-- Tell a removed member's open screens to leave the team right away (admin removal, new code, or
-- leaving). Realtime also re-checks channel access when their token refreshes.
create function public.notify_member_removed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('user_id', old.user_id),
    'member_removed', 'team:' || old.team_id::text, true
  );
  return old;
end;
$$;

revoke execute on function public.notify_member_removed() from public, anon, authenticated;

create trigger team_members_notify_removed
  after delete on public.team_members
  for each row execute function public.notify_member_removed();
