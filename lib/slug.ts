export const FORMATO_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LUNGHEZZA_MASSIMA = 80;

/** "Tazza in gres – smalto ‘Notte’" → "tazza-in-gres-smalto-notte" */
export function slugDa(testo: string): string {
  const base = testo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (base.length <= LUNGHEZZA_MASSIMA) return base || "prodotto";
  const tagliato = base.slice(0, LUNGHEZZA_MASSIMA);
  const ultimoTrattino = tagliato.lastIndexOf("-");
  return (ultimoTrattino > 20 ? tagliato.slice(0, ultimoTrattino) : tagliato).replace(/-+$/g, "");
}

/** Restituisce `base`, oppure `base-2`, `base-3`… se è già occupato. */
export function slugLibero(base: string, occupato: (slug: string) => boolean): string {
  if (!occupato(base)) return base;
  for (let n = 2; ; n++) {
    const candidato = `${base}-${n}`;
    if (!occupato(candidato)) return candidato;
  }
}
