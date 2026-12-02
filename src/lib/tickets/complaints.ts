/**
 * Teambeschwerden über den Inhaber: Über ihm gibt es niemanden, der sie prüfen
 * könnte – deshalb antwortet das System automatisch (Text im Admin-Bereich).
 * Rein und testbar.
 */

/** „123, 456 789“ → nur gültige Discord-IDs (17–20 Ziffern), ohne Doppelte */
export function parseDiscordIdList(raw: string): string[] {
  return [...new Set(raw.split(/[\s,;]+/).filter((x) => /^\d{17,20}$/.test(x)))];
}

/** Richtet sich die Beschwerde ausschließlich gegen Inhaber? (Gemischt → normaler Ablauf) */
export function isOwnerOnlyComplaint(accusedDiscordIds: string[], ownerDiscordIds: string[]): boolean {
  return accusedDiscordIds.length > 0 && ownerDiscordIds.length > 0 && accusedDiscordIds.every((id) => ownerDiscordIds.includes(id));
}

export function fillComplaintReply(text: string, playerName: string): string {
  return text.replaceAll("{name}", playerName).trim();
}

export const DEFAULT_OWNER_REPLY = [
  "Moin {name},",
  "",
  "danke für deine Nachricht. Deine Beschwerde richtet sich gegen Jannik – er ist der Inhaber von Nordverkehr. Über ihm gibt es niemanden, der eine Beschwerde gegen ihn prüfen oder Konsequenzen ziehen könnte. Als Team können wir sie deshalb leider nicht bearbeiten.",
  "",
  "Geht es um eine Verwarnung oder Strafe? Dann stell bitte einen Einspruch im Portal unter „Anträge“ – den prüfen andere Teammitglieder.",
  "",
  "Diese Antwort wurde automatisch verschickt.",
].join("\n");
