import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 è un modulo nativo: va caricato da node_modules, non impacchettato.
  serverExternalPackages: ["better-sqlite3"],
  // Fissa la radice del progetto (evita che Next scelga una cartella superiore con un altro lockfile).
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
