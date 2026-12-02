/**
 * Öffentlicher Bug-Tracker – reine Logik (läuft auch im Browser, testbar).
 */
import type { BugStatus } from "@prisma/client";

export const BUG_STATUSES: BugStatus[] = ["REPORTED", "KNOWN", "IN_PROGRESS", "FIXED"];

export const BUG_STATUS_LABEL: Record<BugStatus, string> = {
  REPORTED: "Gemeldet",
  KNOWN: "Bekannt",
  IN_PROGRESS: "In Arbeit",
  FIXED: "Behoben",
};

export const BUG_STATUS_HINT: Record<BugStatus, string> = {
  REPORTED: "Ist bei uns eingegangen und wird gesichtet.",
  KNOWN: "Wir können den Fehler nachstellen – er steht auf der Liste.",
  IN_PROGRESS: "Die Entwicklung arbeitet daran.",
  FIXED: "Ist behoben und kommt mit dem nächsten Update (bzw. ist schon live).",
};

export const BUG_STATUS_TONE: Record<BugStatus, "accent" | "warn" | "info" | "success"> = {
  REPORTED: "accent",
  KNOWN: "warn",
  IN_PROGRESS: "info",
  FIXED: "success",
};

export const BUG_AREAS = ["Fahrzeuge", "Jobs & Fraktionen", "Handy & Apps", "Inventar & Items", "Geld & Wirtschaft", "Häuser & Gebäude", "Karte & Orte", "Menüs & UI", "Sonstiges"] as const;

export function isBugStatus(s: unknown): s is BugStatus {
  return typeof s === "string" && (BUG_STATUSES as string[]).includes(s);
}

/** Sortierung der öffentlichen Liste */
export type BugSort = "stimmen" | "neu" | "aktualisiert";
export const BUG_SORTS: { key: BugSort; label: string }[] = [
  { key: "stimmen", label: "Meiste Stimmen" },
  { key: "neu", label: "Neueste" },
  { key: "aktualisiert", label: "Zuletzt geändert" },
];
export const parseBugSort = (s: unknown): BugSort => (s === "neu" || s === "aktualisiert" ? s : "stimmen");

/**
 * Grober Schutz vor privaten Daten im öffentlichen Text: Discord-IDs,
 * Discord-Erwähnungen, E-Mail-Adressen, Telefonnummern, Tebex-IDs, Ticket-IDs.
 * Liefert die Fundstellen – das Team muss sie entfernen, bevor gespeichert wird.
 */
export function findPrivateData(text: string): string[] {
  const hits: string[] = [];
  if (/<@!?\d{15,22}>/.test(text) || /\b\d{17,20}\b/.test(text)) hits.push("Discord-ID");
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) hits.push("E-Mail-Adresse");
  if (/(?:\+|\b00)\d[\d\s/-]{7,}\d/.test(text) || /\b0\d{2,4}[\s/-]?\d{5,}\b/.test(text)) hits.push("Telefonnummer");
  if (/\btbx-[a-z0-9-]{6,}/i.test(text)) hits.push("Tebex-Transaktions-ID");
  if (/\bNV[SA]-\d{4}-\d{1,5}\b/i.test(text)) hits.push("Ticket-/Antrags-Nummer");
  return hits;
}
