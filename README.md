# Bottega Minima: vetrina e-commerce in locale

Vetrina per un negozio di artigianato: home con la griglia dei prodotti e una pagina per ogni prodotto, con galleria di foto e video (più un modello 3D da ruotare, se c'è), nome, prezzo e descrizione. Non ci sono carrello, checkout o login.

Il catalogo sta in un database SQLite dentro la repo e si gestisce da Claude Code con un server MCP locale che usa lo stesso database. Non servono account né chiavi esterne.

- **Sito:** Next.js 16 (App Router), TypeScript, Tailwind CSS 4
- **Database:** SQLite con better-sqlite3, file `data/bottega.db`
- **Media:** file in `public/media/<id prodotto>/`
- **MCP:** server stdio scritto con l'SDK TypeScript ufficiale (`@modelcontextprotocol/sdk`), input validati con zod

## Requisiti

- **Node.js 22 o successivo** (better-sqlite3 13 non supporta versioni più vecchie)
- **pnpm** (provato con le versioni 10 e 12)

All'installazione better-sqlite3 scarica il binario precompilato per il tuo sistema. Se non lo trova, lo compila da sorgente: su macOS servono gli strumenti da riga di comando di Xcode (`xcode-select --install`).

## Installazione

```bash
pnpm install
```

## Avvio del sito

```bash
pnpm dev
```

Apri <http://localhost:3000>. Al primo avvio viene creato `data/bottega.db` con le tabelle. Il sito mostra solo i prodotti **pubblicati**: finché non ce ne sono vedi lo stato vuoto, che in sviluppo spiega anche come aggiungere il primo prodotto.

Per la versione di produzione: `pnpm build && pnpm start`. Next.js da solo servirebbe soltanto i file presenti in `public/` al momento della build. Per questo `app/media/[...percorso]/route.ts` legge dal disco i media allegati dopo, con supporto alle richieste parziali per i video: non serve rifare la build quando aggiungi prodotti.

## Collegare il server MCP

### Claude Code

La repo contiene già `.mcp.json`:

```json
{
  "mcpServers": {
    "bottega": {
      "type": "stdio",
      "command": "node",
      "args": ["--import", "tsx", "mcp/server.ts"]
    }
  }
}
```

1. Esegui `pnpm install`, se non l'hai ancora fatto.
2. Apri Claude Code nella cartella della repo: `claude`.
3. Alla richiesta di approvare il server di progetto **bottega**, accetta.
4. Controlla con `/mcp`: deve risultare connesso, con 6 tool.

Da quel momento puoi chiedere a Claude, per esempio: *«Crea una tazza in gres a 32 €, allega la foto ~/Desktop/tazza.jpg come packshot e pubblicala»*.

Il sito e il server MCP possono girare insieme: il database è in modalità WAL, quindi le modifiche fatte via MCP si vedono ricaricando la pagina.

### Altri client MCP (es. Claude Desktop)

Usa il percorso assoluto della repo:

```json
{
  "mcpServers": {
    "bottega": {
      "command": "pnpm",
      "args": ["--silent", "--dir", "/percorso/assoluto/della/repo", "mcp"]
    }
  }
}
```

Puoi anche avviarlo a mano con `pnpm mcp`: comunica su stdin/stdout e scrive i log su stderr.

## Skill `carica-prodotto`

La skill è in [`skills/carica-prodotto/SKILL.md`](skills/carica-prodotto/SKILL.md). Ce n'è una copia identica in `.claude/skills/carica-prodotto/SKILL.md`: è quella che Claude Code carica davvero. Se modifichi la skill, aggiorna anche l'altra copia.

La skill parte da una o più foto del prodotto, genera packshot, foto ambientata e, se lo chiedi, un video con Higgsfield. Controlla che le immagini siano fedeli al prodotto e lo crea in bozza con il server **bottega**. Non pubblica niente senza il tuo ok.

Claude Code la carica da solo quando apri la repo. Puoi usarla con `/carica-prodotto` oppure chiedendo, per esempio: *«Carica questo prodotto: ~/Desktop/tazza.jpg»*.

Oltre al server **bottega** serve il connettore MCP di **Higgsfield**, collegato al tuo account. La generazione consuma i tuoi crediti, ma la skill mostra il costo stimato e aspetta la tua conferma prima di generare.

## I tool

| Tool | Parametri | Cosa fa |
| --- | --- | --- |
| `lista_prodotti` | `stato?`: `bozza` · `pubblicato` · `tutti` | Elenca i prodotti con prezzo, link alla pagina (se pubblicati) e media. |
| `crea_prodotto` | `nome`, `descrizione`, `prezzo` | Crea una **bozza**, invisibile sul sito. Lo slug dell'URL viene generato dal nome. |
| `aggiorna_prodotto` | `id` + almeno uno tra `nome`, `descrizione`, `prezzo`, `slug`, `stato`, `rimuovi_media` | Modifica solo i campi passati. Con `stato: "bozza"` il prodotto esce dal sito; `rimuovi_media` stacca media allegati per errore e ne cancella i file. |
| `allega_media` | `prodotto_id`, `sorgente`, `tipo`, `ruolo`, `ordine?` | Scarica il file da un URL http(s), oppure lo copia da un percorso locale, in `public/media/<id>/` e lo registra. |
| `pubblica_prodotto` | `id` | Mette il prodotto in vetrina. Ripeterlo non dà errore. Avvisa se mancano foto o descrizione. |
| `elimina_prodotto` | `id` | Cancella il prodotto, i suoi media e la cartella `public/media/<id>/`. |

I prezzi si passano in euro (`48.5` = 48,50 €) e vengono salvati in centesimi, così non ci sono errori di arrotondamento. Non c'è nessun tool che esegue SQL libero.

**Media accettati.** Il formato viene riconosciuto dal contenuto del file, non dall'estensione.

- Immagini: JPEG, PNG, WebP, AVIF, GIF, fino a 40 MB.
- Video: MP4, MOV, WebM, fino a 300 MB.
- Modelli 3D: GLB (glTF 2.0 in un unico file), fino a 50 MB. Nella pagina prodotto compare un tasto "3D" sulla prima foto: apre un pop-up dove il modello si ruota trascinando e si ingrandisce, con [`<model-viewer>`](https://modelviewer.dev). La libreria si scarica solo quando qualcuno si avvicina al tasto o lo usa.

Gli altri formati vengono rifiutati con un messaggio che spiega cosa fare: le foto HEIC dell'iPhone vanno convertite in JPEG, un link a una pagina web va sostituito con il link diretto al file. Vengono rifiutati anche un tipo che non corrisponde al file (ad esempio un video dichiarato come immagine) e un file già allegato allo stesso prodotto.

**Ruoli e cosa si vede in vetrina**

| Ruolo | Uso |
| --- | --- |
| `packshot` | Prodotto su fondo neutro. È la copertina nella griglia. |
| `ambientata` | Prodotto in un contesto d'uso. Compare nella griglia al passaggio del mouse. |
| `video` | Clip del prodotto. È l'unico ruolo ammesso per i video. |
| `modello3d` | Modello 3D, aperto dal tasto "3D" sulla prima foto. Non entra nella sequenza della galleria e non fa mai da copertina. È l'unico ruolo ammesso per i modelli. |
| `originale` | Foto di partenza. È visibile solo finché il prodotto non ha packshot o foto ambientate, poi resta in archivio (`lista_prodotti` la mostra comunque). |

Nella pagina prodotto la galleria segue il campo `ordine`. Di default ogni nuovo allegato va in coda; per metterne uno in testa passa `ordine: 0`.

## Verifica automatica

```bash
pnpm verifica                                # solo server MCP
pnpm verifica --sito http://localhost:3000   # anche il sito (con pnpm dev attivo)
```

Lo script avvia il server con lo stesso comando di `.mcp.json`. Poi crea un prodotto di prova e chiama tutti i tool, compresi i casi di errore (prezzo negativo, tipo sbagliato, URL che restituisce una pagina HTML, file inesistente…). Con `--sito` controlla anche che il prodotto compaia nella home e nella sua pagina. Alla fine elimina il prodotto e i file. Il download da URL viene testato con un piccolo server HTTP locale, quindi non serve internet.

## Struttura

```
skills/carica-prodotto/   skill di Claude Code (copia visibile)
.claude/skills/           la stessa skill, nel percorso da cui Claude Code la carica
app/                      pagine Next.js (home, prodotti/[slug], 404)
app/media/[...percorso]/  serve da disco i media aggiunti dopo la build (produzione)
components/               scheda prodotto, galleria, stato vuoto
lib/db.ts                 connessione SQLite, schema e migrazioni
lib/catalogo.ts           letture e scritture del catalogo (usate da sito e MCP)
lib/importa-media.ts      download/copia dei media e verifica del formato
lib/vetrina.ts            prezzi, copertine, media visibili
lib/config.ts             nome del negozio e testi: modificali qui
mcp/server.ts             server MCP (stdio)
scripts/verifica.ts       verifica end-to-end
data/bottega.db           database (creato al primo avvio, ignorato da git)
public/media/             file dei media (ignorati da git)
```

### Schema del database

- `products`: `id`, `slug` (unico), `nome`, `descrizione`, `prezzo_centesimi`, `stato` (`bozza`/`pubblicato`), `creato_il`, `aggiornato_il`, `pubblicato_il`
- `media`: `id`, `product_id` (cancellazione a cascata), `tipo` (`immagine`/`video`/`modello3d`), `ruolo` (`originale`/`packshot`/`ambientata`/`video`/`modello3d`), `percorso` (es. `/media/3/tazza-packshot-a1b2c3.jpg`, servito da `public/`), `ordine`, più `mime`, `byte`, `larghezza`, `altezza`, `sha256`, `sorgente`, `creato_il`

Le date sono stringhe ISO 8601 in UTC. Lo schema è versionato con `PRAGMA user_version`: per modificarlo aggiungi una migrazione in `lib/db.ts`.

## Configurazione

- **Nome e testi del negozio:** `lib/config.ts`
- **`BOTTEGA_URL_SITO`:** URL del sito usato nei link restituiti dal server MCP (predefinito `http://localhost:3000`)

Per ripartire da zero: ferma sito e server MCP, poi cancella `data/bottega.db*` e le cartelle dentro `public/media/`.
