# TaoHR — Module 1: Employee Directory and Roles

**Date:** 2026-12-01
**Status:** Approved by owner 2026-12-01
**Part of:** TaoHR, a portfolio HRIS built in five modules (1 Directory + roles, 2 Attendance, 3 Leave, 4 Philippine payroll, 5 AI HR assistant)

---

## 1. Intent and the why

The owner is applying for the remote **AI Product Engineer** role at KAMI Workforce, a Philippine HR/workforce software company whose core product is an HRIS. The role is Claude Code-first and values product thinking, UI/UX judgment, rapid prototyping, and testing your own work.

The owner has not built software before. TaoHR serves two purposes at once:

1. **Portfolio:** one live, polished HRIS that a KAMI hiring manager can open and understand in under two minutes, built module by module the way a real product grows.
2. **Learning by doing:** the owner learns the real team workflow (branches, small commits, pull requests, review, CI, preview deploys, production deploys) on this project. Process is part of the deliverable, not overhead.

Module 1 is the foundation every later module depends on: who the employees are, how they're organised, and who is allowed to see and change what.

## 2. Goals

- A recruiter can click one of three demo buttons (**Employee**, **Manager**, **HR Admin**) and immediately see how the app differs by role. No sign-up.
- HR Admin can add, edit and deactivate employees.
- Everyone can browse a company directory with search and filters.
- Employee profiles show personal, job, government ID and emergency contact information, each visible only to the right people.
- An org chart shows the reporting structure.
- An audit log records who changed what, when.
- Permissions are enforced in the database (Postgres Row Level Security), not just hidden in the UI, and there are automated tests proving an employee cannot read another employee's private data even by calling the API directly.
- Deployed live on Vercel with a working public URL, mobile-friendly.
- A README that sells the project: what it is, screenshots, live link, demo instructions, the tech stack, and how it was built with Claude Code.

## 3. Non-goals (later modules or never)

- Attendance, leave, payroll, performance, AI features (Modules 2–5).
- Self-registration or multi-company (multi-tenant) support. TaoHR is one fictional company.
- Real email delivery (invites, password resets).
- Logins for HR-created employees. Employees that HR adds are records only (no `user_id`); the only accounts are the three demo personas.
- File uploads of any kind in Module 1, including profile photos. Everyone gets a generated initials avatar.
- Internationalisation; the UI is in English.

## 4. Anti-goals (would make this a failure even if it "works")

- **A visitor can break the demo.** Recruiters will log in as HR Admin and delete things. The demo must recover automatically (see §7.6).
- **Privacy leaks.** Any path where an Employee can see another employee's government IDs, birth date, address or emergency contacts, including via direct API/Supabase calls.
- **Looks like a tutorial project.** Generic unstyled tables, lorem ipsum, "John Doe" data. It should feel like a real product for a real Philippine company.
- **Uses real personal data.** All data is fictional.
- **Unexplainable code.** The owner must be able to walk through every part in an interview. Prefer boring, conventional patterns over clever ones.

## 5. Constraints

- **Owner's machine:** macOS, Node 22, npm 10, Git and GitHub CLI (signed in). **No Docker**, so local Supabase is not available; development uses a hosted Supabase project.
- **Project folder:** `/Volumes/T7/AI Engineer/taohr` on an exFAT external drive. macOS writes `._*` AppleDouble files there, so `.gitignore` must include `._*` and `.DS_Store`.
- **Cost:** free tiers only (Supabase free allows two projects: use one for dev/test, one for production; Vercel Hobby; GitHub free).
- **Locale:** Philippines. Times in `Asia/Manila`, currency PHP (for later modules), Philippine government ID formats.
- **Privacy:** follow the spirit of the Philippine Data Privacy Act (RA 10173): least privilege, sensitive data restricted, changes audited.
- **Workflow:** every feature is built on a branch and merged through a pull request with a description, even though the owner works solo. CI must pass before merge.

## 6. Approaches considered

