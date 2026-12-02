// Creates (or updates) the three demo logins, then seeds the demo data.
// Run once per Supabase project:  npm run db:demo-users
import { createClient } from "@supabase/supabase-js";

const EMAILS = ["employee@taohr.test", "manager@taohr.test", "hr@taohr.test"];

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in .env.local`);
  return value;
}

async function main() {
  const admin = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const password = env("DEMO_PASSWORD");

  const { data, error } = await admin.auth.admin.listUsers();
  if (error) throw error;

  for (const email of EMAILS) {
    const existing = data.users.find((u) => u.email === email);
    if (existing) {
      const { error: e } = await admin.auth.admin.updateUserById(existing.id, { password });
      if (e) throw e;
      console.log(`updated ${email}`);
    } else {
      const { error: e } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (e) throw e;
      console.log(`created ${email}`);
    }
  }

  const { error: resetError } = await admin.rpc("reset_demo");
  if (resetError) throw resetError;
  console.log("demo data seeded");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
