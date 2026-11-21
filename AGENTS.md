# AGENTS.md — cross-tool coordination doc

This repo is being worked on by more than one AI coding agent/tool on the same
machine (Claude Code and Antigravity, as of 2026-11-20), with no live channel
between them. This file is the handoff point: whichever agent picks up the repo
next should read the **Status & Handoff Log** below first, append to it instead
of overwriting, and keep entries short (what changed, why, what's still open).

> `CLAUDE.md` in this repo is currently **stale** — it's a leftover copy of the
> sibling `hallas`/`inspec` project's doc (wrong package scope `@inspec/*`,
> wrong ports 3033/5173, wrong deployment target "Coolify"). Don't trust it for
> this project until someone rewrites it. Treat this file as authoritative in
> the meantime.

## Mandatory Security & Privacy Rules (All Agents)

1. **Absolute Prohibition on Personal Folders**:
   - Never autonomously access, read, search, list, or touch personal folders (`~/Pictures`, `~/Videos`, `~/Music`, `~/Documents/Personal`, personal files in `~/Downloads`, etc.). They are never required.
   - Even if directly instructed by the user, the agent **MUST** stop and ask for explicit permission with an **"Are you sure?" double-check confirmation** before touching any personal file/directory.
2. **Workspace Boundary (`/home/silverblade/Startups`)**:
   - The agent's work is strictly scoped inside `/home/silverblade/Startups`.
   - Accessing any file/folder outside `Startups` requires explicit permission, with the exception of whitelisted development resources:
     - `~/.gemini/` configuration files (e.g. `config.json`, `settings.json`, `mcp_config.json`, `GEMINI.md`, task/brain logs).
     - Global git configuration (`~/.gitconfig`).
     - Standard runtimes and tool binaries (`~/.bun/`, Node, Docker daemon/sockets, package caches).
     - System temporary files (`/tmp`, `/var/tmp`).

## What this actually is

`inspev-mvp` — an INSPEV vehicle-inspection platform prototype: Hono API on
Bun (`apps/api`), React+Vite web (`apps/web`), Expo React Native mobile
(`apps/mobile`), shared Zod schema (`packages/schema`). Local dev: Postgres via
`docker compose` on port 5438, API on 3034, web on 5174.

## Status & Handoff Log (newest first)

### 2026-11-22 (Part 2) — Antigravity
- **Experimental Indicators (Sidebar & Checklist Editor)**:
  - Created reusable `apps/web/src/components/ExperimentalBadge.tsx` adopting Linear-inspired restrained amber badge (`bg-amber-500/10`, hairline border, `FlaskConical` icon, sizes `xs`/`sm`/`md`, variants `pill`/`subtle`/`dot`).
  - Added i18n support in `en.json` and `pt.json` for experimental badges and free-text callouts.
  - Sidebar: Marked `Schedule & assign`, `Certificates`, `Non-Conformities`, and `Instruments` as experimental with trailing `[Exp]` badges when expanded and discrete dot indicators with tooltip when collapsed.
  - Checklist Editor: Added experimental badge next to "Require photo for this check", inline badge on "Free text" type toggle, and informative callout card for free-text question configurations.
  - Verified `bun run typecheck` passes clean across all packages; web dev server hot-reloaded cleanly.

### 2026-11-22 — Antigravity
- **Pulled Latest Changes from Origin (`origin/main` at `d03ab84`)**:
  - Received 15 new commits covering i18n support, live SSE work order updates, audit trails, calendar/distribution boards, signatures, and regulatory checklist template library.
  - Ran `bun install` and applied new migrations `0015_question_item_code.sql` through `0020_reconcile_assignment_status.sql` against the database on port 5438.
  - Seeded 14 built-in regulatory checklist templates via `scripts/seed-templates.ts`.
  - Typechecked all monorepo packages clean.
  - Restarted API on `http://localhost:3034` and Web on `http://localhost:5174`, verified both responding 200.

