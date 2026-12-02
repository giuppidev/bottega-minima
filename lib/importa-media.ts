import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { imageSizeFromFile } from "image-size/fromFile";
import {
  cartellaMediaProdotto,
  ErroreCatalogo,
  mediaConHash,
  prossimoOrdineMedia,
  registraMedia,
  richiediProdotto,
  type Media,
  type RuoloMedia,
  type TipoMedia,
} from "./catalogo";

const MB = 1024 * 1024;
const LIMITE_BYTE: Record<TipoMedia, number> = { immagine: 40 * MB, video: 300 * MB, modello3d: 50 * MB };
/** "un'immagine", "un video", "un modello 3D": per i messaggi d'errore. */
const UN_TIPO: Record<TipoMedia, string> = { immagine: "un'immagine", video: "un video", modello3d: "un modello 3D" };
/** Ruolo obbligatorio per i tipi che ne hanno uno solo. */
const RUOLO_UNICO: Partial<Record<TipoMedia, RuoloMedia>> = { video: "video", modello3d: "modello3d" };
const TIMEOUT_DOWNLOAD_MS = 120_000;

// ---------------------------------------------------------------------------
// Riconoscimento del formato dai primi byte del file (non ci fidiamo di estensione o Content-Type)

interface Formato {
  tipo: TipoMedia;
  mime: string;
  estensione: string;
  nome: string;
}

const BRAND_MP4 = new Set([
  "isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "dash",
  "M4V ", "M4VH", "M4VP", "mmp4", "MSNV", "f4v ",
]);
const BRAND_HEIF = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"]);

export function riconosciFormato(b: Buffer): Formato | { errore: string } {
  const ascii = (da: number, a: number) => b.subarray(da, a).toString("latin1");

  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { tipo: "immagine", mime: "image/jpeg", estensione: "jpg", nome: "JPEG" };
  }
  if (b.length >= 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) {
    return { tipo: "immagine", mime: "image/png", estensione: "png", nome: "PNG" };
  }
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") {
    return { tipo: "immagine", mime: "image/gif", estensione: "gif", nome: "GIF" };
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return { tipo: "immagine", mime: "image/webp", estensione: "webp", nome: "WebP" };
  }
  if (b.length >= 12 && ascii(0, 4) === "glTF") {
    if (b.readUInt32LE(4) !== 2) {
      return { errore: `Il file è un modello glTF versione ${b.readUInt32LE(4)}: è supportata solo la versione 2.0. Riesportalo in GLB (glTF 2.0).` };
    }
    return { tipo: "modello3d", mime: "model/gltf-binary", estensione: "glb", nome: "GLB (glTF 2.0)" };
  }

  // Contenitori ISO BMFF (MP4, MOV, AVIF, HEIC): box "ftyp" all'offset 4.
  if (b.length >= 12 && ascii(4, 8) === "ftyp") {
    const fineBox = Math.min(b.length, Math.max(16, b.readUInt32BE(0)));
    const brand = [ascii(8, 12)];
    for (let i = 16; i + 4 <= fineBox; i += 4) brand.push(ascii(i, i + 4));

    if (brand.includes("avif") || brand.includes("avis")) {
      return { tipo: "immagine", mime: "image/avif", estensione: "avif", nome: "AVIF" };
    }
    if (brand.some((x) => BRAND_HEIF.has(x))) {
      return {
        errore:
          "Il file è un'immagine HEIC/HEIF (il formato delle foto iPhone), che la maggior parte dei browser non sa mostrare. Convertila in JPEG e riprova.",
      };
    }
    if (brand[0] === "qt  ") {
      return { tipo: "video", mime: "video/quicktime", estensione: "mov", nome: "QuickTime (MOV)" };
    }
    if (brand.some((x) => BRAND_MP4.has(x))) {
      return { tipo: "video", mime: "video/mp4", estensione: "mp4", nome: "MP4" };
    }
    if (brand.includes("M4A ")) {
      return { errore: "Il file è un audio M4A, non un'immagine o un video." };
    }
    return { errore: `Contenitore video non supportato (brand "${brand[0].trim()}"). Usa MP4 (H.264) o WebM.` };
  }

  if (b.length >= 4 && b.readUInt32BE(0) === 0x1a45dfa3) {
    if (ascii(0, 64).includes("webm")) {
      return { tipo: "video", mime: "video/webm", estensione: "webm", nome: "WebM" };
    }
    return { errore: "Il file è un video MKV, che i browser non riproducono in modo affidabile. Convertilo in MP4 o WebM." };
  }

  const testo = b.subarray(0, 1024).toString("utf8").trimStart().toLowerCase();
  if (testo.startsWith("{") && testo.includes('"asset"')) {
    return {
      errore:
        "Il file è un modello glTF in formato testo (.gltf), che di solito dipende da altri file (.bin, texture). Esportalo come file unico .glb e riprova.",
    };
  }
  if (testo.startsWith("<!doctype html") || testo.startsWith("<html") || testo.includes("<head")) {
    return {
      errore:
        "L'indirizzo restituisce una pagina web, non un file. Usa il link diretto all'immagine o al video (di solito termina con .jpg, .png, .mp4…).",
    };
  }
  if (testo.startsWith("<svg") || (testo.startsWith("<?xml") && testo.includes("<svg"))) {
    return { errore: "Le immagini SVG non sono accettate (possono contenere script). Usa JPEG, PNG, WebP o AVIF." };
  }
  if (ascii(0, 4) === "%PDF") return { errore: "Il file è un PDF, non un'immagine o un video." };
  if (ascii(0, 4) === "II*\0" || ascii(0, 4) === "MM\0*") {
    return { errore: "Le immagini TIFF non vengono mostrate dai browser. Convertila in JPEG o PNG." };
  }
  if (ascii(0, 2) === "BM") return { errore: "Le immagini BMP non sono supportate. Convertila in JPEG o PNG." };

  return {
    errore:
      "Formato non riconosciuto. Immagini accettate: JPEG, PNG, WebP, AVIF, GIF. Video accettati: MP4, MOV, WebM. Modelli 3D accettati: GLB (glTF 2.0).",
  };
}

