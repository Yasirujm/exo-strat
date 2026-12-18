-- Library folders and archive.
--
--   * strat_folders: one level of named folders per team, shared by every member.
--   * strats.folder_id / strats.archived: where a strat sits in the library. Kept out of the strat
--     JSON, so filing a strat is not an edit: no revision bump, no updated_at change, no conflict
--     with someone editing it live, and public links are unaffected.
--   * Deleting a folder moves its strats back to "Unfiled"; it never deletes strats.
--   * All writes go through security definer functions that check membership, like save_strat.

create table public.strat_folders (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40 and name !~ '[[:cntrl:]]' and name = btrim(name)),
  created_at timestamptz not null default now(),
  unique (team_id, id)
);
create unique index strat_folders_name_idx on public.strat_folders (team_id, lower(name));

alter table public.strat_folders enable row level security;
revoke all on public.strat_folders from anon, authenticated, public;
grant select (id, team_id, name, created_at) on public.strat_folders to authenticated;

create policy strat_folders_select on public.strat_folders
  for select to authenticated using (public.can_access_team(team_id));

-- The composite key guarantees a strat can only be filed in a folder of its own team.
alter table public.strats
  add column folder_id uuid,
  add column archived boolean not null default false,
  add constraint strats_folder_fk foreign key (team_id, folder_id)
    references public.strat_folders (team_id, id) on delete set null (folder_id);
create index strats_folder_idx on public.strats (folder_id) where folder_id is not null;

-- ---------------------------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------------------------

create function public.clean_folder_name(p_name text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v text := btrim(coalesce(p_name, ''));
begin
  if char_length(v) not between 1 and 40 or v ~ '[[:cntrl:]]' then
    raise exception 'invalid_folder_name' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

create function public.create_folder(p_team uuid, p_name text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.can_access_team(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if (select count(*) from public.strat_folders f where f.team_id = p_team) >= 100 then
    raise exception 'too_many_folders' using errcode = 'P0001';
  end if;
  begin
    insert into public.strat_folders (team_id, name) values (p_team, public.clean_folder_name(p_name))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'folder_exists' using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

create function public.rename_folder(p_team uuid, p_folder uuid, p_name text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.can_access_team(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  begin
    update public.strat_folders f set name = public.clean_folder_name(p_name)
    where f.id = p_folder and f.team_id = p_team;
  exception when unique_violation then
    raise exception 'folder_exists' using errcode = 'P0001';
  end;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- Strats in the folder go back to Unfiled (foreign key: on delete set null).
create function public.delete_folder(p_team uuid, p_folder uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.can_access_team(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.strat_folders f where f.id = p_folder and f.team_id = p_team;
end;
$$;

-- p_folder null = Unfiled.
create function public.set_strat_folder(p_team uuid, p_id text, p_folder uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.can_access_team(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_folder is not null and not exists (select 1 from public.strat_folders f where f.id = p_folder and f.team_id = p_team) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.strats s set folder_id = p_folder where s.id = p_id and s.team_id = p_team;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

create function public.set_strat_archived(p_team uuid, p_id text, p_archived boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.can_access_team(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.strats s set archived = coalesce(p_archived, false) where s.id = p_id and s.team_id = p_team;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function
  public.clean_folder_name(text),
  public.create_folder(uuid, text),
  public.rename_folder(uuid, uuid, text),
  public.delete_folder(uuid, uuid),
  public.set_strat_folder(uuid, text, uuid),
  public.set_strat_archived(uuid, text, boolean)
from public, anon, authenticated;

grant execute on function
  public.create_folder(uuid, text),
  public.rename_folder(uuid, uuid, text),
  public.delete_folder(uuid, uuid),
  public.set_strat_folder(uuid, text, uuid),
  public.set_strat_archived(uuid, text, boolean)
to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Realtime: library pages hear about filing and folder changes on lib:<team>.
-- ---------------------------------------------------------------------------------------------

-- An update that keeps the revision is a filing change (folder or archive), not a save: it is
-- announced as strat_filed with the new values, so libraries update without refetching.
create or replace function public.notify_strat_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform realtime.send(jsonb_build_object('id', old.id), 'strat_deleted', 'lib:' || old.team_id::text, true);
    perform realtime.send(jsonb_build_object('id', old.id), 'strat_deleted', 'strat:' || old.team_id::text || ':' || old.id, true);
    return old;
  end if;
  if tg_op = 'UPDATE' and new.revision = old.revision then
    if new.folder_id is distinct from old.folder_id or new.archived is distinct from old.archived then
      perform realtime.send(
        jsonb_build_object('id', new.id, 'folder_id', new.folder_id, 'archived', new.archived),
        'strat_filed', 'lib:' || new.team_id::text, true
      );
    end if;
    return new;
  end if;
  perform realtime.send(
    jsonb_build_object('id', new.id, 'revision', new.revision, 'by', new.updated_by_name),
    'strat_saved', 'lib:' || new.team_id::text, true
  );
  return new;
end;
$$;

create function public.notify_folders_changed() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_team uuid := coalesce(new.team_id, old.team_id);
begin
  perform realtime.send('{}'::jsonb, 'folders_changed', 'lib:' || v_team::text, true);
  return null;
end;
$$;

revoke execute on function public.notify_folders_changed() from public, anon, authenticated;

create trigger strat_folders_notify
  after insert or update or delete on public.strat_folders
  for each row execute function public.notify_folders_changed();