### 6.1 Overall shape (decided by the owner)
| Option | Trade-off |
|---|---|
| **One HRIS, five modules** ✅ | Mirrors KAMI's single platform, compounds into one impressive live link, forces practice of adding features to existing code. Module 1 must be finished before others start. |
| Five separate small apps | Independent and quicker to start, but five thin demos, and no practice working within an existing codebase. |

### 6.2 Tech stack (assistant's call; owner handed over the "how")
| Option | Trade-off |
|---|---|
| **Next.js + Supabase** ✅ | Postgres, auth, Row Level Security and storage in one free service; least custom backend code; very common stack; Claude Code is strong with it. Permissions live in SQL policies, which is excellent to show in an interview. |
| Next.js + Prisma + Neon Postgres + Auth.js | More control, more backend code to write and explain; permissions enforced only in app code. |
| Laravel (PHP) | Mature for business apps, but a second language to learn and less common in AI-first teams. |

## 7. The design

### 7.1 Stack
- **Next.js** (App Router) with **TypeScript** (strict).
- **Supabase**: Postgres, Auth (email + password), Row Level Security.
- **Tailwind CSS** + **shadcn/ui** components.
- **Vitest** for unit tests and RLS/permission tests (run against the dev Supabase project with the three demo users).
- **Playwright** for end-to-end tests of the key flows.
- **GitHub Actions** CI: lint, typecheck, unit tests, build on every PR.
- **Vercel** hosting: preview deploy per PR, production deploy on merge to `main`.
- Database changes as hand-written SQL migration files in `supabase/migrations/`, applied with the Supabase CLI via `npx` (no Docker needed for `link`/`db push`).

### 7.2 The fictional company
**Bituin Contact Solutions, Inc.** — a fictional mid-size BPO in Ortigas, Pasig City, Metro Manila (fictional; any resemblance to a real company is unintended).

- ~40 employees with realistic Filipino names, varied genders, ages and tenure.
- Departments: Executive, Operations (largest: team leads and agents across two accounts), Quality Assurance, Workforce Management, Human Resources, Finance, IT.
- Employment types: Regular, Probationary, Contractual, Project-based.
- Statuses: mostly Active, a few Inactive (separated) to show filtering.
- Reporting tree 3–4 levels deep (CEO → department heads → team leads → agents).
- Government IDs fake but correctly formatted (SSS `00-0000000-0`, PhilHealth `00-000000000-0`, Pag-IBIG `0000-0000-0000`, TIN `000-000-000-000`).
- Avatars: generated initials (no photos of real people, no uploads).

Demo personas:
| Button | Persona | Why |
|---|---|---|
| Employee | An Operations agent | Sees the most restricted view |
| Manager | That agent's Operations team lead | Sees their team |
| HR Admin | The HR Manager | Sees and edits everything |

### 7.3 Roles and what each can do

"Team" means **direct and indirect reports** (everyone below you in the reporting tree).

| Data / action | Employee | Manager | HR Admin |
|---|---|---|---|
| Directory card of anyone (name, avatar, job title, department, work email, work phone, manager, status) | ✅ | ✅ | ✅ |
| Own full profile | ✅ | ✅ | ✅ |
| Team's employment details (hire date, employment type, employee number) | — | ✅ | ✅ (everyone) |
| Team's emergency contacts | — | ✅ | ✅ (everyone) |
| Personal details (birth date, home address, personal email/phone, civil status) | own only | own only | everyone |
| Government IDs | own (masked, click to reveal) | own only | everyone (masked, click to reveal; reveal is audited) |
| Edit own contact info, address, emergency contacts | ✅ | ✅ | ✅ |
| Edit job info, department, manager, role, status | — | — | ✅ |
| Add / deactivate employees | — | — | ✅ |
| Manage departments | — | — | ✅ |
| View audit log | — | — | ✅ |

