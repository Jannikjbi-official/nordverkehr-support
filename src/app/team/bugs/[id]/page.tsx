import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowSquareOut } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth/session";
import { ticketTeamWhere } from "@/lib/perms";
import { viewerOf } from "@/lib/tickets/service";
import { BUG_STATUS_LABEL, BUG_STATUS_TONE } from "@/lib/bugs/model";
import { Stat, TicketStatusBadge, formatDayTime, formatRelative } from "@/components/ui";
import { BugForm } from "@/components/team/BugControls";

export const metadata: Metadata = { title: "Bug bearbeiten" };

export default async function TeamBugPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, access } = await requireTeam();
  const viewer = viewerOf(user, access.teamLevel);
  const bug = await db.bugReport.findUnique({ where: { id } });
  if (!bug) notFound();
  const [tickets, totalTickets, votes] = await Promise.all([
    // Nur Tickets, die diese Person sehen darf
    db.ticket.findMany({ where: { AND: [ticketTeamWhere(viewer), { bugId: bug.id }] }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, publicId: true, subject: true, status: true, createdAt: true } }),
    db.ticket.count({ where: { bugId: bug.id } }),
    db.bugVote.count({ where: { bugId: bug.id } }),
  ]);

  return (
    <div className="space-y-8">
      <Link href="/team/bugs" className="nv-btn nv-btn-quiet nv-btn-sm">
        <ArrowLeft size={14} aria-hidden /> Bug-Tracker
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="nv-label">
            {bug.publicId}
            {bug.area ? ` // ${bug.area}` : ""}
          </p>
          <h1 className="nv-headline text-3xl sm:text-4xl mt-3 break-words">{bug.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className={`nv-pill nv-tone-${BUG_STATUS_TONE[bug.status]}`}>{BUG_STATUS_LABEL[bug.status]}</span>
            {bug.hidden && <span className="nv-pill nv-tone-muted">ausgeblendet</span>}
            <span className="text-sm text-muted">
              angelegt {formatDayTime(bug.createdAt)} · geändert {formatRelative(bug.updatedAt)}
            </span>
          </div>
        </div>
        {!bug.hidden && (
          <Link href={`/bugs/${bug.publicId}`} target="_blank" className="nv-btn nv-btn-ghost nv-btn-sm">
            <ArrowSquareOut size={14} aria-hidden /> Öffentliche Seite
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 max-w-xl">
        <Stat label="Betrifft mich auch" value={votes} />
        <Stat label="Verknüpfte Tickets" value={totalTickets} hint={tickets.length < totalTickets ? `${tickets.length} davon für dich sichtbar` : undefined} />
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="nv-card p-5" aria-labelledby="bearbeiten">
          <h2 id="bearbeiten" className="nv-mono mb-3">
            Bearbeiten
          </h2>
          <BugForm
            bugId={bug.id}
            initial={{ title: bug.title, description: bug.description, area: bug.area ?? "", status: bug.status, statusNote: bug.statusNote ?? "", hidden: bug.hidden }}
          />
          <p className="nv-help mt-3">Bei einem Statuswechsel bekommen alle offenen verknüpften Tickets einen Hinweis im Verlauf.</p>
        </section>
        <aside className="nv-card p-5 self-start" aria-labelledby="tickets">
          <h2 id="tickets" className="nv-mono mb-3">
            Tickets (intern)
          </h2>
          <ul className="space-y-2 text-sm">
            {tickets.map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                <Link href={`/team/tickets/${t.id}`} className="flex-1 min-w-0 hover:text-red-text">
                  <span className="block truncate">{t.subject}</span>
                  <span className="text-xs text-muted">
                    {t.publicId} · {formatRelative(t.createdAt)}
                  </span>
                </Link>
                <TicketStatusBadge status={t.status} team />
              </li>
            ))}
            {!tickets.length && <li className="text-muted">Noch keine. Verknüpfen geht im Ticket rechts.</li>}
          </ul>
        </aside>
      </div>
    </div>
  );
}
