import Link from "next/link";
import { DiscordLogo } from "@phosphor-icons/react/ssr";
import type { User } from "@prisma/client";
import { Notice, formatDayTime } from "@/components/ui";
import { DmCheckButton } from "@/components/DmCheckButton";
import { dmNoticeState } from "@/lib/requests/dm-deadline";
import { installUrlIfEnabled } from "@/lib/discord/app-install";

/**
 * Hinweis im Portal, wenn unsere DMs nicht ankommen (Discord 50007/50278) – den
 * sieht die Person auch bei geschlossenen DMs. Läuft bei einem Antrag eine Frist,
 * steht sie dabei. Verschwindet, sobald wieder eine DM ankommt.
 */
export async function DmClosedNotice({ user, className }: { user: Pick<User, "id" | "dmClosedAt" | "dmOptOut" | "guildBanned">; className?: string }) {
  const state = await dmNoticeState(user);
  if (!state) return null;
  const installUrl = await installUrlIfEnabled();
  const deadline = state.deadlines[0];
  return (
    <Notice
      tone={deadline ? "danger" : "warn"}
      icon={DiscordLogo}
      title={deadline ? "Bitte mach deine Discord-DMs auf!" : "Wir erreichen dich nicht per Discord-DM"}
      className={className}
    >
      <p>
        Unsere DMs kommen bei dir nicht an. Per DM sagen wir dir Bescheid, wenn sich bei deinem Ticket oder Antrag etwas tut – hier im Portal steht
        trotzdem alles.
      </p>
      {deadline && (
        <p className="mt-2">
          Sind deine DMs bis <strong>{formatDayTime(deadline.until)}</strong> nicht offen, wird dein Antrag{" "}
          <Link href={`/antraege/${deadline.id}`} className="underline">
            {deadline.publicId}
          </Link>{" "}
          automatisch abgelehnt. Danach kannst du ihn direkt neu stellen – ohne Sperrfrist. Auf Discord findest du dazu auch einen privaten Thread im
          Support-Kanal.
        </p>
      )}
      {(!user.guildBanned || installUrl) && <p className="mt-2 font-semibold text-fg">So machst du deine DMs auf</p>}
      <ul className="mt-1 list-disc pl-5 space-y-0.5 empty:hidden">
        {!user.guildBanned && (
          <>
            <li>PC: Rechtsklick auf den Nordverkehr-Server → Privatsphäre-Einstellungen → „Direktnachrichten“ einschalten</li>
            <li>Handy: Servername antippen → Mehr (⋯) → Privatsphäre-Einstellungen → „Direktnachrichten“ einschalten</li>
          </>
        )}
        {installUrl && <li>{user.guildBanned ? "Füg" : "Oder ohne Einstellungen: füg"} unsere App mit „App hinzufügen“ zu deinen Apps hinzu – dann kommen unsere DMs immer an.</li>}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <DmCheckButton />
        {installUrl && (
          <a href={installUrl} target="_blank" rel="noopener noreferrer" className="nv-btn nv-btn-ghost nv-btn-sm">
            📲 App hinzufügen
          </a>
        )}
      </div>
    </Notice>
  );
}
