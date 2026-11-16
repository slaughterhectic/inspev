import { SQL } from "bun";
import { config } from "./config";

/**
 * The shared Postgres handle. We use Bun's native SQL client (zero extra
 * dependencies): tagged-template queries are sent as parameterized, prepared
 * statements, so interpolated values are never string-concatenated into SQL.
 *
 *   await sql`select * from t where id = ${id}`   // id is bound, not inlined
 *
 * Plain username/password auth over TLS. TLS is skipped for local hosts (the
 * docker-compose Postgres doesn't serve it); for remote hosts we encrypt but
 * don't verify the CA, matching the self-managed setup. Lazily constructed so
 * importing this module doesn't require the connection env to be present.
 */
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "postgres"];

let client: SQL | undefined;

export function db(): SQL {
  if (!client) {
    const { host, port, name, user, password } = config.database;
    client = new SQL({
      hostname: host,
      port,
      database: name,
      username: user,
      password,
      tls: LOCAL_HOSTS.includes(host) ? false : { rejectUnauthorized: false },
      max: 10,
    });
  }
  return client;
}

export async function closeDb(): Promise<void> {
  await client?.close();
  client = undefined;
}
