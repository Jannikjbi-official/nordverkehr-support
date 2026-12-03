import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requirePlayer } from "@/lib/auth/session";
import { DmClosedNotice } from "@/components/DmClosedNotice";
import { TEAM_COMPLAINT_CATEGORY, categoryLabel, displayFields } from "@/lib/tickets/categories";
import { Container, Notice, TicketStatusBadge, formatDayTime } from "@/components/ui";
import { LiveMessages, LiveThreadProvider } from "@/components/live/Live";
import { liveChannels, type LiveChannelScope } from "@/lib/live-channels";
import { PlayerTicketActions } from "@/components/tickets/PlayerTicketActions";
import { BUG_STATUS_LABEL, BUG_STATUS_TONE } from "@/lib/bugs/model";
import { REFUND_CATEGORY, REFUND_OUTCOME_LABEL, REFUND_OUTCOME_TONE } from "@/lib/refunds/model";

export const metadata: Metadata = { title: "Ticket", robots: { index: false } };

export default async function PlayerTicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ neu?: string }> }) {
  const { id } = await params;
  const { neu } = await searchParams;
  const { user } = await requirePlayer(`/tickets/${id}`);
  const t0 = await db.ticket.findUnique({ where: { id }, select: { creatorId: true } });
  if (!t0 || t0.creatorId !== user.id) notFound();
  const scope: LiveChannelScope = { type: "ticket", id, perspective: "player" };
  const t = await db.ticket.findUniqueOrThrow({
    where: { id },
    include: {
      messages: { where: { kind: { not: "INTERNAL" } }, orderBy: { createdAt: "asc" }, include: { attachments: { select: { id: true, kind: true, url: true, provider: true, fileName: true } } } },
      claimedBy: { select: { globalName: true, username: true } },
      // Öffentlicher Bug-Eintrag (falls verknüpft und nicht ausgeblendet)
      bug: { select: { publicId: true, title: true, status: true, hidden: true } },
      refund: { select: { outcome: true, granted: true, reason: true, decidedAt: true, completedAt: true } },
    },
  });
  const fields = displayFields(t.category, t.fields);

  return (
    <LiveThreadProvider channels={liveChannels(scope)} viewerName={user.globalName || user.username}>
      <Container className="pt-24 sm:pt-24">
        <Link href="/dashboard" className="nv-btn nv-btn-quiet nv-btn-sm">
          <ArrowLeft size={14} aria-hidden /> Meine Tickets
        </Link>
        {neu && (
          <Notice tone="success" title="Ticket ist da!" className="mt-4">
            Wir melden uns hier. Bei jeder Antwort bekommst du eine DM vom NV Lotse (abschaltbar unter Konto).
          </Notice>
        )}
        <DmClosedNotice user={user} className="mt-4" />
        {t.category === TEAM_COMPLAINT_CATEGORY && (
          <Notice tone="info" title="Vertraulich" className="mt-4">
            Deine Beschwerde sehen nur die Personen, die sie bearbeiten dürfen – das betroffene Teammitglied sieht sie nie.
          </Notice>
        )}
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0">
            <p className="nv-label">
              {t.publicId}{" // "}{categoryLabel(t.category)}
            </p>
            <h1 className="nv-headline text-3xl sm:text-4xl mt-3 break-words">{t.subject}</h1>
            <div className="mt-8">
              <LiveMessages messages={t.messages} perspective="player" />
            </div>
            <div className="mt-8">
              <PlayerTicketActions ticketId={t.id} status={t.status} rating={t.rating} ratingComment={t.ratingComment} />
            </div>
          </div>
          <aside className="space-y-4 lg:sticky lg:top-28 self-start">
            <div className="nv-card p-5 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Status</span>
                <TicketStatusBadge status={t.status} />
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted">Erstellt</span>
                <span>{formatDayTime(t.createdAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted">Betreut von</span>
                <span>{t.claimedBy ? t.claimedBy.globalName || t.claimedBy.username : "noch niemand"}</span>
              </div>
              {t.status === "CLOSED" && t.transcript && (
                <Link href={`/tickets/${t.id}/transkript`} className="nv-btn nv-btn-ghost nv-btn-sm w-full">
                  <FileText size={16} aria-hidden /> Transkript
                </Link>
              )}
            </div>
            {t.category === REFUND_CATEGORY && (
              <div className="nv-card p-5 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="nv-mono">Prüfung</p>
                  <span className={`nv-pill nv-tone-${REFUND_OUTCOME_TONE[t.refund?.outcome ?? "PENDING"]}`}>{REFUND_OUTCOME_LABEL[t.refund?.outcome ?? "PENDING"]}</span>
                </div>
                {!t.refund || t.refund.outcome === "PENDING" ? (
                  <p className="text-muted">Das Team prüft deine Angaben und Beweise. Das Ergebnis mit Begründung steht dann hier.</p>
                ) : (
                  <>
                    {t.refund.granted && (
                      <p>
                        <span className="text-muted block">Erstattet wird</span>
                        <span className="whitespace-pre-line">{t.refund.granted}</span>
                      </p>
                    )}
                    {t.refund.reason && (
                      <p>
                        <span className="text-muted block">Begründung</span>
                        <span className="whitespace-pre-line">{t.refund.reason}</span>
                      </p>
                    )}
                    <p className="text-xs text-muted">
                      Entschieden {formatDayTime(t.refund.decidedAt)}
                      {t.refund.completedAt ? ` · im Spiel erstattet ${formatDayTime(t.refund.completedAt)}` : ""}
                    </p>
                  </>
                )}
              </div>
            )}
            {t.bug && !t.bug.hidden && (
              <div className="nv-card p-5 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="nv-mono">Bug-Tracker</p>
                  <span className={`nv-pill nv-tone-${BUG_STATUS_TONE[t.bug.status]}`}>{BUG_STATUS_LABEL[t.bug.status]}</span>
                </div>
                <p>
                  <Link href={`/bugs/${t.bug.publicId}`} className="nv-link">
                    {t.bug.title}
                  </Link>
                </p>
                <p className="text-xs text-muted">Dein Bug ist öffentlich eingetragen (ohne deine Daten). Dort siehst du immer den aktuellen Stand.</p>
              </div>
            )}
            {fields.length > 0 && (
              <div className="nv-card p-5">
                <p className="nv-mono mb-3">Deine Angaben</p>
                <dl className="space-y-2 text-sm">
                  {fields.map((f) => (
                    <div key={f.label}>
                      <dt className="text-muted">{f.label}</dt>
                      <dd className="break-words whitespace-pre-line">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </aside>
        </div>
      </Container>
    </LiveThreadProvider>
  );
}
