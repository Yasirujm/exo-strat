-- Run ONCE in the Supabase dashboard -> SQL Editor, after the migrations are applied.
-- Makes the user you created in Authentication -> Users the Exo Strat super admin.
-- Replace the email with the one you used (a bare username login maps to <username>@exo-strat.invalid).

insert into public.super_admins (user_id)
select id from auth.users
where email = lower('YOUR-ADMIN-EMAIL-HERE') and not is_anonymous
on conflict do nothing;

-- Check: should return exactly one row.
select u.email from public.super_admins s join auth.users u on u.id = s.user_id;
