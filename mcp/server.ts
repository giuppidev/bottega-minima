/**
 * Server MCP della bottega (stdio). Usa lo stesso database SQLite del sito.
 * Avvio: `pnpm mcp` oppure, come fa Claude Code tramite .mcp.json, `node --import tsx mcp/server.ts`.
 * Nota: su stdio passa solo il protocollo, quindi i log vanno su stderr (console.error).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  aggiornaProdotto,
  creaProdotto,
  eliminaProdotto,
  elencaProdotti,
  ErroreCatalogo,
  pubblicaProdotto,
  RUOLI_MEDIA,
  TIPI_MEDIA,
  type Media,
  type Prodotto,
} from "../lib/catalogo";
import { urlSito } from "../lib/config";
import { db } from "../lib/db";
import { importaMedia } from "../lib/importa-media";
import { FORMATO_SLUG } from "../lib/slug";
import { formattaPrezzo } from "../lib/vetrina";

// Database e media vengono sempre risolti rispetto alla repo, qualunque sia la cartella di avvio.
process.env.BOTTEGA_RADICE ??= path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Messaggi di validazione di zod in italiano.
z.config(z.locales.it());

// ---------------------------------------------------------------------------
// Schemi di input

/** Messaggio diverso per campo mancante e per tipo sbagliato. */
const messaggio = (mancante: string, sbagliato: string) => ({
  error: (problema: { input: unknown }) => (problema.input === undefined ? mancante : sbagliato),
});

const idProdotto = z
  .number(messaggio("Manca l'id del prodotto (vedi lista_prodotti).", "L'id del prodotto deve essere un numero intero."))
  .int("L'id del prodotto deve essere un numero intero.")
  .positive("L'id del prodotto deve essere maggiore di zero.");

const nome = z
  .string(messaggio("Manca il nome del prodotto.", "Il nome deve essere un testo."))
  .trim()
  .min(1, "Il nome non può essere vuoto.")
  .max(120, "Il nome può avere al massimo 120 caratteri.")
  .describe("Nome del prodotto, come apparirà in vetrina (es. «Tazza in gres smaltata»).");

const descrizione = z
  .string(messaggio('Manca la descrizione (puoi passare "" e completarla dopo).', "La descrizione deve essere un testo."))
  .trim()
  .max(5000, "La descrizione può avere al massimo 5000 caratteri.")
  .describe("Testo della pagina prodotto: materiali, misure, lavorazione. Separa i paragrafi con una riga vuota.");

const prezzo = z
  .number(messaggio("Manca il prezzo (in euro, es. 45.5).", "Il prezzo deve essere un numero in euro, es. 45 oppure 45.5."))
  .positive("Il prezzo deve essere maggiore di zero.")
  .max(1_000_000, "Il prezzo non può superare 1.000.000 €.")
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Il prezzo può avere al massimo due decimali.")
  .describe("Prezzo in euro, IVA inclusa (es. 48.5 = 48,50 €).");

const inCentesimi = (euro: number) => Math.round(euro * 100);

// ---------------------------------------------------------------------------
// Risposte

function serializzaMedia(m: Media) {
  return {
    id: m.id,
    tipo: m.tipo,
    ruolo: m.ruolo,
    ordine: m.ordine,
    percorso: `public${m.percorso}`,
    url: `${urlSito()}${m.percorso}`,
    formato: m.mime,
    peso_kb: Math.round(m.byte / 1024),
    ...(m.larghezza && m.altezza ? { dimensioni: `${m.larghezza}×${m.altezza}` } : {}),
    sorgente: m.sorgente,
  };
}

function serializza(p: Prodotto) {
  return {
    id: p.id,
    slug: p.slug,
    nome: p.nome,
    stato: p.stato,
    prezzo: p.prezzoCentesimi / 100,
    prezzo_formattato: formattaPrezzo(p.prezzoCentesimi),
    descrizione: p.descrizione,
    url: p.stato === "pubblicato" ? `${urlSito()}/prodotti/${p.slug}` : null,
    creato_il: p.creatoIl,
    aggiornato_il: p.aggiornatoIl,
    pubblicato_il: p.pubblicatoIl,
    media: p.media.map(serializzaMedia),
  };
}

type Risultato = { content: { type: "text"; text: string }[]; isError?: boolean };

function testo(messaggio: string, dati?: unknown): Risultato {
  const parti = [messaggio];
  if (dati !== undefined) parti.push(JSON.stringify(dati, null, 2));
  return { content: [{ type: "text", text: parti.join("\n\n") }] };
}

/** Trasforma gli errori in risposte leggibili invece di far cadere la chiamata. */
async function esegui(azione: () => Risultato | Promise<Risultato>): Promise<Risultato> {
  try {
    return await azione();
  } catch (e) {
    if (e instanceof ErroreCatalogo) {
      return { isError: true, content: [{ type: "text", text: e.message }] };
    }
    console.error("[bottega] errore imprevisto:", e);
    const messaggio = e instanceof Error ? e.message : String(e);
    return { isError: true, content: [{ type: "text", text: `Errore imprevisto: ${messaggio}` }] };
  }
}

