"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { BugStatus } from "@prisma/client";
import { createBugAction, linkTicketBugAction, updateBugAction } from "@/app/actions/bugs";
import { BUG_AREAS, BUG_STATUSES, BUG_STATUS_LABEL, findPrivateData } from "@/lib/bugs/model";
import { Select } from "@/components/Select";

export interface BugFormValue {
  title: string;
  description: string;
  area: string;
  status: BugStatus;
  statusNote: string;
  hidden: boolean;
}

const EMPTY: BugFormValue = { title: "", description: "", area: "", status: "REPORTED", statusNote: "", hidden: false };

/** Anlegen/Bearbeiten eines öffentlichen Bug-Eintrags */
export function BugForm({ bugId, initial, ticketId, onDone }: { bugId?: string; initial?: Partial<BugFormValue>; ticketId?: string; onDone?: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<BugFormValue>({ ...EMPTY, ...initial });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const set = <K extends keyof BugFormValue>(k: K, v: BugFormValue[K]) => {
    setSaved(false);
    setF((s) => ({ ...s, [k]: v }));
  };
  const privateHits = findPrivateData(`${f.title}\n${f.description}\n${f.statusNote}`);
  const uid = bugId ?? ticketId ?? "neu";

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const payload = { title: f.title, description: f.description, area: f.area || null, status: f.status, statusNote: f.statusNote || null, hidden: f.hidden };
          if (bugId) {
            const r = await updateBugAction(bugId, payload);
            if (!r.ok) return setError(r.error);
            setSaved(true);
            router.refresh();
          } else {
            const r = await createBugAction({ ...payload, ticketId: ticketId ?? null });
            if (!r.ok) return setError(r.error);
            if (ticketId) router.refresh();
            else router.push(`/team/bugs/${r.data!.id}`);
          }
          onDone?.();
        });
      }}
    >
      <p className="nv-help">
        <strong>Öffentlich sichtbar.</strong> Mit eigenen Worten beschreiben – keine Namen, Discord-Daten, Ticket-Inhalte oder Screenshots von Spielern.
      </p>
      <label>
        <span className="nv-field-label">Titel</span>
        <input className="nv-input mt-1" value={f.title} maxLength={140} onChange={(e) => set("title", e.target.value)} placeholder="z. B. Tankanzeige springt nach dem Tanken auf leer" />
      </label>
      <label>
        <span className="nv-field-label">Beschreibung (öffentlich, Markdown)</span>
        <textarea className="nv-input mt-1 min-h-28" value={f.description} maxLength={4000} onChange={(e) => set("description", e.target.value)} placeholder="Was passiert? Wo? Wie lässt es sich nachstellen?" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`bug-area-${uid}`} className="nv-field-label">
            Bereich
          </label>
          <Select id={`bug-area-${uid}`} className="mt-1" value={f.area} onChange={(v) => set("area", v)} options={[{ value: "", label: "–" }, ...BUG_AREAS.map((a) => ({ value: a, label: a }))]} />
        </div>
        <div>
          <label htmlFor={`bug-status-${uid}`} className="nv-field-label">
            Status
          </label>
          <Select<BugStatus> id={`bug-status-${uid}`} className="mt-1" value={f.status} onChange={(v) => set("status", v)} options={BUG_STATUSES.map((s) => ({ value: s, label: BUG_STATUS_LABEL[s] }))} />
        </div>
      </div>
      <label>
        <span className="nv-field-label">Hinweis zum Stand (öffentlich, optional)</span>
        <input className="nv-input mt-1" value={f.statusNote} maxLength={1000} onChange={(e) => set("statusNote", e.target.value)} placeholder="z. B. Workaround: Fahrzeug einmal ein- und ausparken" />
      </label>
      {bugId && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="nv-check" checked={f.hidden} onChange={(e) => set("hidden", e.target.checked)} />
          Ausblenden (z. B. Doppelung oder kein Bug)
        </label>
      )}
      {privateHits.length > 0 && (
        <p className="nv-error" role="alert">
          Bitte entfernen, der Text ist öffentlich: {privateHits.join(", ")}
        </p>
      )}
      {error && (
        <p className="nv-error" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="nv-btn nv-btn-primary nv-btn-sm" disabled={pending || privateHits.length > 0 || f.title.trim().length < 4 || f.description.trim().length < 10}>
          {bugId ? "Speichern" : ticketId ? "Anlegen & verknüpfen" : "Bug anlegen"}
        </button>
        {saved && (
          <span className="text-sm text-muted" role="status">
            Gespeichert.
          </span>
        )}
      </div>
    </form>
  );
}

/** Seitenleiste im Team-Ticket: Ticket mit Bug verknüpfen oder neuen Eintrag anlegen */
export function TicketBugPanel({ ticketId, subject, linked, bugs }: { ticketId: string; subject: string; linked: { id: string; publicId: string; title: string; status: BugStatus } | null; bugs: { id: string; publicId: string; title: string; status: BugStatus }[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "link" | "new">("view");
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const link = (bugId: string | null) =>
    start(async () => {
      setError(null);
      const r = await linkTicketBugAction(ticketId, bugId);
      if (!r.ok) return setError(r.error);
      setMode("view");
      router.refresh();
    });

  return (
    <div className="nv-card p-4">
      <p className="nv-mono mb-2">Bug-Tracker</p>
      {linked ? (
        <div className="text-sm space-y-2">
          <p>
            <Link href={`/team/bugs/${linked.id}`} className="nv-link">
              {linked.publicId}
            </Link>{" "}
            · {BUG_STATUS_LABEL[linked.status]}
          </p>
          <p className="text-fg-2">{linked.title}</p>
          <button type="button" className="nv-btn nv-btn-quiet nv-btn-sm" disabled={pending} onClick={() => link(null)}>
            Verknüpfung lösen
          </button>
        </div>
      ) : mode === "view" ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="nv-btn nv-btn-ghost nv-btn-sm" onClick={() => setMode("link")} disabled={!bugs.length}>
            Mit Bug verknüpfen
          </button>
          <button type="button" className="nv-btn nv-btn-ghost nv-btn-sm" onClick={() => setMode("new")}>
            Neuer öffentlicher Bug
          </button>
        </div>
      ) : mode === "link" ? (
        <div className="space-y-2">
          <Select id={`bug-pick-${ticketId}`} value={pick} onChange={setPick} placeholder="Bug wählen …" options={bugs.map((b) => ({ value: b.id, label: `${b.publicId} · ${b.title}`.slice(0, 80) }))} />
          <div className="flex gap-2">
            <button type="button" className="nv-btn nv-btn-primary nv-btn-sm" disabled={!pick || pending} onClick={() => link(pick)}>
              Verknüpfen
            </button>
            <button type="button" className="nv-btn nv-btn-quiet nv-btn-sm" onClick={() => setMode("view")}>
              Abbrechen
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <BugForm ticketId={ticketId} initial={{ title: subject.slice(0, 140) }} onDone={() => setMode("view")} />
          <button type="button" className="nv-btn nv-btn-quiet nv-btn-sm" onClick={() => setMode("view")}>
            Abbrechen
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
