/**
 * Öffentlicher Bug-Tracker (serverseitig). Rechte werden HIER geprüft.
 *
 * Datenschutz: Öffentlich ist nur, was das Team selbst als Titel/Beschreibung
 * schreibt – plus Status, Stimmenzahl und die Anzahl verknüpfter Meldungen.
 * Nie Ticket-Inhalte, Namen oder Discord-Daten.
 */
import type { BugStatus, Prisma, User } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { nextPublicId } from "@/lib/ids";
import { UserError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { teamCanSeeTicket, type Viewer } from "@/lib/perms";
import { BUG_STATUS_LABEL, findPrivateData, isBugStatus } from "@/lib/bugs/model";
import { displayName } from "@/lib/tickets/service";

export const BUG_ID_PREFIX = "NVB";

export interface BugInput {
  title: string;
  description: string;
  area?: string | null;
  status?: string;
  statusNote?: string | null;
  hidden?: boolean;
}

function clean(input: BugInput) {
  const title = input.title.trim().slice(0, 140);
  const description = input.description.trim().slice(0, 4000);
  const statusNote = input.statusNote?.trim().slice(0, 1000) || null;
  const area = input.area?.trim().slice(0, 60) || null;
  if (title.length < 4) throw new UserError("Bitte einen aussagekräftigen Titel (mind. 4 Zeichen).");
  if (description.length < 10) throw new UserError("Bitte den Fehler kurz öffentlich beschreiben (mind. 10 Zeichen).");
  const hits = findPrivateData(`${title}\n${description}\n${statusNote ?? ""}`);
  if (hits.length) throw new UserError(`Der Text ist öffentlich – bitte entfernen: ${hits.join(", ")}.`);
  if (input.status !== undefined && !isBugStatus(input.status)) throw new UserError("Unbekannter Status.");
  return { title, description, statusNote, area };
}

export async function createBug(actor: Pick<User, "id">, viewer: Viewer, input: BugInput & { ticketId?: string | null }) {
  const data = clean(input);
  const status: BugStatus = isBugStatus(input.status) ? input.status : "REPORTED";
  if (input.ticketId) {
    const t = await db.ticket.findUnique({ where: { id: input.ticketId } });
    if (!t || !teamCanSeeTicket(viewer, t)) throw new UserError("Ticket nicht gefunden.");
  }
  const publicId = await nextPublicId(BUG_ID_PREFIX);
  const bug = await db.$transaction(async (tx) => {
    const b = await tx.bugReport.create({
      data: { ...data, publicId, status, hidden: !!input.hidden, createdById: actor.id, fixedAt: status === "FIXED" ? new Date() : null },
    });
    if (input.ticketId) await tx.ticket.update({ where: { id: input.ticketId }, data: { bugId: b.id } });
    return b;
  });
  await audit("bug.create", { actorId: actor.id, targetType: "bug", targetId: bug.id, meta: { publicId, ticketId: input.ticketId ?? null } });
  return bug;
}

export async function updateBug(actor: User, bugId: string, input: BugInput) {
  const bug = await db.bugReport.findUnique({ where: { id: bugId } });
  if (!bug) throw new UserError("Bug nicht gefunden.");
  const data = clean(input);
  const status: BugStatus = isBugStatus(input.status) ? input.status : bug.status;
  const statusChanged = status !== bug.status;
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.bugReport.update({
      where: { id: bug.id },
      data: { ...data, status, hidden: input.hidden ?? bug.hidden, fixedAt: status === "FIXED" ? (bug.fixedAt ?? now) : null },
    });
    if (statusChanged) {
      // Hinweis in den verknüpften offenen Tickets (sehen die meldenden Spieler im Portal)
      const linked = await tx.ticket.findMany({ where: { bugId: bug.id, status: { not: "CLOSED" } }, select: { id: true } });
      if (linked.length) {
        await tx.ticketMessage.createMany({
          data: linked.map((t) => ({
            ticketId: t.id,
            authorId: actor.id,
            authorName: displayName(actor),
            kind: "SYSTEM" as const,
            body: `Bug-Tracker ${bug.publicId}: Status jetzt „${BUG_STATUS_LABEL[status]}“`,
          })),
        });
      }
    }
  });
  await audit("bug.update", { actorId: actor.id, targetType: "bug", targetId: bug.id, meta: statusChanged ? { from: bug.status, to: status } : {} });
}

/** Ticket mit einem Bug verknüpfen (oder lösen: bugId = null) */
export async function linkTicketToBug(viewer: Viewer, actor: User, ticketId: string, bugId: string | null) {
  const t = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!t || !teamCanSeeTicket(viewer, t)) throw new UserError("Ticket nicht gefunden.");
  if (bugId && !(await db.bugReport.findUnique({ where: { id: bugId }, select: { id: true } }))) throw new UserError("Bug nicht gefunden.");
  await db.ticket.update({ where: { id: t.id }, data: { bugId } });
  await db.ticketEvent.create({ data: { ticketId: t.id, actorId: actor.id, actorName: displayName(actor), type: "bug", to: bugId ? "verknüpft" : "gelöst" } });
  await audit("bug.link", { actorId: actor.id, targetType: "ticket", targetId: t.id, meta: { bugId } });
}

/** „Betrifft mich auch“ an/aus. Liefert den neuen Zustand. */
export async function toggleBugVote(user: Pick<User, "id">, bugId: string): Promise<{ voted: boolean; votes: number }> {
  await enforceRateLimit(`bug:vote:${user.id}`, 30, 600);
  const bug = await db.bugReport.findUnique({ where: { id: bugId }, select: { id: true, hidden: true, status: true } });
  if (!bug || bug.hidden) throw new UserError("Bug nicht gefunden.");
  return db.$transaction(async (tx) => {
    const existing = await tx.bugVote.findUnique({ where: { bugId_userId: { bugId, userId: user.id } } });
    if (existing) {
      await tx.bugVote.delete({ where: { id: existing.id } });
    } else {
      if (bug.status === "FIXED") throw new UserError("Der Bug ist schon behoben. Tritt er wieder auf? Dann mach bitte ein neues Bug-Ticket auf.");
      await tx.bugVote.create({ data: { bugId, userId: user.id } });
    }
    const votes = await tx.bugVote.count({ where: { bugId } });
    await tx.bugReport.update({ where: { id: bugId }, data: { votesCount: votes } });
    return { voted: !existing, votes };
  });
}

/** Öffentliche Felder – aus Tickets nur die Anzahl */
export const PUBLIC_BUG_SELECT = {
  id: true,
  publicId: true,
  title: true,
  description: true,
  area: true,
  status: true,
  statusNote: true,
  votesCount: true,
  fixedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { tickets: true } },
} satisfies Prisma.BugReportSelect;
