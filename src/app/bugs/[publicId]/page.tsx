import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { BUG_STATUSES, BUG_STATUS_HINT, BUG_STATUS_LABEL, BUG_STATUS_TONE } from "@/lib/bugs/model";
import { PUBLIC_BUG_SELECT } from "@/lib/bugs/service";
import { Container, formatDay, formatRelative } from "@/components/ui";
import { Markdown } from "@/components/Markdown";
import { BugVoteButton } from "@/components/bugs/BugVoteButton";

const ID_RE = /^NVB-\d{4}-\d{1,5}$/i;
const load = (publicId: string) => db.bugReport.findFirst({ where: { publicId: publicId.toUpperCase(), hidden: false }, select: PUBLIC_BUG_SELECT });

export async function generateMetadata({ params }: { params: Promise<{ publicId: string }> }): Promise<Metadata> {
  const { publicId } = await params;
  const b = ID_RE.test(publicId) ? await load(publicId) : null;
  return { title: b ? `${b.title} · Bug-Tracker` : "Bug-Tracker" };
}

export default async function BugPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  if (!ID_RE.test(publicId)) notFound();
  const b = await load(publicId);
  if (!b) notFound();
  const user = await getCurrentUser();
  const [vote, ownReport] = user
    ? await Promise.all([
        db.bugVote.findUnique({ where: { bugId_userId: { bugId: b.id, userId: user.id } }, select: { id: true } }),
        db.ticket.findFirst({ where: { bugId: b.id, creatorId: user.id }, select: { id: true, publicId: true } }),
      ])
    : [null, null];
  const step = BUG_STATUSES.indexOf(b.status);

  return (
    <Container className="pt-32 sm:pt-36 max-w-3xl">
      <Link href="/bugs" className="nv-btn nv-btn-quiet nv-btn-sm">
        <ArrowLeft size={14} aria-hidden /> Bug-Tracker
      </Link>
      <p className="nv-label mt-6">
        {b.publicId}
        {b.area ? ` // ${b.area}` : ""}
      </p>
      <h1 className="nv-headline text-3xl sm:text-4xl mt-3 break-words">{b.title}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className={`nv-pill nv-tone-${BUG_STATUS_TONE[b.status]}`}>{BUG_STATUS_LABEL[b.status]}</span>
        <span className="text-sm text-muted">
          eingetragen {formatDay(b.createdAt)} · aktualisiert {formatRelative(b.updatedAt)}
          {b._count.tickets > 0 ? ` · ${b._count.tickets} ${b._count.tickets === 1 ? "Meldung" : "Meldungen"}` : ""}
        </span>
      </div>

      <ol className="mt-8 grid grid-cols-4 gap-2" aria-label="Fortschritt">
        {BUG_STATUSES.map((s, k) => (
          <li key={s} aria-current={k === step ? "step" : undefined}>
            <div className={`h-1.5 rounded-full ${k <= step ? "bg-red" : "bg-[color:var(--nv-faint)] opacity-40"}`} aria-hidden />
            <p className={`text-xs mt-2 ${k === step ? "text-fg font-medium" : "text-muted"}`}>{BUG_STATUS_LABEL[s]}</p>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted mt-3">{BUG_STATUS_HINT[b.status]}</p>

      {b.statusNote && (
        <div className="nv-card p-4 mt-6 text-sm">
          <p className="nv-mono mb-1">Hinweis vom Team</p>
          <p className="whitespace-pre-line">{b.statusNote}</p>
        </div>
      )}

      <Markdown source={b.description} className="mt-8" />

      <div className="mt-8 nv-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="text-sm">
          <p className="font-semibold">Betrifft dich das auch?</p>
          <p className="text-muted">{b.status === "FIXED" ? "Der Fehler ist behoben. Tritt er trotzdem wieder auf, melde ihn bitte neu." : "Ein Klick reicht – so sehen wir, was am meisten stört."}</p>
          {ownReport && (
            <p className="text-muted mt-1">
              Du hast den Fehler gemeldet:{" "}
              <Link href={`/tickets/${ownReport.id}`} className="nv-link">
                {ownReport.publicId}
              </Link>
            </p>
          )}
        </div>
        <BugVoteButton bugId={b.id} publicId={b.publicId} votes={b.votesCount} voted={!!vote} loggedIn={!!user} fixed={b.status === "FIXED"} />
      </div>
    </Container>
  );
}