// ---------------------------------------------------------------------------
// Lettura della sorgente (URL o file locale) in un file temporaneo, con limite e hash

function contatoreConLimite(limite: number, hash: crypto.Hash, descrizione: string) {
  let letti = 0;
  return new Transform({
    transform(pezzo: Buffer, _enc, fatto) {
      letti += pezzo.length;
      if (letti > limite) {
        fatto(new ErroreCatalogo(`${descrizione} supera il limite di ${Math.round(limite / MB)} MB.`));
        return;
      }
      hash.update(pezzo);
      fatto(null, pezzo);
    },
  });
}

function descriviErroreRete(e: unknown): string {
  if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
    return `tempo scaduto dopo ${TIMEOUT_DOWNLOAD_MS / 1000} secondi`;
  }
  const causa = (e as { cause?: { code?: string; message?: string } })?.cause;
  if (causa?.code === "ENOTFOUND") return "dominio non trovato";
  if (causa?.code === "ECONNREFUSED") return "connessione rifiutata";
  if (causa?.code) return `${causa.message ?? "errore di rete"} (${causa.code})`;
  return e instanceof Error ? e.message : String(e);
}

async function scaricaUrl(url: URL, destinazione: string, tipo: TipoMedia) {
  const hash = crypto.createHash("sha256");
  let risposta: Response;
  try {
    risposta = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_DOWNLOAD_MS),
      headers: {
        "user-agent": "BottegaVetrina/1.0 (server MCP locale)",
        accept: { immagine: "image/*", video: "video/*", modello3d: "model/gltf-binary" }[tipo] + ",*/*;q=0.5",
      },
    });
  } catch (e) {
    throw new ErroreCatalogo(`Download non riuscito da ${url.href}: ${descriviErroreRete(e)}.`);
  }
  if (!risposta.ok || !risposta.body) {
    throw new ErroreCatalogo(
      `Download non riuscito da ${url.href}: il server ha risposto ${risposta.status} ${risposta.statusText}.`.trim(),
    );
  }
  const dichiarati = Number(risposta.headers.get("content-length"));
  if (dichiarati > LIMITE_BYTE[tipo]) {
    throw new ErroreCatalogo(
      `Il file all'indirizzo indicato pesa ${Math.round(dichiarati / MB)} MB: il limite per ${UN_TIPO[tipo]} è ${LIMITE_BYTE[tipo] / MB} MB.`,
    );
  }
  try {
    await pipeline(
      Readable.fromWeb(risposta.body as import("node:stream/web").ReadableStream),
      contatoreConLimite(LIMITE_BYTE[tipo], hash, "Il file scaricato"),
      fs.createWriteStream(destinazione),
    );
  } catch (e) {
    if (e instanceof ErroreCatalogo) throw e;
    throw new ErroreCatalogo(`Download interrotto da ${url.href}: ${descriviErroreRete(e)}.`);
  }
  return hash.digest("hex");
}

