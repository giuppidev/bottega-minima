"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export interface ElementoGalleria {
  id: number;
  tipo: "immagine" | "video";
  src: string;
  mime: string;
  alt: string;
  larghezza: number | null;
  altezza: number | null;
}

export interface Modello3D {
  src: string;
  alt: string;
}

/**
 * Su telefono: carosello a scorrimento orizzontale con indicatori.
 * Da desktop: tutte le foto una sotto l'altra, mentre i dettagli restano fermi a lato.
 * Se il prodotto ha un modello 3D, sulla prima foto compare il tasto che lo apre in un pop-up.
 */
export function Galleria({ elementi, modello }: { elementi: ElementoGalleria[]; modello?: Modello3D | null }) {
  const scorrevole = useRef<HTMLDivElement>(null);
  const [attivo, setAttivo] = useState(0);

  if (elementi.length === 0) {
    return (
      <div className="relative grid aspect-[4/5] place-items-center bg-velo text-[0.875rem] text-tenue">
        Foto in arrivo
        {modello && <Tasto3D modello={modello} />}
      </div>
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
            {i === 0 && modello && <Tasto3D modello={modello} />}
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

/** Tasto "3D" sopra la prima foto: apre il modello in un pop-up a tutto schermo (telefono) o centrato (desktop). */
function Tasto3D({ modello }: { modello: Modello3D }) {
  const finestra = useRef<HTMLDialogElement>(null);
  const [aperto, setAperto] = useState(false);

  function apri() {
    // La libreria (three.js compreso) si scarica solo quando serve davvero.
    import("@google/model-viewer");
    finestra.current?.showModal();
    setAperto(true);
  }

  // Mentre il pop-up è aperto la pagina sotto non deve scorrere.
  useEffect(() => {
    if (!aperto) return;
    const html = document.documentElement;
    const prima = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prima;
    };
  }, [aperto]);

  return (
    <>
      <button
        type="button"
        onClick={apri}
        // Precarica la libreria appena c'è un segnale d'interesse, così il pop-up si apre più rapido.
        onPointerEnter={() => import("@google/model-viewer")}
        onFocus={() => import("@google/model-viewer")}
        aria-haspopup="dialog"
        aria-label="Guarda in 3D"
        className="absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-full bg-carta/90 px-3.5 py-2 text-[0.8125rem] font-medium text-inchiostro shadow-sm ring-1 ring-filo backdrop-blur transition-colors hover:bg-carta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indaco sm:right-4 sm:top-4"
      >
        <IconaCubo />
        3D
      </button>

      <dialog
        ref={finestra}
        onClose={() => setAperto(false)}
        // Clic sullo sfondo scuro (fuori dal riquadro) = chiudi.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        aria-label={modello.alt}
        className="m-auto h-dvh max-h-none w-screen max-w-none bg-velo p-0 text-inchiostro backdrop:bg-inchiostro/60 backdrop:backdrop-blur-sm sm:h-[min(88dvh,820px)] sm:w-[min(92vw,820px)] sm:rounded-sm sm:shadow-2xl"
      >
        {/* Il visore esiste solo a pop-up aperto: chiuso, il contesto WebGL viene liberato. */}
        {aperto && (
          <div className="relative h-full w-full">
            <model-viewer
              src={modello.src}
              alt={modello.alt}
              camera-controls=""
              touch-action="none"
              auto-rotate=""
              auto-rotate-delay="2500"
              rotation-per-second="18deg"
              interaction-prompt="auto"
              shadow-intensity="0.8"
              shadow-softness="1"
              environment-image="neutral"
              exposure="1"
              camera-orbit="30deg 75deg auto"
              style={{ width: "100%", height: "100%", backgroundColor: "transparent" }}
            />
            <p className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[0.8125rem] text-tenue">
              Trascina per ruotare · pizzica o usa la rotellina per avvicinarti
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={() => finestra.current?.close()}
          aria-label="Chiudi la vista 3D"
          className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-carta/90 text-inchiostro ring-1 ring-filo transition-colors hover:bg-carta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indaco"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </dialog>
    </>
  );
}

function IconaCubo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z" />
      <path d="M4 7.4l8 4.6 8-4.6M12 12v9.2" />
    </svg>
  );
}
