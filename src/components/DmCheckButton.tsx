"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { checkMyDmsAction } from "@/app/actions/account";

/** „DMs sind offen – jetzt prüfen“: schickt eine Test-DM. Klappt sie, verschwindet der Hinweis. */
export function DmCheckButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="nv-btn nv-btn-primary nv-btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await checkMyDmsAction();
            setMsg(r.ok ? (r.message ?? null) : r.error);
            if (r.ok && r.data?.open) router.refresh();
          })
        }
      >
        {pending ? "Prüfe …" : "✅ DMs sind offen – jetzt prüfen"}
      </button>
      {msg && (
        <p className="basis-full text-sm" role="status">
          {msg}
        </p>
      )}
    </>
  );
}
