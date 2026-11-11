import Link from "next/link";

export default function NonTrovato() {
  return (
    <section className="contenitore pb-10 pt-16 sm:pt-24">
      <h1 className="tratto-morbido max-w-[18ch] text-balance font-serif text-[clamp(2.25rem,5vw,4rem)] font-light leading-[1.04] tracking-[-0.02em]">
        Questo pezzo non è in vetrina.
      </h1>
      <p className="mt-6 max-w-[44ch] text-[1.0625rem] leading-relaxed text-tenue">
        Potrebbe essere stato ritirato, oppure l&apos;indirizzo non è corretto. Il resto del catalogo è sempre in home.
      </p>
      <Link
        href="/"
        className="mt-10 inline-block border-b border-inchiostro pb-1 text-[0.9375rem] font-medium hover:border-indaco hover:text-indaco"
      >
        Vai al catalogo
      </Link>
    </section>
  );
}
