import { resolve } from "node:path";

/**
 * Process configuration, read once at startup. Bun auto-loads `.env`.
 */
export const config = {
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  database: {
    host: process.env.DATABASE_HOST ?? "localhost",
    port: Number(process.env.DATABASE_PORT ?? 5432),
    name: process.env.DATABASE_NAME ?? "inspec_db",
    user: process.env.DATABASE_USERNAME ?? "inspec",
    password: process.env.DATABASE_PASSWORD ?? "inspec_secret",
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

/**
 * Allowed browser origins for CORS. Comma-separated in CORS_ORIGINS; defaults
 * to the local Vite dev server so `apps/web` works out of the box.
 */
export const corsOrigins: string[] = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