// ---------------------------------------------------------------------------
// Server e strumenti

const server = new McpServer(
  { name: "bottega", version: "1.0.0" },
  {
    instructions: [
      "Gestisce il catalogo della vetrina Bottega Minima (sito Next.js locale, database SQLite condiviso).",
      "Flusso tipico: crea_prodotto (nasce in bozza, invisibile) → allega_media → pubblica_prodotto.",
      "Ruoli dei media: originale = foto di partenza (in vetrina solo se mancano packshot e ambientate), packshot = prodotto su fondo neutro (copertina nella griglia), ambientata = prodotto in un contesto d'uso, video = clip del prodotto, modello3d = modello 3D (GLB) che il cliente può ruotare nella galleria.",
      "Prezzi sempre in euro. Le date sono in UTC (ISO 8601).",
    ].join("\n"),
  },
);

server.registerTool(
  "lista_prodotti",
  {
    title: "Elenca i prodotti",
    description:
      "Elenca i prodotti del catalogo con stato, prezzo, link alla pagina (se pubblicati) e media allegati. Filtra per stato se serve.",
    inputSchema: {
      stato: z
        .enum(["bozza", "pubblicato", "tutti"], { error: 'Lo stato deve essere "bozza", "pubblicato" o "tutti".' })
        .default("tutti")
        .describe('Quali prodotti mostrare: "bozza", "pubblicato" o "tutti" (predefinito).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ stato }) =>
    esegui(() => {
      const prodotti = elencaProdotti(stato);
      const filtro = stato === "tutti" ? "" : ` in stato "${stato}"`;
      if (prodotti.length === 0) {
        return testo(`Nessun prodotto${filtro}. Creane uno con crea_prodotto.`);
      }
      const bozze = prodotti.filter((p) => p.stato === "bozza").length;
      return testo(
        `${prodotti.length} prodotti${filtro} (${prodotti.length - bozze} pubblicati, ${bozze} bozze).`,
        prodotti.map(serializza),
      );
    }),
);

server.registerTool(
  "crea_prodotto",
  {
    title: "Crea un prodotto",
    description:
      "Crea un nuovo prodotto in bozza: non è visibile sul sito finché non usi pubblica_prodotto. Lo slug dell'URL viene generato dal nome.",
    inputSchema: { nome, descrizione, prezzo },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  async (args) =>
    esegui(() => {
      const prodotto = creaProdotto({
        nome: args.nome,
        descrizione: args.descrizione,
        prezzoCentesimi: inCentesimi(args.prezzo),
      });
      return testo(
        `Creata la bozza #${prodotto.id} «${prodotto.nome}» a ${formattaPrezzo(prodotto.prezzoCentesimi)}. Non è ancora sul sito: allega le foto con allega_media, poi pubblicala con pubblica_prodotto.`,
        serializza(prodotto),
      );
    }),
);

server.registerTool(
  "aggiorna_prodotto",
  {
    title: "Aggiorna un prodotto",
    description:
      'Modifica solo i campi indicati di un prodotto. Con stato "bozza" lo togli dal sito; con rimuovi_media stacchi e cancelli media allegati per errore.',
    inputSchema: {
      id: idProdotto.describe("Id del prodotto da modificare."),
      nome: nome.optional(),
      descrizione: descrizione.optional(),
      prezzo: prezzo.optional(),
      slug: z
        .string()
        .trim()
        .regex(FORMATO_SLUG, 'Lo slug può contenere solo lettere minuscole, numeri e trattini (es. "tazza-in-gres").')
        .max(80, "Lo slug può avere al massimo 80 caratteri.")
        .optional()
        .describe(
          "Parte finale dell'URL (/prodotti/<slug>). Se cambi il nome di una bozza viene rigenerato da solo; per i prodotti pubblicati cambia solo se lo indichi qui.",
        ),
      stato: z
        .enum(["bozza", "pubblicato"], { error: 'Lo stato deve essere "bozza" o "pubblicato".' })
        .optional()
        .describe('"bozza" ritira il prodotto dal sito, "pubblicato" equivale a pubblica_prodotto.'),
      rimuovi_media: z
        .array(z.number().int().positive(), { error: "rimuovi_media deve essere un elenco di id numerici." })
        .min(1, "rimuovi_media, se presente, deve contenere almeno un id.")
        .optional()
        .describe("Id dei media da rimuovere (vedi lista_prodotti). Il file viene cancellato da public/media/."),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  async ({ id, prezzo: euro, rimuovi_media, ...resto }) =>
    esegui(() => {
      const modifiche = {
        ...resto,
        prezzoCentesimi: euro === undefined ? undefined : inCentesimi(euro),
        rimuoviMedia: rimuovi_media,
      };
      if (Object.values(modifiche).every((v) => v === undefined)) {
        throw new ErroreCatalogo(
          "Nessuna modifica indicata: passa almeno uno tra nome, descrizione, prezzo, slug, stato, rimuovi_media.",
        );
      }
      const { prodotto, note } = aggiornaProdotto(id, modifiche);
      return testo(
        [`Prodotto #${prodotto.id} «${prodotto.nome}» aggiornato.`, ...note].join("\n"),
        serializza(prodotto),
      );
    }),
);

server.registerTool(
  "allega_media",
  {
    title: "Allega un'immagine, un video o un modello 3D",
    description:
      "Scarica un file da un URL http(s), oppure copia un file locale, in public/media/ e lo collega al prodotto. Il formato viene verificato sul contenuto del file. Immagini: JPEG, PNG, WebP, AVIF, GIF (max 40 MB). Video: MP4, MOV, WebM (max 300 MB). Modelli 3D: GLB, glTF 2.0 (max 50 MB).",
    inputSchema: {
      prodotto_id: idProdotto.describe("Id del prodotto a cui allegare il file."),
      sorgente: z
        .string(messaggio("Manca la sorgente: un URL (https://…) o il percorso di un file.", "La sorgente deve essere un testo: URL o percorso di file."))
        .trim()
        .min(1, "Indica un URL (https://…) o il percorso di un file locale.")
        .describe("URL http(s) del file, oppure percorso locale (assoluto, ~/…, o relativo alla cartella del progetto)."),
      tipo: z
        .enum(TIPI_MEDIA, { error: 'Il tipo deve essere "immagine", "video" o "modello3d".' })
        .describe('"immagine", "video" oppure "modello3d".'),
      ruolo: z
        .enum(RUOLI_MEDIA, {
          error: 'Il ruolo deve essere "originale", "packshot", "ambientata", "video" o "modello3d".',
        })
        .describe(
          '"originale" (foto di partenza), "packshot" (fondo neutro, usata come copertina), "ambientata" (in contesto), "video" (obbligatorio per i video), "modello3d" (obbligatorio per i modelli 3D).',
        ),
      ordine: z
        .number()
        .int("L'ordine deve essere un numero intero.")
        .min(0, "L'ordine non può essere negativo.")
        .optional()
        .describe("Posizione nella galleria (0 = prima). Se manca, il file va in coda."),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  async ({ prodotto_id, sorgente, tipo, ruolo, ordine }) =>
    esegui(async () => {
      const { media, formato } = await importaMedia({ prodottoId: prodotto_id, sorgente, tipo, ruolo, ordine });
      return testo(
        `${{ immagine: "Allegata l'immagine", video: "Allegato il video", modello3d: "Allegato il modello 3D" }[tipo]} ${formato} come "${ruolo}" al prodotto #${prodotto_id} (media #${media.id}, ${Math.round(media.byte / 1024)} KB).`,
        serializzaMedia(media),
      );
    }),
);

server.registerTool(
  "pubblica_prodotto",
  {
    title: "Pubblica un prodotto",
    description: "Mette il prodotto in vetrina: da quel momento compare nella home e ha la sua pagina sul sito.",
    inputSchema: { id: idProdotto.describe("Id del prodotto da pubblicare.") },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ id }) =>
    esegui(() => {
      const { prodotto, giaPubblicato, avvisi } = pubblicaProdotto(id);
      const url = `${urlSito()}/prodotti/${prodotto.slug}`;
      const messaggio = giaPubblicato
        ? `Il prodotto #${id} «${prodotto.nome}» era già pubblicato: ${url}`
        : `Pubblicato «${prodotto.nome}»: ${url}`;
      return testo([messaggio, ...avvisi].join("\n"), serializza(prodotto));
    }),
);

server.registerTool(
  "elimina_prodotto",
  {
    title: "Elimina un prodotto",
    description:
      "Elimina definitivamente un prodotto, i suoi media nel database e i relativi file in public/media/. Non si può annullare.",
    inputSchema: { id: idProdotto.describe("Id del prodotto da eliminare.") },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  async ({ id }) =>
    esegui(() => {
      const { prodotto, fileEliminati } = eliminaProdotto(id);
      const file = fileEliminati === 0 ? "nessun file da cancellare" : `${fileEliminati} file cancellati da public/media/${id}/`;
      return testo(`Eliminato il prodotto #${id} «${prodotto.nome}» (${prodotto.media.length} media, ${file}).`);
    }),
);

// ---------------------------------------------------------------------------

async function avvia() {
  db(); // crea il database al primo avvio, prima di accettare richieste
  await server.connect(new StdioServerTransport());
  console.error(`[bottega] server MCP pronto (database: ${path.join(process.env.BOTTEGA_RADICE!, "data", "bottega.db")})`);
}

avvia().catch((e) => {
  console.error("[bottega] avvio non riuscito:", e);
  process.exit(1);
});
