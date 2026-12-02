# TaoHR Module 1 (Employee Directory and Roles) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a live, deployed HRIS foundation for the fictional Bituin Contact Solutions: role-based login with one-click demo personas, employee directory, profiles, HR management, org chart and audit log, with every permission enforced by Postgres Row Level Security and proven by tests.

**Architecture:** Next.js App Router front end talking directly to Supabase (Postgres + Auth) with the logged-in user's session, so RLS policies are the single source of truth for who sees what. Multi-table writes go through SQL functions (one transaction each). Sensitive fields live in separate tables because RLS filters rows, not columns. A `reset_demo()` SQL function re-seeds deterministic demo data hourly.

**Tech Stack:** Next.js (latest, App Router) + TypeScript strict, Tailwind CSS + shadcn/ui, Supabase (`@supabase/supabase-js`, `@supabase/ssr`, Supabase CLI via `npx`), zod, Vitest, Playwright, GitHub Actions, Vercel.

**Spec:** `docs/superpowers/specs/2026-12-01-module-1-directory-roles-design.md` (read it before starting any task).

## Global Constraints

- Owner is a beginner learning team workflow. **Each task is one branch and one pull request** (branch name given per task), merged only after CI passes. Explain each Git/GitHub/Supabase/Vercel step to the owner as it happens.
- The owner performs every step that involves creating accounts, signing in, or handling secret keys (pasting keys into `.env.local`, Vercel and GitHub secrets). The assistant never types secret keys anywhere.
- No Docker on the owner's machine: never use `supabase start`, `supabase db diff`, or anything needing local containers. Migrations are hand-written SQL in `supabase/migrations/`, applied with `npx supabase db push`.
- Repo is on an exFAT drive: `.gitignore` already includes `._*` and `.DS_Store`; keep them.
- TypeScript `strict: true`; no `any`.
- Times and dates shown in `Asia/Manila`; date-only fields use Postgres `date`.
- Every DB change is a new migration file; never edit an applied migration.
- Secret key (`SUPABASE_SECRET_KEY`) is used only in server-only modules (`import "server-only"`), only for `reset_demo` (cron endpoint + tests) and demo-user creation. All app reads/writes use the user's session.
- Environment variables (names exactly): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DEMO_PASSWORD`, `CRON_SECRET`.
- Demo persona logins (exact): `employee@taohr.test`, `manager@taohr.test`, `hr@taohr.test`, all with password `DEMO_PASSWORD`.
- Roles (exact enum values): `employee`, `manager`, `hr_admin`.
- Employment types (exact): `regular`, `probationary`, `contractual`, `project_based`. Statuses: `active`, `inactive`.
- Government ID formats (exact): SSS `^\d{2}-\d{7}-\d$`, PhilHealth `^\d{2}-\d{9}-\d$`, Pag-IBIG `^\d{4}-\d{4}-\d{4}$`, TIN `^\d{3}-\d{3}-\d{3}-\d{3}$`.
- Text length limits: names 80, job title 100, email 254, phone 30, address line 200, city/province 80, department name 80, relationship 40.
- UI: works at 375px width; every form field has a label; loading, empty and error states on every screen; no lorem ipsum; all data fictional.
- Copy: login page note "Demo data resets every hour."

## Review Focus

1. **Deactivating a manager who still has active direct reports** — expect a clear refusal ("Reassign 3 direct reports before deactivating") rather than orphaned reports. Test in Task 4.
2. **Directory search containing `%`, `_`, `,`, `(`, `)` or quotes** — expect literal matching, no error page (PostgREST `or=` filters break on commas/parentheses). Test in Task 6.
3. **Duplicate work email or employee number when HR adds/edits someone** — expect a field-level message, not a 500. Test in Task 8.
4. **Demo reset while someone is logged in or has a profile URL bookmarked** — expect URLs and sessions to keep working, because seeded employees have fixed UUIDs. Test in Task 2.
5. **Impossible dates** (hire date in the future, separation before hire, employee under 18) — expect validation messages in the form and a DB check as backstop. Tests in Tasks 2 and 8.

---

## File Structure

```
taohr/
├── CLAUDE.md                          # commands, conventions, "never" list (Task 1)
├── README.md                          # portfolio front page (Task 11)
├── .env.example
├── .github/
│   ├── pull_request_template.md
│   └── workflows/ci.yml, reset-demo.yml
├── supabase/migrations/
│   ├── 0001_schema.sql                # tables, enums, constraints, triggers for data integrity
│   ├── 0002_reset_demo.sql            # deterministic seed function
│   ├── 0003_permissions.sql           # helper fns, RLS policies, get_government_ids
│   └── 0004_audit_guards_hr_fns.sql   # audit triggers, persona guards, HR RPCs
├── scripts/create-demo-users.ts       # one-off: creates 3 auth users (secret key)
├── src/
│   ├── app/
│   │   ├── login/page.tsx, actions.ts
│   │   ├── (app)/layout.tsx           # shell: sidebar + user menu, requires session
│   │   ├── (app)/dashboard/page.tsx
│   │   ├── (app)/employees/page.tsx               # directory
│   │   ├── (app)/employees/new/page.tsx           # HR add
│   │   ├── (app)/employees/[id]/page.tsx          # profile tabs
│   │   ├── (app)/employees/[id]/edit/page.tsx     # HR edit job info
│   │   ├── (app)/employees/actions.ts             # server actions for employee writes
│   │   ├── (app)/org-chart/page.tsx
│   │   ├── (app)/departments/page.tsx, actions.ts
│   │   ├── (app)/audit/page.tsx
│   │   └── api/demo/reset/route.ts
│   ├── components/ (ui/ from shadcn, app-specific components)
│   ├── lib/
│   │   ├── supabase/server.ts, client.ts, admin.ts
│   │   ├── auth/session.ts
│   │   ├── validation/employee.ts     # zod schemas
│   │   ├── directory/query.ts         # search/filter/sort param parsing
│   │   ├── org-chart/build-tree.ts
│   │   ├── db-errors.ts               # map Postgres errors to field messages
│   │   └── database.types.ts          # generated
│   └── proxy.ts or middleware.ts      # Supabase session refresh (per current @supabase/ssr guide)
├── tests/db/                          # permission + DB behaviour tests (Vitest, hit dev project)
│   ├── helpers.ts
│   ├── schema.test.ts, permissions.test.ts, audit-guards.test.ts
└── e2e/                               # Playwright
```

---

### Task 1: Project scaffold, CI and first deploy

**Branch:** `chore/scaffold` (the initial design commit already exists on `main`)

**Owner actions in this task:** create the GitHub repo (via `gh`), create a Vercel account and import the repo, set branch protection.

**Files:**
- Create: Next.js app at repo root (`create-next-app` with TypeScript, ESLint, Tailwind, App Router, `src/` dir, import alias `@/*`), `components.json` (shadcn init), `vitest.config.ts`, `playwright.config.ts`, `CLAUDE.md`, `.env.example`, `.github/pull_request_template.md`, `.github/workflows/ci.yml`
- Create: `src/app/page.tsx` (temporary landing: "TaoHR — coming soon"), `src/lib/utils.ts` (shadcn `cn`)
- Test: `src/lib/utils.test.ts`, `e2e/smoke.spec.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test:unit` (Vitest, `src/**/*.test.ts`), `test:db` (Vitest, `tests/db/**/*.test.ts`, run serially), `test:e2e` (Playwright). Vitest uses two projects (`unit`, `db`) so `test:unit` never needs network.

- [ ] **Step 1:** Scaffold into the existing repo without overwriting `docs/` or `.gitignore` (scaffold in a temp dir and move files in if `create-next-app` refuses a non-empty folder). Merge the generated `.gitignore` entries into the existing one.
- [ ] **Step 2:** `npx shadcn@latest init`, then add: `button input label select table tabs dialog alert-dialog card badge avatar dropdown-menu sonner skeleton separator sheet`.
- [ ] **Step 3: Write the failing tests**
  - `src/lib/utils.test.ts`: `cn("px-2", "px-4") === "px-4"`.
  - `e2e/smoke.spec.ts`: `test("home page loads")` → visit `/`, expect text `TaoHR`.
  Run `npm run test:unit` and `npm run test:e2e` before the page/config exist → FAIL.
- [ ] **Step 4:** Add the landing page, Vitest and Playwright config (Playwright `webServer` runs `npm run build && npm run start` on port 3000). Run both → PASS.
- [ ] **Step 5:** Write `CLAUDE.md` (project summary, commands, conventions from Global Constraints, "Never" list: commit `.env*`, use the secret key in client code, edit applied migrations, push to `main`). Write `.env.example` with the five variable names and placeholder values. Write the PR template with sections: What / Why / How / How I tested (checkboxes: Employee, Manager, HR Admin roles; 375px; empty/error states) / Screenshots / AI notes.
- [ ] **Step 6:** `ci.yml`: on `pull_request` and push to `main`: `npm ci`, `lint`, `typecheck`, `test:unit`, `build`. (DB and E2E jobs are added in Task 5.)
- [ ] **Step 7: Commit** in small steps (scaffold, shadcn, tests, docs, CI), then `gh repo create taohr --public --source=. --push` (pushes `main`), push the branch, open the PR with `gh pr create`.
- [ ] **Step 8:** Owner imports the repo in Vercel (framework auto-detected). Confirm the PR shows a Vercel preview link and CI is green, then merge. Confirm production URL shows "TaoHR".
- [ ] **Step 9:** Owner enables branch protection on `main` (Settings → Branches): require PR, require the CI check.

---

### Task 2: Database schema and deterministic demo seed

**Branch:** `feature/db-schema`

**Owner actions:** create Supabase account and project `taohr-dev` (region Southeast Asia/Singapore), copy URL + publishable + secret keys into `.env.local`, choose a `DEMO_PASSWORD`, run `npx supabase login` and `npx supabase link --project-ref <ref>`.

**Files:**
- Create: `supabase/migrations/0001_schema.sql`, `supabase/migrations/0002_reset_demo.sql`, `scripts/create-demo-users.ts`, `src/lib/supabase/admin.ts`, `tests/db/helpers.ts`, `tests/db/schema.test.ts`, `src/lib/database.types.ts` (generated)

**Interfaces:**
- Produces (SQL, schema `public`):
  - enums `app_role ('employee','manager','hr_admin')`, `employment_type ('regular','probationary','contractual','project_based')`, `employee_status ('active','inactive')`
  - tables exactly as spec §7.4: `departments`, `employees`, `employee_employment`, `employee_personal`, `employee_government_ids`, `emergency_contacts`, `user_roles`, `audit_log` (audit table created now, filled in Task 4). Unique: `employees.work_email`, `employees.user_id`, `employee_employment.employee_no`. Checks: length limits from Global Constraints; gov ID regexes; `separation_date >= hire_date`; `hire_date <= current_date`; `birth_date <= current_date - interval '18 years'`; `manager_id <> id`.
  - trigger `prevent_manager_cycle()` BEFORE INSERT/UPDATE OF manager_id on `employees`: raises `'Reporting line would create a cycle'` if the new manager is the employee or any of their reports.
  - `reset_demo() returns void` (security definer, `set search_path = ''`): deletes all rows from the public tables, re-inserts the seed with **fixed UUIDs**, links persona employees to `auth.users` by email and writes their `user_roles`. Sets `set_config('taohr.resetting','on',true)` at start (later triggers skip work when set). Callable only by `service_role` in this task (`revoke execute ... from public, anon, authenticated`); Task 4 extends to HR.
  - Seed content per spec §7.2: ~40 employees, 7 departments, 3–4 level tree, a few `inactive`. Required shape (tests rely on it): `employee@taohr.test` persona is an Operations agent whose manager is the `manager@taohr.test` persona (an Operations team lead); the manager persona has ≥3 direct reports and ≥1 indirect report; `hr@taohr.test` persona is the HR Manager. Personas have `is_demo_persona = true`. Every employee has employment, personal, government ID rows and ≥1 emergency contact.
- Produces (TS): `src/lib/supabase/admin.ts` → `createAdminClient(): SupabaseClient<Database>` (server-only, secret key). `tests/db/helpers.ts` → `adminClient()`, `resetDemo(): Promise<void>`, `signInAs(persona: "employee" | "manager" | "hr"): Promise<SupabaseClient<Database>>` (publishable key + password sign-in), `personaEmployeeId(persona): Promise<string>`.
- `scripts/create-demo-users.ts`: idempotently creates the three auth users (`email_confirm: true`, password `DEMO_PASSWORD`) with the admin API, then calls `reset_demo`. Run with `npx tsx --env-file=.env.local scripts/create-demo-users.ts`. Add npm script `db:types` → `npx supabase gen types typescript --project-id $SUPABASE_PROJECT_REF > src/lib/database.types.ts`.

Tests run with RLS enabled on every table and **no policies yet**, using the admin client.

- [ ] **Step 1: Write failing tests** in `tests/db/schema.test.ts` (each test begins with `resetDemo()` in `beforeAll`):
  - `seeds about 40 employees across 7 departments` → employees count between 35 and 45; departments count 7.
  - `persona reporting shape` → employee persona's `manager_id` = manager persona id; manager persona has ≥3 direct and ≥1 indirect report.
  - `reset is deterministic` → persona employee ids identical across two `resetDemo()` calls.
  - `rejects invalid SSS format` → insert gov IDs with `sss_no = '123'` fails with code `23514`.
  - `rejects separation before hire` → update fails `23514`.
  - `rejects hire date in the future` → fails `23514`.
  - `rejects employee under 18` → personal row with birth date 10 years ago fails `23514`.
  - `rejects self as manager` and `rejects reporting cycle` (set CEO's manager to an agent) → errors.
  - `anon client reads nothing` → publishable-key client without login gets 0 employees.
  Run `npm run test:db` → FAIL (tables missing).
- [ ] **Step 2:** Write `0001_schema.sql`; `npx supabase db push`. Write `0002_reset_demo.sql`; push. Run `create-demo-users.ts`. Run `npm run db:types`.
- [ ] **Step 3:** Run `npm run test:db` → all PASS.
- [ ] **Step 4: Commit** (schema, seed, scripts/helpers, types as separate commits), push, open PR. CI doesn't run DB tests yet; paste local test output into "How I tested".

---

### Task 3: Permissions (RLS policies and government ID access)

**Branch:** `feature/permissions`

**Files:**
- Create: `supabase/migrations/0003_permissions.sql`, `tests/db/permissions.test.ts`

**Interfaces:**
- Consumes: Task 2 tables and helpers.
- Produces (SQL, all `stable security definer set search_path = ''`):
  - `current_employee_id() returns uuid`
  - `current_role() returns app_role` (name it `current_app_role()` to avoid clashing with SQL `current_role`)
  - `is_hr_admin() returns boolean`
  - `is_in_my_team(target uuid) returns boolean` — true when the caller has role `manager` or `hr_admin` and is a direct or indirect manager of `target` (recursive walk up `manager_id` from `target`; caller themselves excluded).
  - `get_government_ids(target uuid, reveal boolean default false) returns table(employee_id uuid, sss_no text, philhealth_no text, pagibig_no text, tin text)` — allowed for self or HR, else raises `'Not allowed'`. When `reveal` is false every digit except the last 4 digits is replaced by `•` (dashes kept). When true, inserts one `audit_log` row (`action 'reveal_gov_id'`, `table_name 'employee_government_ids'`, `record_id target`, `actor_user_id auth.uid()`).
- Policies, exactly matching spec §7.3:
  - `employees`: select → any authenticated; insert/update/delete → `is_hr_admin()`.
  - `employee_employment`, `emergency_contacts`: select → self or `is_in_my_team` or HR. `employee_employment` write → HR. `emergency_contacts` insert/update/delete → self or HR.
  - `employee_personal`: select/update → self or HR; insert/delete → HR.
  - `employee_government_ids`: **no select policy**; insert → HR. Updates go through `hr_set_government_ids(target, sss, philhealth, pagibig, tin_no)` (security definer, HR only), because Postgres applies SELECT policies to the rows an UPDATE finds, so a plain UPDATE with no select policy changes 0 rows.
  - `user_roles`: select → own row or HR; write → HR.
  - `departments`: select → authenticated; write → HR.
  - `audit_log`: select → HR; no write policies.

- [ ] **Step 1: Write failing tests** `tests/db/permissions.test.ts` (one `describe` per persona; `resetDemo()` in `beforeAll`; "outsider" = an active employee not in the manager persona's team, "teammate" = a direct report of the manager persona other than the employee persona):
  - Employee: `can read all directory rows`; `can read own personal, employment, emergency contacts`; `cannot read outsider's personal, employment, emergency contacts` (0 rows); `cannot read any role but own`; `cannot update own employees row` (job_title unchanged after update attempt); `can update own personal phone`; `cannot update teammate's personal row`; `cannot select employee_government_ids directly` (0 rows or error); `get_government_ids(self) returns masked values` (`sss_no` matches `/^••-••••\d{3}-\d$/`: only the last 4 digits visible); `get_government_ids(outsider) raises`; `cannot read audit_log`; `cannot insert employees`.
  - Manager: `can read team employment and emergency contacts including indirect report`; `cannot read team personal rows`; `cannot read outsider employment`; `get_government_ids(teammate) raises`; `cannot update team employees`.
  - HR: `can read every table for any employee`; `get_government_ids(any, reveal true) returns full numbers and writes one audit row`; `can update an employee's job_title`; `can read audit_log`.
  Run `npm run test:db` → FAIL (no policies yet means reads return nothing).
