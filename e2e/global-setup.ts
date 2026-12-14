import { createClient } from "@supabase/supabase-js";
import { E2E_ADMIN, localSupabase } from "./local-supabase";

/** Makes sure the local stack has an admin account for the tests. */
export default async function globalSetup() {
  const { url, serviceKey } = localSupabase();
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const email = `${E2E_ADMIN.username}@exo-strat.invalid`;

  const { data: list } = await service.auth.admin.listUsers({ perPage: 1000 });
  let user = list.users.find((u) => u.email === email);
  if (!user) {
    const { data, error } = await service.auth.admin.createUser({ email, password: E2E_ADMIN.password, email_confirm: true });
    if (error) throw error;
    user = data.user;
  }
  const { error } = await service.from("super_admins").upsert({ user_id: user.id });
  if (error) throw error;
}
