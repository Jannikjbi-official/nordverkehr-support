import type { Metadata } from "next";
import Link from "next/link";
import type { BugStatus, Prisma } from "@prisma/client";
import { Bug, ChatCircleDots } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { BUG_SORTS, BUG_STATUSES, BUG_STATUS_LABEL, BUG_STATUS_TONE, isBugStatus, parseBugSort } from "@/lib/bugs/model";
import { PUBLIC_BUG_SELECT } from "@/lib/bugs/service";
import { Container, EmptyState, PageHero, formatRelative } from "@/components/ui";
import { BugVoteButton } from "@/components/bugs/BugVoteButton";

export const metadata: Metadata = {
  title: "Bug-Tracker",
  description: "Bekannte Fehler auf Nordverkehr – mit Status. Betrifft dich auch? Ein Klick reicht.",
};

const FILTERS: { key: string; label: string }[] = [{ key: "offen", label: "Offen" }, ...BUG_STATUSES.map((s) => ({ key: s, label: BUG_STATUS_LABEL[s] })), { key: "alle", label: "Alle" }];

export default async function BugsPage({ searchParams }: { searchParams: Promise<{ status?: string; sort?: string; q?: string }> }) {
  const sp = await searchParams;
  const filter: string = sp.status === "alle" || isBugStatus(sp.status) ? sp.status : "offen";
  const sort = parseBugSort(sp.sort);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const user = await getCurrentUser();

  const where: Prisma.BugReportWhereInput = {
    hidden: false,
    ...(filter === "offen" ? { status: { not: "FIXED" as BugStatus } } : filter === "alle" ? {} : { status: filter as BugStatus }),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }, { publicId: { equals: q.toUpperCase() } }] } : {}),
  };
  const orderBy: Prisma.BugReportOrderByWithRelationInput[] =
    sort === "neu" ? [{ createdAt: "desc" }] : sort === "aktualisiert" ? [{ updatedAt: "desc" }] : [{ votesCount: "desc" }, { updatedAt: "desc" }];
  const [bugs, counts] = await Promise.all([
    db.bugReport.findMany({ where, orderBy, take: 100, select: PUBLIC_BUG_SELECT }),
    db.bugReport.groupBy({ by: ["status"], where: { hidden: false }, _count: { _all: true } }),
  ]);
  const votes = user && bugs.length ? await db.bugVote.findMany({ where: { userId: user.id, bugId: { in: bugs.map((b) => b.id) } }, select: { bugId: true } }) : [];
  const voted = new Set(votes.map((v) => v.bugId));
  const countOf = (s: BugStatus) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const href = (o: { status?: string; sort?: string }) => {
    const p = new URLSearchParams();
    const st = o.status ?? filter;
    const so = o.sort ?? sort;
    if (st !== "offen") p.set("status", st);
    if (so !== "stimmen") p.set("sort", so);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/bugs?${s}` : "/bugs";
  };

  return (
    <>
      <PageHero label="Bugs // Öffentlich" title="Bekannte" emphasis="Fehler." compact>
        Was wir schon wissen – und wie weit wir sind. Betrifft dich ein Fehler auch? Dann klick auf „Betrifft mich auch“, so sehen wir, was am meisten stört. Neuer Fehler?{" "}
        <Link href="/tickets/neu?kategorie=bug" className="nv-link">
          Bug melden
        </Link>
        .
      </PageHero>
      <Container>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          {BUG_STATUSES.map((s) => (
            <Link key={s} href={href({ status: s })} className="nv-card nv-card-hover p-4">
              <span className={`nv-pill nv-tone-${BUG_STATUS_TONE[s]}`}>{BUG_STATUS_LABEL[s]}</span>
              <span className="block font-display text-3xl mt-3 tabular-nums">{countOf(s)}</span>
            </Link>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Status" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <Link key={f.key} href={href({ status: f.key })} aria-current={f.key === filter ? "page" : undefined} className={`nv-btn nv-btn-sm ${f.key === filter ? "nv-btn-primary" : "nv-btn-ghost"}`}>
                {f.label}
              </Link>
            ))}
          </nav>
          <form method="get" className="flex gap-2" role="search">
            {filter !== "offen" && <input type="hidden" name="status" value={filter} />}
            {sort !== "stimmen" && <input type="hidden" name="sort" value={sort} />}
            <label htmlFor="bug-q" className="sr-only">
              Bugs durchsuchen
            </label>
            <input id="bug-q" name="q" defaultValue={q} className="nv-input !py-1.5 text-sm w-52" placeholder="Suchen …" />
          </form>
        </div>
        <nav aria-label="Sortierung" className="mt-3 flex flex-wrap gap-3 text-sm">
          {BUG_SORTS.map((s) => (
            <Link key={s.key} href={href({ sort: s.key })} aria-current={s.key === sort ? "page" : undefined} className={s.key === sort ? "text-fg font-medium" : "text-muted hover:text-fg"}>
              {s.label}
            </Link>
          ))}
        </nav>

        <div className="mt-6">
          {bugs.length === 0 ? (
            <EmptyState icon={Bug} title={q ? "Nichts gefunden" : "Gerade nichts eingetragen"}>
              {q ? "Versuch einen anderen Suchbegriff." : "Hier stehen Fehler, sobald das Team sie aus den Meldungen übernommen hat."}
            </EmptyState>
          ) : (
            <ul className="grid gap-3">
              {bugs.map((b) => (
                <li key={b.id} className="nv-card p-5 flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`nv-pill nv-tone-${BUG_STATUS_TONE[b.status]}`}>{BUG_STATUS_LABEL[b.status]}</span>
                      {b.area && <span className="nv-pill nv-tone-muted">{b.area}</span>}
                      <span className="nv-mono !text-[0.65rem]">{b.publicId}</span>
                    </div>
                    <h2 className="font-semibold text-lg mt-2">
                      <Link href={`/bugs/${b.publicId}`} className="hover:text-red-text">
                        {b.title}
                      </Link>
                    </h2>
                    <p className="text-sm text-muted mt-1 line-clamp-2">{b.description.replace(/[#*_`>[\]]/g, "")}</p>
                    <p className="text-xs text-muted mt-2 flex flex-wrap items-center gap-x-2">
                      <span>aktualisiert {formatRelative(b.updatedAt)}</span>
                      {b._count.tickets > 0 && (
                        <span className="inline-flex items-center gap-1">
                          · <ChatCircleDots size={12} aria-hidden /> {b._count.tickets} {b._count.tickets === 1 ? "Meldung" : "Meldungen"}
                        </span>
                      )}
                    </p>
                  </div>
                  <BugVoteButton bugId={b.id} publicId={b.publicId} votes={b.votesCount} voted={voted.has(b.id)} loggedIn={!!user} fixed={b.status === "FIXED"} size="sm" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Container>
    </>
  );
}