- [ ] **Step 2:** Write `0003_permissions.sql`, push, regenerate types.
- [ ] **Step 3:** `npm run test:db` → PASS (including Task 2 tests).
- [ ] **Step 4: Commit**, push, PR. In the PR description, include the permission matrix table from the spec so the reviewer can check tests against it.

---

### Task 4: Audit trail, demo persona guards and HR database functions

**Branch:** `feature/audit-and-guards`

**Files:**
- Create: `supabase/migrations/0004_audit_guards_hr_fns.sql`, `tests/db/audit-guards.test.ts`

**Interfaces:**
- Produces (SQL):
  - `audit_row_change()` trigger fn (security definer) AFTER INSERT/UPDATE/DELETE on `employees`, `employee_employment`, `employee_personal`, `employee_government_ids`, `emergency_contacts`, `departments`, `user_roles`. `changes` jsonb = `{"old": {...}, "new": {...}}` containing **only changed columns** (insert: new only; delete: old only). Gov ID values in `changes` are replaced by `"(changed)"`. Skips when `current_setting('taohr.resetting', true) = 'on'`.
  - `guard_demo_personas()` BEFORE UPDATE/DELETE trigger on `employees` (blocks change of `status`, `department_id`, `manager_id`, `is_demo_persona`, and delete, when `old.is_demo_persona`), on `user_roles` (blocks role change/delete for persona users), on `employee_employment` (blocks `separation_date` set for personas). Error message: `'Demo accounts are locked so the demo keeps working.'` Skips when resetting.
  - `hr_create_employee(payload jsonb) returns uuid` (security invoker, so RLS applies): inserts employees + employment + personal + government IDs + emergency contacts in one transaction. Payload keys mirror the zod schema in Task 8 (`employee`, `employment`, `personal`, `government_ids`, `emergency_contacts[]`).
  - `hr_deactivate_employee(target uuid, separation date) returns void` (security invoker): raises `'Reassign N direct reports before deactivating'` when `target` has active direct reports; otherwise sets `status = 'inactive'` and `separation_date`.
  - Extend `reset_demo()` (via `create or replace` in this migration) to also allow callers where `is_hr_admin()`.

