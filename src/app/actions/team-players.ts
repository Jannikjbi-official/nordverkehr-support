"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertTeam } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { toActionError, UserError, type ActionResult } from "@/lib/errors";
import { canIssueSanction, teamCanSeeTicket } from "@/lib/perms";
import { viewerOf } from "@/lib/tickets/service";
import { snowflakeToDate } from "@/lib/discord/snowflake";

const id = z.string().regex(/^[a-z0-9]{10,40}$/i);
const discordId = z.string().regex(/^\d{15,22}$/, "Bitte eine gültige Discord-ID (nur Ziffern).");

const fileUrl = (subject: { id?: string | null; discordId: string }) => (subject.id ? `/team/spieler/${subject.id}` : `/team/spieler/discord/${subject.discordId}`);

export async function addNoteAction(subjectId: string, body: string): Promise<ActionResult> {
  try {
    const { user } = await assertTeam("SUPPORT");
    const text = String(body).trim().slice(0, 2000);
    if (text.length < 2) throw new UserError("Die Notiz ist leer.");
    if (id.parse(subjectId) === user.id) throw new UserError("Keine Notizen über dich selbst.");
    await db.playerNote.create({ data: { subjectId, authorId: user.id, body: text } });
    await audit("player.note", { actorId: user.id, targetType: "user", targetId: subjectId });
    revalidatePath(`/team/spieler/${subjectId}`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

const SanctionSchema = z
  .object({
    /** Portal-Konto – oder nur die Discord-ID (Person war noch nie im Portal) */
    subjectId: id.optional(),
    subjectDiscordId: discordId.optional(),
    kind: z.enum(["BAN", "WARNING", "KICK", "JAIL", "FINE"]),
    reason: z.string().trim().min(3, "Bitte einen Grund angeben (mind. 3 Zeichen).").max(1000),
    externalId: z.string().trim().max(60).optional(),
    banType: z.string().trim().max(60).optional(),
    endsAt: z.string().optional(),
    issuedByUserId: id.optional(),
    /** Ticket, aus dem die Strafe entstanden ist */
    ticketId: id.optional(),
  })
  .refine((v) => v.subjectId || v.subjectDiscordId, { message: "Person fehlt." });

/**
 * Verwarnung/Strafe eintragen. Verwarnungen: ganzes Team. Bann, Kick, Jail,
 * Geldstrafe: Moderation/Leitung – Grundlage für Akte, Entbannung und Vier-Augen-Prinzip.
 */
export async function addSanctionAction(input: z.input<typeof SanctionSchema>): Promise<ActionResult> {
  try {
    const p = SanctionSchema.parse(input);
    const { user, access } = await assertTeam("SUPPORT");
    const viewer = viewerOf(user, access.teamLevel);
    if (!canIssueSanction(viewer, p.kind)) throw new UserError("Verwarnungen darf das ganze Team eintragen – andere Strafen nur Moderation/Leitung.");
    const subject = p.subjectId ? await db.user.findUnique({ where: { id: p.subjectId } }) : await db.user.findUnique({ where: { discordId: p.subjectDiscordId! } });
    if (p.subjectId && !subject) throw new UserError("Person nicht gefunden.");
    const subjectDiscordId = subject?.discordId ?? p.subjectDiscordId!;
    if (subjectDiscordId === user.discordId) throw new UserError("Keine Strafen für dich selbst.");
    const issuer = p.issuedByUserId ? await db.user.findUnique({ where: { id: p.issuedByUserId } }) : user;
    if (p.externalId && (await db.sanction.findFirst({ where: { externalId: p.externalId } }))) throw new UserError("Diese Ban-ID gibt es schon.");
    if (p.ticketId) {
      const t = await db.ticket.findUnique({ where: { id: p.ticketId } });
      if (!t || !teamCanSeeTicket(viewer, t)) throw new UserError("Ticket nicht gefunden.");
    }
    const endsAt = p.endsAt ? new Date(p.endsAt) : null;
    const s = await db.sanction.create({
      data: {
        subjectDiscordId,
        subjectId: subject?.id ?? null,
        kind: p.kind,
        reason: p.reason,
        externalId: p.externalId || null,
        banType: p.banType || null,
        endsAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
        issuedByDiscordId: issuer?.discordId ?? null,
        issuedByName: issuer ? issuer.globalName || issuer.username : null,
        ticketId: p.ticketId ?? null,
        createdById: user.id,
      },
    });
    await audit("sanction.create", { actorId: user.id, targetType: "user", targetId: subject?.id ?? subjectDiscordId, meta: { sanctionId: s.id, kind: p.kind, ticketId: p.ticketId ?? null } });
    revalidatePath(fileUrl({ id: subject?.id, discordId: subjectDiscordId }));
    if (p.ticketId) revalidatePath(`/team/tickets/${p.ticketId}`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function liftSanctionAction(sanctionId: string, note: string): Promise<ActionResult> {
  try {
    const { user, access } = await assertTeam("SUPPORT");
    const s0 = await db.sanction.findUnique({ where: { id: id.parse(sanctionId) } });
    if (!s0 || !canIssueSanction(viewerOf(user, access.teamLevel), s0.kind)) throw new UserError("Dafür fehlen dir die Rechte.");
    if (s0.liftedAt) throw new UserError("Ist schon aufgehoben.");
    const s = await db.sanction.update({ where: { id: s0.id }, data: { liftedAt: new Date(), liftedNote: String(note).slice(0, 500) || null } });
    await audit("sanction.lift", { actorId: user.id, targetType: "user", targetId: s.subjectId ?? s.subjectDiscordId, meta: { sanctionId } });
    revalidatePath(fileUrl({ id: s.subjectId, discordId: s.subjectDiscordId }));
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

/**
 * Akte für eine Discord-ID anlegen, die noch nie im Portal war: Profil per Bot
 * von Discord holen und als Konto speichern (für Notizen und Tickets).
 */
export async function createPlayerFileAction(rawDiscordId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { user } = await assertTeam("SUPPORT");
    const did = discordId.parse(String(rawDiscordId).trim());
    const existing = await db.user.findUnique({ where: { discordId: did }, select: { id: true } });
    if (existing) return { ok: true, data: { id: existing.id } };
    const { fetchDiscordUser } = await import("@/lib/discord/client");
    const d = await fetchDiscordUser(did);
    if (!d) throw new UserError("Diese Discord-ID gibt es nicht.");
    const created = await db.user.create({
      data: { discordId: d.id, username: d.username, globalName: d.globalName, avatar: d.avatar, discordCreatedAt: snowflakeToDate(d.id) },
    });
    // Strafen, die schon nur mit der Discord-ID eingetragen wurden, dem Konto zuordnen
    await db.sanction.updateMany({ where: { subjectDiscordId: did, subjectId: null }, data: { subjectId: created.id } });
    await audit("player.note", { actorId: user.id, targetType: "user", targetId: created.id, meta: { created: "akte" } });
    revalidatePath("/team/spieler");
    return { ok: true, data: { id: created.id } };
  } catch (e) {
    return toActionError(e);
  }
}
