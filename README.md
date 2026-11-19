# inspec

Customizable Brazilian vehicle-inspection checklists (Inmetro / CONTRAN). A Bun
monorepo: a **web app** to author checklists and view a dashboard, and an
**offline-first Android app** for operators to fill them out in the field.

Live demo: **https://inspec-demo.indiagate.tech**

## Stack

- **Monorepo** with Bun workspaces (`packages/*`, `apps/*`).
- **`packages/schema` is the single source of truth** — hand-written **Zod**
  schemas define the domain model; API, web, and mobile all import it, so types
  never drift. `SCHEMA_VERSION` + the `x-inspec-schema-version` header let the
  server reject incompatible clients (HTTP 426) instead of corrupting data.
- **API**: Bun + **Hono** modular monolith — `apps/api/src/modules/<feature>` is
  self-contained (routes · service · repo). Typed routes give web/mobile an RPC
  client with no codegen.
- **No ORM** — a thin repository layer of parameterized, prepared SQL via Bun's
  native `Bun.SQL`. Migrations are plain `.sql` files, applied automatically on
  API boot.
- **Self-hosted Postgres** (docker-compose in dev, a container on the VPS in prod).
- **Photos** are stored on the server's filesystem (`PHOTO_DIR`) and served through
  the API; only their paths travel through the JSON API.
- **Offline-first mobile**: templates are cached locally (expo-sqlite) and responses
  are queued and pushed when online — conflict-free by design (templates pull-only,
  responses push-only and idempotent on a client-generated UUID).
- **Brand**: IndiaGate Tech dark theme (web: Tailwind v4 tokens · mobile: RN theme).

## Layout

```
packages/schema   Zod domain model + SCHEMA_VERSION (source of truth)
apps/api          Bun + Hono API
  src/platform    config, db (Bun.SQL), storage (local FS), migrate runner
  src/modules     feature modules (checklists, responses)
  migrations      plain .sql files (auto-applied on boot)
apps/web          React + Vite + Tailwind v4 dashboard
apps/mobile       Expo / React Native, offline-first (Android)
deploy            production docker-compose, deployed by Coolify
```

## Running locally

