-- Exo Strat: team workspaces.
--
-- Security model (enforced here, not in the UI):
--   * A super admin (row in super_admins) creates teams and receives each team's join code once.
--   * Players sign in anonymously and call join_team(code, name). Only a sha256 hash of the code
--     is stored, so the code can't be read back from the database.
--   * Every table has row level security. Clients get only the column privileges listed below;
--     all writes except "leave team" / "rename myself" / "delete strat" go through security
--     definer functions that check membership themselves.
--   * The anon role (no session at all) can't touch anything.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table public.super_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  code_hash bytea not null unique,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (
    char_length(display_name) between 1 and 24 and display_name !~ '[[:cntrl:]]'
  ),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members (user_id);

create table public.strats (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null default '',
  map_uuid text not null default '',
  side text not null default 'attack',
  tags text[] not null default '{}',
  data jsonb not null check (octet_length(data::text) <= 2000000),
  revision integer not null default 1,
  created_by_name text not null default '',
  updated_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index strats_team_idx on public.strats (team_id, updated_at desc);

create table public.join_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index join_attempts_user_idx on public.join_attempts (user_id, at);

alter table public.super_admins enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.strats enable row level security;
alter table public.join_attempts enable row level security;

-- ---------------------------------------------------------------------------------------------
-- Privileges: start from nothing, then grant the minimum.
-- ---------------------------------------------------------------------------------------------

revoke all on public.super_admins, public.teams, public.team_members, public.strats, public.join_attempts
  from anon, authenticated, public;

grant select (id, name, created_at) on public.teams to authenticated;            -- never code_hash
grant select (team_id, user_id, display_name, joined_at, last_seen_at) on public.team_members to authenticated;
grant update (display_name) on public.team_members to authenticated;
grant delete on public.team_members to authenticated;
grant select, delete on public.strats to authenticated;                           -- writes via save_strat()

-- ---------------------------------------------------------------------------------------------
-- Helpers (security definer so policies can consult membership without recursion)
-- ---------------------------------------------------------------------------------------------

create function public.is_super_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.super_admins where user_id = (select auth.uid()));
$$;

create function public.is_team_member(p_team uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members where team_id = p_team and user_id = (select auth.uid())
  );
$$;

create function public.can_access_team(p_team uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_team_member(p_team) or public.is_super_admin();
$$;

-- Storage paths look like "<team uuid>/(thumbs|images)/<file>".
create function public.can_access_team_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_team text := split_part(p_name, '/', 1);
begin
  if v_team !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  if split_part(p_name, '/', 2) not in ('thumbs', 'images') or split_part(p_name, '/', 3) = '' then
    return false;
  end if;
  return public.can_access_team(v_team::uuid);
end;
$$;

-- Normalise a typed code ("exo-abcd efgh…" -> "ABCDEFGH…") and hash it.
create function public.team_code_hash(p_code text) returns bytea
language plpgsql immutable set search_path = ''
as $$
declare
  v text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if char_length(v) = 23 and left(v, 3) = 'EXO' then
    v := substr(v, 4);
  end if;
  return sha256(convert_to(v, 'UTF8'));
end;
$$;

-- 20 characters from a 32-letter alphabet (no 0/O/1/I) = 100 bits, formatted EXO-XXXX-XXXX-….
create function public.generate_team_code() returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(20);
  body text := '';
begin
  for i in 0..19 loop
    body := body || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return 'EXO-' || substr(body, 1, 4) || '-' || substr(body, 5, 4) || '-' || substr(body, 9, 4)
    || '-' || substr(body, 13, 4) || '-' || substr(body, 17, 4);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Row level security policies
-- ---------------------------------------------------------------------------------------------

create policy teams_select on public.teams
  for select to authenticated using (public.can_access_team(id));

create policy members_select on public.team_members
  for select to authenticated using (public.can_access_team(team_id));
create policy members_update_self on public.team_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy members_delete on public.team_members
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_super_admin());