Rules:
- Role is stored per user (`employee`, `manager`, `hr_admin`). A Manager is anyone with role `manager`; their team is computed from the reporting tree.
- Deactivation is a soft status change with a separation date; employees are never hard-deleted.
- Inactive employees cannot log in and appear in the directory only when the status filter includes them.
- An employee cannot be set as their own manager, and the reporting tree cannot contain cycles (enforced in the database).
- **Every rule in this table is enforced by the database**, not only hidden in the UI. Because Row Level Security filters rows, not columns, any field with narrower visibility than the directory card lives in its own table (see §7.4).
- Only HR Admin can write to `employees`, `employee_employment` and `user_roles`. Self-service edits go only to `employee_personal` (contact info and address) and `emergency_contacts`, so nobody can change their own job title, manager, role or status.

### 7.4 Data model (Postgres)

Sensitive fields are split into their own tables so RLS policies stay simple and readable.

- **departments** — id, name, head_employee_id (nullable), created_at
- **employees** (directory card only; readable by every logged-in user) — id, user_id (→ auth.users, nullable), first_name, middle_name, last_name, preferred_name, job_title, department_id, manager_id (→ employees), work_email, work_phone, status, is_demo_persona, created_at, updated_at
- **employee_employment** (self, managers of that employee, HR) — employee_id (PK/FK), employee_no, employment_type, hire_date, separation_date
- **user_roles** (readable by self and HR; writable by HR only) — user_id (PK), role (`employee`/`manager`/`hr_admin`)
- **employee_personal** — employee_id (PK/FK), birth_date, sex, civil_status, personal_email, personal_phone, address_line, city, province, postal_code
- **employee_government_ids** — employee_id (PK/FK), sss_no, philhealth_no, pagibig_no, tin. **No direct read access for any role.** Reads go only through `get_government_ids(employee_id, reveal boolean)`: it checks the caller may see that employee (self or HR), returns numbers masked except the last few digits unless `reveal` is true, and writes a `reveal_gov_id` audit row whenever a full number is returned (including an employee revealing their own). HR writes go to the table under an HR-only policy.
- **emergency_contacts** — id, employee_id, name, relationship, phone
- **audit_log** — id, actor_user_id, action (`insert`/`update`/`delete`/`reveal_gov_id`), table_name, record_id, changes (jsonb: old/new for changed fields only), created_at

Supporting SQL:
- `current_employee_id()` — the employee row of the logged-in user.
- `is_hr_admin()` — whether the logged-in user is HR Admin.
- `is_in_my_team(employee_id)` — recursive check over the reporting tree.
- `get_government_ids(employee_id, reveal)` — the only read path for government IDs (above).
- Audit triggers on employees, employee_personal, employee_government_ids, emergency_contacts, departments.
- RLS enabled on every table, policies written to match §7.3 exactly.

### 7.5 Screens

```
┌───────────────────────────────────────────────────────────┐
│  TaoHR · Bituin Contact Solutions        [Ana Cruz ▾]     │
├───────────┬───────────────────────────────────────────────┤
│ Dashboard │  Employees                      [+ Add] (HR)  │
│ Employees │  🔍 Search…   Dept ▾  Status ▾  Type ▾        │
│ Org chart │  ──────────────────────────────────────────── │
│ Depts(HR) │  Ana Cruz     Operations   Team Lead  Active  │
│ Audit(HR) │  Ben Reyes    Finance      Analyst    Active  │
└───────────┴───────────────────────────────────────────────┘
```

1. **Login** — email/password form plus three large "Try as Employee / Manager / HR Admin" demo buttons with a one-line description of each role. Short note that demo data resets every hour.
2. **Dashboard** — role-aware. Employee: own summary card and quick links. Manager: team size, team list. HR Admin: headcount, by-department breakdown, recent hires, recent audit events.
3. **Employee directory** — search by name/title/email; filter by department, status, employment type; sort; pagination; responsive (cards on mobile, table on desktop).
4. **Employee profile** — tabs: Overview, Personal, Employment, Government IDs, Emergency contacts. Tabs the viewer may not see are hidden; fields they may edit show an Edit button.
5. **Add / edit employee** (HR) — validated form; manager picker; department picker; role picker.
6. **Deactivate employee** (HR) — confirm dialog with separation date.
7. **Org chart** — expandable tree starting at the CEO; click a person to open their profile; managers can jump to "my team".
8. **Departments** (HR) — list, add, rename, set head.
9. **Audit log** (HR) — filterable list: who, what, which record, when, and a readable before → after diff.

