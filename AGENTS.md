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

## What this actually is

`inspev-mvp` — an INSPEV vehicle-inspection platform prototype: Hono API on
Bun (`apps/api`), React+Vite web (`apps/web`), Expo React Native mobile
(`apps/mobile`), shared Zod schema (`packages/schema`). Local dev: Postgres via
`docker compose` on port 5433, API on 3034, web on 5174.

## Status & Handoff Log (newest first)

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
