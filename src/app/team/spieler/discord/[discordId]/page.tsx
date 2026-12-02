import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth/session";
import { canIssueSanction, canSeeSanctions, visibleSanctionKinds } from "@/lib/perms";
import { viewerOf } from "@/lib/tickets/service";
import { listTeamMembers } from "@/lib/team/queries";
import { formatDay } from "@/components/ui";
import { snowflakeToDate } from "@/lib/discord/snowflake";
import { CreateFileButton, SanctionForm } from "@/components/team/PlayerForms";
import { SanctionList } from "@/components/team/PlayerFile";

export const metadata: Metadata = { title: "Spieler-Akte (Discord-ID)" };

/** Akte für eine Discord-ID ohne Portal-Konto: Verwarnungen/Strafen, Konto anlegen */
export default async function DiscordIdFile({ params }: { params: Promise<{ discordId: string }> }) {
  const { discordId } = await params;
  if (!/^\d{15,22}$/.test(discordId)) notFound();
  const { user, access } = await requireTeam();
  const existing = await db.user.findUnique({ where: { discordId }, select: { id: true } });
  if (existing) redirect(`/team/spieler/${existing.id}`);
  const viewer = viewerOf(user, access.teamLevel);
  const kinds = discordId === user.discordId ? [] : visibleSanctionKinds(viewer);
  const [sanctions, members] = await Promise.all([
    kinds.length ? db.sanction.findMany({ where: { subjectDiscordId: discordId, kind: { in: kinds } }, orderBy: { startsAt: "desc" } }) : Promise.resolve([]),
    listTeamMembers(),
  ]);

  return (
    <div className="space-y-8">
      <Link href="/team/spieler" className="nv-btn nv-btn-quiet nv-btn-sm">
        <ArrowLeft size={14} aria-hidden /> Alle Spieler
      </Link>
      <div>
        <p className="nv-label">Team // Spieler-Akte</p>
        <h1 className="nv-headline text-4xl mt-2 font-mono break-all">{discordId}</h1>
        <p className="text-sm text-muted mt-1">Noch nie im Portal · Discord-Konto erstellt am {formatDay(snowflakeToDate(discordId))}</p>
      </div>
      <div className="nv-card p-5 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-fg-2 max-w-xl">Für Notizen und den vollen Verlauf das Discord-Profil holen und eine Akte anlegen. Verwarnungen gehen auch ohne – sie hängen an der Discord-ID und erscheinen später automatisch in der Akte.</p>
        <CreateFileButton discordId={discordId} />
      </div>
      {kinds.length > 0 && (
        <section aria-labelledby="strafen" className="nv-card p-5">
          <h2 id="strafen" className="nv-mono mb-3">
            {canSeeSanctions(viewer) ? "Verwarnungen & Strafen" : "Verwarnungen"}
          </h2>
          <SanctionList sanctions={sanctions} canLift={(k) => canIssueSanction(viewer, k)} ticketLabels={{}} />
          <SanctionForm
            subjectDiscordId={discordId}
            kinds={kinds.filter((k) => canIssueSanction(viewer, k))}
            label={canSeeSanctions(viewer) ? "Verwarnung/Strafe eintragen" : "Verwarnung eintragen"}
            team={members.map((m) => ({ id: m.id, name: m.globalName || m.username }))}
          />
        </section>
      )}
    </div>
  );
}
