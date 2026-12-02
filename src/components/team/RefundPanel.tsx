"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { RefundOutcome } from "@prisma/client";
import { completeRefundAction, decideRefundAction } from "@/app/actions/refunds";
import { REFUND_OUTCOMES, REFUND_OUTCOME_LABEL, REFUND_OUTCOME_TONE } from "@/lib/refunds/model";
import { Select } from "@/components/Select";
import { confirmDialog } from "@/components/ConfirmDialog";

export interface RefundState {
  outcome: RefundOutcome;
  granted: string | null;
  reason: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  completedAt: string | null;
}

/** Prüfung einer Rückerstattung im Team-Ticket (Moderation/Leitung) */
export function RefundPanel({ ticketId, review, canDecide, closed }: { ticketId: string; review: RefundState | null; canDecide: boolean; closed: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!review || review.outcome === "PENDING");
  const [f, setF] = useState({ outcome: review && review.outcome !== "PENDING" ? review.outcome : "", granted: review?.granted ?? "", reason: review?.reason ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const outcome = review?.outcome ?? "PENDING";
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "");

  return (
    <div className="nv-card p-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="nv-mono">Rückerstattung</p>
        <span className={`nv-pill nv-tone-${REFUND_OUTCOME_TONE[outcome]}`}>{REFUND_OUTCOME_LABEL[outcome]}</span>
      </div>
      {review && review.outcome !== "PENDING" && (
        <dl className="text-sm space-y-1.5 mb-3">
          {review.granted && (
            <div>
              <dt className="text-muted">Erstattet wird</dt>
              <dd className="whitespace-pre-line">{review.granted}</dd>
            </div>
          )}
          {review.reason && (
            <div>
              <dt className="text-muted">Begründung</dt>
              <dd className="whitespace-pre-line">{review.reason}</dd>
            </div>
          )}
          <p className="text-xs text-muted">
            {review.decidedByName} · {fmt(review.decidedAt)}
            {review.completedAt ? ` · im Spiel erstattet ${fmt(review.completedAt)}` : ""}
          </p>
        </dl>
      )}
      {!canDecide ? (
        <p className="text-sm text-muted">Prüfen und entscheiden darf die Moderation/Leitung.</p>
      ) : review?.completedAt ? null : closed ? (
        <p className="text-sm text-muted">Ticket ist geschlossen – zum Ändern erst wieder öffnen.</p>
      ) : editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setError(null);
              const r = await decideRefundAction(ticketId, f);
              if (!r.ok) return setError(r.error);
              setEditing(false);
              router.refresh();
            });
          }}
        >
          <div>
            <label htmlFor={`refund-outcome-${ticketId}`} className="nv-field-label">
              Ergebnis
            </label>
            <Select id={`refund-outcome-${ticketId}`} className="mt-1" value={f.outcome} placeholder="Bitte wählen …" onChange={(outcome) => setF((s) => ({ ...s, outcome }))} options={REFUND_OUTCOMES.map((o) => ({ value: o, label: REFUND_OUTCOME_LABEL[o] }))} />
          </div>
          {f.outcome !== "REJECTED" && (
            <label className="block">
              <span className="nv-field-label">Was wird erstattet?</span>
              <textarea className="nv-input mt-1 min-h-16 text-sm" maxLength={500} value={f.granted} onChange={(e) => setF((s) => ({ ...s, granted: e.target.value }))} placeholder="z. B. 2× Reparaturkasten, 12.500 $" />
            </label>
          )}
          <label className="block">
            <span className="nv-field-label">Begründung (sieht der Spieler)</span>
            <textarea className="nv-input mt-1 min-h-20 text-sm" maxLength={1500} value={f.reason} onChange={(e) => setF((s) => ({ ...s, reason: e.target.value }))} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="nv-btn nv-btn-primary nv-btn-sm" disabled={pending || !f.outcome}>
              Ergebnis speichern
            </button>
            {review && review.outcome !== "PENDING" && (
              <button type="button" className="nv-btn nv-btn-quiet nv-btn-sm" onClick={() => setEditing(false)}>
                Abbrechen
              </button>
            )}
          </div>
          <p className="nv-help">Der Spieler bekommt das Ergebnis im Ticket und per DM.</p>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(outcome === "APPROVED" || outcome === "PARTIAL") && (
            <button
              type="button"
              className="nv-btn nv-btn-primary nv-btn-sm"
              disabled={pending}
              onClick={async () => {
                if (!(await confirmDialog({ title: "Im Spiel erstattet?", body: "Bestätigt, dass die Items/das Geld im Spiel zurückgegeben wurden. Danach lässt sich das Ergebnis nicht mehr ändern.", confirmLabel: "Ja, erstattet" }))) return;
                start(async () => {
                  setError(null);
                  const r = await completeRefundAction(ticketId);
                  if (!r.ok) return setError(r.error);
                  router.refresh();
                });
              }}
            >
              Als erstattet markieren
            </button>
          )}
          <button type="button" className="nv-btn nv-btn-ghost nv-btn-sm" onClick={() => setEditing(true)}>
            Ergebnis ändern
          </button>
        </div>
      )}
      {error && (
        <p className="nv-error mt-2" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
