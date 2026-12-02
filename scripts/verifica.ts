/**
 * Verifica end-to-end del server MCP (e, se attivo, del sito).
 *
 *   pnpm verifica                         # solo MCP
 *   pnpm verifica --sito http://localhost:3000   # anche le pagine del sito
 *
 * Avvia il server esattamente come lo avvia Claude Code (comando letto da .mcp.json),
 * chiama ogni tool su un prodotto di prova, prova alcuni errori e alla fine cancella tutto.
 * L'allegato "da URL" viene servito da un piccolo server HTTP locale: non serve internet.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = (nome: string) => path.join(radice, "scripts", "fixtures", nome);
const argSito = process.argv.indexOf("--sito");
const sito = argSito > -1 ? (process.argv[argSito + 1] ?? "http://localhost:3000").replace(/\/+$/, "") : null;

const TOOL_ATTESI = [
  "aggiorna_prodotto",
  "allega_media",
  "crea_prodotto",
  "elimina_prodotto",
  "lista_prodotti",
  "pubblica_prodotto",
];

let passi = 0;
function ok(descrizione: string) {
  passi++;
  console.log(`  ✓ ${descrizione}`);
}

type RisultatoTool = { isError?: boolean; content: { type: string; text?: string }[] };
const testoDi = (r: RisultatoTool) => r.content.map((c) => c.text ?? "").join("\n");
/** Le risposte sono: messaggio, riga vuota, JSON. */
const jsonDi = <T>(r: RisultatoTool): T => JSON.parse(testoDi(r).slice(testoDi(r).indexOf("\n\n") + 2));

