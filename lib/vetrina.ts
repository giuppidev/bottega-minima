import type { Media, Prodotto, RuoloMedia } from "./catalogo";

const formatoEuro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });

export function formattaPrezzo(centesimi: number): string {
  return formatoEuro.format(centesimi / 100);
}

/**
 * Media mostrati al pubblico, nell'ordine scelto.
 * Le foto "originale" sono materiale di partenza: compaiono solo se il prodotto
 * non ha ancora né packshot né foto ambientate.
 */
export function mediaInVetrina(prodotto: Prodotto): Media[] {
  const curati = prodotto.media.filter((m) => m.ruolo !== "originale");
  const haImmaginiCurate = curati.some((m) => m.tipo === "immagine");
  return haImmaginiCurate ? curati : prodotto.media;
}

/** Il modello 3D del prodotto (il primo, se ce n'è più d'uno): si apre dal tasto "3D" sulla prima foto. */
export function modello3D(prodotto: Prodotto): Media | undefined {
  return prodotto.media.find((m) => m.tipo === "modello3d");
}

function primo(media: Media[], ruolo: RuoloMedia): Media | undefined {
  return media.find((m) => m.ruolo === ruolo);
}

/** Immagine di copertina nella griglia: packshot, poi ambientata, poi originale, poi video (mai il modello 3D). */
export function copertina(prodotto: Prodotto): Media | undefined {
  const m = prodotto.media;
  return primo(m, "packshot") ?? primo(m, "ambientata") ?? primo(m, "originale") ?? primo(m, "video");
}

/** Seconda immagine mostrata al passaggio del mouse: la prima foto ambientata. */
export function immagineAlternativa(prodotto: Prodotto): Media | undefined {
  const cover = copertina(prodotto);
  return prodotto.media.find((m) => m.ruolo === "ambientata" && m.id !== cover?.id);
}

const DESCRIZIONE_RUOLO: Record<RuoloMedia, string> = {
  originale: "foto",
  packshot: "foto su fondo neutro",
  ambientata: "foto ambientata",
  video: "video",
  modello3d: "modello 3D da ruotare",
};

export function testoAlternativo(prodotto: Prodotto, media: Media): string {
  return `${prodotto.nome}, ${DESCRIZIONE_RUOLO[media.ruolo]}`;
}

/** Divide la descrizione in paragrafi sulle righe vuote. */
export function paragrafi(testo: string): string[] {
  return testo
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Prima frase della descrizione, per i metadati della pagina. */
export function estratto(testo: string, massimo = 160): string {
  const pulito = testo.replace(/\s+/g, " ").trim();
  if (pulito.length <= massimo) return pulito;
  return `${pulito.slice(0, massimo - 1).replace(/\s+\S*$/, "")}…`;
}