UI quality bar: consistent spacing, empty states, loading states, clear error messages, accessible (labels, keyboard navigation, contrast), works at 375px width.

### 7.6 Demo safety
Recruiters share one HR Admin login, so one visitor's edits are seen by the next until a reset. The design accepts that, limits the damage, and recovers quickly:
- Three fixed demo accounts, seeded, flagged `is_demo_persona`.
- **Locked personas:** a database guard blocks any change to the three personas' role, status, department and manager, and blocks moving the Employee persona away from the Manager persona. So each demo button always shows the experience it promises.
- **No uploads**, so nothing inappropriate can be uploaded. Text inputs have sensible length limits.
- `reset_demo()` SQL function wipes and re-seeds all data (employees, related tables, audit log). Nothing else needs cleaning, since there are no uploads and no extra login accounts.
- **Reset every hour** by a scheduled GitHub Actions workflow that calls the reset through a protected endpoint. The same schedule keeps the free Supabase project from pausing (§7.9).
- A **Reset demo data** button for HR Admin, so a recruiter who finds a messy state can fix it in one click. The login page notes that demo data resets every hour.

### 7.7 Testing
- **Permission tests (most important):** for each of the three demo users, assert exactly what they can and cannot read and write across every table, using the Supabase client as that user. Include direct-query attempts that bypass the UI.
- **Unit tests:** validation (government ID formats, dates, required fields), masking helper, reporting-tree cycle prevention.
- **End-to-end (Playwright):** demo login for each role; HR adds an employee and it appears in the directory; Employee cannot open another employee's Personal tab via URL; deactivate flow.
- **Manual checklist** in the PR template: mobile width, empty/error states, each role.
- Permission tests also cover: an employee updating their own `employees` row is rejected; no role can select from `employee_government_ids` directly; a reveal writes an audit row; locked demo-persona fields can't be changed.
- Tests run against the dev Supabase project. Each run starts by calling `reset_demo()` so results don't depend on leftover manual data.

### 7.8 Repository and workflow
- GitHub repo `taohr` (public, so recruiters can read it).
- `main` is protected: changes via PR only, CI must pass.
- Work is split into small PRs (e.g. scaffold → schema + RLS + tests → seed data → auth + demo login → directory → profile → HR editing → org chart → audit log → polish + README). The implementation plan defines the exact order.
- `CLAUDE.md` with commands, conventions and the "never" list.
- PR template with What / Why / How / How I tested / Screenshots / AI notes.
- `.env.example` committed; real keys only in `.env.local`, Vercel settings and GitHub Actions secrets.

### 7.9 Environments
| | Supabase project | Used by |
|---|---|---|
| Dev | `taohr-dev` | Local development, CI tests, Vercel preview deploys |
| Production | `taohr-prod` | The public live link (`main`) |

- **CI on every PR:** lint, typecheck, unit tests, permission tests and Playwright E2E (against dev, using GitHub secrets), then build. "CI must pass" covers the permission tests.
- **Migrations:** applied to dev with `npx supabase db push` while building. Applied to production as a checklist step *before* merging code that needs them, so production code never runs ahead of its database. Doing this by hand is deliberate practice for the owner; automating it is a later improvement.
- **Keep-alive:** the hourly reset workflow (§7.6) runs against production, which also keeps the free project from pausing.

## 8. Left to the builder
- Exact folder structure inside the Next.js app, component breakdown, and styling details within the quality bar above.
- Choice of org-chart rendering approach (plain nested list vs. a library), as long as it's readable on mobile.
- Exact seed names and data, within §7.2.
- Pagination size, sort defaults.
- Whether server components or client fetching is used for each screen.
