/**
 * Zentrale Rechte-Logik – rein und testbar. JEDE Seite, Action, API-Route,
 * Suche, Statistik und jeder Export nutzt diese Funktionen. Keine verstreuten
 * Einzelprüfungen.
 *
 * Grundregeln:
 *  1. Wer in einem Vorgang als beschuldigtes Teammitglied eingetragen ist
 *     (`accusedDiscordIds`), sieht ihn nie – egal welche Stufe.
 *  2. Sensible Tickets (MOD_ONLY, TEAM_COMPLAINT) nur für Moderation/Leitung.
 *  3. Antragsarten haben eine Mindeststufe zum Sehen und eine zum Entscheiden.
 *  4. Vier-Augen-Prinzip: Vorschlag + Zustimmung einer anderen Person; wer die
 *     Strafe ausgesprochen hat, zählt nie als zweite Person.
 */
import type { Prisma, SanctionKind, Sensitivity, TeamLevel } from "@prisma/client";
import { atLeast } from "@/lib/auth/access";

export interface Viewer {
  userId: string;
  discordId: string;
  teamLevel: TeamLevel;
}

// ─── Tickets ──────────────────────────────────────────────────

export interface TicketLike {
  creatorId: string;
  sensitivity: Sensitivity;
  accusedDiscordIds: string[];
  /** Teambeschwerde: Mindeststufe (null = Moderation). Pflicht, damit kein Aufruf es vergisst. */
  complaintLevel: TeamLevel | null;
}

/** Darf das Team-Mitglied das Ticket sehen (Team-Ansicht)? */
export function teamCanSeeTicket(viewer: Viewer, t: TicketLike): boolean {
  if (!atLeast(viewer.teamLevel, "SUPPORT")) return false;
  if (t.accusedDiscordIds.includes(viewer.discordId)) return false;
  if (t.sensitivity === "NORMAL") return true;
  if (t.sensitivity === "TEAM_COMPLAINT") {
    // Beschwerde über ein (noch) unbekanntes Teammitglied: nur die Leitung, bis jemand zugeordnet ist
    if (t.accusedDiscordIds.length === 0) return viewer.teamLevel === "LEITUNG";
    return atLeast(viewer.teamLevel, t.complaintLevel === "LEITUNG" ? "LEITUNG" : "MODERATION");
  }
  return atLeast(viewer.teamLevel, "MODERATION");
}

/**
 * Wer bearbeitet eine Teambeschwerde? Immer eine Stufe über der betroffenen Person:
 * Support → Moderation und Leitung; Moderation, Leitung oder unbekannt → nur die Leitung
 * (die beschuldigte Person selbst sieht es ohnehin nie). Der Spieler kann „nur Leitung“ wählen.
 */
export function complaintLevelFor(accusedLevels: TeamLevel[], onlyLeitung = false): TeamLevel {
  if (onlyLeitung || accusedLevels.length === 0) return "LEITUNG";
  return accusedLevels.some((l) => atLeast(l, "MODERATION")) ? "LEITUNG" : "MODERATION";
}

/** Spieler-Ansicht: nur eigene Tickets. */
export function playerOwnsTicket(viewer: Pick<Viewer, "userId">, t: Pick<TicketLike, "creatorId">) {
  return t.creatorId === viewer.userId;
}

/** Prisma-Filter für alle Team-Listen, Suchen, Statistiken und Exporte. */
export function ticketTeamWhere(viewer: Viewer): Prisma.TicketWhereInput {
  if (!atLeast(viewer.teamLevel, "SUPPORT")) return { id: "__none__" };
  const level: Prisma.TicketWhereInput =
    viewer.teamLevel === "LEITUNG"
      ? {}
      : atLeast(viewer.teamLevel, "MODERATION")
        ? {
            OR: [
              { sensitivity: { not: "TEAM_COMPLAINT" } },
              // Teambeschwerde mit zugeordneter Person – außer sie ist der Leitung vorbehalten
              { AND: [{ accusedDiscordIds: { isEmpty: false } }, { OR: [{ complaintLevel: null }, { complaintLevel: { not: "LEITUNG" } }] }] },
            ],
          }
        : { sensitivity: "NORMAL" };
  return { AND: [{ NOT: { accusedDiscordIds: { has: viewer.discordId } } }, level] };
}

/**
 * Sichtbarkeit aus Kategorie und Angaben ableiten: Beschwerde über ein
 * Teammitglied → TEAM_COMPLAINT, sonst die Vorgabe der Kategorie.
 */
export function sensitivityFor(categoryDefault: Sensitivity, accusedDiscordIds: string[]): Sensitivity {
  if (accusedDiscordIds.length) return "TEAM_COMPLAINT";
  return categoryDefault;
}

/** Wem darf ein Ticket weitergegeben werden? (Ziel muss es selbst sehen dürfen) */
export function canReceiveTicket(target: Viewer, t: TicketLike) {
  return teamCanSeeTicket(target, t);
}

// ─── Anträge ──────────────────────────────────────────────────

export interface RequestTypeLike {
  id: string;
  visibleFrom: TeamLevel;
  decideFrom: TeamLevel;
  fourEyes: boolean;
}

export interface RequestLike {
  applicantId: string;
  issuedByDiscordId: string | null;
  status: string;
}

