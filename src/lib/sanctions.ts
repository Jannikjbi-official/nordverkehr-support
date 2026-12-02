import type { Sanction, SanctionKind } from "@prisma/client";

export const SANCTION_KIND_LABEL: Record<SanctionKind, string> = { WARNING: "Verwarnung", KICK: "Kick", JAIL: "Jail", FINE: "Geldstrafe", BAN: "Bann" };

/** Aktiv = nicht aufgehoben und nicht abgelaufen */
export const isActiveSanction = (s: Pick<Sanction, "liftedAt" | "endsAt">, now = new Date()) => !s.liftedAt && (!s.endsAt || s.endsAt > now);
