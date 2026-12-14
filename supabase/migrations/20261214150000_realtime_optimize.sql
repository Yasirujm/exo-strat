-- Fewer Realtime messages and smaller library downloads.
--
--   team:<team>            presence (who is online / in which strat) + member_removed only
--   lib:<team>        NEW  strat_saved / strat_deleted, joined only by library pages
--   strat:<team>:<id>      live co-editing; also gets strat_deleted for that strat
--
-- Editors therefore no longer receive a message for every save anywhere in the team.

-- 1. Allow the new lib:<team> topic.
create or replace function public.can_access_realtime_topic(p_topic text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_team text;
begin
  if p_topic ~ '^(team|lib):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_team := split_part(p_topic, ':', 2);
  elsif p_topic ~ '^strat:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[A-Za-z0-9_-]{1,40}$' then
    v_team := split_part(p_topic, ':', 2);
  else
    return false;
  end if;
  return public.can_access_team(v_team::uuid);
end;
$$;

-- 2. Saves go to library pages only; deletes also reach the strat's open editors.
create or replace function public.notify_strat_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform realtime.send(jsonb_build_object('id', old.id), 'strat_deleted', 'lib:' || old.team_id::text, true);
    perform realtime.send(jsonb_build_object('id', old.id), 'strat_deleted', 'strat:' || old.team_id::text || ':' || old.id, true);
    return old;
  end if;
  perform realtime.send(
    jsonb_build_object('id', new.id, 'revision', new.revision, 'by', new.updated_by_name),
    'strat_saved', 'lib:' || new.team_id::text, true
  );
  return new;
end;
$$;

-- 3. Counts for library cards, so the library never has to download full strat JSON.
alter table public.strats
  add column if not exists phase_count integer not null default 0,
  add column if not exists object_count integer not null default 0;

create or replace function public.strat_counts() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.phase_count := coalesce(jsonb_array_length(case when jsonb_typeof(new.data -> 'phases') = 'array' then new.data -> 'phases' end), 0);
  new.object_count := coalesce((
    select sum(case when jsonb_typeof(p -> 'objects') = 'array' then jsonb_array_length(p -> 'objects') else 0 end)
    from jsonb_array_elements(case when jsonb_typeof(new.data -> 'phases') = 'array' then new.data -> 'phases' else '[]'::jsonb end) as p
  ), 0);
  return new;
end;
$$;

revoke execute on function public.strat_counts() from public, anon, authenticated;

drop trigger if exists strats_counts on public.strats;
create trigger strats_counts
  before insert or update of data on public.strats
  for each row execute function public.strat_counts();

-- Backfill existing rows without sending library notices for them.
alter table public.strats disable trigger strats_notify;
update public.strats set data = data;
alter table public.strats enable trigger strats_notify;
