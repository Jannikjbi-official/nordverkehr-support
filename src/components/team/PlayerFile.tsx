import Link from "next/link";
import type { Sanction, SanctionKind } from "@prisma/client";
import { formatDay, formatDayTime, formatRelative } from "@/components/ui";
import { LiftSanctionButton } from "@/components/team/PlayerForms";
import { SANCTION_KIND_LABEL, isActiveSanction } from "@/lib/sanctions";

/** Liste der Verwarnungen/Strafen mit Verlauf (eingetragen → aufgehoben/abgelaufen) */
export function SanctionList({ sanctions, canLift, ticketLabels }: { sanctions: Sanction[]; canLift: (kind: SanctionKind) => boolean; ticketLabels: Record<string, string> }) {
  const now = new Date();
  if (!sanctions.length) return <p className="text-sm text-muted">Keine eingetragen.</p>;
  return (
    <ul className="space-y-3">
      {sanctions.map((s) => {
        const active = isActiveSanction(s, now);
        return (
          <li key={s.id} className="flex flex-wrap items-start gap-3 text-sm border-b border-line pb-3 last:border-0">
            <span className={`nv-pill ${!active ? "nv-tone-muted" : s.kind === "BAN" ? "nv-tone-danger" : "nv-tone-warn"}`}>{SANCTION_KIND_LABEL[s.kind]}</span>
            <span className="flex-1 min-w-[200px]">
              <span className="whitespace-pre-line">{s.reason}</span>
              <span className="block text-xs text-muted mt-0.5">
                {formatDayTime(s.startsAt)}
                {s.issuedByName ? ` · von ${s.issuedByName}` : ""}
                {s.endsAt ? ` · bis ${formatDayTime(s.endsAt)}` : ""}
                {s.externalId ? ` · ID ${s.externalId}` : ""}
                {s.banType ? ` · ${s.banType}` : ""}
                {s.source !== "MANUAL" ? ` · Quelle ${s.source}` : ""}
                {s.ticketId && ticketLabels[s.ticketId] && (
                  <>
                    {" · aus "}
                    <Link href={`/team/tickets/${s.ticketId}`} className="nv-link">
                      {ticketLabels[s.ticketId]}
                    </Link>
                  </>
                )}
              </span>
              {s.liftedAt && (
                <span className="block text-xs text-muted">
                  ↳ aufgehoben {formatDay(s.liftedAt)}
                  {s.liftedNote ? ` – ${s.liftedNote}` : ""}
                </span>
              )}
              {!s.liftedAt && s.endsAt && s.endsAt <= now && <span className="block text-xs text-muted">↳ abgelaufen</span>}
            </span>
            {!s.liftedAt && canLift(s.kind) && <LiftSanctionButton sanctionId={s.id} />}
          </li>
        );
      })}
    </ul>
  );
}

export interface TimelineEntry {
  at: Date;
  kind: "ticket" | "ticket-closed" | "sanction" | "sanction-lifted" | "note" | "request" | "request-decided";
  title: string;
  detail?: string;
  href?: string;
}

const DOT: Record<TimelineEntry["kind"], string> = {
  ticket: "bg-red",
  "ticket-closed": "bg-[color:var(--nv-muted)]",
  sanction: "bg-[color:var(--tone-danger)]",
  "sanction-lifted": "bg-[color:var(--tone-success)]",
  note: "bg-[color:var(--tone-info)]",
  request: "bg-[color:var(--tone-warn)]",
  "request-decided": "bg-[color:var(--nv-muted)]",
};

/** Alles auf einen Blick, neueste zuerst */
export function Timeline({ entries }: { entries: TimelineEntry[] }) {
  if (!entries.length) return <p className="text-sm text-muted">Noch nichts passiert.</p>;
  return (
    <ol className="relative border-l border-line ml-1.5 space-y-4">
      {entries.map((e, k) => (
        <li key={k} className="pl-5 relative text-sm">
          <span className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ${DOT[e.kind]}`} aria-hidden />
          <span className="nv-mono !text-[0.65rem]" title={formatDayTime(e.at)}>
            {formatRelative(e.at)}
          </span>
          <p className="font-medium">{e.href ? <Link href={e.href} className="hover:text-red-text">{e.title}</Link> : e.title}</p>
          {e.detail && <p className="text-fg-2 whitespace-pre-line line-clamp-3">{e.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
