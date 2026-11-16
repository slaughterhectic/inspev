/**
 * Starts the Expo dev server for the mobile app, pinning the Metro packager host
 * (`REACT_NATIVE_PACKAGER_HOSTNAME`) to a LAN address the phone can reach.
 *
 * The Metro host comes from `METRO_URL` (your machine's LAN IP; the port is
 * ignored), kept separate from `PUBLIC_API_URL` — the latter is the API address
 * embedded in the pairing QR and may be a public domain (e.g. the demo server),
 * which the Metro packager can't be served from. Falls back to `PUBLIC_API_URL`
 * when `METRO_URL` is unset.
 *
 * Extra flags are forwarded, e.g. `bun run mobile --tunnel` or `--clear`.
 */
const source = process.env.METRO_URL ? "METRO_URL" : "PUBLIC_API_URL";
const url = process.env.METRO_URL || process.env.PUBLIC_API_URL;
if (!url) {
  console.error(
    "METRO_URL não definido. Adicione ao .env, ex.: METRO_URL=http://192.168.0.154:3033",
  );
  process.exit(1);
}

let host: string;
try {
  host = new URL(url).hostname;
} catch {
  console.error(`${source} inválido: ${url}`);
  process.exit(1);
}

console.log(`Metro anunciado em ${host} (de ${source}). Mantenha o celular na mesma rede.`);

const proc = Bun.spawn(["bun", "--cwd", "apps/mobile", "start", ...process.argv.slice(2)], {
  // Pin Metro/Expo to the same LAN host the QR points at, so the phone reaches
  // both the API and the packager on one address.
  env: { ...process.env, REACT_NATIVE_PACKAGER_HOSTNAME: host },
  stdio: ["inherit", "inherit", "inherit"],
});

process.on("SIGINT", () => proc.kill());
await proc.exited;
process.exit(proc.exitCode ?? 0);
