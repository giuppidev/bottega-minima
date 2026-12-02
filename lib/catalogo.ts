import fs from "node:fs";
import path from "node:path";
import { db } from "./db";
import { cartellaMedia, fileDaPercorsoWeb } from "./percorsi";
import { FORMATO_SLUG, slugDa, slugLibero } from "./slug";

export const STATI = ["bozza", "pubblicato"] as const;
export const TIPI_MEDIA = ["immagine", "video", "modello3d"] as const;
export const RUOLI_MEDIA = ["originale", "packshot", "ambientata", "video", "modello3d"] as const;

export type Stato = (typeof STATI)[number];
export type TipoMedia = (typeof TIPI_MEDIA)[number];
export type RuoloMedia = (typeof RUOLI_MEDIA)[number];

export interface Media {
  id: number;
  prodottoId: number;
  tipo: TipoMedia;
  ruolo: RuoloMedia;
  /** Percorso web, servito da public/: es. /media/3/vaso-packshot-a1b2c3.jpg */
  percorso: string;
  ordine: number;
  mime: string;
  byte: number;
  larghezza: number | null;
  altezza: number | null;
  sha256: string;
  sorgente: string | null;
  creatoIl: string;
}

export interface Prodotto {
  id: number;
  slug: string;
  nome: string;
  descrizione: string;
  prezzoCentesimi: number;
  stato: Stato;
  creatoIl: string;
  aggiornatoIl: string;
  pubblicatoIl: string | null;
  media: Media[];
}

/** Errore previsto (input sbagliato, prodotto inesistente…): il messaggio va mostrato così com'è. */
export class ErroreCatalogo extends Error {
  override name = "ErroreCatalogo";
}

// ---------------------------------------------------------------------------
// Righe del database → oggetti

interface RigaProdotto {
  id: number;
  slug: string;
  nome: string;
  descrizione: string;
  prezzo_centesimi: number;
  stato: Stato;
  creato_il: string;
  aggiornato_il: string;
  pubblicato_il: string | null;
}

interface RigaMedia {
  id: number;
  product_id: number;
  tipo: TipoMedia;
  ruolo: RuoloMedia;
  percorso: string;
  ordine: number;
  mime: string;
  byte: number;
  larghezza: number | null;
  altezza: number | null;
  sha256: string;
  sorgente: string | null;
  creato_il: string;
}

function daRigaMedia(r: RigaMedia): Media {
  return {
    id: r.id,
    prodottoId: r.product_id,
    tipo: r.tipo,
    ruolo: r.ruolo,
    percorso: r.percorso,
    ordine: r.ordine,
    mime: r.mime,
    byte: r.byte,
    larghezza: r.larghezza,
    altezza: r.altezza,
    sha256: r.sha256,
    sorgente: r.sorgente,
    creatoIl: r.creato_il,
  };
}

/** Carica i prodotti e i loro media con due query, mantenendo l'ordine delle righe. */
function conMedia(righe: RigaProdotto[]): Prodotto[] {
  if (righe.length === 0) return [];
  const ids = righe.map((r) => r.id);
  const segnaposto = ids.map(() => "?").join(",");
  const righeMedia = db()
    .prepare(`SELECT * FROM media WHERE product_id IN (${segnaposto}) ORDER BY ordine, id`)
    .all(...ids) as RigaMedia[];

  const perProdotto = new Map<number, Media[]>();
  for (const r of righeMedia) {
    const lista = perProdotto.get(r.product_id) ?? [];
    lista.push(daRigaMedia(r));
    perProdotto.set(r.product_id, lista);
  }

  return righe.map((r) => ({
    id: r.id,
    slug: r.slug,
    nome: r.nome,
    descrizione: r.descrizione,
    prezzoCentesimi: r.prezzo_centesimi,
    stato: r.stato,
    creatoIl: r.creato_il,
    aggiornatoIl: r.aggiornato_il,
    pubblicatoIl: r.pubblicato_il,
    media: perProdotto.get(r.id) ?? [],
  }));
}

const adesso = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Letture

/** Prodotti visibili sul sito, dal più recente. */
export function prodottiPubblicati(): Prodotto[] {
  const righe = db()
    .prepare(
      `SELECT * FROM products WHERE stato = 'pubblicato' ORDER BY pubblicato_il DESC, id DESC`,
    )
    .all() as RigaProdotto[];
  return conMedia(righe);
}

export function prodottoPubblicatoPerSlug(slug: string): Prodotto | null {
  const riga = db()
    .prepare(`SELECT * FROM products WHERE slug = ? AND stato = 'pubblicato'`)
    .get(slug) as RigaProdotto | undefined;
  return riga ? conMedia([riga])[0] : null;
}

export function elencaProdotti(filtro: Stato | "tutti" = "tutti"): Prodotto[] {
  const righe = (
    filtro === "tutti"
      ? db().prepare(`SELECT * FROM products ORDER BY id DESC`).all()
      : db().prepare(`SELECT * FROM products WHERE stato = ? ORDER BY id DESC`).all(filtro)
  ) as RigaProdotto[];
  return conMedia(righe);
}

