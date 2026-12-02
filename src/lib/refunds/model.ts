/**
 * Rückerstattungs-Prüfung – reine Logik (testbar).
 */
import type { RefundOutcome } from "@prisma/client";

export const REFUND_CATEGORY = "rueckerstattung";

export const REFUND_OUTCOMES: Exclude<RefundOutcome, "PENDING">[] = ["APPROVED", "PARTIAL", "REJECTED"];

export const REFUND_OUTCOME_LABEL: Record<RefundOutcome, string> = {
  PENDING: "Wird geprüft",
  APPROVED: "Genehmigt",
  PARTIAL: "Teilweise genehmigt",
  REJECTED: "Abgelehnt",
};

export const REFUND_OUTCOME_TONE: Record<RefundOutcome, "info" | "success" | "warn" | "danger"> = {
  PENDING: "info",
  APPROVED: "success",
  PARTIAL: "warn",
  REJECTED: "danger",
};

export interface RefundDecisionInput {
  outcome: string;
  granted?: string;
  reason?: string;
}

export type RefundDecisionCheck =
  | { ok: true; outcome: Exclude<RefundOutcome, "PENDING">; granted: string | null; reason: string }
  | { ok: false; error: string };

/** Prüft ein Ergebnis: Genehmigt/teilweise braucht „was wird erstattet“, jede Entscheidung eine Begründung. */
export function checkRefundDecision(input: RefundDecisionInput): RefundDecisionCheck {
  const outcome = REFUND_OUTCOMES.find((o) => o === input.outcome);
  if (!outcome) return { ok: false, error: "Bitte ein Ergebnis wählen." };
  const granted = (input.granted ?? "").trim().slice(0, 500);
  const reason = (input.reason ?? "").trim().slice(0, 1500);
  if (outcome !== "REJECTED" && granted.length < 2) return { ok: false, error: "Bitte eintragen, was erstattet wird (Items, Anzahl, Betrag)." };
  if (reason.length < 5) return { ok: false, error: "Bitte kurz begründen – der Spieler sieht die Begründung." };
  return { ok: true, outcome, granted: outcome === "REJECTED" ? null : granted, reason };
}

/** Systemnachricht im Ticket zum Ergebnis */
export function refundResultText(r: { outcome: RefundOutcome; granted: string | null; reason: string | null }) {
  const lines = [`Ergebnis der Prüfung: ${REFUND_OUTCOME_LABEL[r.outcome]}`];
  if (r.granted) lines.push(`Erstattet wird: ${r.granted}`);
  if (r.reason) lines.push(`Begründung: ${r.reason}`);
  return lines.join("\n");
}
