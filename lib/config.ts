/** Testi del negozio: modificali qui. */
export const negozio = {
  nome: "Bottega Minima",
  titoloHome: "Oggetti fatti a mano, in piccole serie.",
  introduzione:
    "Ogni pezzo è lavorato in bottega e fotografato così com'è. Le piccole differenze tra un esemplare e l'altro sono parte del lavoro.",
  notaArtigianale:
    "Fatto a mano: forma, colore e finitura possono variare leggermente da un pezzo all'altro.",
  notaAcquisto: "Questa è una vetrina: per acquistare un pezzo o chiedere informazioni, contatta la bottega.",
} as const;

/** URL pubblico del sito, usato dal server MCP per restituire i link alle pagine. */
export function urlSito(): string {
  return (process.env.BOTTEGA_URL_SITO ?? "http://localhost:3000").replace(/\/+$/, "");
}
