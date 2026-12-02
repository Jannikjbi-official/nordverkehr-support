import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth/session";
import { LEVEL_LABEL } from "@/lib/auth/access";
import { atLeast } from "@/lib/auth/access";
import { canIssueSanction, canSeeSanctions, requestTeamWhere, ticketTeamWhere, visibleSanctionKinds } from "@/lib/perms";
import { viewerOf } from "@/lib/tickets/service";
import { categoryLabel } from "@/lib/tickets/categories";
import { ACTIVE_TICKET_STATUSES } from "@/lib/tickets/status";
import { listTeamMembers } from "@/lib/team/queries";
import { Avatar, Notice, RequestStatusBadge, Stat, TicketStatusBadge, formatDay, formatRelative } from "@/components/ui";
import { NoteForm, SanctionForm } from "@/components/team/PlayerForms";
import { SanctionList, Timeline, type TimelineEntry } from "@/components/team/PlayerFile";
import { SANCTION_KIND_LABEL, isActiveSanction } from "@/lib/sanctions";

export const metadata: Metadata = { title: "Spieler-Akte" };

export default async function PlayerProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, access } = await requireTeam();
  const viewer = viewerOf(user, access.teamLevel);
  const p = await db.user.findUnique({ where: { id } });
  if (!p) notFound();
  const types = await db.requestType.findMany();
  const self = p.id === user.id;
  // Eigene Akte: keine Notizen/Strafen über sich selbst (könnten Beschwerden betreffen)
  const kinds = self ? [] : visibleSanctionKinds(viewer);
  // Beschwerden ÜBER diese Person (Teammitglied): nur wer sie ohnehin sehen darf, nie die Person selbst
  const showComplaints = !self && atLeast(viewer.teamLevel, "MODERATION");
  const [tickets, requests, notes, sanctions, members, complaints] = await Promise.all([
    // Nur was die Person sehen darf – Beschwerden über sie selbst bleiben unsichtbar
    db.ticket.findMany({ where: { AND: [ticketTeamWhere(viewer), { creatorId: p.id }] }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.request.findMany({ where: { AND: [requestTeamWhere(viewer, types), { applicantId: p.id }] }, orderBy: { createdAt: "desc" }, include: { type: { select: { title: true } } } }),
    self ? Promise.resolve([]) : db.playerNote.findMany({ where: { subjectId: p.id }, orderBy: { createdAt: "desc" }, include: { author: { select: { globalName: true, username: true } } } }),
    kinds.length ? db.sanction.findMany({ where: { subjectDiscordId: p.discordId, kind: { in: kinds } }, orderBy: { startsAt: "desc" } }) : Promise.resolve([]),
    listTeamMembers(),
    showComplaints
      ? db.ticket.findMany({ where: { AND: [ticketTeamWhere(viewer), { sensitivity: "TEAM_COMPLAINT", accusedDiscordIds: { has: p.discordId } }] }, orderBy: { createdAt: "desc" }, take: 50 })
      : Promise.resolve([]),
  ]);
  const name = (u: { globalName: string | null; username: string }) => u.globalName || u.username;
  const rated = tickets.filter((t) => t.rating);
  const avgRating = rated.length ? rated.reduce((s, t) => s + (t.rating ?? 0), 0) / rated.length : 0;
  const openTickets = tickets.filter((t) => ACTIVE_TICKET_STATUSES.includes(t.status)).length;
  const activeWarnings = sanctions.filter((s) => s.kind === "WARNING" && isActiveSanction(s)).length;
  const activeOther = sanctions.filter((s) => s.kind !== "WARNING" && isActiveSanction(s)).length;
  const ticketLabels = Object.fromEntries(tickets.map((t) => [t.id, t.publicId]));

  const timeline: TimelineEntry[] = [
    ...tickets.map((t) => ({ at: t.createdAt, kind: "ticket" as const, title: `Ticket ${t.publicId} · ${categoryLabel(t.category)}`, detail: t.subject, href: `/team/tickets/${t.id}` })),
    ...tickets
      .filter((t) => t.closedAt)
      .map((t) => ({ at: t.closedAt!, kind: "ticket-closed" as const, title: `Ticket ${t.publicId} geschlossen${t.rating ? ` · ${"★".repeat(t.rating)}` : ""}`, detail: t.ratingComment ?? t.closedReason ?? undefined, href: `/team/tickets/${t.id}` })),
    ...sanctions.map((s) => ({ at: s.startsAt, kind: "sanction" as const, title: `${SANCTION_KIND_LABEL[s.kind]}${s.issuedByName ? ` von ${s.issuedByName}` : ""}`, detail: s.reason })),
    ...sanctions.filter((s) => s.liftedAt).map((s) => ({ at: s.liftedAt!, kind: "sanction-lifted" as const, title: `${SANCTION_KIND_LABEL[s.kind]} aufgehoben`, detail: s.liftedNote ?? undefined })),
    ...notes.map((n) => ({ at: n.createdAt, kind: "note" as const, title: `Notiz von ${n.author ? name(n.author) : "gelöschtem Konto"}`, detail: n.body })),
    ...requests.map((r) => ({ at: r.createdAt, kind: "request" as const, title: `Antrag ${r.publicId} · ${r.type.title}`, href: `/team/antraege/${r.id}` })),
    ...requests
      .filter((r) => r.decidedAt)
      .map((r) => ({ at: r.decidedAt!, kind: "request-decided" as const, title: `Antrag ${r.publicId} entschieden: ${r.outcomeLabel ?? ""}`, href: `/team/antraege/${r.id}` })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 60);

  return (
    <div className="space-y-8">
      <Link href="/team/spieler" className="nv-btn nv-btn-quiet nv-btn-sm">
        <ArrowLeft size={14} aria-hidden /> Alle Spieler
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar discordId={p.discordId} avatar={p.avatar} size={64} />
        <div>
          <p className="nv-label">Team // Spieler-Akte</p>
          <h1 className="nv-headline text-4xl mt-2">{name(p)}</h1>
          <p className="text-sm text-muted mt-1">
            @{p.username} · <span className="font-mono">{p.discordId}</span> · im Portal seit {formatDay(p.createdAt)}
            {p.lastLoginAt ? ` · zuletzt ${formatRelative(p.lastLoginAt)}` : ""}
            {p.teamLevel !== "NONE" && ` · Team: ${LEVEL_LABEL[p.teamLevel]}`}
          </p>
        </div>
      </div>
      {p.guildBanned && <Notice tone="danger" title="Vom Discord gebannt">{p.guildBanReason ?? "Kein Grund hinterlegt."}</Notice>}
      {!p.inGuild && !p.guildBanned && <Notice tone="info">Nicht (mehr) auf unserem Discord – DMs erreichen die Person evtl. nicht.</Notice>}
      {activeWarnings + activeOther > 0 && (
        <Notice tone="warn" title="Aktive Einträge">
          {activeWarnings > 0 && `${activeWarnings} aktive Verwarnung${activeWarnings === 1 ? "" : "en"}`}
          {activeWarnings > 0 && activeOther > 0 && " · "}
          {activeOther > 0 && `${activeOther} weitere aktive Strafe${activeOther === 1 ? "" : "n"}`}
        </Notice>
      )}

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
        <Stat label="Tickets" value={tickets.length} hint={`${openTickets} offen · nur sichtbare`} />
        <Stat label="Anträge" value={requests.length} />
        <Stat label="Verwarnungen" value={sanctions.filter((s) => s.kind === "WARNING").length} hint={`${activeWarnings} aktiv`} />
        <Stat label={canSeeSanctions(viewer) ? "Strafen" : "Notizen"} value={canSeeSanctions(viewer) ? sanctions.filter((s) => s.kind !== "WARNING").length : notes.length} hint={canSeeSanctions(viewer) ? "Bann, Kick, Jail, Geldstrafe" : undefined} />
        <Stat label="Ø Bewertung" value={avgRating ? `${avgRating.toFixed(1)} ★` : "–"} hint={`${rated.length} bewertet`} />
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-8 min-w-0">
          {!self && (
            <section aria-labelledby="strafen" className="nv-card p-5">
              <h2 id="strafen" className="nv-mono mb-3">
                {canSeeSanctions(viewer) ? "Verwarnungen & Strafen" : "Verwarnungen"}
              </h2>
              <SanctionList sanctions={sanctions} canLift={(k) => canIssueSanction(viewer, k)} ticketLabels={ticketLabels} />
              <SanctionForm
                subjectId={p.id}
                kinds={kinds.filter((k) => canIssueSanction(viewer, k))}
                label={canSeeSanctions(viewer) ? "Verwarnung/Strafe eintragen" : "Verwarnung eintragen"}
                team={members.map((m) => ({ id: m.id, name: m.globalName || m.username }))}
                tickets={tickets.map((t) => ({ id: t.id, label: `${t.publicId} · ${t.subject}` }))}
              />
              {!canSeeSanctions(viewer) && <p className="nv-help mt-3">Banns, Kicks, Jail und Geldstrafen sieht und trägt die Moderation/Leitung ein.</p>}
            </section>
          )}

          {complaints.length > 0 && (
            <section aria-labelledby="teambeschwerden" className="nv-card p-5 border-red-line">
              <h2 id="teambeschwerden" className="nv-mono mb-1">
                Beschwerden über {name(p)} ({complaints.length})
              </h2>
              <p className="nv-help mb-3">Vertraulich. {name(p)} sieht diese Liste und die Tickets nie.</p>
              <ul className="grid gap-2">
                {complaints.map((t) => (
                  <li key={t.id}>
                    <Link href={`/team/tickets/${t.id}`} className="nv-card nv-card-hover p-3 flex flex-wrap items-center gap-2 text-sm">
                      <span className="flex-1 min-w-[180px]">
                        <span className="block font-medium">{t.subject}</span>
                        <span className="text-xs text-muted">
                          {t.publicId} · {formatRelative(t.createdAt)}
                          {t.complaintLevel === "LEITUNG" ? " · nur Leitung" : ""}
                        </span>
                      </span>
                      <TicketStatusBadge status={t.status} team />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-8 lg:grid-cols-2">
            <section aria-labelledby="tickets">
              <h2 id="tickets" className="nv-mono mb-3">
                Tickets
              </h2>
              <ul className="grid gap-2">
                {tickets.map((t) => (
                  <li key={t.id}>
                    <Link href={`/team/tickets/${t.id}`} className="nv-card nv-card-hover p-3 flex flex-wrap items-center gap-2 text-sm">
                      <span className="flex-1 min-w-[180px]">
                        <span className="block font-medium">{t.subject}</span>
                        <span className="text-xs text-muted">
                          {t.publicId} · {categoryLabel(t.category)} · {formatRelative(t.createdAt)}
                          {t.rating ? ` · ${"★".repeat(t.rating)}` : ""}
                        </span>
                      </span>
                      <TicketStatusBadge status={t.status} team />
                    </Link>
                  </li>
                ))}
                {!tickets.length && <li className="text-sm text-muted">Keine.</li>}
              </ul>
            </section>
            <section aria-labelledby="antraege">
              <h2 id="antraege" className="nv-mono mb-3">
                Anträge
              </h2>
              <ul className="grid gap-2">
                {requests.map((r) => (
                  <li key={r.id}>
                    <Link href={`/team/antraege/${r.id}`} className="nv-card nv-card-hover p-3 flex flex-wrap items-center gap-2 text-sm">
                      <span className="flex-1">
                        <span className="block font-medium">{r.type.title}</span>
                        <span className="text-xs text-muted">
                          {r.publicId} · {formatRelative(r.createdAt)}
                        </span>
                      </span>
                      <RequestStatusBadge status={r.status} team outcome={r.outcomeCategory} outcomeLabel={r.outcomeLabel} />
                    </Link>
                  </li>
                ))}
                {!requests.length && <li className="text-sm text-muted">Keine.</li>}
              </ul>
            </section>
          </div>

          {!self && (
            <section aria-labelledby="notizen" className="nv-card p-5">
              <h2 id="notizen" className="nv-mono mb-3">
                Interne Notizen
              </h2>
              <ul className="space-y-3 mb-4">
                {notes.map((n) => (
                  <li key={n.id} className="text-sm">
                    <span className="font-medium">{n.author ? name(n.author) : "Gelöschtes Konto"}</span> <span className="text-xs text-muted">{formatRelative(n.createdAt)}</span>
                    <p className="text-fg-2 whitespace-pre-line">{n.body}</p>
                  </li>
                ))}
                {!notes.length && <li className="text-sm text-muted">Noch keine Notizen.</li>}
              </ul>
              <NoteForm subjectId={p.id} />
            </section>
          )}
        </div>

        <section aria-labelledby="verlauf" className="nv-card p-5 self-start xl:sticky xl:top-28">
          <h2 id="verlauf" className="nv-mono mb-4">
            Verlauf
          </h2>
          <Timeline entries={timeline} />
        </section>
      </div>
    </div>
  );
}