export function prodottoPerId(id: number): Prodotto | null {
  const riga = db().prepare(`SELECT * FROM products WHERE id = ?`).get(id) as
    | RigaProdotto
    | undefined;
  return riga ? conMedia([riga])[0] : null;
}

export function richiediProdotto(id: number): Prodotto {
  const prodotto = prodottoPerId(id);
  if (!prodotto) {
    throw new ErroreCatalogo(
      `Nessun prodotto con id ${id}. Usa lista_prodotti per vedere gli id esistenti.`,
    );
  }
  return prodotto;
}

// ---------------------------------------------------------------------------
// Scritture

function slugOccupato(slug: string, tranneId?: number): boolean {
  const riga = db().prepare(`SELECT id FROM products WHERE slug = ?`).get(slug) as
    | { id: number }
    | undefined;
  return riga !== undefined && riga.id !== tranneId;
}

export function creaProdotto(dati: {
  nome: string;
  descrizione: string;
  prezzoCentesimi: number;
}): Prodotto {
  const conn = db();
  const id = conn.transaction(() => {
    const slug = slugLibero(slugDa(dati.nome), (s) => slugOccupato(s));
    const ora = adesso();
    const info = conn
      .prepare(
        `INSERT INTO products (slug, nome, descrizione, prezzo_centesimi, stato, creato_il, aggiornato_il)
         VALUES (?, ?, ?, ?, 'bozza', ?, ?)`,
      )
      .run(slug, dati.nome, dati.descrizione, dati.prezzoCentesimi, ora, ora);
    return Number(info.lastInsertRowid);
  })();
  return richiediProdotto(id);
}

export interface Modifiche {
  nome?: string;
  descrizione?: string;
  prezzoCentesimi?: number;
  slug?: string;
  stato?: Stato;
  /** Id dei media da staccare dal prodotto (il file viene cancellato). */
  rimuoviMedia?: number[];
}

/**
 * Aggiorna i campi indicati. Se cambia il nome di una bozza lo slug viene rigenerato;
 * per un prodotto pubblicato resta lo stesso, così i link esistenti continuano a funzionare.
 */
export function aggiornaProdotto(
  id: number,
  modifiche: Modifiche,
): { prodotto: Prodotto; note: string[] } {
  const conn = db();
  const note: string[] = [];
  const fileDaCancellare: string[] = [];

  conn.transaction(() => {
    const attuale = richiediProdotto(id);
    let slug = attuale.slug;

    if (modifiche.rimuoviMedia?.length) {
      const idsDelProdotto = new Set(attuale.media.map((m) => m.id));
      const estranei = modifiche.rimuoviMedia.filter((mid) => !idsDelProdotto.has(mid));
      if (estranei.length > 0) {
        const disponibili = attuale.media.map((m) => `#${m.id} (${m.ruolo})`).join(", ") || "nessuno";
        throw new ErroreCatalogo(
          `I media ${estranei.map((m) => `#${m}`).join(", ")} non appartengono al prodotto ${id}. Media del prodotto: ${disponibili}.`,
        );
      }
      const elimina = conn.prepare(`DELETE FROM media WHERE id = ? AND product_id = ?`);
      for (const mid of new Set(modifiche.rimuoviMedia)) {
        const media = attuale.media.find((m) => m.id === mid)!;
        elimina.run(mid, id);
        fileDaCancellare.push(fileDaPercorsoWeb(media.percorso));
        note.push(`Media #${mid} (${media.ruolo}) rimosso.`);
      }
      attuale.media = attuale.media.filter((m) => !modifiche.rimuoviMedia!.includes(m.id));
    }

    if (modifiche.slug !== undefined) {
      if (!FORMATO_SLUG.test(modifiche.slug)) {
        throw new ErroreCatalogo(
          `Slug "${modifiche.slug}" non valido: usa solo lettere minuscole, numeri e trattini (es. "tazza-in-gres").`,
        );
      }
      if (slugOccupato(modifiche.slug, id)) {
        throw new ErroreCatalogo(`Lo slug "${modifiche.slug}" è già usato da un altro prodotto.`);
      }
      slug = modifiche.slug;
    } else if (modifiche.nome !== undefined && modifiche.nome !== attuale.nome) {
      if (attuale.stato === "bozza") {
        slug = slugLibero(slugDa(modifiche.nome), (s) => slugOccupato(s, id));
        if (slug !== attuale.slug) note.push(`Slug aggiornato da "${attuale.slug}" a "${slug}".`);
      } else {
        note.push(
          `Slug lasciato a "${attuale.slug}" perché il prodotto è pubblicato: cambiarlo romperebbe i link già condivisi. Passa "slug" se vuoi cambiarlo comunque.`,
        );
      }
    }

    let stato = attuale.stato;
    let pubblicatoIl = attuale.pubblicatoIl;
    if (modifiche.stato !== undefined && modifiche.stato !== attuale.stato) {
      stato = modifiche.stato;
      if (stato === "pubblicato") {
        pubblicatoIl = adesso();
        note.push(...avvisiPubblicazione({ ...attuale, ...definiti(modifiche) }));
      } else {
        pubblicatoIl = null;
        note.push("Prodotto riportato in bozza: non è più visibile sul sito.");
      }
    }

    conn
      .prepare(
        `UPDATE products
         SET nome = ?, descrizione = ?, prezzo_centesimi = ?, slug = ?, stato = ?, pubblicato_il = ?, aggiornato_il = ?
         WHERE id = ?`,
      )
      .run(
        modifiche.nome ?? attuale.nome,
        modifiche.descrizione ?? attuale.descrizione,
        modifiche.prezzoCentesimi ?? attuale.prezzoCentesimi,
        slug,
        stato,
        pubblicatoIl,
        adesso(),
        id,
      );
  })();

  // I file si cancellano solo dopo che il database ha confermato la modifica.
  for (const file of fileDaCancellare) fs.rmSync(file, { force: true });

  return { prodotto: richiediProdotto(id), note };
}