async function main() {
  const configMcp = JSON.parse(fs.readFileSync(path.join(radice, ".mcp.json"), "utf8"));
  const voce = configMcp.mcpServers.bottega;
  const client = new Client({ name: "verifica-bottega", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({ command: voce.command, args: voce.args, cwd: radice, stderr: "inherit" }),
  );

  // Server HTTP locale che serve l'immagine di prova (per testare il download da URL).
  const httpServer = http.createServer((req, res) => {
    if (req.url === "/foto.jpg") {
      res.writeHead(200, { "content-type": "image/jpeg" });
      fs.createReadStream(fixture("campione.jpg")).pipe(res);
    } else if (req.url === "/pagina") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<!doctype html><html><head><title>non un'immagine</title></head></html>");
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => httpServer.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;

  const chiama = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as RisultatoTool;
  const deveFallire = async (name: string, args: Record<string, unknown>, contiene: string) => {
    const r = await chiama(name, args);
    assert.equal(r.isError, true, `${name} doveva fallire: ${testoDi(r)}`);
    assert.ok(testoDi(r).includes(contiene), `messaggio inatteso: ${testoDi(r)}`);
    ok(`${name} rifiuta input sbagliato → "${testoDi(r).split("\n")[0].slice(0, 110)}"`);
  };

  let idProva: number | null = null;
  try {
    console.log("Server MCP");
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), TOOL_ATTESI);
    ok(`espone esattamente ${tools.length} tool: ${TOOL_ATTESI.join(", ")}`);

    console.log("crea_prodotto");
    const creato = await chiama("crea_prodotto", {
      nome: "Prodotto di prova – Ciotola àèìòù",
      descrizione: "Ciotola di prova creata dalla verifica automatica.\n\nVerrà eliminata alla fine.",
      prezzo: 38.5,
    });
    assert.ok(!creato.isError, testoDi(creato));
    const p = jsonDi<{ id: number; slug: string; stato: string; prezzo: number }>(creato);
    idProva = p.id;
    assert.equal(p.stato, "bozza");
    assert.equal(p.prezzo, 38.5);
    assert.equal(p.slug, "prodotto-di-prova-ciotola-aeiou");
    ok(`bozza #${p.id} creata con slug "${p.slug}"`);
    await deveFallire("crea_prodotto", { nome: "X", descrizione: "", prezzo: -3 }, "maggiore di zero");
    await deveFallire("crea_prodotto", { nome: "X", descrizione: "", prezzo: 10.555 }, "due decimali");
    await deveFallire("crea_prodotto", { descrizione: "", prezzo: 10 }, "Manca il nome");

    console.log("lista_prodotti");
    const bozze = jsonDi<{ id: number }[]>(await chiama("lista_prodotti", { stato: "bozza" }));
    assert.ok(bozze.some((x) => x.id === idProva));
    ok("la bozza compare tra le bozze");
    const pubblicati = await chiama("lista_prodotti", { stato: "pubblicato" });
    assert.ok(!testoDi(pubblicati).includes(`"id": ${idProva},`));
    ok("la bozza non compare tra i pubblicati");

    console.log("aggiorna_prodotto");
    const aggiornato = await chiama("aggiorna_prodotto", { id: idProva, nome: "Ciotola di prova", prezzo: 42 });
    assert.ok(!aggiornato.isError, testoDi(aggiornato));
    const pa = jsonDi<{ nome: string; slug: string; prezzo: number }>(aggiornato);
    assert.equal(pa.nome, "Ciotola di prova");
    assert.equal(pa.prezzo, 42);
    assert.equal(pa.slug, "ciotola-di-prova");
    ok(`nome e prezzo aggiornati, slug rigenerato → "${pa.slug}"`);
    await deveFallire("aggiorna_prodotto", { id: idProva }, "Nessuna modifica");
    await deveFallire("aggiorna_prodotto", { id: 999999, nome: "Fantasma" }, "Nessun prodotto con id 999999");
    await deveFallire("aggiorna_prodotto", { id: idProva, slug: "Non Valido!" }, "minuscole");

    console.log("allega_media");
    const daUrl = await chiama("allega_media", {
      prodotto_id: idProva,
      sorgente: `${base}/foto.jpg`,
      tipo: "immagine",
      ruolo: "packshot",
    });
    assert.ok(!daUrl.isError, testoDi(daUrl));
    const m1 = jsonDi<{ id: number; percorso: string; dimensioni: string }>(daUrl);
    assert.ok(fs.existsSync(path.join(radice, m1.percorso)), `file mancante: ${m1.percorso}`);
    assert.equal(m1.dimensioni, "800×1000");
    ok(`immagine scaricata da URL → ${m1.percorso} (${m1.dimensioni})`);

    const daFile = await chiama("allega_media", {
      prodotto_id: idProva,
      sorgente: path.relative(radice, fixture("campione.mp4")),
      tipo: "video",
      ruolo: "video",
    });
    assert.ok(!daFile.isError, testoDi(daFile));
    const m2 = jsonDi<{ id: number; percorso: string; formato: string }>(daFile);
    assert.equal(m2.formato, "video/mp4");
    assert.ok(fs.existsSync(path.join(radice, m2.percorso)));
    ok(`video copiato da percorso locale → ${m2.percorso}`);

    const modello = await chiama("allega_media", {
      prodotto_id: idProva,
      sorgente: fixture("campione.glb"),
      tipo: "modello3d",
      ruolo: "modello3d",
    });
    assert.ok(!modello.isError, testoDi(modello));
    const m3 = jsonDi<{ id: number; percorso: string; formato: string }>(modello);
    assert.equal(m3.formato, "model/gltf-binary");
    assert.ok(m3.percorso.endsWith(".glb") && fs.existsSync(path.join(radice, m3.percorso)));
    ok(`modello 3D copiato da percorso locale → ${m3.percorso}`);

    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: fixture("campione.jpg"), tipo: "immagine", ruolo: "ambientata" },
      "già allegato",
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: fixture("campione.mp4"), tipo: "immagine", ruolo: "ambientata" },
      "è un video MP4",
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: fixture("campione.jpg"), tipo: "video", ruolo: "packshot" },
      'ruolo deve essere "video"',
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: fixture("campione.glb"), tipo: "immagine", ruolo: "ambientata" },
      "è un modello 3D",
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: fixture("campione.glb"), tipo: "modello3d", ruolo: "packshot" },
      'ruolo deve essere "modello3d"',
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: `${base}/pagina`, tipo: "immagine", ruolo: "ambientata" },
      "pagina web",
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: `${base}/non-esiste.jpg`, tipo: "immagine", ruolo: "ambientata" },
      "404",
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: "/percorso/inesistente.jpg", tipo: "immagine", ruolo: "ambientata" },
      "File non trovato",
    );
    await deveFallire(
      "allega_media",
      { prodotto_id: idProva, sorgente: fixture("campione.jpg"), tipo: "immagine", ruolo: "retro" },
      "ruolo",
    );

    console.log("pubblica_prodotto");
    const pubblicato = await chiama("pubblica_prodotto", { id: idProva });
    assert.ok(!pubblicato.isError, testoDi(pubblicato));
    const pp = jsonDi<{ stato: string; url: string; slug: string }>(pubblicato);
    assert.equal(pp.stato, "pubblicato");
    ok(`pubblicato → ${pp.url}`);
    assert.ok(testoDi(await chiama("pubblica_prodotto", { id: idProva })).includes("era già pubblicato"));
    ok("pubblicare due volte non dà errore");

    if (sito) {
      console.log(`Sito (${sito})`);
      const home = await (await fetch(sito)).text();
      assert.ok(home.includes("Ciotola di prova"), "il prodotto non compare in home");
      ok("il prodotto compare nella home");
      const pagina = await fetch(`${sito}/prodotti/${pp.slug}`);
      assert.equal(pagina.status, 200);
      const html = await pagina.text();
      assert.ok(html.includes("42,00"), "prezzo non trovato nella pagina");
      assert.ok(html.includes("<video"), "video non trovato nella pagina");
      assert.ok(html.includes('aria-label="Guarda in 3D"'), "tasto 3D non trovato nella pagina");
      assert.ok(html.includes(m3.percorso.replace(/^public/, "")), "modello 3D non collegato alla pagina");
      ok("la pagina prodotto risponde 200 con prezzo, immagine, video e tasto 3D");
      const file = await fetch(`${sito}${m1.percorso.replace(/^public/, "")}`);
      assert.equal(file.status, 200);
      ok("il file del media è servito da /media/…");
      const glb = await fetch(`${sito}${m3.percorso.replace(/^public/, "")}`);
      assert.equal(glb.status, 200);
      assert.equal((await glb.arrayBuffer()).byteLength, fs.statSync(fixture("campione.glb")).size);
      ok("il modello 3D è servito da /media/…");

      await chiama("aggiorna_prodotto", { id: idProva, stato: "bozza" });
      assert.equal((await fetch(`${sito}/prodotti/${pp.slug}`)).status, 404);
      ok("riportato in bozza: la pagina risponde 404");
    }

    console.log("aggiorna_prodotto (rimuovi_media)");
    const rimosso = await chiama("aggiorna_prodotto", { id: idProva, rimuovi_media: [m2.id] });
    assert.ok(!rimosso.isError, testoDi(rimosso));
    assert.ok(!fs.existsSync(path.join(radice, m2.percorso)));
    ok(`media #${m2.id} rimosso e file cancellato`);

    console.log("elimina_prodotto");
    const eliminato = await chiama("elimina_prodotto", { id: idProva });
    assert.ok(!eliminato.isError, testoDi(eliminato));
    assert.ok(!fs.existsSync(path.join(radice, "public", "media", String(idProva))));
    ok(testoDi(eliminato));
    idProva = null;
    await deveFallire("elimina_prodotto", { id: p.id }, `Nessun prodotto con id ${p.id}`);
    const tutti = await chiama("lista_prodotti", {});
    assert.ok(!testoDi(tutti).includes(`"id": ${p.id},`));
    ok("il prodotto non è più in lista");

    console.log(`\nTutto a posto: ${passi} controlli superati.`);
  } finally {
    if (idProva !== null) {
      await chiama("elimina_prodotto", { id: idProva }).catch(() => {});
      console.error(`(pulizia: eliminato il prodotto di prova #${idProva})`);
    }
    httpServer.close();
    await client.close();
  }
}

main().catch((e) => {
  console.error("\n✗ Verifica fallita:", e instanceof Error ? e.message : e);
  process.exit(1);
});
