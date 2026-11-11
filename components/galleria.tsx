"use client";

import Image from "next/image";
import { useRef, useState } from "react";

export interface ElementoGalleria {
  id: number;
  tipo: "immagine" | "video";
  src: string;
  mime: string;
  alt: string;
  larghezza: number | null;
  altezza: number | null;
}

/**
 * Su telefono: carosello a scorrimento orizzontale con indicatori.
 * Da desktop: tutte le foto una sotto l'altra, mentre i dettagli restano fermi a lato.
 */
export function Galleria({ elementi }: { elementi: ElementoGalleria[] }) {
  const scorrevole = useRef<HTMLDivElement>(null);
  const [attivo, setAttivo] = useState(0);

  if (elementi.length === 0) {
    return (
      <div className="grid aspect-[4/5] place-items-center bg-velo text-[0.875rem] text-tenue">Foto in arrivo</div>
    );
  }

  function aggiornaAttivo() {
    const el = scorrevole.current;
    if (!el || el.clientWidth === 0) return;
    setAttivo(Math.round(el.scrollLeft / el.clientWidth));
  }

  function vaiA(indice: number) {
    const el = scorrevole.current;
    if (!el) return;
    const ridotto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: indice * el.clientWidth, behavior: ridotto ? "auto" : "smooth" });
  }

  return (
    <div>
      <div
        ref={scorrevole}
        onScroll={aggiornaAttivo}
        className="senza-barra -mx-4 flex snap-x snap-mandatory overflow-x-auto sm:mx-0 lg:grid lg:gap-5 lg:overflow-visible"
        aria-label="Galleria del prodotto"
        role="region"
        tabIndex={0}
      >
        {elementi.map((m, i) => (
          <figure
            key={m.id}
            className="relative aspect-[4/5] w-full shrink-0 snap-center bg-velo lg:aspect-auto"
          >
            {m.tipo === "video" ? (
              <video
                controls
                playsInline
                preload="metadata"
                aria-label={m.alt}
                className="h-full w-full object-contain lg:h-auto"
              >
                <source src={`${m.src}#t=0.1`} type={m.mime === "video/quicktime" ? "video/mp4" : m.mime} />
              </video>
            ) : (
              <Image
                src={m.src}
                alt={m.alt}
                width={m.larghezza ?? 1200}
                height={m.altezza ?? 1500}
                sizes="(min-width: 1024px) 58vw, 100vw"
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : "auto"}
                className="h-full w-full object-cover lg:h-auto"
              />
            )}
          </figure>
        ))}
      </div>

      {elementi.length > 1 && (
        <div className="mt-4 flex items-center justify-center gap-1 lg:hidden">
          {elementi.map((m, i) => (
            <button
              key={m.id}
              type="button"
              onClick={() => vaiA(i)}
              aria-label={`Mostra ${i + 1} di ${elementi.length}`}
              aria-current={i === attivo}
              className="grid size-6 place-items-center"
            >
              <span
                className={`block size-1.5 rounded-full transition-colors ${i === attivo ? "bg-inchiostro" : "bg-filo"}`}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
