import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Galleria, type ElementoGalleria } from "@/components/galleria";
import { GrigliaProdotti } from "@/components/scheda-prodotto";
import { prodottiPubblicati, prodottoPubblicatoPerSlug, type Media } from "@/lib/catalogo";
import { negozio, urlSito } from "@/lib/config";
import {
  copertina,
  estratto,
  formattaPrezzo,
  mediaInVetrina,
  modello3D,
  paragrafi,
  testoAlternativo,
} from "@/lib/vetrina";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const prodotto = prodottoPubblicatoPerSlug(slug);
  if (!prodotto) return { title: "Pezzo non trovato" };

  const cover = copertina(prodotto);
  return {
    title: prodotto.nome,
    description: estratto(prodotto.descrizione) || negozio.titoloHome,
    alternates: { canonical: `/prodotti/${prodotto.slug}` },
    openGraph: {
      title: prodotto.nome,
      description: estratto(prodotto.descrizione),
      images: cover?.tipo === "immagine" ? [cover.percorso] : undefined,
    },
  };
}

export default async function PaginaProdotto({ params }: Props) {
  const { slug } = await params;
  const prodotto = prodottoPubblicatoPerSlug(slug);
  if (!prodotto) notFound();

  // Il modello 3D non sta nella sequenza di foto: si apre dal tasto "3D" sulla prima.
  const elementi: ElementoGalleria[] = mediaInVetrina(prodotto)
    .filter((m): m is Media & { tipo: ElementoGalleria["tipo"] } => m.tipo !== "modello3d")
    .map((m) => ({
      id: m.id,
      tipo: m.tipo,
      src: m.percorso,
      mime: m.mime,
      alt: testoAlternativo(prodotto, m),
      larghezza: m.larghezza,
      altezza: m.altezza,
    }));
  const modello = modello3D(prodotto);
  const altri = prodottiPubblicati()
    .filter((p) => p.id !== prodotto.id)
    .slice(0, 3);
  const prezzo = formattaPrezzo(prodotto.prezzoCentesimi);

  const datiStrutturati = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: prodotto.nome,
    description: prodotto.descrizione,
    image: elementi.filter((e) => e.tipo === "immagine").map((e) => `${urlSito()}${e.src}`),
    offers: {
      "@type": "Offer",
      price: (prodotto.prezzoCentesimi / 100).toFixed(2),
      priceCurrency: "EUR",
      url: `${urlSito()}/prodotti/${prodotto.slug}`,
    },
  };

  return (
    <>
      <article className="contenitore">
        <nav aria-label="Percorso" className="mb-6 sm:mb-10">
          <Link
            href="/"
            className="text-[0.875rem] text-tenue underline-offset-4 hover:text-inchiostro hover:underline"
          >
            Torna al catalogo
          </Link>
        </nav>

        <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-7">
            <Galleria
              elementi={elementi}
              modello={modello ? { src: modello.percorso, alt: testoAlternativo(prodotto, modello) } : null}
            />
          </div>

          <div className="lg:col-span-5 lg:sticky lg:top-10 lg:self-start lg:pt-2">
            <h1 className="tratto-morbido text-balance font-serif text-[clamp(2.25rem,4.2vw,3.5rem)] font-light leading-[1.04] tracking-[-0.02em]">
              {prodotto.nome}
            </h1>
            <p className="mt-5 text-[1.1875rem] tabular-nums">{prezzo}</p>

            {prodotto.descrizione && (
              <div className="mt-10 max-w-[34em] space-y-5 border-t border-filo pt-8 font-serif text-[1.125rem] leading-[1.7]">
                {paragrafi(prodotto.descrizione).map((testo, i) => (
                  <p key={i} className="whitespace-pre-line">
                    {testo}
                  </p>
                ))}
              </div>
            )}

            <div className="mt-10 max-w-[40ch] space-y-3 text-[0.875rem] leading-relaxed text-tenue">
              <p>{negozio.notaArtigianale}</p>
            </div>
          </div>
        </div>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(datiStrutturati).replace(/</g, "\\u003c") }}
        />
      </article>

      {altri.length > 0 && (
        <section aria-labelledby="titolo-altri" className="contenitore mt-28 sm:mt-36">
          <div className="mb-10 flex items-baseline justify-between border-t border-filo pt-5 sm:mb-12">
            <h2 id="titolo-altri" className="font-serif text-[1.3125rem]">
              Altri pezzi
            </h2>
            <Link href="/" className="text-[0.875rem] text-tenue underline-offset-4 hover:text-inchiostro hover:underline">
              Tutto il catalogo
            </Link>
          </div>
          <GrigliaProdotti prodotti={altri} />
        </section>
      )}
    </>
  );
}
