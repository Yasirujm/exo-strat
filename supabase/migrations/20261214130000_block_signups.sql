-- Only anonymous team devices may be created by sign-up. Email/password (or any other) sign-ups are
-- refused, so the only password accounts are the ones the owner adds in the Supabase dashboard.
--
-- Enable in the dashboard: Authentication -> Hooks -> "Before User Created" -> Postgres function
-- public.hook_before_user_created.

create function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  if coalesce((event -> 'user' ->> 'is_anonymous')::boolean, false) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'Sign-ups are disabled. Ask your team admin for a team code.')
  );
end;
$$;

revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