- [ ] **Step 1: Write failing tests** `tests/db/audit-guards.test.ts`:
  - `HR edit of job_title writes audit row with only job_title in changes`.
  - `audit for gov ID change hides values` → changes contain `"(changed)"`, not the number.
  - `reset_demo leaves audit_log empty`.
  - `HR cannot deactivate, move or change role of personas` (3 cases, each errors with the locked message).
  - `HR can edit persona job_title` (not locked).
  - `hr_create_employee creates all related rows` and `rolls back everything when gov ID is invalid` (employee count unchanged).
  - `hr_create_employee as employee persona is rejected`.
  - `hr_deactivate_employee refuses manager with active reports` (message includes the count) and `deactivates a leaf employee`.
  - `HR can call reset_demo; employee cannot`.
  Run → FAIL.
- [ ] **Step 2:** Write migration, push, regenerate types. Run → PASS.
- [ ] **Step 3: Commit**, push, PR.

---

### Task 5: Auth, demo login and app shell

**Branch:** `feature/auth-shell`

**Owner actions:** add the five env vars to Vercel (Preview + Development → dev project; Production comes in Task 11) and to GitHub Actions secrets.

**Files:**
- Create: `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/proxy.ts` (or `src/middleware.ts`, per the installed Next.js version and the current `@supabase/ssr` guide), `src/lib/auth/session.ts`, `src/app/login/page.tsx`, `src/app/login/actions.ts`, `src/app/(app)/layout.tsx`, `src/components/app-sidebar.tsx`, `src/components/user-menu.tsx`, `src/app/(app)/dashboard/page.tsx` (placeholder heading only), `e2e/auth.spec.ts`
- Modify: `src/app/page.tsx` → redirect to `/dashboard` (or `/login` when signed out); `.github/workflows/ci.yml`

