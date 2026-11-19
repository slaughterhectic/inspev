# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`inspec` is a Bun monorepo for customizable Brazilian vehicle-inspection checklists
(Inmetro / CONTRAN). A **web app** authors checklists and shows a dashboard; an
**offline-first Android app** (Expo) lets field operators fill them out. UI copy is
in Brazilian Portuguese.

## Commands

```bash
bun install                       # install (uses a hoisted node_modules — see below)
docker compose up -d              # Postgres on :5432 (defaults match .env.example)
bun run api                       # API on :3033 with --watch (applies migrations on boot)
bun run web                       # dashboard on http://localhost:5173

bun test                          # run all tests (Bun's test runner)
bun test apps/api/src/modules/responses/response.repo.test.ts   # single file
bun run typecheck                 # tsc --noEmit across every workspace
bun --cwd apps/api run migrate    # apply migrations manually (also runs on API boot)
```

Mobile: the phone reaches the API over the LAN, so set `EXPO_PUBLIC_API_URL` to your
machine's LAN IP (not `localhost`); add `--tunnel` behind NAT (e.g. WSL2):

```bash
EXPO_PUBLIC_API_URL=http://<LAN-ip>:3033 bun --cwd apps/mobile start [--tunnel]
```

## Architecture

**`packages/schema` is the single source of truth.** Hand-written **Zod** schemas
define the domain model (`checklist`, `response`, `plate`, `upload`, `common`). API,
web, and mobile all import `@inspec/schema` so types never drift. The API re-validates
nothing it can't trust; the web client even re-parses server responses against the same
schemas (so timestamps become real `Date`s).

**Schema versioning guards against model drift.** `SCHEMA_VERSION` (`version.ts`) is a
`"MAJOR.MINOR"` string. Every client sends it in the `x-inspec-schema-version` header;
`schemaVersionGuard` middleware rejects a MAJOR mismatch with **HTTP 426**. When you make
a breaking change to any domain schema, **bump MAJOR**; bump MINOR for backward-compatible
additions. Clients special-case 426 to tell the user to update.

**API is a Hono modular monolith** (`apps/api`):
- `src/app.ts` is the composition root — each module is mounted with one `.route()` call.
  Routes use method chaining so Hono can infer the type. `export type AppType = typeof app`
  is what web/mobile import for an end-to-end typed RPC client (`hono/client`, **no codegen**).
- `src/modules/<feature>/` is self-contained: `*.routes.ts` (HTTP + zod validation) →
  `*.service.ts` (business logic, invariants, throws `NotFoundError`/`ValidationError`) →
  `*.repo.ts` (SQL). `index.ts` re-exports the router. Add a feature by copying this shape.
- `src/platform/` is cross-cutting: `config`, `db`, `storage`, `migrate`, `schema-version`, `http`.

**No ORM.** `platform/db.ts` is a single lazily-constructed Bun `SQL` handle. Queries are
tagged templates (`sql\`... where id = ${id}\``) → parameterized prepared statements, never
string-concatenated. The repo layer is the only place that touches SQL.

**Migrations** are plain `.sql` files in `apps/api/migrations`, applied forward-only in
lexicographic order by `platform/migrate.ts`, each in a transaction, tracked in
`schema_migrations`. The runner is idempotent and runs automatically on API boot. Add a
migration by dropping a new `NNNN_name.sql` file — do not edit applied ones.

**Photos** live on the API server's filesystem (`PHOTO_DIR`, default `var/photos`), behind
the `platform/storage.ts` abstraction. Only paths travel through the JSON API; binaries are
uploaded/served via dedicated `PUT/GET /responses/:id/photos/...` endpoints.

**Device auth (QR pairing), `modules/auth`.** The app has no password: an admin generates a
short-lived single-use **enrollment code** (carried in a QR, web-rendered) which the device
exchanges at `POST /auth/enroll` for a long-lived **device token** (opaque, sha256-hashed in
`device_tokens`; sliding 35-day idle expiry). The `deviceAuth` middleware guards response
**writes** + photo upload, attaches `inspectorId`, and stamps it on the response server-side
(never trusting client input). Revocation/expiry → 401 with a `reason`. Reads and the admin
surface (inspectors/checklists CRUD, generate/revoke) stay open — real web-user auth is still
future work (README roadmap).

**Mobile is offline-first and conflict-free by design** (`apps/mobile/src/lib`):
templates are **pull-only** (cached in `expo-sqlite`), responses are **push-only and
idempotent** on a client-generated UUID. `sync.ts` pulls templates then pushes queued
responses; a partially-pushed response re-syncs safely because both the photo `PUT` and the
response `POST` are idempotent on that id.

The app is **gated by QR pairing** (`session.ts` + `PairingScreen`): with no session it shows
only the scanner; a scan redeems the QR's code for a device token kept in `expo-secure-store`.
The session also holds the **API base from the QR** (so there's no API URL to configure on the
device). A 401 (revoked/expired) surfaces as `UnauthorizedError`, which signs the device out —
queued data is kept and sync resumes after re-pairing.

## Conventions & gotchas

- **`bunfig.toml` forces a hoisted (flat) `node_modules`** (`linker = "hoisted"`). This is
  required because React Native's Metro/Babel can't traverse Bun's default isolated store.
  Don't change it.
- Keep code comments sparing — match the existing density (file-level "why" comments, not
  line-by-line).
- Service methods throw typed errors from `platform/http.ts`; the global `app.onError`
  turns `HTTPException` into a JSON `{ message }`. Don't return error responses from routes
  directly.
- TypeScript is strict with `noUncheckedIndexedAccess` and `verbatimModuleSyntax` — use
  `import type` for type-only imports and guard array/index access.

## Deployment

Production is a **Coolify** Docker Compose application — project `production`, resource
**`inspec-demo`**, at https://inspec-demo.indiagate.tech. Coolify clones this repo on every
push to `main`, builds `apps/api/Dockerfile` + `apps/web/Dockerfile` and runs
`deploy/coolify.yml` (postgres · api · web) behind its own Traefik for TLS. The SPA is
same-origin (`VITE_API_URL=/api`, baked at build time; nginx strips the prefix and proxies
to api). `SERVICE_PASSWORD_POSTGRES` and `SERVICE_FQDN_WEB_80` are Coolify magic variables —
the DB password and public domain are never in git. Build contexts in the compose file are
`..` (the monorepo root), since both Dockerfiles need the workspace. Deploys do **not** gate
on tests or typecheck.
