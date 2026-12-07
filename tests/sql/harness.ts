// A throwaway Postgres that runs inside the test process (PGlite), with the parts of Supabase
// our SQL depends on stubbed in: the `auth` schema, auth.uid(), and the three API roles.
// It lets the migrations be tested with no network and no Supabase project, including in CI.
// tests/db/ holds the same cases against the real hosted project.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Who = "employee" | "manager" | "hr" | "anon" | "service";

const EMAIL: Record<"employee" | "manager" | "hr", string> = {
  employee: "employee@taohr.test",
  manager: "manager@taohr.test",
  hr: "hr@taohr.test",
};

/** Fixed ids from reset_demo() (supabase/migrations/0002_reset_demo.sql). */
export const SEED = {
  ceo: "e0000000-0000-4000-8000-000000000001",
  hr: "e0000000-0000-4000-8000-000000000003",
  managersManager: "e0000000-0000-4000-8000-000000000008",
  manager: "e0000000-0000-4000-8000-000000000010",
  seniorAgent: "e0000000-0000-4000-8000-000000000013",
  employee: "e0000000-0000-4000-8000-000000000014",
  teammate: "e0000000-0000-4000-8000-000000000015",
  indirectReport: "e0000000-0000-4000-8000-000000000017",
  outsider: "e0000000-0000-4000-8000-000000000019",
  leaf: "e0000000-0000-4000-8000-000000000020",
  operations: "d0000000-0000-4000-8000-000000000002",
  finance: "d0000000-0000-4000-8000-000000000006",
} as const;

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique not null);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  grant select on auth.users to service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  insert into auth.users (email) values ('employee@taohr.test'), ('manager@taohr.test'), ('hr@taohr.test');
`;

/** A fresh database with every migration applied and the demo data seeded. */
export async function createDatabase(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const dir = join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql") && !f.startsWith("._"))
    .sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(dir, file), "utf8"));
    } catch (e) {
      throw new Error(`Migration ${file} failed: ${(e as Error).message}`);
    }
  }
  await as(db, "service", () => db.exec("select public.reset_demo()"), { keep: true });
  return db;
}

/**
 * Run `fn` as a persona (or anon / the service role), the way a request through Supabase would.
 * Everything is rolled back afterwards unless `keep` is set, so tests can't affect each other.
 */
export async function as<T>(db: PGlite, who: Who, fn: () => Promise<T>, opts: { keep?: boolean } = {}): Promise<T> {
  const role = who === "anon" ? "anon" : who === "service" ? "service_role" : "authenticated";
  await db.exec("begin");
  try {
    let uid = "";
    if (who === "employee" || who === "manager" || who === "hr") {
      const res = await db.query<{ id: string }>("select id from auth.users where email = $1", [EMAIL[who]]);
      uid = res.rows[0].id;
    }
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role, sub: uid })]);
    await db.exec(`set local role ${role}`);
    const result = await fn();
    await db.exec(opts.keep ? "commit" : "rollback");
    return result;
  } catch (e) {
    await db.exec("rollback");
    throw e;
  }
}

export async function rows<R = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<R[]> {
  return (await db.query<R>(sql, params)).rows;
}

export async function count(db: PGlite, sql: string, params: unknown[] = []): Promise<number> {
  const [row] = await rows<{ n: number | string }>(db, sql, params);
  return Number(row.n);
}

/** How many rows a write actually changed (RLS silently skips rows you may not touch). */
export async function affected(db: PGlite, sql: string, params: unknown[] = []): Promise<number> {
  return (await db.query(sql, params)).affectedRows ?? 0;
}

/** Runs a statement that should fail and returns "<sqlstate> <message>", or "" if it succeeded. */
export async function errorOf(db: PGlite, who: Who, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await as(db, who, () => db.query(sql, params));
    return "";
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return `${err.code ?? ""} ${err.message ?? ""}`.trim();
  }
}
