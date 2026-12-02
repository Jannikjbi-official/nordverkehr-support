"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { SanctionKind } from "@prisma/client";
import { addNoteAction, addSanctionAction, createPlayerFileAction, liftSanctionAction } from "@/app/actions/team-players";
import { Select } from "@/components/Select";
import { SANCTION_KIND_LABEL } from "@/lib/sanctions";

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "Fehler");
      after?.();
      router.refresh();
    });
  return { error, pending, run };
}

export function NoteForm({ subjectId }: { subjectId: string }) {
  const { error, pending, run } = useRun();
  const [body, setBody] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addNoteAction(subjectId, body), () => setBody(""));
      }}
    >
      <label htmlFor="note" className="sr-only">
        Notiz
      </label>
      <textarea id="note" className="nv-input min-h-20 text-sm" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Interne Notiz (nur Team) …" />
      <button type="submit" className="nv-btn nv-btn-ghost nv-btn-sm" disabled={pending || body.trim().length < 2}>
        Notiz speichern
      </button>
      {error && <p className="nv-error">{error}</p>}
    </form>
  );
}

export function SanctionForm({
  subjectId,
  subjectDiscordId,
  team,
  kinds,
  tickets = [],
  label = "Verwarnung/Strafe eintragen",
}: {
  subjectId?: string;
  subjectDiscordId?: string;
  team: { id: string; name: string }[];
  kinds: SanctionKind[];
  tickets?: { id: string; label: string }[];
  label?: string;
}) {
  const { error, pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ kind: "WARNING", reason: "", externalId: "", banType: "", endsAt: "", issuedByUserId: "", ticketId: "" });
  if (!kinds.length) return null;
  if (!open)
    return (
      <button type="button" className="nv-btn nv-btn-ghost nv-btn-sm mt-4" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const isBan = f.kind === "BAN";
  return (
    <form
      className="mt-4 grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            addSanctionAction({
              subjectId,
              subjectDiscordId,
              kind: f.kind as SanctionKind,
              reason: f.reason,
              externalId: f.externalId || undefined,
              banType: f.banType || undefined,
              endsAt: f.endsAt || undefined,
              issuedByUserId: f.issuedByUserId || undefined,
              ticketId: f.ticketId || undefined,
            }),
          () => {
            setOpen(false);
            setF((s) => ({ ...s, reason: "", externalId: "", banType: "", endsAt: "", ticketId: "" }));
          },
        );
      }}
    >
      <div>
        <label htmlFor="sanction-kind" className="nv-field-label">
          Art
        </label>
        <Select id="sanction-kind" className="mt-1" value={f.kind} onChange={(kind) => setF((s) => ({ ...s, kind }))} options={kinds.map((k) => ({ value: k, label: SANCTION_KIND_LABEL[k] }))} />
      </div>
      <div>
        <label htmlFor="sanction-issuer" className="nv-field-label">
          Ausgesprochen von
        </label>
        <Select
          id="sanction-issuer"
          className="mt-1"
          value={f.issuedByUserId}
          onChange={(issuedByUserId) => setF((s) => ({ ...s, issuedByUserId }))}
          options={[{ value: "", label: "mir" }, ...team.map((t) => ({ value: t.id, label: t.name }))]}
        />
      </div>
      <label className="sm:col-span-2">
        <span className="nv-field-label">Grund</span>
        <textarea className="nv-input mt-1 min-h-16" value={f.reason} onChange={set("reason")} maxLength={1000} />
      </label>
      {isBan && (
        <>
          <label>
            <span className="nv-field-label">Ban-ID (optional)</span>
            <input className="nv-input mt-1" value={f.externalId} onChange={set("externalId")} maxLength={60} />
          </label>
          <label>
            <span className="nv-field-label">Bannart (für Sperrfristen)</span>
            <input className="nv-input mt-1" value={f.banType} onChange={set("banType")} maxLength={60} placeholder="z. B. Temporärer Bann" />
          </label>
        </>
      )}
      {tickets.length > 0 && (
        <div>
          <label htmlFor="sanction-ticket" className="nv-field-label">
            Aus Ticket (optional)
          </label>
          <Select id="sanction-ticket" className="mt-1" value={f.ticketId} onChange={(ticketId) => setF((s) => ({ ...s, ticketId }))} options={[{ value: "", label: "–" }, ...tickets.map((t) => ({ value: t.id, label: t.label.slice(0, 80) }))]} />
        </div>
      )}
      <label>
        <span className="nv-field-label">{f.kind === "WARNING" ? "Gilt bis (optional)" : "Bis (optional)"}</span>
        <input type="datetime-local" className="nv-input mt-1" value={f.endsAt} onChange={set("endsAt")} />
      </label>
      <div className="sm:col-span-2 flex gap-2">
        <button type="submit" className="nv-btn nv-btn-primary nv-btn-sm" disabled={pending || f.reason.trim().length < 3}>
          Eintragen
        </button>
        <button type="button" className="nv-btn nv-btn-ghost nv-btn-sm" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
      {error && <p className="nv-error sm:col-span-2">{error}</p>}
    </form>
  );
}

export function LiftSanctionButton({ sanctionId }: { sanctionId: string }) {
  const { error, pending, run } = useRun();
  return (
    <span>
      <button
        type="button"
        className="nv-btn nv-btn-quiet nv-btn-sm"
        disabled={pending}
        onClick={() => {
          const note = window.prompt("Kurze Notiz zur Aufhebung (optional):") ?? "";
          run(() => liftSanctionAction(sanctionId, note));
        }}
      >
        Aufheben
      </button>
      {error && <span className="nv-error block">{error}</span>}
    </span>
  );
}

/** Akte für eine Discord-ID anlegen (Profil per Bot von Discord holen) */
export function CreateFileButton({ discordId }: { discordId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        className="nv-btn nv-btn-primary nv-btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await createPlayerFileAction(discordId);
            if (!r.ok) return setError(r.error);
            router.push(`/team/spieler/${r.data!.id}`);
          })
        }
      >
        Akte mit Discord-Profil anlegen
      </button>
      {error && <span className="nv-error">{error}</span>}
    </span>
  );
}
