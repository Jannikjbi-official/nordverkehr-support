import type { Metadata } from "next";
import Link from "next/link";
import type { BugStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth/session";
import { ticketTeamWhere } from "@/lib/perms";
import { viewerOf } from "@/lib/tickets/service";
import { BUG_STATUSES, BUG_STATUS_LABEL, BUG_STATUS_TONE, isBugStatus } from "@/lib/bugs/model";
import { formatRelative } from "@/components/ui";
import { BugForm } from "@/components/team/BugControls";

export const metadata: Metadata = { title: "Bug-Tracker" };

export default async function TeamBugsPage({ searchParams }: { searchParams: Promise<{ status?: string; neu?: string }> }) {
  const { user, access } = await requireTeam();
  const viewer = viewerOf(user, access.teamLevel);
  const sp = await searchParams;
  const status = isBugStatus(sp.status) ? sp.status : null;
  const where: Prisma.BugReportWhereInput = status ? { status } : sp.status === "ausgeblendet" ? { hidden: true } : { status: { not: "FIXED" as BugStatus }, hidden: false };
  const [bugs, unlinked] = await Promise.all([
    db.bugReport.findMany({ where, orderBy: [{ votesCount: "desc" }, { updatedAt: "desc" }], take: 200, include: { _count: { select: { tickets: true, votes: true } } } }),
    // Bug-Tickets ohne Eintrag im Tracker (zum Übernehmen)
    db.ticket.findMany({
      where: { AND: [ticketTeamWhere(viewer), { category: "bug", bugId: null, status: { not: "CLOSED" } }] },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, publicId: true, subject: true, createdAt: true },
    }),
  ]);
  const tabs = [{ key: "", label: "Offen" }, ...BUG_STATUSES.map((s) => ({ key: s, label: BUG_STATUS_LABEL[s] })), { key: "ausgeblendet", label: "Ausgeblendet" }];
  const current = sp.status ?? "";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="nv-label">Team // Bug-Tracker</p>
          <h1 className="nv-headline text-4xl mt-3">
            Bugs, <em>öffentlich.</em>
          </h1>
          <p className="text-sm text-muted mt-1">
            Was hier steht, sehen alle auf{" "}
            <Link href="/bugs" className="nv-link" target="_blank">
              /bugs
            </Link>{" "}
            – Spieler stimmen mit „Betrifft mich auch“ ab. Tickets bleiben privat, öffentlich ist nur ihre Anzahl.
          </p>
        </div>
        <Link href="/team/bugs?neu=1" className="nv-btn nv-btn-primary nv-btn-sm">
          Neuer Bug
        </Link>
      </div>

      {sp.neu && (
        <section className="nv-card p-5 max-w-2xl" aria-labelledby="neu">
          <h2 id="neu" className="nv-mono mb-3">
            Neuer Eintrag
          </h2>
          <BugForm />
        </section>
      )}

      <nav aria-label="Status" className="flex flex-wrap gap-1">
        {tabs.map((t) => (
          <Link key={t.key} href={t.key ? `/team/bugs?status=${t.key}` : "/team/bugs"} aria-current={t.key === current ? "page" : undefined} className={`nv-btn nv-btn-sm ${t.key === current ? "nv-btn-primary" : "nv-btn-ghost"}`}>
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-label="Bugs">
          {bugs.length === 0 ? (
            <p className="text-sm text-muted">Keine Einträge.</p>
          ) : (
            <table className="nv-table w-full">
              <thead>
                <tr>
                  <th>Bug</th>
                  <th>Status</th>
                  <th className="text-right">Stimmen</th>
                  <th className="text-right">Tickets</th>
                </tr>
              </thead>
              <tbody>
                {bugs.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/team/bugs/${b.id}`} className="font-medium hover:text-red-text">
                        {b.title}
                      </Link>
                      <span className="block text-xs text-muted">
                        {b.publicId}
                        {b.area ? ` · ${b.area}` : ""} · {formatRelative(b.updatedAt)}
                        {b.hidden ? " · ausgeblendet" : ""}
                      </span>
                    </td>
                    <td>
                      <span className={`nv-pill nv-tone-${BUG_STATUS_TONE[b.status]}`}>{BUG_STATUS_LABEL[b.status]}</span>
                    </td>
                    <td className="text-right tabular-nums">{b._count.votes}</td>
                    <td className="text-right tabular-nums">{b._count.tickets}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <aside className="nv-card p-5 self-start">
          <h2 className="nv-mono mb-1">Bug-Tickets ohne Eintrag</h2>
          <p className="text-xs text-muted mb-3">Im Ticket rechts „Mit Bug verknüpfen“ oder „Neuer öffentlicher Bug“.</p>
          <ul className="space-y-2 text-sm">
            {unlinked.map((t) => (
              <li key={t.id}>
                <Link href={`/team/tickets/${t.id}`} className="hover:text-red-text">
                  {t.subject}
                </Link>
                <span className="block text-xs text-muted">
                  {t.publicId} · {formatRelative(t.createdAt)}
                </span>
              </li>
            ))}
            {!unlinked.length && <li className="text-muted">Alles zugeordnet.</li>}
          </ul>
        </aside>
      </div>
    </div>
  );
}
