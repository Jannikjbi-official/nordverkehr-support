"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { HandPointing } from "@phosphor-icons/react/ssr";
import { voteBugAction } from "@/app/actions/bugs";

/** „Betrifft mich auch“ – Login nötig; ohne Login führt der Knopf zum Login. */
export function BugVoteButton({ bugId, publicId, votes, voted, loggedIn, fixed, size = "md" }: { bugId: string; publicId: string; votes: number; voted: boolean; loggedIn: boolean; fixed: boolean; size?: "sm" | "md" }) {
  const [state, setState] = useState({ votes, voted });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cls = `nv-btn ${size === "sm" ? "nv-btn-sm" : ""} ${state.voted ? "nv-btn-primary" : "nv-btn-ghost"}`;
  const label = (
    <>
      <HandPointing size={size === "sm" ? 14 : 16} weight={state.voted ? "fill" : "regular"} aria-hidden />
      {state.voted ? "Betrifft mich auch ✓" : "Betrifft mich auch"}
      <span className="tabular-nums opacity-80">· {state.votes}</span>
    </>
  );
  if (!loggedIn) {
    return (
      <Link href={`/login?callbackUrl=${encodeURIComponent(`/bugs/${publicId}`)}`} className={cls} title="Zum Abstimmen mit Discord einloggen">
        {label}
      </Link>
    );
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        className={cls}
        aria-pressed={state.voted}
        disabled={pending || (fixed && !state.voted)}
        title={fixed && !state.voted ? "Schon behoben" : undefined}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await voteBugAction(bugId);
            if (!r.ok) setError(r.error);
            else if (r.data) setState(r.data);
          })
        }
      >
        {label}
      </button>
      {error && (
        <span className="nv-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
