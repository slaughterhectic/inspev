import { app } from "./app";
import { config } from "./platform/config";
import { runMigrations } from "./platform/migrate";

try {
  await runMigrations();
} catch (err) {
  console.error("Failed to apply database migrations:", err);
  process.exit(1);
}

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
});

console.log(`inspec api listening on http://localhost:${server.port}`);
