import type { Metadata } from "next";
import Link from "next/link";
import { Star } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth/session";
import { ticketTeamWhere } from "@/lib/perms";
import { viewerOf } from "@/lib/tickets/service";
import { categoryLabel } from "@/lib/tickets/categories";
import { ratingSummary } from "@/lib/team/ratings";
import { Stat, formatRelative } from "@/components/ui";

export const metadata: Metadata = { title: "Bewertungen" };

const RANGES = [30, 90, 365];
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex" aria-label={`${n} von 5 Sternen`}>
      {[1, 2, 3, 4, 5].map((k) => (
        <Star key={k} size={14} weight={k <= n ? "fill" : "regular"} className={k <= n ? "text-[color:var(--tone-warn)]" : "text-faint"} aria-hidden />
      ))}
    </span>
  );
}

export default async function RatingsPage({ searchParams }: { searchParams: Promise<{ zeitraum?: string; sterne?: string }> }) {
  const { user, access } = await requireTeam();
  const viewer = viewerOf(user, access.teamLevel);
  const sp = await searchParams;
  const days = RANGES.includes(Number(sp.zeitraum)) ? Number(sp.zeitraum) : 90;
  const starsFilter = [1, 2, 3, 4, 5].includes(Number(sp.sterne)) ? Number(sp.sterne) : null;
  const since = daysAgo(days);
  const vis = ticketTeamWhere(viewer);

  const [rated, closedCount, members] = await Promise.all([
    db.ticket.findMany({
      where: { AND: [vis, { ratedAt: { gte: since }, rating: { not: null } }] },
      orderBy: { ratedAt: "desc" },
      select: { id: true, publicId: true, subject: true, category: true, rating: true, ratingComment: true, ratedAt: true, claimedById: true },
    }),
    db.ticket.count({ where: { AND: [vis, { closedAt: { gte: since } }] } }),
    db.user.findMany({ where: { teamLevel: { not: "NONE" } }, select: { id: true, globalName: true, username: true } }),
  ]);
  const summary = ratingSummary(rated.map((t) => ({ rating: t.rating!, category: t.category, teamMemberId: t.claimedById })));
  const memberName = (id: string | null) => {
    if (!id) return "niemand (frei)";
    const m = members.find((x) => x.id === id);
    return m ? m.globalName || m.username : "ehemalig";
  };
  // Einzelwerte pro Teammitglied: Moderation/Leitung sieht alle, Support nur sich selbst
  const people = summary.byMember.filter((r) => access.isMod || r.key === user.id);
  const comments = rated.filter((t) => t.ratingComment && (!starsFilter || t.rating === starsFilter)).slice(0, 60);
  const maxDist = Math.max(1, ...summary.distribution);
  const q = (o: { zeitraum?: number; sterne?: number | null }) => {
    const p = new URLSearchParams();
    p.set("zeitraum", String(o.zeitraum ?? days));
    const st = o.sterne === undefined ? starsFilter : o.sterne;
    if (st) p.set("sterne", String(st));
    return `?${p.toString()}`;
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="nv-label">Team // Bewertungen</p>
          <h1 className="nv-headline text-4xl mt-3">
            Wie war&apos;s <em>für die Spieler?</em>
          </h1>
          <p className="text-sm text-muted mt-1">Sterne und Kommentare nach dem Schließen (Portal und Discord-DM). Nur Tickets, die du sehen darfst.</p>
        </div>
        <nav aria-label="Zeitraum" className="flex gap-1">
          {RANGES.map((r) => (
            <Link key={r} href={q({ zeitraum: r })} className={`nv-btn nv-btn-sm ${r === days ? "nv-btn-primary" : "nv-btn-ghost"}`} aria-current={r === days ? "page" : undefined}>
              {r} Tage
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Ø Bewertung" value={summary.average ? `${summary.average.toFixed(2)} ★` : "–"} hint={`${summary.count} Bewertungen`} />
        <Stat label="Bewertungsquote" value={closedCount ? `${Math.round((summary.count / closedCount) * 100)} %` : "–"} hint={`${closedCount} geschlossen im Zeitraum`} />
        <Stat label="Zufrieden (4–5 ★)" value={summary.count ? `${Math.round(summary.positiveShare * 100)} %` : "–"} />
        <Stat label="Mit Kommentar" value={rated.filter((t) => t.ratingComment).length} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="nv-card p-5">
          <h2 className="nv-mono mb-4">Verteilung</h2>
          <table className="w-full text-sm" aria-label="Verteilung der Sterne">
            <tbody>
              {[5, 4, 3, 2, 1].map((n) => (
                <tr key={n}>
                  <th scope="row" className="text-left font-normal py-1 pr-3 w-28">
                    <Link href={q({ sterne: starsFilter === n ? null : n })} className="hover:opacity-80" title="Kommentare filtern">
                      <Stars n={n} />
                    </Link>
                  </th>
                  <td className="py-1 w-full">
                    <div className="h-2.5 rounded-full bg-red" style={{ width: `${Math.max(2, (summary.distribution[n - 1] / maxDist) * 100)}%`, opacity: summary.distribution[n - 1] ? 1 : 0.2 }} aria-hidden />
                  </td>
                  <td className="py-1 pl-3 tabular-nums text-right">{summary.distribution[n - 1]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="nv-card p-5">
          <h2 className="nv-mono mb-4">Nach Kategorie</h2>
          {summary.byCategory.length === 0 ? (
            <p className="text-sm text-muted">Keine Daten im Zeitraum.</p>
          ) : (
            <table className="nv-table w-full">
              <thead>
                <tr>
                  <th>Kategorie</th>
                  <th className="text-right">Ø</th>
                  <th className="text-right">Anzahl</th>
                </tr>
              </thead>
              <tbody>
                {summary.byCategory.map((r) => (
                  <tr key={r.key}>
                    <td>{categoryLabel(r.key)}</td>
                    <td className="text-right tabular-nums">{r.average.toFixed(1)} ★</td>
                    <td className="text-right tabular-nums">{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="nv-card p-5">
        <h2 className="nv-mono mb-1">{access.isMod ? "Nach Teammitglied (betreut)" : "Deine Bewertungen"}</h2>
        <p className="text-xs text-muted mb-4">Gezählt wird, wer das Ticket zuletzt betreut hat. {access.isMod ? "Einzelwerte sieht nur Moderation/Leitung." : ""}</p>
        {people.length === 0 ? (
          <p className="text-sm text-muted">Keine Daten im Zeitraum.</p>
        ) : (
          <table className="nv-table w-full">
            <thead>
              <tr>
                <th>Teammitglied</th>
                <th className="text-right">Ø</th>
                <th className="text-right">Anzahl</th>
                <th className="text-right">1–2 ★</th>
              </tr>
            </thead>
            <tbody>
              {people.map((r) => (
                <tr key={r.key ?? "frei"}>
                  <td>{memberName(r.key)}</td>
                  <td className="text-right tabular-nums">{r.average.toFixed(1)} ★</td>
                  <td className="text-right tabular-nums">{r.count}</td>
                  <td className="text-right tabular-nums">{r.low}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="kommentare">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 id="kommentare" className="nv-mono">
            Kommentare{starsFilter ? ` · ${starsFilter} ★` : ""}
          </h2>
          {starsFilter && (
            <Link href={q({ sterne: null })} className="nv-btn nv-btn-quiet nv-btn-sm">
              Filter aufheben
            </Link>
          )}
        </div>
        {comments.length === 0 ? (
          <p className="text-sm text-muted">Keine Kommentare im Zeitraum.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {comments.map((t) => (
              <li key={t.id} className="nv-card p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Stars n={t.rating!} />
                  <span className="text-xs text-muted">{formatRelative(t.ratedAt!)}</span>
                </div>
                <p className="mt-2 whitespace-pre-line">„{t.ratingComment}“</p>
                <p className="text-xs text-muted mt-2">
                  <Link href={`/team/tickets/${t.id}`} className="nv-link">
                    {t.publicId}
                  </Link>{" "}
                  · {categoryLabel(t.category)}
                  {access.isMod || t.claimedById === user.id ? ` · ${memberName(t.claimedById)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