export function teamCanSeeRequest(viewer: Viewer, type: Pick<RequestTypeLike, "visibleFrom">) {
  return atLeast(viewer.teamLevel, "SUPPORT") && atLeast(viewer.teamLevel, type.visibleFrom);
}

export function visibleRequestTypeIds(viewer: Viewer, types: Pick<RequestTypeLike, "id" | "visibleFrom">[]) {
  return types.filter((t) => teamCanSeeRequest(viewer, t)).map((t) => t.id);
}

export function requestTeamWhere(viewer: Viewer, types: Pick<RequestTypeLike, "id" | "visibleFrom">[]): Prisma.RequestWhereInput {
  return { typeId: { in: visibleRequestTypeIds(viewer, types) } };
}

export function canDecide(viewer: Viewer, type: Pick<RequestTypeLike, "decideFrom" | "visibleFrom">) {
  return teamCanSeeRequest(viewer, type) && atLeast(viewer.teamLevel, type.decideFrom);
}

export const OPEN_REQUEST_STATUSES = ["SUBMITTED", "IN_REVIEW", "QUESTION"] as const;

export function isOpenRequest(status: string) {
  return (OPEN_REQUEST_STATUSES as readonly string[]).includes(status);
}

/** Braucht ein Vorschlag eine zweite Person? */
export function needsSecondApproval(type: Pick<RequestTypeLike, "fourEyes">, request: Pick<RequestLike, "issuedByDiscordId">, proposer: Pick<Viewer, "discordId">) {
  if (type.fourEyes) return true;
  // Wer die Strafe ausgesprochen hat, entscheidet nie allein – auch ohne Vier-Augen-Pflicht
  return !!request.issuedByDiscordId && request.issuedByDiscordId === proposer.discordId;
}

export type ApprovalCheck = { ok: true } | { ok: false; reason: string };

/** Darf `viewer` den Vorschlag von `proposerId` bestätigen? */
export function checkApproval(
  viewer: Viewer,
  type: Pick<RequestTypeLike, "decideFrom" | "visibleFrom">,
  request: Pick<RequestLike, "issuedByDiscordId" | "status" | "applicantId">,
  decision: { proposedById: string; status: string },
): ApprovalCheck {
  if (!canDecide(viewer, type)) return { ok: false, reason: "Dafür fehlen dir die Rechte." };
  if (decision.status !== "PENDING") return { ok: false, reason: "Dieser Vorschlag ist nicht mehr offen." };
  if (!isOpenRequest(request.status)) return { ok: false, reason: "Der Antrag ist schon entschieden." };
  if (decision.proposedById === viewer.userId) return { ok: false, reason: "Vier-Augen-Prinzip: Den eigenen Vorschlag kann nur jemand anderes bestätigen." };
  if (request.issuedByDiscordId && request.issuedByDiscordId === viewer.discordId) {
    return { ok: false, reason: "Du hast die Strafe ausgesprochen – die Zustimmung muss von jemand anderem kommen." };
  }
  if (request.applicantId === viewer.userId) return { ok: false, reason: "Über eigene Anträge entscheidest du nicht." };
  return { ok: true };
}

/** Darf `viewer` einen Entscheidungsvorschlag machen? */
export function checkPropose(viewer: Viewer, type: Pick<RequestTypeLike, "decideFrom" | "visibleFrom">, request: Pick<RequestLike, "status" | "applicantId">): ApprovalCheck {
  if (!canDecide(viewer, type)) return { ok: false, reason: "Für diese Antragsart dürfen nur höhere Stufen entscheiden." };
  if (!isOpenRequest(request.status)) return { ok: false, reason: "Der Antrag ist schon entschieden." };
  if (request.applicantId === viewer.userId) return { ok: false, reason: "Über eigene Anträge entscheidest du nicht." };
  return { ok: true };
}

// ─── Spielerprofil ────────────────────────────────────────────

/** Alle Strafen (Banns, Kicks, Jail, Geldstrafen) im Profil sehen: nur Moderation/Leitung */
export const canSeeSanctions = (viewer: Viewer) => atLeast(viewer.teamLevel, "MODERATION");
/** Verwarnungen sieht das ganze Team (Spieler-Akte) */
export const canSeeWarnings = (viewer: Viewer) => atLeast(viewer.teamLevel, "SUPPORT");

/** Welche Strafarten darf `viewer` in der Akte sehen? */
export function visibleSanctionKinds(viewer: Viewer): SanctionKind[] {
  if (canSeeSanctions(viewer)) return ["BAN", "WARNING", "KICK", "JAIL", "FINE"];
  if (canSeeWarnings(viewer)) return ["WARNING"];
  return [];
}

/** Verwarnungen darf das ganze Team aussprechen, alles andere nur Moderation/Leitung. */
export function canIssueSanction(viewer: Viewer, kind: SanctionKind): boolean {
  return visibleSanctionKinds(viewer).includes(kind) && (kind === "WARNING" || atLeast(viewer.teamLevel, "MODERATION"));
}

/** Akte zu sich selbst: keine Notizen/Strafen (könnten Beschwerden betreffen) */
export const canViewOwnFile = (viewer: Viewer, subjectDiscordId: string) => viewer.discordId !== subjectDiscordId;
/** Verwaltung (Antragsarten, Einstellungen, Export, Audit-Log) */
export const isLead = (viewer: Viewer) => viewer.teamLevel === "LEITUNG";
