import { timingSafeEqual } from "node:crypto";

/** Externer Scheduler oder Aufruf von Hand: `Authorization: Bearer <CRON_SECRET>`. */
export function isAuthorizedCron(req: Request): boolean {
  return bearerMatches(req, process.env.CRON_SECRET);
}

/** `Authorization: Bearer <secret>`, zeitkonstant verglichen. Ohne Secret immer false. */
export function bearerMatches(req: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Zeitbudget innerhalb von `maxDuration` (Sicherheitsabstand für das Antworten). */
export function deadlineIn(seconds: number, start = Date.now()) {
  const end = start + seconds * 1000;
  return { end, left: () => end - Date.now(), passed: () => Date.now() >= end };
}
