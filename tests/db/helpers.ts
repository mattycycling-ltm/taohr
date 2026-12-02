import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// These tests run against the hosted dev project (taohr-dev), using the values in .env.local.

export type Persona = "employee" | "manager" | "hr";

export const PERSONA_EMAIL: Record<Persona, string> = {
  employee: "employee@taohr.test",
  manager: "manager@taohr.test",
  hr: "hr@taohr.test",
};

/** Fixed ids from reset_demo() (supabase/migrations/0002_reset_demo.sql). */
export const SEED = {
  ceo: "e0000000-0000-4000-8000-000000000001",
  hr: "e0000000-0000-4000-8000-000000000003",
  manager: "e0000000-0000-4000-8000-000000000010",
  seniorAgent: "e0000000-0000-4000-8000-000000000013", // reports to manager; has reports of their own
  employee: "e0000000-0000-4000-8000-000000000014",
  teammate: "e0000000-0000-4000-8000-000000000015", // direct report of manager
  indirectReport: "e0000000-0000-4000-8000-000000000017", // reports to seniorAgent
  outsider: "e0000000-0000-4000-8000-000000000019", // agent on another team
  leaf: "e0000000-0000-4000-8000-000000000020", // active, manages nobody
} as const;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Copy .env.example to .env.local and fill it in.`);
  return value;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

export function adminClient(): SupabaseClient {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), noSession);
}

export function anonClient(): SupabaseClient {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), noSession);
}

export async function signInAs(persona: Persona): Promise<SupabaseClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({
    email: PERSONA_EMAIL[persona],
    password: env("DEMO_PASSWORD"),
  });
  if (error) throw new Error(`Could not sign in as ${persona}: ${error.message}`);
  return client;
}

export async function resetDemo(): Promise<void> {
  const { error } = await adminClient().rpc("reset_demo");
  if (error) throw new Error(`reset_demo failed: ${error.message}`);
}

export async function personaEmployeeId(persona: Persona): Promise<string> {
  const admin = adminClient();
  const { data: users, error } = await admin.auth.admin.listUsers();
  if (error) throw error;
  const user = users.users.find((u) => u.email === PERSONA_EMAIL[persona]);
  if (!user) throw new Error(`No auth user for ${persona}`);
  const { data, error: e2 } = await admin.from("employees").select("id").eq("user_id", user.id).single();
  if (e2) throw e2;
  return data.id as string;
}
