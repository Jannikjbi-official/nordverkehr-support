"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertTeam, assertUser } from "@/lib/auth/session";
import { toActionError, type ActionResult } from "@/lib/errors";
import { createBug, linkTicketToBug, toggleBugVote, updateBug } from "@/lib/bugs/service";
import { viewerOf } from "@/lib/tickets/service";

const id = z.string().regex(/^[a-z0-9]{10,40}$/i);

const BugSchema = z.object({
  title: z.string().max(200),
  description: z.string().max(5000),
  area: z.string().max(60).nullable().optional(),
  status: z.enum(["REPORTED", "KNOWN", "IN_PROGRESS", "FIXED"]).optional(),
  statusNote: z.string().max(1200).nullable().optional(),
  hidden: z.boolean().optional(),
});

async function team() {
  const { user, access } = await assertTeam("SUPPORT");
  return { user, viewer: viewerOf(user, access.teamLevel) };
}

const refresh = async (bugId?: string) => {
  revalidatePath("/bugs");
  revalidatePath("/team/bugs");
  if (bugId) {
    revalidatePath(`/team/bugs/${bugId}`);
    const b = await db.bugReport.findUnique({ where: { id: bugId }, select: { publicId: true } });
    if (b) revalidatePath(`/bugs/${b.publicId}`);
  }
};

/** „Betrifft mich auch“ (eingeloggte Spieler) */
export async function voteBugAction(bugId: string): Promise<ActionResult<{ voted: boolean; votes: number }>> {
  try {
    const { user } = await assertUser();
    const r = await toggleBugVote(user, id.parse(bugId));
    await refresh(bugId);
    return { ok: true, data: r };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createBugAction(input: z.input<typeof BugSchema> & { ticketId?: string | null }): Promise<ActionResult<{ id: string }>> {
  try {
    const p = BugSchema.parse(input);
    const ticketId = input.ticketId ? id.parse(input.ticketId) : null;
    const { user, viewer } = await team();
    const bug = await createBug(user, viewer, { ...p, ticketId });
    await refresh(bug.id);
    if (ticketId) revalidatePath(`/team/tickets/${ticketId}`);
    return { ok: true, data: { id: bug.id } };
  } catch (e) {
    return toActionError(e);
  }
}

export async function updateBugAction(bugId: string, input: z.input<typeof BugSchema>): Promise<ActionResult> {
  try {
    const p = BugSchema.parse(input);
    const { user } = await team();
    await updateBug(user, id.parse(bugId), p);
    await refresh(bugId);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function linkTicketBugAction(ticketId: string, bugId: string | null): Promise<ActionResult> {
  try {
    const { user, viewer } = await team();
    await linkTicketToBug(viewer, user, id.parse(ticketId), bugId ? id.parse(bugId) : null);
    revalidatePath(`/team/tickets/${ticketId}`);
    await refresh(bugId ?? undefined);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
