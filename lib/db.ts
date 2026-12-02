import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { percorsoDatabase } from "./percorsi";

export type DB = Database.Database;

/**
 * Migrazioni in ordine: l'indice + 1 è la versione dello schema (PRAGMA user_version).
 * Per cambiare lo schema aggiungi un nuovo elemento, non modificare quelli esistenti.
 */
const MIGRAZIONI: string[] = [
  `
  CREATE TABLE products (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    slug             TEXT    NOT NULL UNIQUE,
    nome             TEXT    NOT NULL,
    descrizione      TEXT    NOT NULL DEFAULT '',
    prezzo_centesimi INTEGER NOT NULL CHECK (prezzo_centesimi >= 0),
    stato            TEXT    NOT NULL DEFAULT 'bozza' CHECK (stato IN ('bozza', 'pubblicato')),
    creato_il        TEXT    NOT NULL,
    aggiornato_il    TEXT    NOT NULL,
    pubblicato_il    TEXT
  );

  CREATE INDEX products_stato ON products (stato, pubblicato_il);

  CREATE TABLE media (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    tipo       TEXT    NOT NULL CHECK (tipo IN ('immagine', 'video')),
    ruolo      TEXT    NOT NULL CHECK (ruolo IN ('originale', 'packshot', 'ambientata', 'video')),
    percorso   TEXT    NOT NULL UNIQUE,
    ordine     INTEGER NOT NULL DEFAULT 0,
    mime       TEXT    NOT NULL,
    byte       INTEGER NOT NULL,
    larghezza  INTEGER,
    altezza    INTEGER,
    sha256     TEXT    NOT NULL,
    sorgente   TEXT,
    creato_il  TEXT    NOT NULL,
    CHECK ((tipo = 'video') = (ruolo = 'video'))
  );

  CREATE INDEX media_prodotto_ordine ON media (product_id, ordine, id);
  `,
  // v2: modelli 3D (glTF binario). SQLite non modifica i CHECK: la tabella media va ricostruita.
  `
  CREATE TABLE media_v2 (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    tipo       TEXT    NOT NULL CHECK (tipo IN ('immagine', 'video', 'modello3d')),
    ruolo      TEXT    NOT NULL CHECK (ruolo IN ('originale', 'packshot', 'ambientata', 'video', 'modello3d')),
    percorso   TEXT    NOT NULL UNIQUE,
    ordine     INTEGER NOT NULL DEFAULT 0,
    mime       TEXT    NOT NULL,
    byte       INTEGER NOT NULL,
    larghezza  INTEGER,
    altezza    INTEGER,
    sha256     TEXT    NOT NULL,
    sorgente   TEXT,
    creato_il  TEXT    NOT NULL,
    CHECK ((tipo = 'video') = (ruolo = 'video')),
    CHECK ((tipo = 'modello3d') = (ruolo = 'modello3d'))
  );

  INSERT INTO media_v2 SELECT * FROM media;
  DROP TABLE media;
  ALTER TABLE media_v2 RENAME TO media;
  CREATE INDEX media_prodotto_ordine ON media (product_id, ordine, id);
  `,
];

function migra(conn: DB) {
  const versione = conn.pragma("user_version", { simple: true }) as number;
  for (let v = versione; v < MIGRAZIONI.length; v++) {
    conn.transaction(() => {
      conn.exec(MIGRAZIONI[v]);
      conn.pragma(`user_version = ${v + 1}`);
    })();
  }
}

// In sviluppo Next ricarica i moduli: teniamo una sola connessione per processo.
const globale = globalThis as typeof globalThis & { __bottegaDb?: DB };

/** Apre (e se serve crea) il database SQLite in data/bottega.db. */
export function db(): DB {
  const esistente = globale.__bottegaDb;
  if (esistente?.open) return esistente;

  const file = percorsoDatabase();
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const conn = new Database(file);
  // WAL permette al sito e al server MCP di usare lo stesso file in contemporanea.
  conn.pragma("journal_mode = WAL");
  conn.pragma("busy_timeout = 5000");
  conn.pragma("foreign_keys = ON");
  conn.pragma("synchronous = NORMAL");
  migra(conn);

  globale.__bottegaDb = conn;
  return conn;
}
