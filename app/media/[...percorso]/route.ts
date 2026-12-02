import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { cartellaMedia } from "@/lib/percorsi";

/**
 * Riserva per i file di public/media/.
 * Next serve da solo i file che esistevano in public/ al momento della build: quelli
 * allegati dopo (via MCP) in produzione arriverebbero in 404. Questa route li legge
 * dal disco. In sviluppo, e per i file già presenti alla build, risponde direttamente Next.
 */

const TIPI: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  glb: "model/gltf-binary",
};

const nonTrovato = () => new Response("Non trovato", { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ percorso: string[] }> }) {
  const { percorso } = await params;
  // Solo nomi semplici: niente "..", file nascosti (download in corso) o separatori.
  if (percorso.some((parte) => parte.startsWith(".") || /[\\/\0]/.test(parte))) return nonTrovato();

  const file = path.join(cartellaMedia(), ...percorso);
  const tipo = TIPI[path.extname(file).slice(1).toLowerCase()];
  if (!tipo) return nonTrovato();

  let dimensione: number;
  let modificato: Date;
  try {
    const info = await fs.promises.stat(file);
    if (!info.isFile()) return nonTrovato();
    dimensione = info.size;
    modificato = info.mtime;
  } catch {
    return nonTrovato();
  }

  const intestazioni: Record<string, string> = {
    "content-type": tipo,
    "accept-ranges": "bytes",
    // I nomi dei file contengono un suffisso casuale: lo stesso URL non cambia mai contenuto.
    "cache-control": "public, max-age=31536000, immutable",
    "last-modified": modificato.toUTCString(),
  };

  // Richieste parziali: servono ai browser (Safari in particolare) per riprodurre i video.
  // Un'intestazione Range malformata si ignora (RFC 9110) e si risponde con il file intero.
  const trovato = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range")?.trim() ?? "");
  if (trovato && (trovato[1] || trovato[2])) {
    // "bytes=100-199", "bytes=100-" (fino alla fine) oppure "bytes=-500" (ultimi 500 byte)
    const inizio = trovato[1] ? Number(trovato[1]) : Math.max(0, dimensione - Number(trovato[2]));
    const fine = trovato[1] && trovato[2] ? Math.min(Number(trovato[2]), dimensione - 1) : dimensione - 1;
    if (inizio > fine) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${dimensione}` } });
    }
    const flusso = Readable.toWeb(fs.createReadStream(file, { start: inizio, end: fine }));
    return new Response(flusso as ReadableStream, {
      status: 206,
      headers: {
        ...intestazioni,
        "content-range": `bytes ${inizio}-${fine}/${dimensione}`,
        "content-length": String(fine - inizio + 1),
      },
    });
  }

  const flusso = Readable.toWeb(fs.createReadStream(file));
  return new Response(flusso as ReadableStream, {
    headers: { ...intestazioni, "content-length": String(dimensione) },
  });
}