function definiti<T extends object>(oggetto: T): Partial<T> {
  return Object.fromEntries(Object.entries(oggetto).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Cose da sapere prima di mettere in vetrina un prodotto (non bloccano la pubblicazione). */
function avvisiPubblicazione(p: Pick<Prodotto, "descrizione" | "media">): string[] {
  const avvisi: string[] = [];
  if (!p.media.some((m) => m.tipo === "immagine")) {
    avvisi.push(
      "Attenzione: il prodotto non ha immagini, in vetrina comparirà con un segnaposto. Aggiungine una con allega_media.",
    );
  }
  if (p.descrizione.trim() === "") {
    avvisi.push("Attenzione: la descrizione è vuota.");
  }
  return avvisi;
}

export function pubblicaProdotto(id: number): {
  prodotto: Prodotto;
  giaPubblicato: boolean;
  avvisi: string[];
} {
  const attuale = richiediProdotto(id);
  if (attuale.stato === "pubblicato") {
    return { prodotto: attuale, giaPubblicato: true, avvisi: [] };
  }
  const ora = adesso();
  db()
    .prepare(
      `UPDATE products SET stato = 'pubblicato', pubblicato_il = ?, aggiornato_il = ? WHERE id = ?`,
    )
    .run(ora, ora, id);
  return { prodotto: richiediProdotto(id), giaPubblicato: false, avvisi: avvisiPubblicazione(attuale) };
}

/** Cartella dei file di un prodotto: public/media/<id>/ */
export function cartellaMediaProdotto(prodottoId: number): string {
  return path.join(cartellaMedia(), String(prodottoId));
}

export function eliminaProdotto(id: number): { prodotto: Prodotto; fileEliminati: number } {
  const prodotto = richiediProdotto(id);
  // I media spariscono con ON DELETE CASCADE.
  db().prepare(`DELETE FROM products WHERE id = ?`).run(id);

  const cartella = cartellaMediaProdotto(id);
  let fileEliminati = 0;
  if (fs.existsSync(cartella)) {
    fileEliminati = fs.readdirSync(cartella).length;
    fs.rmSync(cartella, { recursive: true, force: true });
  }
  return { prodotto, fileEliminati };
}

export function prossimoOrdineMedia(prodottoId: number): number {
  const riga = db()
    .prepare(`SELECT COALESCE(MAX(ordine), -1) + 1 AS prossimo FROM media WHERE product_id = ?`)
    .get(prodottoId) as { prossimo: number };
  return riga.prossimo;
}

/** Un file identico (stesso hash) già allegato al prodotto, se c'è. */
export function mediaConHash(prodottoId: number, sha256: string): Media | null {
  const riga = db()
    .prepare(`SELECT * FROM media WHERE product_id = ? AND sha256 = ?`)
    .get(prodottoId, sha256) as RigaMedia | undefined;
  return riga ? daRigaMedia(riga) : null;
}

export function registraMedia(dati: Omit<Media, "id" | "creatoIl">): Media {
  const conn = db();
  const info = conn
    .prepare(
      `INSERT INTO media (product_id, tipo, ruolo, percorso, ordine, mime, byte, larghezza, altezza, sha256, sorgente, creato_il)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      dati.prodottoId,
      dati.tipo,
      dati.ruolo,
      dati.percorso,
      dati.ordine,
      dati.mime,
      dati.byte,
      dati.larghezza,
      dati.altezza,
      dati.sha256,
      dati.sorgente,
      adesso(),
    );
  conn.prepare(`UPDATE products SET aggiornato_il = ? WHERE id = ?`).run(adesso(), dati.prodottoId);
  const riga = conn.prepare(`SELECT * FROM media WHERE id = ?`).get(info.lastInsertRowid) as RigaMedia;
  return daRigaMedia(riga);
}
