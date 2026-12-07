@AGENTS.md

# TaoHR

A portfolio HRIS for **Bituin Contact Solutions, Inc.**, a fictional BPO in Ortigas, Pasig City. Built module by module:
1. Employee directory and roles (current)
2. Attendance
3. Leave
4. Philippine payroll
5. AI HR assistant

Design: `docs/superpowers/specs/` · Plans: `docs/superpowers/plans/`

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run locally at http://localhost:3000 |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate Next.js route types, then `tsc --noEmit` |
| `npm run test:unit` | Vitest unit tests (`src/**/*.test.ts`), no network |
| `npm run test:sql` | Migration, permission and audit tests on an in-process Postgres (PGlite), no network |
| `npm run test:db` | Permission and database tests against the dev Supabase project |
| `npm run test:e2e` | Playwright end-to-end tests (builds and serves on port 3100) |
| `npm run build` | Production build |

## Stack

Next.js (App Router) + TypeScript strict, Tailwind + shadcn/ui, Supabase (Postgres, Auth, Row Level Security), zod, Vitest, Playwright, GitHub Actions, Vercel.

## Conventions

- **Permissions live in the database.** Row Level Security is the source of truth for who sees what. The UI may hide things too, but never relies on that.
- Fields more private than the directory card live in their own tables (RLS filters rows, not columns).
- Multi-table writes go through SQL functions so they happen in one transaction.
- Every database change is a new file in `supabase/migrations/`, applied with `npx supabase db push`.
- TypeScript strict; no `any`.
- Dates and times shown in `Asia/Manila`.
- All data is fictional. Never use real personal data, including in tests and screenshots.
- UI works at 375px wide, every field has a label, every screen has loading, empty and error states.
- Small commits with clear messages (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- One branch and one pull request per feature. CI must pass before merging.

## Local machine notes

- The repo lives on an exFAT external drive. macOS writes hidden `._*` files; they are ignored by Git, ESLint, TypeScript, Vitest and Playwright. Turbopack's disk cache is off when running from `/Volumes` (see `next.config.ts`).
- No Docker: never use `supabase start` or `supabase db diff`. Develop against the hosted `taohr-dev` project.

## Never

- Commit `.env` files or any real key. Only `.env.example` is committed.
- Use the Supabase secret key in client code or outside `src/lib/supabase/admin.ts` and scripts/tests.
- Edit a migration that has already been applied. Write a new one.
- Push directly to `main`.
- Run `git push --force` or `git reset --hard` on a shared branch.
