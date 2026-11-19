import { app } from "./app";
import { config } from "./platform/config";
import { runMigrations } from "./platform/migrate";
import { ensureSeedRoles } from "./modules/roles";
import { ensureBootstrapAdmin } from "./modules/users";

try {
  await runMigrations();
  await ensureSeedRoles();
  await ensureBootstrapAdmin();
} catch (err) {
  console.error("Failed to initialize the API:", err);
  process.exit(1);
}

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
});

console.log(`inspev api listening on http://localhost:${server.port}`);
