/**
 * Team-Übersicht für jannikjbi.de (Admin → Team): nur Zahlen, keine Namen oder Inhalte.
 * Reine Funktionen – die Abfragen stehen in `overview.ts`.
 */

export const OVERVIEW_URGENT_MS = 48 * 60 * 60 * 1000;

export interface OverviewPoint {
  label: string;
  anzahl: number;
  href: string;
  aeltestesSeit: string | null;
  dringend: boolean;
}

export interface Overview {
  portal: "NV-Support";
  url: string;
  stand: string;
  punkte: OverviewPoint[];
}

/** Ein Punkt der Übersicht; `oldest` = seit wann der älteste offene Fall wartet. */
export function overviewPoint(label: string, anzahl: number, oldest: Date | null | undefined, href: string, now: Date): OverviewPoint {
  const since = anzahl > 0 && oldest ? oldest : null;
  return {
    label,
    anzahl,
    href,
    aeltestesSeit: since ? since.toISOString() : null,
    dringend: since ? now.getTime() - since.getTime() > OVERVIEW_URGENT_MS : false,
  };
}

/** Ältestes Datum aus einer Liste (null-Werte werden übersprungen). */
export function oldestOf(dates: (Date | null | undefined)[]): Date | null {
  let min: Date | null = null;
  for (const d of dates) if (d && (!min || d < min)) min = d;
  return min;
}