**Interfaces:**
- Produces:
  - `createClient(): Promise<SupabaseClient<Database>>` in `server.ts` (cookie-based); `createBrowserClient()` wrapper in `client.ts`.
  - `type Role = "employee" | "manager" | "hr_admin"`; `type CurrentUser = { userId: string; employeeId: string; role: Role; displayName: string; jobTitle: string }`.
  - `getCurrentUser(): Promise<CurrentUser | null>`, `requireUser(): Promise<CurrentUser>` (redirects to `/login`; signs out and redirects with `?error=inactive` if the employee is inactive), `requireRole(...roles: Role[]): Promise<CurrentUser>` (renders Next `forbidden()`/`notFound()` — pick one and use it everywhere; prefer `notFound()` so hidden pages don't reveal existence).
  - Server actions: `signIn(formData)`, `signInAsDemo(persona: "employee" | "manager" | "hr")` (uses server-side `DEMO_PASSWORD`), `signOut()`.
  - Sidebar items: Dashboard, Employees, Org chart (all); Departments, Audit log (HR only).
- CI: add job `db-and-e2e` (needs secrets; `concurrency: { group: dev-database, cancel-in-progress: false }` so runs never reset the dev DB under each other): `test:db`, then Playwright install + `test:e2e`.

- [ ] **Step 1: Write failing E2E** `e2e/auth.spec.ts`:
  - `demo login as Employee shows employee name and no HR links`.
  - `demo login as HR shows Departments and Audit log links`.
  - `signed-out visit to /dashboard redirects to /login`.
  - `sign out returns to login`.
  - `login page shows demo reset note` → text "Demo data resets every hour."
  Run → FAIL.
- [ ] **Step 2:** Implement clients, session refresh file, session helpers, login page (email/password form + three large demo buttons, each with a one-line description of the role), shell layout (sidebar collapses into a `sheet` on mobile), user menu with name, role badge and sign out.
- [ ] **Step 3:** Run E2E → PASS. Run full CI locally (`lint`, `typecheck`, `test:unit`, `test:db`, `test:e2e`, `build`).
- [ ] **Step 4: Commit**, push, PR; check the demo buttons on the Vercel preview link.

---

### Task 6: Employee directory

**Branch:** `feature/directory`

**Files:**
- Create: `src/lib/directory/query.ts`, `src/lib/directory/query.test.ts`, `src/app/(app)/employees/page.tsx`, `src/components/directory/*` (filters bar, table, mobile card list, pagination), `src/components/employee-avatar.tsx`, `e2e/directory.spec.ts`

**Interfaces:**
- Produces:
  - `type DirectoryParams = { q: string; department: string | null; status: "active" | "inactive" | "all"; type: EmploymentType | null; sort: "name" | "department" | "title"; page: number }`
  - `parseDirectoryParams(searchParams: Record<string, string | string[] | undefined>): DirectoryParams` — defaults: `q ""`, `status "active"`, `sort "name"`, `page 1`; invalid values fall back to defaults; `page` clamped ≥1.
  - `escapeSearchTerm(q: string): string` — escapes `%`, `_`, `\` for `ilike`, and makes the term safe inside a PostgREST `or=` filter (quote it; escape `"` and `\`).
  - Page size 20. Search matches first name, last name, preferred name, job title, work email.
  - `EmployeeAvatar({ firstName, lastName, size })` — initials on a colour derived deterministically from the name.
  - Employment-type filter applies only for viewers who can see employment rows; for others the filter is hidden (they'd get no matches).

- [ ] **Step 1: Write failing unit tests** `query.test.ts`:
  - `defaults when params empty`; `invalid status falls back to active`; `page "abc" becomes 1`; `page "-3" becomes 1`.
  - `escapeSearchTerm("50%_off")` contains `\%` and `\_`.
  - `escapeSearchTerm('a,b) or (x')` produces a value that, used in the `or` filter, is a single quoted term (assert the exact output string you choose).
- [ ] **Step 2:** Run → FAIL; implement `query.ts`; run → PASS.
- [ ] **Step 3: Write failing E2E** `directory.spec.ts`: `search "santos" finds matching employees`; `department filter narrows list`; `status filter "all" includes inactive employees`; `search with "%,()" shows empty state not error`; `mobile width shows card list`.
- [ ] **Step 4:** Implement the page (server component reading `searchParams`; filter bar updates the URL; empty state "No employees match your filters" with a clear-filters link; skeleton loading). Run → PASS.
- [ ] **Step 5: Commit**, push, PR with desktop + mobile screenshots.

---

### Task 7: Employee profile and self-service edits

**Branch:** `feature/profile`

**Files:**
- Create: `src/app/(app)/employees/[id]/page.tsx`, `src/components/profile/*` (header, tabs, overview, personal, employment, government-ids, emergency-contacts, edit dialogs), `src/app/(app)/employees/actions.ts`, `src/lib/validation/employee.ts`, `src/lib/validation/employee.test.ts`, `src/lib/db-errors.ts`, `src/lib/db-errors.test.ts`, `e2e/profile.spec.ts`

**Interfaces:**
- Consumes: `requireUser`, `get_government_ids`, RLS.
- Produces:
  - zod schemas in `validation/employee.ts` (exported, reused in Task 8): `personalSchema`, `emergencyContactSchema`, `governmentIdsSchema`, `employmentSchema`, `employeeCoreSchema`, `createEmployeeSchema` (composite, shape = `hr_create_employee` payload). All length limits and regexes from Global Constraints; `birth_date` ≥18 years ago; `hire_date` ≤ today (Asia/Manila); `separation_date` ≥ `hire_date`.
  - `type ActionResult = { ok: true } | { ok: false; formError?: string; fieldErrors?: Record<string, string> }`
  - `mapDbError(error: { code?: string; message: string; details?: string }): Pick<ActionResult & { ok: false }, "formError" | "fieldErrors">` — `23505` on `work_email`/`employee_no` → field errors "Already used by another employee"; `23514` → form error "Some values aren't allowed"; message `'Demo accounts are locked…'` and `'Reassign N…'` passed through as form errors; anything else → "Something went wrong. Please try again."
  - Server actions: `updateMyPersonal(employeeId, formData)`, `upsertEmergencyContact(employeeId, formData)`, `deleteEmergencyContact(contactId)`, `revealGovernmentIds(employeeId)` → returns full numbers (calls `get_government_ids(..., true)`).
  - Tab visibility (UI mirrors RLS; RLS still the guard): Overview (all); Personal (self, HR); Employment (self, team manager, HR); Government IDs (self, HR); Emergency contacts (self, team manager, HR). Tab chosen via `?tab=`; a tab the viewer can't see falls back to Overview. Unknown employee id → `notFound()`.

- [ ] **Step 1: Write failing unit tests**: `employee.test.ts` — `accepts valid SSS`, `rejects SSS without dashes`, same pair for PhilHealth, Pag-IBIG, TIN; `rejects birth date under 18`; `rejects future hire date`; `rejects separation before hire`; `rejects name over 80 chars`. `db-errors.test.ts` — one test per mapping above.
- [ ] **Step 2:** Run → FAIL; implement; run → PASS.
- [ ] **Step 3: Write failing E2E** `profile.spec.ts`: `employee sees own Personal tab`; `employee visiting outsider ?tab=personal sees Overview only`; `manager sees teammate Employment and Emergency tabs but not Personal`; `gov IDs masked until Reveal clicked` (HR); `employee edits own phone and sees it saved`; `invalid phone length shows field error`.
- [ ] **Step 4:** Implement page and dialogs (edit buttons only on fields the viewer may edit; buttons disabled while pending; success toast). Run → PASS.
- [ ] **Step 5: Commit**, push, PR.

---

### Task 8: HR management (add, edit, deactivate, departments)

**Branch:** `feature/hr-management`

**Files:**
- Create: `src/app/(app)/employees/new/page.tsx`, `src/app/(app)/employees/[id]/edit/page.tsx`, `src/components/hr/*` (employee form, manager picker, deactivate dialog), `src/app/(app)/departments/page.tsx`, `src/app/(app)/departments/actions.ts`, `e2e/hr.spec.ts`
- Modify: `src/app/(app)/employees/actions.ts` (add HR actions), profile header (HR buttons)

**Interfaces:**
- Consumes: `createEmployeeSchema`, `employeeCoreSchema`, `employmentSchema`, `mapDbError`, `hr_create_employee`, `hr_deactivate_employee`, `requireRole`.
- Produces: server actions `createEmployee(formData) → ActionResult & { id?: string }` (redirects to the new profile on success), `updateEmployeeJob(id, formData)` (job title, department, manager, role, employment fields; role change writes `user_roles` only when the employee has a `user_id`), `deactivateEmployee(id, formData)`, `createDepartment`, `renameDepartment`, `setDepartmentHead`, `deleteDepartment` (FK violation `23503` → "Move this department's employees first").
- Manager picker excludes the employee themselves and their reports (UI); the DB cycle trigger is the backstop.

- [ ] **Step 1: Write failing E2E** `hr.spec.ts`:
  - `HR adds employee and finds them in the directory`.
  - `duplicate work email shows field error` (use a seeded email).
  - `future hire date shows field error`.
  - `deactivating a manager with reports shows reassign message`.
  - `deactivating a leaf employee hides them from default directory`.
  - `persona cannot be deactivated` → locked message shown.
  - `employee cannot open /employees/new` → 404 page.
  - `HR creates and renames a department`.
- [ ] **Step 2:** Run → FAIL. Implement pages/actions (submit button disabled while pending to prevent double-submit). Run → PASS.
- [ ] **Step 3: Commit**, push, PR.

---

### Task 9: Org chart and role-aware dashboard

**Branch:** `feature/org-chart-dashboard`

**Files:**
- Create: `src/lib/org-chart/build-tree.ts`, `src/lib/org-chart/build-tree.test.ts`, `src/app/(app)/org-chart/page.tsx`, `src/components/org-chart/*`, `src/components/dashboard/*`, `e2e/org-dashboard.spec.ts`
- Modify: `src/app/(app)/dashboard/page.tsx`

**Interfaces:**
- Produces:
  - `type OrgNode = { id: string; name: string; jobTitle: string; department: string; reports: OrgNode[] }`
  - `buildOrgTree(rows: { id: string; managerId: string | null; name: string; jobTitle: string; department: string }[]): OrgNode[]` — roots are rows with no manager or whose manager isn't in `rows`; children sorted by name; must not loop on bad data (ignore a row already placed).
  - Org chart: expandable nested list (keyboard accessible, `aria-expanded`), active employees only, root expanded one level; "Jump to my team" for managers; names link to profiles.
  - Dashboard: Employee → own summary card + links; Manager → team size (direct + indirect) and direct-reports list; HR → headcount, headcount by department (simple bar list), 5 most recent hires (HR can read employment), 5 latest audit events.

- [ ] **Step 1: Write failing unit tests** `build-tree.test.ts`: `single root with nested reports`; `orphan whose manager is filtered out becomes a root`; `children sorted by name`; `does not loop on a cycle in input`.
- [ ] **Step 2:** Run → FAIL; implement; → PASS.
- [ ] **Step 3: Write failing E2E**: `org chart shows CEO and expands to a department head`; `manager sees team size including indirect report`; `HR dashboard shows headcount 35–45`.
- [ ] **Step 4:** Implement; run → PASS.
- [ ] **Step 5: Commit**, push, PR.

---

### Task 10: Audit log page, demo reset button and hourly reset

**Branch:** `feature/audit-reset`

**Owner actions:** add `CRON_SECRET` and the production app URL (`APP_URL`) to GitHub Actions secrets after Task 11; for now the workflow targets the preview/dev URL via `workflow_dispatch`.

**Files:**
- Create: `src/app/(app)/audit/page.tsx`, `src/components/audit/*`, `src/lib/audit/format-changes.ts`, `src/lib/audit/format-changes.test.ts`, `src/app/api/demo/reset/route.ts`, `.github/workflows/reset-demo.yml`, `e2e/audit-reset.spec.ts`
- Modify: HR dashboard (add "Reset demo data" button with confirm dialog), `src/app/(app)/employees/actions.ts` or a new `src/app/(app)/demo-actions.ts` → `resetDemoData()` (requires HR; calls `reset_demo` as the user)

**Interfaces:**
- Produces:
  - `formatChanges(action: string, changes: { old?: Record<string, unknown>; new?: Record<string, unknown> } | null): { field: string; before: string; after: string }[]` — readable labels (`job_title` → "Job title"), `null`/missing → "—".
  - Audit page: newest first, 25 per page, filters by action and by table, shows actor name (join actor `user_id` → employee), record name, Manila time.
  - `POST /api/demo/reset`: 401 unless header `Authorization: Bearer ${CRON_SECRET}`; on success calls `reset_demo` with `createAdminClient()`, returns `{ ok: true }`.
  - `reset-demo.yml`: `schedule: cron "0 * * * *"` plus `workflow_dispatch`; one `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/demo/reset"`.

- [ ] **Step 1: Write failing unit tests** `format-changes.test.ts`: `update lists only changed fields with labels`; `insert shows "—" before`; `null changes returns []`.
- [ ] **Step 2:** Run → FAIL; implement; → PASS.
- [ ] **Step 3: Write failing E2E**: `HR edit appears at top of audit log`; `revealing gov IDs is logged`; `reset button restores a deactivated employee`; `POST /api/demo/reset without secret returns 401`.
- [ ] **Step 4:** Implement; run → PASS.
- [ ] **Step 5: Commit**, push, PR.

---

### Task 11: Production launch and README

**Branch:** `chore/launch`

**Owner actions:** create Supabase project `taohr-prod`; `npx supabase link` to it and `npx supabase db push`; run `create-demo-users.ts` against prod env; add Production env vars in Vercel; add `CRON_SECRET` + `APP_URL` (production URL) GitHub secrets; trigger `reset-demo` once manually; relink the CLI to dev afterwards.

**Files:**
- Create: `README.md`, `docs/screenshots/*.png`
- Modify: `CLAUDE.md` (add "Applying migrations to production" checklist from spec §7.9)

- [ ] **Step 1:** Accessibility and polish pass on every screen: keyboard-only navigation through login → directory → profile; labels; contrast; 375px; empty/error/loading states. Fix issues found (commit each).
- [ ] **Step 2:** Merge-to-production checklist run: prod migrations applied, demo users exist, all three demo buttons work on the production URL, hourly workflow succeeded once.
- [ ] **Step 3:** Screenshots (login, directory desktop + mobile, profile with masked IDs, org chart, HR dashboard, audit log).
- [ ] **Step 4:** README: one-line pitch; live link + "Try it: click Employee, Manager or HR Admin"; screenshots; features; "How permissions work" (the matrix + why sensitive data is in separate tables + gov ID reveal auditing); tech stack; architecture sketch; "How I built it with Claude Code" (workflow: spec → plan → PR per feature, what AI did, what I reviewed/changed — owner writes this part in their own words); tests and CI; local setup; known limits (shared demo resets hourly; GitHub disables scheduled workflows after 60 days of repo inactivity, so push at least every two months); roadmap (Modules 2–5).
- [ ] **Step 5: Commit**, push, PR, merge. Confirm production deploy.

---

## Self-review notes
- Spec coverage: goals §2 → Tasks 5–11; non-goals respected (no uploads, no HR-created logins); anti-goals → Tasks 3, 4, 10 (privacy, demo safety); constraints §5 → Global Constraints; data model §7.4 → Tasks 2–4; screens §7.5 → Tasks 5–10; demo safety §7.6 → Tasks 4, 10, 11; testing §7.7 → every task; workflow §7.8 → branch/PR per task, Task 1; environments §7.9 → Tasks 2, 5, 11.
- "Deactivated employees cannot log in" → `requireUser` in Task 5 (personas are locked active, so it only matters if future logins exist).