create policy strats_select on public.strats
  for select to authenticated using (public.can_access_team(team_id));
create policy strats_delete on public.strats
  for delete to authenticated using (public.can_access_team(team_id));

-- super_admins / join_attempts: RLS on and no policies = no client access.

-- ---------------------------------------------------------------------------------------------
-- Member functions
-- ---------------------------------------------------------------------------------------------

create function public.join_team(p_code text, p_display_name text)
returns table (team_id uuid, team_name text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_display_name, ''));
  v_team public.teams%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if char_length(v_name) not between 1 and 24 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_display_name' using errcode = 'P0001';
  end if;

  delete from public.join_attempts where at < now() - interval '1 day';
  if (select count(*) from public.join_attempts a where a.user_id = v_uid and a.at > now() - interval '15 minutes') >= 5 then
    raise exception 'too_many_attempts' using errcode = 'P0001';
  end if;
  insert into public.join_attempts (user_id) values (v_uid);

  -- A wrong code returns no rows instead of raising: raising would roll back the attempt we just
  -- recorded and defeat the rate limit.
  select * into v_team from public.teams t where t.code_hash = public.team_code_hash(p_code);
  if not found then
    return;
  end if;

  insert into public.team_members as m (team_id, user_id, display_name)
  values (v_team.id, v_uid, v_name)
  on conflict (team_id, user_id) do update set display_name = excluded.display_name, last_seen_at = now();

  delete from public.join_attempts a where a.user_id = v_uid;
  return query select v_team.id, v_team.name;
end;
$$;

create function public.my_teams()
returns table (team_id uuid, team_name text, display_name text)
language sql stable security definer set search_path = ''
as $$
  select m.team_id, t.name, m.display_name
  from public.team_members m join public.teams t on t.id = m.team_id
  where m.user_id = (select auth.uid())
  order by t.name;
$$;

