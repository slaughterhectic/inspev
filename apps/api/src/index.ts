import { app } from "./app";
import { config } from "./platform/config";
import { runMigrations } from "./platform/migrate";
import { documentoStorageKind, ensureDocumentoStorage } from "./platform/storage";
import { ensureSeedRoles } from "./modules/roles";
import { ensureBootstrapAdmin } from "./modules/users";
import { ensureLibrarySeeded } from "./modules/checklists/checklist.service";

try {
  await runMigrations();
  await ensureSeedRoles();
  await ensureBootstrapAdmin();
  // Not fatal: a storage misconfiguration must not take the whole API down.
  await ensureDocumentoStorage().then(
    () => console.log(`documents stored on: ${documentoStorageKind()}`),
    (e) => console.error("Document storage not ready:", e),
  );
  await ensureLibrarySeeded();
} catch (err) {
  console.error("Failed to initialize the API:", err);
  process.exit(1);
}

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
  // Above the SSE heartbeat (15s) so /events streams aren't cut by Bun's 10s default.
  idleTimeout: 60,
});

console.log(`inspev api listening on http://localhost:${server.port}`);
