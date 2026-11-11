import { GrigliaProdotti } from "@/components/scheda-prodotto";
import { VetrinaVuota } from "@/components/vetrina-vuota";
import { prodottiPubblicati } from "@/lib/catalogo";
import { negozio } from "@/lib/config";

// Il catalogo cambia dal server MCP in qualsiasi momento: niente pagine statiche.
export const dynamic = "force-dynamic";

export default function Home() {
  const prodotti = prodottiPubblicati();

  return (
    <>
      <section className="contenitore grid gap-8 pb-20 pt-10 sm:pt-16 lg:grid-cols-12 lg:items-end lg:gap-12 lg:pb-28 lg:pt-20">
        <h1 className="tratto-morbido text-balance font-serif text-[clamp(2.75rem,7vw,6.25rem)] font-light leading-[0.98] tracking-[-0.03em] lg:col-span-8">
          {negozio.titoloHome}
        </h1>
        <p className="max-w-[36ch] text-[1.0625rem] leading-relaxed text-tenue lg:col-span-4 lg:pb-3">
          {negozio.introduzione}
        </p>
      </section>

      <section id="catalogo" aria-labelledby="titolo-catalogo" className="contenitore">
        {prodotti.length === 0 ? (
          <>
            <h2 id="titolo-catalogo" className="sr-only">
              Catalogo
            </h2>
            <VetrinaVuota />
          </>
        ) : (
          <>
            <div className="mb-10 flex items-baseline justify-between border-t border-filo pt-5 sm:mb-12">
              <h2 id="titolo-catalogo" className="font-serif text-[1.3125rem]">
                Catalogo
              </h2>
              <p className="text-[0.875rem] tabular-nums text-tenue">
                {prodotti.length} {prodotti.length === 1 ? "pezzo" : "pezzi"}
              </p>
            </div>
            <GrigliaProdotti prodotti={prodotti} subito={3} />
          </>
        )}
      </section>
    </>
  );
}
