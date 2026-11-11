import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { negozio, urlSito } from "@/lib/config";
import "./globals.css";

// Font serviti dai pacchetti @fontsource installati: nessuna richiesta a servizi esterni.
const fraunces = localFont({
  src: "../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  variable: "--font-fraunces",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

const instrumentSans = localFont({
  src: "../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2",
  variable: "--font-instrument",
  weight: "400 700",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(urlSito()),
  title: { default: negozio.nome, template: `%s | ${negozio.nome}` },
  description: negozio.titoloHome,
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className={`${fraunces.variable} ${instrumentSans.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#contenuto"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-carta focus:px-4 focus:py-2"
        >
          Vai al contenuto
        </a>

        <header className="contenitore flex items-center justify-between py-6 sm:py-8">
          <Link href="/" className="tratto-morbido font-serif text-[1.3125rem] font-medium tracking-[-0.01em]">
            {negozio.nome}
          </Link>
        </header>

        <main id="contenuto" className="flex-1">
          {children}
        </main>

        <footer className="contenitore mt-28 sm:mt-36">
          <div className="flex flex-col gap-3 border-t border-filo py-8 text-[0.875rem] text-tenue sm:flex-row sm:items-baseline sm:justify-between">
            <p className="max-w-[52ch]">{negozio.notaAcquisto}</p>
            <p>
              © {new Date().getFullYear()} {negozio.nome}
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
