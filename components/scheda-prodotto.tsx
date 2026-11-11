import Image from "next/image";
import Link from "next/link";
import type { Media, Prodotto } from "@/lib/catalogo";
import { copertina, formattaPrezzo, immagineAlternativa, testoAlternativo } from "@/lib/vetrina";

const DIMENSIONI_GRIGLIA = "(min-width: 1024px) 30vw, (min-width: 440px) 50vw, 100vw";

function Copertina({ prodotto, media, subito }: { prodotto: Prodotto; media: Media; subito: boolean }) {
  if (media.tipo === "video") {
    return (
      <video
        src={`${media.percorso}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        aria-label={testoAlternativo(prodotto, media)}
        className="absolute inset-0 h-full w-full object-cover"
      />
    );
  }
  return (
    <Image
      src={media.percorso}
      alt={testoAlternativo(prodotto, media)}
      fill
      sizes={DIMENSIONI_GRIGLIA}
      loading={subito ? "eager" : "lazy"}
      fetchPriority={subito ? "high" : "auto"}
      className="object-cover"
    />
  );
}

export function SchedaProdotto({ prodotto, subito = false }: { prodotto: Prodotto; subito?: boolean }) {
  const cover = copertina(prodotto);
  const alternativa = immagineAlternativa(prodotto);

  return (
    <Link href={`/prodotti/${prodotto.slug}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-velo">
        {cover ? (
          <Copertina prodotto={prodotto} media={cover} subito={subito} />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-[0.875rem] text-tenue">Foto in arrivo</span>
        )}
        {alternativa && (
          // Al passaggio del mouse: il pezzo nel suo contesto d'uso.
          <Image
            src={alternativa.percorso}
            alt=""
            fill
            sizes={DIMENSIONI_GRIGLIA}
            className="object-cover opacity-0 group-hover:opacity-100 motion-safe:transition-opacity motion-safe:duration-500"
          />
        )}
      </div>
      <div className="mt-4 flex flex-col gap-1">
        <h3 className="font-serif text-[1.1875rem] leading-snug decoration-1 underline-offset-[5px] group-hover:underline">
          {prodotto.nome}
        </h3>
        <p className="text-[0.9375rem] tabular-nums text-tenue">{formattaPrezzo(prodotto.prezzoCentesimi)}</p>
      </div>
    </Link>
  );
}

export function GrigliaProdotti({ prodotti, subito = 0 }: { prodotti: Prodotto[]; subito?: number }) {
  return (
    <ul className="grid grid-cols-1 gap-x-6 gap-y-14 min-[440px]:grid-cols-2 lg:grid-cols-3 lg:gap-x-10 lg:gap-y-20">
      {prodotti.map((p, i) => (
        <li key={p.id}>
          <SchedaProdotto prodotto={p} subito={i < subito} />
        </li>
      ))}
    </ul>
  );
}
