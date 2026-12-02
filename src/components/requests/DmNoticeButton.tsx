"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { requestDmNoticeAction } from "@/app/actions/team-requests";

/** Team: Hinweis „DMs öffnen“ mit Frist auslösen – pro Antrag einmal. */
export function DmNoticeButton({ requestId, hours }: { requestId: string; hours: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const h = `${hours} Stunde${hours === 1 ? "" : "n"}`;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">
        Die Person wird in einem privaten Thread im Support-Kanal erwähnt und hat {h} Zeit, ihre DMs zu öffnen – sonst wird der Antrag automatisch abgelehnt
        (ohne Sperrfrist). Geht pro Antrag einmal.
      </p>
      <button
        type="button"
        className="nv-btn nv-btn-ghost nv-btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            if (!confirm(`Hinweis „DMs öffnen“ senden? Sind die DMs nach ${h} noch zu, wird der Antrag automatisch abgelehnt (ohne Sperrfrist).`)) return;
            const r = await requestDmNoticeAction(requestId);
            if (r.ok) router.refresh();
            else setError(r.error);
          })
        }
      >
        {pending ? "Wird gesendet …" : "📭 Hinweis „DMs öffnen“ senden"}
      </button>
      {error && <p className="nv-error text-sm">{error}</p>}
    </div>
  );
}
