/** All'avvio del server Next crea il database (data/bottega.db) se non esiste ancora. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { db } = await import("./lib/db");
    db();
  }
}