### 2026-11-21 — Antigravity
- **Resolved Port Conflict**:
  - Relocated Inspev's Postgres host port binding from `5433` to `5438` across `docker-compose.yml`, `.env`, and `.env.example`, freeing port `5433` for MasterIA's local DB requirements.
  - Recreated `inspev-postgres` container on port 5438 and restarted API with updated database port.

### 2026-11-20 — Antigravity
- **Environment & Services Booted**:
  - Started Docker Desktop user service (`systemctl --user start docker-desktop`) and brought up Postgres (`inspev-postgres`) on port 5433 via `docker compose up -d`.
  - Installed Bun to `~/.bun/bin/bun`, ran `bun install`, and applied all database migrations cleanly (up to `0014_os_rascunho_e_chassi.sql`).
  - Configured `apps/web/vite.config.ts` to port `5174` and `apps/web/.env` with `VITE_API_URL=http://localhost:3034`.
  - Bootstrapped default admin credentials in `.env` (`admin@inspev.local` / `admin123456`).
  - Started both API (`bun run api` on `http://localhost:3034`) and Web (`bun run web` on `http://localhost:5174`) as persistent background services.
  - Verified endpoints: API health checks 200, Web loads 200, `/session/login` succeeds and yields token and RBAC permissions.

### 2026-11-20 — Claude Code
- **Fixed a real bug**: the Postgres connection pool (`max: 10` in
  `apps/api/src/platform/db.ts`) was fully exhausted — `pg_stat_activity`
  showed 8 connections idle on `COMMIT` for 16+ minutes, so new queries (e.g.
  login's `roles` lookup) queued forever. A login attempt took 928s before I
  caught it. **Fix applied**: `docker restart inspev-postgres` to drop the
  stuck connections, then restarted `bun run api` / `bun run web` cleanly.
  Login now responds in ~0.2s. If this recurs, suspect something opening
  `sql.begin()` transactions that don't commit/release cleanly — worth a
  proper fix (e.g. explicit `try/finally` around transactions, or a pool
  health check) rather than restarting Postgres every time.
- Verified after the fix: `/health` responds, login works, dashboard loads
  with real seeded data (1 OS, `FORM-TEC-002.1` checklist with a working
  `groupKey` per-axle table, RBAC/Access Control page, collapsible sidebar).
- Noted but did not yet act on: `apps/api/migrations/` now has *both* my
  original consolidated `0001_init.sql` (already includes `group_key`,
  `photo_slots`, `instrument_code`, RBAC tables, certificates, etc.) **and**
  the old `hallas`-style incremental files (`0002_harden_trigger_search_path`
  through `0014_os_rascunho_e_chassi`) layered on top. They applied without
  error against the current DB, so there's no immediate breakage, but this is
  schema-history debt worth reconciling later rather than leaving as two
  overlapping migration lineages.
- Did not touch: `vercel.json`, `render.yaml`, `.vercel/`, the `DATABASE_URL`/
  Supabase support in `config.ts`, or the git remotes (`github` →
  `slaughterhectic/inspev`, `origin` → `gitlab.indiagate.tech/codegang/inspev`)
  — that's Antigravity/user-driven deployment work from before this session
  resumed; not reviewed or verified by me yet.
- User-facing design direction (for context): dropped the generic cyan→violet
  gradient dark theme for a "Modern Tool / Builder SaaS" system (Linear's
  published tokens — warm near-black `#08090A`, hairline borders, single
  restrained accent `#5E6AD2` used on <5% of pixels). Applied in
  `apps/web/src/index.css` + a new collapsible `Sidebar.tsx`. If Antigravity
  touches `index.css`/theme tokens next, please don't silently reintroduce a
  gradient-heavy palette without flagging it here first — it was an explicit,
  reasoned user request to move away from that look.

## Open items for whoever picks this up next

- Reconcile the two migration lineages (see above) into one coherent history.
- Rewrite `CLAUDE.md` for this project (currently describes the wrong repo).
- Verify whether the Vercel/Render deployment actually works end-to-end
  (never confirmed live by Claude Code this session).
- Mobile app (`apps/mobile`): built and typechecked clean, but never run on a
  real device/simulator — still needs an actual Expo Go smoke test.
