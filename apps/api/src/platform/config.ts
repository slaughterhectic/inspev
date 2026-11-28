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
    name: parsedDb?.name ?? process.env.DATABASE_NAME ?? "inspev_db",
    user: parsedDb?.user ?? process.env.DATABASE_USERNAME ?? "inspev",
    password: parsedDb?.password ?? process.env.DATABASE_PASSWORD ?? "inspev_secret",
  },
  // Directory on the app server where inspection photos are stored. Resolved to
  // an absolute path so it's independent of the process working directory.
  photoDir: resolve(process.env.PHOTO_DIR ?? "var/photos"),
  // Directory where generated laudo/certificate PDFs are cached.
  pdfDir: resolve(process.env.PDF_DIR ?? "var/pdfs"),
  // Documents drivers upload with an online booking (CRLV, CNH, certificates).
  docDir: resolve(process.env.DOC_DIR ?? "var/docs"),
  // Supabase Storage for those documents in production (private bucket). The
  // service-role key stays server-side only; unset in dev → local disk.
  supabase: {
    url: (process.env.SUPABASE_URL ?? "").replace(/\/+$/, ""),
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    bucket: process.env.DOC_BUCKET ?? "documentos",
  },
  // Where booking documents live when Supabase Storage isn't configured:
  // "db" (Postgres, survives restarts) or "disk". Defaults to db in production.
  docStorage: process.env.DOC_STORAGE ?? (process.env.NODE_ENV === "production" ? "db" : "disk"),
  // Public API base embedded in pairing/work-order QRs so a device/browser knows
  // where to call (e.g. https://inspev-demo.example.com/api). Empty in dev: the
  // web falls back to its own origin, and you point the phone via EXPO_PUBLIC_API_URL.
  publicApiUrl: process.env.PUBLIC_API_URL ?? "",
  auth: {
    // How long a pairing QR is valid before it must be regenerated.
    enrollmentTtlMinutes: Number(process.env.ENROLLMENT_TTL_MINUTES ?? 10),
    // A device token expires after this many days without contacting the API
    // (sliding window — every use pushes it forward).
    deviceIdleDays: Number(process.env.DEVICE_IDLE_DAYS ?? 35),
    // A web session token's fixed lifetime (not sliding — re-login after this).
    sessionTtlDays: Number(process.env.SESSION_TTL_DAYS ?? 14),
  },
};

export const isProduction = config.nodeEnv === "production";

/**
 * Allowed browser origins for CORS. Comma-separated in CORS_ORIGINS; defaults
 * to the local Vite dev server so `apps/web` works out of the box.
 */
export const corsOrigins: string[] = (process.env.CORS_ORIGINS ?? "http://localhost:5174,http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

/**
 * The public website (inspev.com) calls the booking endpoints from the driver's
 * browser. Comma-separated in PUBLIC_SITE_ORIGINS.
 */
export const publicSiteOrigins: string[] = (
  process.env.PUBLIC_SITE_ORIGINS ?? "http://localhost:4321,https://inspev.com,https://www.inspev.com"
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

export function isOriginAllowed(origin: string): string | null {
  if (!origin) return null;
  if (corsOrigins.includes(origin) || publicSiteOrigins.includes(origin)) return origin;
  if (/^https:\/\/.*\.vercel\.app$/.test(origin)) return origin;
  return null;
}
