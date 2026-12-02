/**
 * Rückerstattung prüfen (Ticket-Kategorie „rueckerstattung“). Das Ergebnis
 * sieht der Spieler im Ticket, dazu kommt eine DM (falls nicht abgeschaltet).
 */
import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { atLeast } from "@/lib/auth/access";
import { getSettings } from "@/lib/settings";
import type { Viewer } from "@/lib/perms";
import { enqueue } from "@/lib/discord/outbox-db";
import { isTestDiscordId } from "@/lib/discord/outbox";
import { buildTicketNoticeDm } from "@/lib/discord/messages";
import { displayName, loadTicketForTeam, ticketUrl } from "@/lib/tickets/service";
import { REFUND_CATEGORY, REFUND_OUTCOME_LABEL, checkRefundDecision, refundResultText, type RefundDecisionInput } from "@/lib/refunds/model";

async function loadRefundTicket(viewer: Viewer, ticketId: string) {
  if (!atLeast(viewer.teamLevel, "MODERATION")) throw new UserError("Rückerstattungen prüft die Moderation/Leitung.");
  const t = await loadTicketForTeam(viewer, ticketId);
  if (t.category !== REFUND_CATEGORY) throw new UserError("Das ist kein Rückerstattungs-Ticket.");
  return t;
}

export async function decideRefund(viewer: Viewer, actor: User, ticketId: string, input: RefundDecisionInput) {
  const t = await loadRefundTicket(viewer, ticketId);
  if (t.creatorId === actor.id) throw new UserError("Über eigene Rückerstattungen entscheidest du nicht.");
  if (t.status === "CLOSED") throw new UserError("Das Ticket ist geschlossen. Öffne es erst wieder.");
  const check = checkRefundDecision(input);
  if (!check.ok) throw new UserError(check.error);
  const existing = await db.refundReview.findUnique({ where: { ticketId: t.id } });
  if (existing?.completedAt) throw new UserError("Die Erstattung ist schon erledigt – das Ergebnis lässt sich nicht mehr ändern.");
  const now = new Date();
  const data = { outcome: check.outcome, granted: check.granted, reason: check.reason, decidedById: actor.id, decidedByName: displayName(actor), decidedAt: now };
  const body = refundResultText(data);
  await db.$transaction([
    db.refundReview.upsert({ where: { ticketId: t.id }, create: { ticketId: t.id, ...data }, update: data }),
    db.ticketMessage.create({ data: { ticketId: t.id, authorId: actor.id, authorName: displayName(actor), kind: "SYSTEM", body } }),
    db.ticketEvent.create({ data: { ticketId: t.id, actorId: actor.id, actorName: displayName(actor), type: "refund", to: REFUND_OUTCOME_LABEL[check.outcome] } }),
    db.ticket.update({ where: { id: t.id }, data: { lastTeamAt: now, firstResponseAt: t.firstResponseAt ?? now, ...(t.claimedById ? {} : { claimedById: actor.id }) } }),
  ]);
  await audit("refund.decide", { actorId: actor.id, targetType: "ticket", targetId: t.id, meta: { outcome: check.outcome } });

  const jobIds: string[] = [];
  const creator = await db.user.findUniqueOrThrow({ where: { id: t.creatorId } });
  const settings = await getSettings();
  if (settings["tickets.dmOnReply"] && !creator.dmOptOut && !isTestDiscordId(creator.discordId)) {
    const dm = await enqueue({
      type: "DM",
      discordUserId: creator.discordId,
      purpose: "ticket_status",
      message: buildTicketNoticeDm({ publicId: t.publicId, title: `Rückerstattung: ${REFUND_OUTCOME_LABEL[check.outcome]}`, body, url: ticketUrl(t.id) }),
    });
    jobIds.push(dm.id);
  }
  return { jobIds };
}

/** Erstattung im Spiel erledigt (nur bei genehmigt/teilweise) */
export async function completeRefund(viewer: Viewer, actor: User, ticketId: string) {
  const t = await loadRefundTicket(viewer, ticketId);
  const r = await db.refundReview.findUnique({ where: { ticketId: t.id } });
  if (!r || (r.outcome !== "APPROVED" && r.outcome !== "PARTIAL")) throw new UserError("Erst muss die Rückerstattung genehmigt sein.");
  if (r.completedAt) throw new UserError("Ist schon als erstattet markiert.");
  await db.$transaction([
    db.refundReview.update({ where: { id: r.id }, data: { completedAt: new Date(), completedById: actor.id } }),
    db.ticketMessage.create({ data: { ticketId: t.id, authorId: actor.id, authorName: displayName(actor), kind: "SYSTEM", body: `Erstattung im Spiel erledigt${r.granted ? `: ${r.granted}` : ""}` } }),
  ]);
  await audit("refund.complete", { actorId: actor.id, targetType: "ticket", targetId: t.id });
}
