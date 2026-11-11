/** Mensola vuota: al posto dei pezzi, solo il contorno di dove andranno. */
function MensolaVuota() {
  return (
    <svg
      viewBox="0 0 240 150"
      className="w-full max-w-[22rem] text-inchiostro"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g className="text-tenue" stroke="currentColor" strokeWidth="1.25" strokeDasharray="3 5">
        <path d="M103 110c-9-13-9-28 5-37V60l-4-4h22l-4 4v13c14 9 14 24 5 37" />
        <path d="M150 93h40c0 10-8.5 17-20 17s-20-7-20-17Z" />
      </g>
      <g stroke="currentColor" strokeWidth="1.5">
        <path d="M16 110h208" />
        <path d="M16 116h208" />
        <path d="M48 116v20l16-20" />
        <path d="M192 116v20l-16-20" />
      </g>
    </svg>
  );
}

export function VetrinaVuota() {
  const inLocale = process.env.NODE_ENV === "development";

  return (
    <div className="grid gap-10 border-t border-filo pt-16 sm:pt-20 lg:grid-cols-12 lg:items-center lg:gap-12">
      <div className="lg:col-span-5">
        <MensolaVuota />
      </div>
      <div className="max-w-[40ch] lg:col-span-6 lg:col-start-7">
        <h2 className="tratto-morbido text-balance font-serif text-[2rem] font-light leading-[1.1] tracking-[-0.015em] sm:text-[2.5rem]">
          La vetrina è vuota, per ora.
        </h2>
        <p className="mt-5 text-[1.0625rem] leading-relaxed text-tenue">
          I prossimi pezzi sono ancora sul banco di lavoro. Torna a trovarci tra qualche giorno.
        </p>

        {inLocale && (
          <div className="mt-10 border border-dashed border-filo p-5 text-[0.875rem] leading-relaxed text-tenue">
            <p className="font-semibold text-inchiostro">Visibile solo in locale</p>
            <p className="mt-1">
              Riempi la vetrina da Claude Code con il server MCP <code className="font-mono text-inchiostro">bottega</code>:
              crea un prodotto con <code className="font-mono text-inchiostro">crea_prodotto</code>, allega le foto con{" "}
              <code className="font-mono text-inchiostro">allega_media</code> e mettilo online con{" "}
              <code className="font-mono text-inchiostro">pubblica_prodotto</code>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
