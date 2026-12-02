import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth/session";
import { LEVEL_LABEL } from "@/lib/auth/access";
import { Avatar, EmptyState, formatRelative } from "@/components/ui";
import { canSeeSanctions } from "@/lib/perms";
import { viewerOf } from "@/lib/tickets/service";

export const metadata: Metadata = { title: "Spieler-Akten" };

export default async function PlayersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { user, access } = await requireTeam();
  const viewer = viewerOf(user, access.teamLevel);
  const { q = "" } = await searchParams;
  const query = q.trim().slice(0, 60);
  const isDiscordId = /^\d{15,22}$/.test(query);
  const users = await db.user.findMany({
    where: query
      ? { OR: [{ username: { contains: query, mode: "insensitive" } }, { globalName: { contains: query, mode: "insensitive" } }, { discordId: query }] }
      : {},
    orderBy: { lastLoginAt: { sort: "desc", nulls: "last" } },
    take: 50,
    include: { _count: { select: { tickets: true, requests: true } } },
  });
  // Aktive Verwarnungen (bzw. alle aktiven Strafen für Moderation/Leitung) pro Person
  const now = new Date();
  const active = users.length
    ? await db.sanction.groupBy({
        by: ["subjectDiscordId"],
        where: {
          subjectDiscordId: { in: users.map((u) => u.discordId) },
          liftedAt: null,
          OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          ...(canSeeSanctions(viewer) ? {} : { kind: "WARNING" as const }),
        },
        _count: { _all: true },
      })
    : [];
  const activeOf = (discordId: string) => active.find((a) => a.subjectDiscordId === discordId)?._count._all ?? 0;
  return (
    <div>
      <p className="nv-label">Team // Spieler</p>
      <h1 className="nv-headline text-4xl mt-3">
        Spieler-<em>Akten</em>
      </h1>
      <p className="text-sm text-muted mt-2">Tickets, Verwarnungen, Notizen und Verlauf pro Person. Suche auch direkt nach einer Discord-ID – auch wenn die Person noch nie im Portal war.</p>
      <form className="mt-6 flex gap-2 max-w-xl" method="get">
        <label htmlFor="q" className="sr-only">
          Suche
        </label>
        <input id="q" name="q" defaultValue={query} className="nv-input" placeholder="Name, Benutzername oder Discord-ID" />
        <button type="submit" className="nv-btn nv-btn-primary nv-btn-sm">
          Suchen
        </button>
      </form>
      <div className="mt-6">
        {users.length === 0 && isDiscordId ? (
          <EmptyState title="Noch keine Akte zu dieser Discord-ID" action={<Link href={`/team/spieler/discord/${query}`} className="nv-btn nv-btn-primary nv-btn-sm">Akte öffnen</Link>}>
            Die Person war noch nie im Portal. Du kannst trotzdem eine Verwarnung eintragen oder die Akte mit ihrem Discord-Profil anlegen.
          </EmptyState>
        ) : users.length === 0 ? (
          <EmptyState title="Niemand gefunden">Nur Personen, die sich schon mal eingeloggt oder per Discord ein Ticket erstellt haben. Mit der Discord-ID findest du auch alle anderen.</EmptyState>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {users.map((u) => (
              <li key={u.id}>
                <Link href={`/team/spieler/${u.id}`} className="nv-card nv-card-hover p-3 flex items-center gap-3">
                  <Avatar discordId={u.discordId} avatar={u.avatar} size={36} />
                  <span className="flex-1 min-w-0">
                    <span className="font-medium block truncate">{u.globalName || u.username}</span>
                    <span className="text-xs text-muted">
                      @{u.username} · {u._count.tickets} Tickets · {u._count.requests} Anträge
                      {u.lastLoginAt ? ` · zuletzt ${formatRelative(u.lastLoginAt)}` : ""}
                    </span>
                  </span>
                  {u.teamLevel !== "NONE" && <span className="nv-pill nv-pill-red !text-[0.65rem]">{LEVEL_LABEL[u.teamLevel]}</span>}
                  {activeOf(u.discordId) > 0 && <span className="nv-pill nv-tone-warn !text-[0.65rem]">{activeOf(u.discordId)} aktiv</span>}
                  {u.guildBanned && <span className="nv-pill nv-tone-danger !text-[0.65rem]">gebannt</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
