/**
 * Auswertung der Ticket-Bewertungen (rein, testbar).
 */

export interface RatingRow {
  rating: number;
  category: string;
  teamMemberId: string | null;
}

export interface RatingGroup<K> {
  key: K;
  count: number;
  average: number;
  /** 1–2 Sterne */
  low: number;
}

export interface RatingSummary {
  count: number;
  average: number | null;
  /** Anzahl je Sterne, Index 0 = 1 Stern */
  distribution: [number, number, number, number, number];
  /** Anteil 4–5 Sterne (0–1) */
  positiveShare: number;
  byCategory: RatingGroup<string>[];
  byMember: RatingGroup<string | null>[];
}

function group<K>(rows: RatingRow[], keyOf: (r: RatingRow) => K): RatingGroup<K>[] {
  const map = new Map<K, number[]>();
  for (const r of rows) {
    const k = keyOf(r);
    map.set(k, [...(map.get(k) ?? []), r.rating]);
  }
  return [...map.entries()]
    .map(([key, list]) => ({ key, count: list.length, average: list.reduce((a, b) => a + b, 0) / list.length, low: list.filter((x) => x <= 2).length }))
    .sort((a, b) => b.count - a.count || b.average - a.average);
}

export function ratingSummary(input: RatingRow[]): RatingSummary {
  const rows = input.filter((r) => Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5);
  const distribution: RatingSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const r of rows) distribution[r.rating - 1]++;
  const count = rows.length;
  return {
    count,
    average: count ? rows.reduce((s, r) => s + r.rating, 0) / count : null,
    distribution,
    positiveShare: count ? (distribution[3] + distribution[4]) / count : 0,
    byCategory: group(rows, (r) => r.category),
    byMember: group(rows, (r) => r.teamMemberId),
  };
}