create function public.touch_membership(p_team uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  update public.team_members set last_seen_at = now()
  where team_id = p_team and user_id = (select auth.uid()) and last_seen_at < now() - interval '1 minute';
$$;

-- Create (p_expected_revision null) or update a strat with optimistic concurrency.
-- Returns the new revision; raises strat_conflict if someone else saved first.
create function public.save_strat(p_id text, p_team uuid, p_data jsonb, p_expected_revision integer)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_author text;
  v_rev integer;
begin
  if not public.can_access_team(p_team) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or p_data->>'id' is distinct from p_id then
    raise exception 'invalid_strat' using errcode = 'P0001';
  end if;

  select m.display_name into v_author
  from public.team_members m where m.team_id = p_team and m.user_id = (select auth.uid());
  v_author := coalesce(v_author, 'Admin');

  if p_expected_revision is null then
    insert into public.strats (id, team_id, name, map_uuid, side, tags, data, created_by_name, updated_by_name)
    values (
      p_id, p_team,
      left(coalesce(p_data->>'name', ''), 120),
      left(coalesce(p_data->>'mapUuid', ''), 64),
      case when p_data->>'side' = 'defense' then 'defense' else 'attack' end,
      coalesce(array(select left(x, 40) from jsonb_array_elements_text(coalesce(p_data->'tags', '[]'::jsonb)) as x limit 20), '{}'),
      p_data, v_author, v_author
    )
    on conflict (id) do nothing
    returning revision into v_rev;
    if v_rev is null then
      raise exception 'strat_conflict' using errcode = 'P0001';
    end if;
    return v_rev;
  end if;

  update public.strats s set
    name = left(coalesce(p_data->>'name', ''), 120),
    map_uuid = left(coalesce(p_data->>'mapUuid', ''), 64),
    side = case when p_data->>'side' = 'defense' then 'defense' else 'attack' end,
    tags = coalesce(array(select left(x, 40) from jsonb_array_elements_text(coalesce(p_data->'tags', '[]'::jsonb)) as x limit 20), '{}'),
    data = p_data,
    revision = s.revision + 1,
    updated_by_name = v_author,
    updated_at = now()
  where s.id = p_id and s.team_id = p_team and s.revision = p_expected_revision
  returning s.revision into v_rev;

  if v_rev is null then
    raise exception 'strat_conflict' using errcode = 'P0001';
  end if;
  return v_rev;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Super admin functions
-- ---------------------------------------------------------------------------------------------

create function public.assert_super_admin() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

create function public.create_team(p_name text)
returns table (team_id uuid, code text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_code text;
  v_id uuid;
begin
  perform public.assert_super_admin();
  loop
    v_code := public.generate_team_code();
    begin
      insert into public.teams (name, code_hash) values (btrim(p_name), public.team_code_hash(v_code))
      returning id into v_id;
      exit;
    exception when unique_violation then
      -- astronomically unlikely; try another code
    end;
  end loop;
  return query select v_id, v_code;
end;
$$;

-- New code; everyone who joined with the old one is removed.
create function public.rotate_team_code(p_team uuid) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_code text;
begin
  perform public.assert_super_admin();
  loop
    v_code := public.generate_team_code();
    begin
      update public.teams set code_hash = public.team_code_hash(v_code) where id = p_team;
      if not found then
        raise exception 'not_found' using errcode = 'P0002';
      end if;
      exit;
    exception when unique_violation then
    end;
  end loop;
  delete from public.team_members where team_id = p_team;
  return v_code;
end;
$$;

create function public.remove_member(p_team uuid, p_user uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  delete from public.team_members where team_id = p_team and user_id = p_user;
end;
$$;

create function public.delete_team(p_team uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  delete from public.teams where id = p_team;
end;
$$;

create function public.admin_list_teams()
returns table (id uuid, name text, created_at timestamptz, member_count bigint, strat_count bigint)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.assert_super_admin();
  return query
    select t.id, t.name, t.created_at,
      (select count(*) from public.team_members m where m.team_id = t.id),
      (select count(*) from public.strats s where s.team_id = t.id)
    from public.teams t order by t.created_at;
end;
$$;

create function public.admin_list_members(p_team uuid)
returns table (user_id uuid, display_name text, joined_at timestamptz, last_seen_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.assert_super_admin();
  return query
    select m.user_id, m.display_name, m.joined_at, m.last_seen_at
    from public.team_members m where m.team_id = p_team order by m.joined_at;
end;
$$;

-- Anonymous device accounts that belong to no team (left, removed, rotated out) older than a day.
create function public.admin_purge_stale_devices() returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.assert_super_admin();
  with gone as (
    delete from auth.users u
    where u.is_anonymous
      and u.created_at < now() - interval '1 day'
      and not exists (select 1 from public.team_members m where m.user_id = u.id)
    returning 1
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Function privileges: nothing is callable by default; grant the client-facing ones only.
-- ---------------------------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.join_team(text, text),
  public.my_teams(),
  public.touch_membership(uuid),
  public.save_strat(text, uuid, jsonb, integer),
  public.is_super_admin(),
  public.create_team(text),
  public.rotate_team_code(uuid),
  public.remove_member(uuid, uuid),
  public.delete_team(uuid),
  public.admin_list_teams(),
  public.admin_list_members(uuid),
  public.admin_purge_stale_devices()
to authenticated;

-- Policies call these helpers as the querying role.
grant execute on function
  public.is_team_member(uuid),
  public.can_access_team(uuid),
  public.can_access_team_path(text)
to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Storage: private bucket, team-scoped paths
-- ---------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-files', 'team-files', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy team_files_select on storage.objects
  for select to authenticated
  using (bucket_id = 'team-files' and public.can_access_team_path(name));
create policy team_files_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'team-files' and public.can_access_team_path(name));
create policy team_files_update on storage.objects
  for update to authenticated
  using (bucket_id = 'team-files' and public.can_access_team_path(name))
  with check (bucket_id = 'team-files' and public.can_access_team_path(name));
create policy team_files_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'team-files' and public.can_access_team_path(name));
