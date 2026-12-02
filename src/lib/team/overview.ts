import "server-only";
import { db } from "@/lib/db";
import { ACTIVE_TICKET_STATUSES } from "@/lib/tickets/status";
import { REFUND_CATEGORY } from "@/lib/refunds/model";
import { oldestOf, overviewPoint, type Overview } from "@/lib/team/overview-model";

/**
 * Was das Team gerade abarbeiten muss – über alle Tickets/Anträge (ohne Testdaten),
 * nur Anzahl und ältester offener Fall. Keine Namen, keine Inhalte.
 */
export async function buildTeamOverview(baseUrl: string, now = new Date()): Promise<Overview> {
  const base = baseUrl.replace(/\/$/, "");
  const real = { isTest: false };

  const [newTickets, answered, requests, decisions, refundsOpen, refundsToPay, bugTickets] = await Promise.all([
    // Neu, noch keine Antwort vom Team
    db.ticket.aggregate({ where: { ...real, status: "OPEN" }, _count: true, _min: { createdAt: true } }),
    // Spieler hat geantwortet, Team ist dran
    db.ticket.aggregate({ where: { ...real, status: "IN_PROGRESS" }, _count: true, _min: { lastPlayerAt: true, updatedAt: true } }),
    db.request.aggregate({ where: { ...real, status: { in: ["SUBMITTED", "IN_REVIEW"] } }, _count: true, _min: { createdAt: true } }),
    // Vorgeschlagene Entscheidungen, die noch eine Zustimmung brauchen
    db.requestDecision.aggregate({ where: { status: "PENDING", request: real }, _count: true, _min: { createdAt: true } }),
    db.ticket.aggregate({
      where: { ...real, category: REFUND_CATEGORY, status: { in: ACTIVE_TICKET_STATUSES }, OR: [{ refund: { is: null } }, { refund: { is: { outcome: "PENDING" } } }] },
      _count: true,
      _min: { createdAt: true },
    }),
    // Genehmigt, aber im Spiel noch nicht erstattet
    db.refundReview.aggregate({ where: { outcome: { in: ["APPROVED", "PARTIAL"] }, completedAt: null, ticket: real }, _count: true, _min: { decidedAt: true } }),
    // Bug-Meldungen, die noch keinem Eintrag im Bug-Tracker zugeordnet sind
    db.ticket.aggregate({ where: { ...real, category: "bug", bugId: null, status: { in: ACTIVE_TICKET_STATUSES } }, _count: true, _min: { createdAt: true } }),
  ]);

  return {
    portal: "NV-Support",
    url: base,
    stand: now.toISOString(),
    punkte: [
      overviewPoint("Neue Tickets ohne Antwort", newTickets._count, newTickets._min.createdAt, `${base}/team/tickets?status=OPEN`, now),
      overviewPoint("Tickets mit Spieler-Antwort", answered._count, oldestOf([answered._min.lastPlayerAt]) ?? answered._min.updatedAt, `${base}/team/tickets?status=IN_PROGRESS`, now),
      overviewPoint("Offene Anträge", requests._count, requests._min.createdAt, `${base}/team/antraege`, now),
      overviewPoint("Entscheidungen zur Zustimmung", decisions._count, decisions._min.createdAt, `${base}/team/antraege`, now),
      overviewPoint("Rückerstattungen zur Prüfung", refundsOpen._count, refundsOpen._min.createdAt, `${base}/team/tickets?kategorie=${REFUND_CATEGORY}`, now),
      overviewPoint("Rückerstattungen im Spiel offen", refundsToPay._count, refundsToPay._min.decidedAt, `${base}/team/tickets?kategorie=${REFUND_CATEGORY}`, now),
      overviewPoint("Bug-Meldungen ohne Eintrag", bugTickets._count, bugTickets._min.createdAt, `${base}/team/bugs`, now),
    ],
  };
}