/** Percorso locale assoluto da "~/foto.jpg", "file:///…", "./foto.jpg" o "/Users/…/foto.jpg". */
function risolviPercorsoLocale(sorgente: string): string {
  if (sorgente.startsWith("file://")) return fileURLToPath(sorgente);
  if (sorgente === "~" || sorgente.startsWith("~/")) return path.join(os.homedir(), sorgente.slice(1));
  return path.resolve(process.cwd(), sorgente);
}

async function copiaFileLocale(file: string, destinazione: string, tipo: TipoMedia) {
  let info: fs.Stats;
  try {
    info = await fsp.stat(file);
  } catch (e) {
    const codice = (e as NodeJS.ErrnoException).code;
    if (codice === "ENOENT") throw new ErroreCatalogo(`File non trovato: ${file}`);
    if (codice === "EACCES") throw new ErroreCatalogo(`Permesso negato in lettura: ${file}`);
    throw e;
  }
  if (!info.isFile()) throw new ErroreCatalogo(`Il percorso indicato non è un file: ${file}`);
  if (info.size > LIMITE_BYTE[tipo]) {
    throw new ErroreCatalogo(
      `Il file pesa ${Math.round(info.size / MB)} MB: il limite per ${UN_TIPO[tipo]} è ${LIMITE_BYTE[tipo] / MB} MB.`,
    );
  }
  const hash = crypto.createHash("sha256");
  await pipeline(
    fs.createReadStream(file),
    contatoreConLimite(LIMITE_BYTE[tipo], hash, "Il file"),
    fs.createWriteStream(destinazione),
  );
  return hash.digest("hex");
}

