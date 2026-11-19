import { resolve } from "node:path";

function parseDatabaseUrl(urlStr?: string) {
  if (!urlStr) return null;
  try {
    const parsed = new URL(urlStr);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 5432),
      name: parsed.pathname.replace(/^\//, ""),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
    };
  } catch {
    return null;
  }
}

const parsedDb = parseDatabaseUrl(process.env.DATABASE_URL);

/**
 * Process configuration, read once at startup. Bun auto-loads `.env`.
 */
export const config = {
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  database: {
    host: parsedDb?.host ?? process.env.DATABASE_HOST ?? "localhost",
    port: parsedDb?.port ?? Number(process.env.DATABASE_PORT ?? 5432),
    name: parsedDb?.name ?? process.env.DATABASE_NAME ?? "inspec_db",
    user: parsedDb?.user ?? process.env.DATABASE_USERNAME ?? "inspec",
    password: parsedDb?.password ?? process.env.DATABASE_PASSWORD ?? "inspec_secret",
  },
  // Directory on the app server where inspection photos are stored. Resolved to
  // an absolute path so it's independent of the process working directory.
  photoDir: resolve(process.env.PHOTO_DIR ?? "var/photos"),
  // Public API base embedded in the pairing QR so the device knows where to call
  // (e.g. https://inspec-demo.indiagate.tech/api). Empty in dev: the web falls
  // back to its own origin, and you point the phone via EXPO_PUBLIC_API_URL.
  publicApiUrl: process.env.PUBLIC_API_URL ?? "",
  auth: {
    // How long a pairing QR is valid before it must be regenerated.
    enrollmentTtlMinutes: Number(process.env.ENROLLMENT_TTL_MINUTES ?? 10),
    // A device token expires after this many days without contacting the API
    // (sliding window — every use pushes it forward).
    deviceIdleDays: Number(process.env.DEVICE_IDLE_DAYS ?? 35),
  },
};

export const isProduction = config.nodeEnv === "production";

const originPatterns = (process.env.CORS_ORIGINS ?? "http://localhost:5173,http://localhost:5174")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

export function isOriginAllowed(origin: string): string | null {
  if (!origin) return null;
  for (const pattern of originPatterns) {
    if (pattern === "*" || pattern === origin) return origin;
    if (pattern.includes("*")) {
      const regex = new RegExp(`^${pattern.replace(/\./g, "\\.").replace(/\*/g, ".*")}$`);
      if (regex.test(origin)) return origin;
    }
  }
  return null;
}
