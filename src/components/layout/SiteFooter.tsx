import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, DiscordLogo } from "@phosphor-icons/react/ssr";
import { hostOf, publicEnv } from "@/lib/env";
import { IMPRINT_URL, SHOP_URL, SOURCE_URL, shopLegalLinks } from "@/lib/public-urls";

export function SiteFooter() {
  return (
    <footer className="border-t border-line mt-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 grid gap-10 md:grid-cols-[1fr_1.6fr]">
        <div className="space-y-4">
          <Image src="/Nord-Verkehr-Wordmark.png" alt="Nordverkehr" width={753} height={148} className="h-6 w-auto" />
          <p className="text-sm text-muted max-w-sm">Hilfe, Tickets und Anträge für Nordverkehr – Hamburg-Roleplay. Ehrlich, direkt, ohne Warteschleifenmusik.</p>
          <div className="flex flex-wrap gap-2">
            <a href={publicEnv.mainSiteUrl} className="nv-btn nv-btn-ghost nv-btn-sm">
              {hostOf(publicEnv.mainSiteUrl)} <ArrowUpRight size={13} aria-hidden />
            </a>
            <a href={publicEnv.discordInvite} target="_blank" rel="noopener noreferrer" className="nv-btn nv-btn-ghost nv-btn-sm">
              <DiscordLogo size={15} weight="fill" aria-hidden /> Discord
            </a>
          </div>
        </div>
        <div className="grid gap-8 grid-cols-2 sm:grid-cols-3">
          <nav aria-label="Support" className="space-y-2 text-sm">
            <p className="nv-mono mb-3">Support</p>
            <Link className="block text-fg-2 hover:text-fg" href="/">Hilfe-Center</Link>
            <Link className="block text-fg-2 hover:text-fg" href="/status">Serverstatus</Link>
            <Link className="block text-fg-2 hover:text-fg" href="/bugs">Bug-Tracker</Link>
            <Link className="block text-fg-2 hover:text-fg" href="/tickets/neu">Ticket erstellen</Link>
            <Link className="block text-fg-2 hover:text-fg" href="/antraege">Anträge</Link>
            <Link className="block text-fg-2 hover:text-fg" href="/konto">Konto &amp; Daten</Link>
          </nav>
          <nav aria-label="Nordverkehr" className="space-y-2 text-sm">
            <p className="nv-mono mb-3">Nordverkehr</p>
            <a className="block text-fg-2 hover:text-fg" href={publicEnv.mainSiteUrl}>Hauptseite</a>
            <a className="block text-fg-2 hover:text-fg" href={publicEnv.rulesUrl}>Regelwerk</a>
            <a className="block text-fg-2 hover:text-fg" href={publicEnv.bewerbungUrl}>Bewerbungsportal</a>
            {SHOP_URL && (
              <a className="block text-fg-2 hover:text-fg" href={SHOP_URL} target="_blank" rel="noopener noreferrer">
                Shop
              </a>
            )}
            <a className="block text-fg-2 hover:text-fg" href={publicEnv.discordInvite} target="_blank" rel="noopener noreferrer">Discord</a>
          </nav>
          <nav aria-label="Rechtliches" className="space-y-2 text-sm">
            <p className="nv-mono mb-3">Rechtliches</p>
            <a className="block text-fg-2 hover:text-fg" href={IMPRINT_URL}>Impressum</a>
            <Link className="block text-fg-2 hover:text-fg" href="/datenschutz">Datenschutz</Link>
            <Link className="block text-fg-2 hover:text-fg" href="/hilfe/shop-zahlungen/rueckgaberichtlinie">Rückgaberichtlinie</Link>
            {SHOP_URL &&
              shopLegalLinks(SHOP_URL).map((l) => (
                <a key={l.href} className="block text-fg-2 hover:text-fg" href={l.href} target="_blank" rel="noopener noreferrer">
                  {l.label}
                </a>
              ))}
            <a className="block text-fg-2 hover:text-fg" href={SOURCE_URL} target="_blank" rel="noopener noreferrer">Quellcode (AGPL)</a>
          </nav>
        </div>
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 sm:px-6 py-5 text-xs text-faint">
          © {new Date().getFullYear()} Nordverkehr. Nordverkehr ist ein Roleplay-Projekt und steht in keiner Verbindung zu Rockstar Games oder Take-Two Interactive.
        </p>
      </div>
    </footer>
  );
}