async function leggiTesta(file: string): Promise<Buffer> {
  const handle = await fsp.open(file, "r");
  try {
    const buffer = Buffer.alloc(4096);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function dimensioniImmagine(file: string): Promise<{ larghezza: number; altezza: number } | null> {
  try {
    const d = await imageSizeFromFile(file);
    if (!d.width || !d.height) return null;
    // Orientamento EXIF 5–8: la foto è ruotata di 90°, il browser la mostra con i lati scambiati.
    const ruotata = d.orientation !== undefined && d.orientation >= 5;
    return ruotata ? { larghezza: d.height, altezza: d.width } : { larghezza: d.width, altezza: d.height };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------

export interface RichiestaMedia {
  prodottoId: number;
  /** URL http(s) oppure percorso di un file locale */
  sorgente: string;
  tipo: TipoMedia;
  ruolo: RuoloMedia;
  ordine?: number;
}

/** Scarica o copia il file in public/media/<id prodotto>/ e lo registra nel database. */
export async function importaMedia(richiesta: RichiestaMedia): Promise<{ media: Media; formato: string }> {
  const { prodottoId, tipo, ruolo } = richiesta;
  const prodotto = richiediProdotto(prodottoId);

  const ruoloAtteso = RUOLO_UNICO[tipo];
  if (ruoloAtteso && ruolo !== ruoloAtteso) {
    throw new ErroreCatalogo(`Per ${UN_TIPO[tipo]} il ruolo deve essere "${ruoloAtteso}" (hai indicato "${ruolo}").`);
  }
  if (tipo === "immagine" && (ruolo === "video" || ruolo === "modello3d")) {
    throw new ErroreCatalogo(
      `Il ruolo "${ruolo}" è riservato ${ruolo === "video" ? "ai video" : "ai modelli 3D"}. Per un'immagine usa "originale", "packshot" o "ambientata".`,
    );
  }

  const sorgente = richiesta.sorgente.trim();
  const eUrl = /^https?:\/\//i.test(sorgente);
  if (!eUrl && /^[a-z][a-z0-9+.-]*:\/\//i.test(sorgente) && !sorgente.startsWith("file://")) {
    throw new ErroreCatalogo(`Indirizzo non supportato: "${sorgente}". Usa un URL http(s) o un percorso locale.`);
  }

  const cartella = cartellaMediaProdotto(prodottoId);
  await fsp.mkdir(cartella, { recursive: true });
  const temporaneo = path.join(cartella, `.in-arrivo-${crypto.randomBytes(6).toString("hex")}`);

  let fileFinale: string | null = null;
  try {
    let url: URL | null = null;
    if (eUrl) {
      try {
        url = new URL(sorgente);
      } catch {
        throw new ErroreCatalogo(`URL non valido: "${sorgente}".`);
      }
    }
    const percorsoLocale = url ? null : risolviPercorsoLocale(sorgente);
    const sha256 = url
      ? await scaricaUrl(url, temporaneo, tipo)
      : await copiaFileLocale(percorsoLocale!, temporaneo, tipo);

    const formato = riconosciFormato(await leggiTesta(temporaneo));
    if ("errore" in formato) throw new ErroreCatalogo(formato.errore);
    if (formato.tipo !== tipo) {
      throw new ErroreCatalogo(
        `Il file è ${UN_TIPO[formato.tipo]} ${formato.nome}, ma hai indicato tipo "${tipo}". Correggi il tipo${RUOLO_UNICO[formato.tipo] ? ` (e usa ruolo "${RUOLO_UNICO[formato.tipo]}")` : ""}.`,
      );
    }

    const doppione = mediaConHash(prodottoId, sha256);
    if (doppione) {
      throw new ErroreCatalogo(
        `Questo file è già allegato al prodotto ${prodottoId} come media #${doppione.id} (${doppione.ruolo}): non l'ho aggiunto una seconda volta.`,
      );
    }

    const dimensioni = formato.tipo === "immagine" ? await dimensioniImmagine(temporaneo) : null;
    const nomeFile = `${prodotto.slug}-${ruolo}-${crypto.randomBytes(3).toString("hex")}.${formato.estensione}`;
    fileFinale = path.join(cartella, nomeFile);
    await fsp.rename(temporaneo, fileFinale);
    const { size } = await fsp.stat(fileFinale);

    const media = registraMedia({
      prodottoId,
      tipo,
      ruolo,
      percorso: `/media/${prodottoId}/${nomeFile}`,
      ordine: richiesta.ordine ?? prossimoOrdineMedia(prodottoId),
      mime: formato.mime,
      byte: size,
      larghezza: dimensioni?.larghezza ?? null,
      altezza: dimensioni?.altezza ?? null,
      sha256,
      sorgente: url ? url.href : percorsoLocale,
    });
    return { media, formato: formato.nome };
  } catch (e) {
    if (fileFinale) await fsp.rm(fileFinale, { force: true });
    throw e;
  } finally {
    await fsp.rm(temporaneo, { force: true });
    // Non lasciare cartelle vuote se il primo allegato è fallito.
    const rimasti = await fsp.readdir(cartella).catch(() => null);
    if (rimasti && rimasti.length === 0) await fsp.rmdir(cartella).catch(() => {});
  }
}
