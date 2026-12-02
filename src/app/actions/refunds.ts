"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertTeam } from "@/lib/auth/session";
import { toActionError, type ActionResult } from "@/lib/errors";
import { deliverNow } from "@/lib/discord/outbox-db";
import { completeRefund, decideRefund } from "@/lib/refunds/service";
import { viewerOf } from "@/lib/tickets/service";

const id = z.string().regex(/^[a-z0-9]{10,40}$/i);
const DecisionSchema = z.object({
  outcome: z.string().max(20),
  granted: z.string().max(600).optional(),
  reason: z.string().max(1600).optional(),
});

export async function decideRefundAction(ticketId: string, input: z.input<typeof DecisionSchema>): Promise<ActionResult> {
  try {
    const p = DecisionSchema.parse(input);
    const { user, access } = await assertTeam("MODERATION");
    const { jobIds } = await decideRefund(viewerOf(user, access.teamLevel), user, id.parse(ticketId), p);
    await deliverNow(jobIds, 2000);
    revalidatePath(`/team/tickets/${ticketId}`);
    revalidatePath(`/tickets/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function completeRefundAction(ticketId: string): Promise<ActionResult> {
  try {
    const { user, access } = await assertTeam("MODERATION");
    await completeRefund(viewerOf(user, access.teamLevel), user, id.parse(ticketId));
    revalidatePath(`/team/tickets/${ticketId}`);
    revalidatePath(`/tickets/${ticketId}`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