**Prerequisites:** [Bun](https://bun.sh) 1.3+ and Docker (for Postgres). For the
mobile app, a phone with **Expo Go** (Android) or an emulator.

```bash
bun install
cp .env.example .env          # defaults already match the docker-compose Postgres
docker compose up -d          # start Postgres on :5432
```

Then, in two terminals:

```bash
bun run api                   # API on :3033 (applies migrations on boot)
bun run web                   # dashboard on http://localhost:5173
```

Open http://localhost:5173.

### Mobile app

The app is **paired by scanning a QR Code** generated in the web app (Inspetores →
um inspetor → "Gerar QR de acesso"); it does nothing until paired. The QR carries
the API base the device should call, so the phone learns where the API is from the
QR — there's no API URL to set on the device.

Because the phone reaches the API over the network (not `localhost`), set
**`PUBLIC_API_URL`** on the API to a phone-reachable address so the QR carries a
usable URL — your machine's LAN IP in dev, the domain in prod:

```bash
# dev: in .env, point the QR at your LAN IP
PUBLIC_API_URL=http://<your-LAN-ip>:3033
# prod: PUBLIC_API_URL=https://inspec-demo.indiagate.tech/api
```

Then start Expo and scan the QR with Expo Go:

```bash
bun run mobile                       # add --tunnel or --clear as needed
```

`bun run mobile` reads `PUBLIC_API_URL` from `.env` and advertises that same IP as
the Metro packager host (`REACT_NATIVE_PACKAGER_HOSTNAME`), so the LAN IP is defined
once and Expo Go connects directly — no tunnel needed when the phone is on the same
network. On WSL2 the packager port (8081) needs the same host→WSL proxy as the API's
3033; otherwise pass `--tunnel` (`bun run mobile --tunnel`).

The web panel warns when `PUBLIC_API_URL` is unset. A revoked or expired access
drops the app back to the pairing screen; queued inspections stay on the device and
sync once it's paired again.

### Other commands

```bash
bun test                          # run tests
bun run typecheck                 # typecheck every workspace
bun --cwd apps/api run migrate    # apply migrations manually (also runs on boot)
```

### Configuration (`.env`)

| var | default | purpose |
|-----|---------|---------|
| `DATABASE_HOST` / `PORT` / `NAME` / `USERNAME` / `PASSWORD` | localhost · 5432 · inspec_db · inspec · inspec_secret | Postgres connection (matches docker-compose) |
| `PORT` | 3033 | API port (web dev client defaults here) |
| `CORS_ORIGINS` | http://localhost:5173 | allowed browser origins |
| `PHOTO_DIR` | var/photos | where inspection photos are stored |

## Deployment

Production runs on **[Coolify](https://coolify.io)** — project `production`,
resource **`inspec-demo`**, served at https://inspec-demo.indiagate.tech.

The resource is a **Docker Compose application** built straight from this repo
(`deploy/coolify.yml`): postgres · api · web. Coolify clones the repo on every
push to `main`, builds `apps/api/Dockerfile` and `apps/web/Dockerfile`, and puts
its own **Traefik** in front to terminate TLS — there is no ECR registry and no
Caddy in the stack anymore.

The SPA is same-origin behind HTTPS: `VITE_API_URL=/api` is baked in at build
time and nginx (`apps/web/nginx.conf`) strips the `/api` prefix before proxying
to the api container. Two values come from Coolify magic variables rather than
git: `SERVICE_PASSWORD_POSTGRES` (generated once, persisted on the resource) and
`SERVICE_FQDN_WEB_80` (the public domain, editable in the Coolify UI), which
also feeds `PUBLIC_API_URL` for the pairing QR.

Postgres data and inspection photos live in the `pgdata` and `photos` Docker
volumes on the Coolify server; nothing else is persisted.

## Production & scaling roadmap

The app today is a single-tenant demo: one shared Postgres, photos on the app
server's disk, **no authentication**, on a single VPS. Getting it to a
multi-tenant production service entails the tasks below. Target architecture:
**database-per-tenant on managed Postgres + S3 for photos**, the **API/web
self-hosted in containers**, **in-house JWT auth**, internal-tool compliance.

### 1. Authentication & authorization (in-house) — _prerequisite for everything_
- [ ] **Control-plane DB** (separate from tenant DBs) holding `organizations`,
      `users`, `memberships`, and refresh tokens — global identity lives here.
- [ ] Email/password (argon2/bcrypt); short-lived **JWT access** + **refresh**
      tokens with rotation and revocation.
- [ ] **Roles**: platform-admin · org-owner · org-admin · inspector, enforced in
      the API.
- [ ] Auth middleware: verify the JWT and attach `{ userId, tenantId, role }` to
      every request; reject unauthenticated calls (the API is currently open).
- [ ] Password reset + email verification; MFA optional later.
- [ ] **Mobile**: store tokens in `expo-secure-store`, refresh transparently, and
      keep the offline queue working across a 401 (re-login without losing data).

### 2. Multi-tenancy (database-per-tenant)
- [ ] **Tenant registry** in the control-plane DB: tenant → DB name/host/creds.
- [ ] **Per-request DB routing**: resolve the tenant from the JWT (or subdomain),
      then get/create that tenant's connection pool.
- [ ] Refactor `platform/db.ts` from one global `Bun.SQL` handle into a
      **per-tenant pool manager** (cache + idle eviction + a connection budget).
- [ ] **Tenant provisioning**: on org signup, create the database, run all
      migrations, seed defaults — idempotent, with rollback on failure.
- [ ] **Migration runner across all tenants** (+ the control-plane DB's own
      migrations), tracked per database.
- [ ] Isolation guardrails + tests so a request can never reach another tenant.
- [ ] Tenant lifecycle: suspend · delete (with export) · per-tenant config.

### 3. Database reliability (managed Postgres)
- [ ] Provision **managed Postgres (RDS or equivalent)**; connect over TLS from
      the self-hosted containers. Decide many-tenant-DBs-per-instance (cost) vs
      instance-per-tier.
- [ ] DB credentials from a **secrets manager** (never in git/images); rotation.
- [ ] **Automated backups + point-in-time recovery**, and a tested restore.
- [ ] **Connection pooling at scale** (RDS Proxy / PgBouncer) — many tenant pools
      × app instances can exhaust connections.
- [ ] Zero-downtime migration patterns (expand/contract; no long locks).

### 4. Object storage (S3)
- [ ] Move photos from the local filesystem to **S3** (per-tenant key prefix);
      backfill the existing `var/photos`.
- [ ] **Presigned PUT/GET** URLs so devices upload/download straight from S3
      (behind the existing `platform/storage.ts` abstraction); server-side
      encryption + retention/lifecycle rules.
- [ ] Point the mobile binary upload at the presigned URL.

### 5. Scaling & infra (self-run app)
- [ ] Make the **API stateless** (moving photos to S3 removes the last local-disk
      dependency) → run **N instances** behind a load balancer with health checks
      and rolling deploys.
- [ ] Serve the static web behind the LB or a CDN.
- [ ] Right-size beyond the current 1.9 GB box; cap per-tenant pool memory.
- [ ] A small **job queue/worker** for email, provisioning, and the photo backfill.

### 6. Hardening & security (internal-tool level)
- [ ] **Rate limiting** + abuse protection on auth and write endpoints.
- [ ] Per-tenant **quotas** (templates, responses, storage).
- [ ] Dependency/image scanning in CI; least-privilege IAM for S3/DB.
- [ ] Lightweight **audit log** (who authored/edited templates, who submitted).

### 7. Observability & ops
- [ ] Structured logging with `requestId` + `tenantId` → a log sink.
- [ ] **Error tracking** (Sentry or similar) across API · web · mobile.
- [ ] Health/uptime + resource alerts (DB connections, disk, queue depth).
- [ ] Runbook + a scheduled backup-restore drill.

### 8. CI/CD & quality
- [ ] Gate deploys on **tests + typecheck + lint** (the workflow currently only
      builds/pushes).
- [ ] Integration tests against a throwaway Postgres; schema-version contract test.
- [ ] A **staging** environment (its own tenant) before prod.
- [ ] A deploy step that runs migrations across all tenant DBs safely.

### 9. Mobile (production)
- [ ] Login / token-refresh flow integrated with the offline queue.
- [ ] **EAS build + Play Store** release (icon/splash, `eas.json` profiles,
      versioning); EAS Update for JS-only OTA fixes.
- [ ] Crash reporting; force-update UX on a schema-version `426`.
