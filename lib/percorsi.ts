import path from "node:path";

/**
 * Radice del progetto. Il sito Next gira sempre con cwd = radice; il server MCP
 * imposta BOTTEGA_RADICE all'avvio, così funziona da qualunque cartella venga lanciato.
 */
export function radiceProgetto(): string {
  // turbopackIgnore: è un percorso calcolato a runtime, non un file da includere nella build.
  return path.resolve(/*turbopackIgnore: true*/ process.env.BOTTEGA_RADICE ?? process.cwd());
}

export function percorsoDatabase(): string {
  return path.join(radiceProgetto(), "data", "bottega.db");
}

/** Cartella fisica dei media: public/media/ */
export function cartellaMedia(): string {
  return path.join(radiceProgetto(), "public", "media");
}

/** Converte un percorso web salvato nel DB (es. /media/3/vaso.jpg) nel file su disco. */
export function fileDaPercorsoWeb(percorsoWeb: string): string {
  return path.join(radiceProgetto(), "public", ...percorsoWeb.split("/").filter(Boolean));
}
