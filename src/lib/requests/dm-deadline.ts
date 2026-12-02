/**
 * DMs geschlossen → Hinweis mit Frist, danach automatische Absage (nur Anträge).
 *
 * Discord lehnt Bot-DMs mit 50007 oder 50278 („no mutual guilds“) ab, wenn jemand DMs
 * für den Server ausgeschaltet hat – beides heißt hier „DMs zu“. Dann:
 *
 *  - Die Person bekommt einen Hinweis, den sie trotzdem sieht: privater Thread im
 *    Support-Kanal (die Erwähnung kommt auch bei geschlossenen DMs an, andere sehen
 *    nichts) + Hinweis im Portal. Darin: wie man DMs öffnet, Knopf „App hinzufügen“
 *    (dann kommen DMs immer an) und Knopf „DMs sind offen – jetzt prüfen“.
 *  - Während der Frist schickt der Server alle paar Minuten eine kurze Test-DM
 *    (instrumentation.ts). Klappt sie: Frist weg, liegengebliebene DMs gehen raus,
 *    Thread wird geschlossen.
 *  - Frist abgelaufen, DMs noch zu → offener Antrag wird automatisch abgelehnt
 *    (Ergebnis „DMs geschlossen“, OHNE Sperrfrist – sofort neu stellen geht).
 *  - Das Team kann den Hinweis pro Antrag einmal von Hand auslösen.
 *
 * Angepasst an das Support-Center:
 *  - Tickets: nur der Hinweis im Portal + Prüfen-Knopf, nie eine Frist oder Absage.
 *  - Kein „Gespräch“-Status: Abgelehnt werden kann jeder offene Antrag
 *    (eingereicht, in Prüfung, Rückfrage) – entschiedene nie.
 *  - Vom Discord gebannte Personen sehen keinen Thread auf dem Server → kein
 *    Thread, keine Frist (ein Entbannungsantrag wird nie wegen DMs abgelehnt).
 *  - Wer DMs im Portal selbst abgeschaltet hat, bekommt nichts davon.
 *
 * Frist: Einstellung „requests.dmDeadlineHours“ (Standard 2, 0 = aus).
 */
import type { RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10";
import type { RequestStatus, User } from "@prisma/client";
import { db } from "@/lib/db";
import { classifyDiscordError, getDiscordApi, type DiscordApi } from "@/lib/discord/client";
import { isTestDiscordId } from "@/lib/discord/outbox";
import { ids } from "@/lib/discord/interactions";

/** Solange eine Frist läuft: höchstens so oft eine Test-DM */
export const PROBE_EVERY_MS = 5 * 60_000;
/** Knopf „jetzt prüfen“: nicht öfter als alle … */
export const PROBE_BUTTON_MIN_MS = 20_000;
/** Liegengebliebene DMs der letzten … Tage werden nach dem Öffnen neu zugestellt */
export const REDELIVER_DAYS = 14;

export const OPEN_REQUEST: RequestStatus[] = ["SUBMITTED", "IN_REVIEW", "QUESTION"];
/** Automatisch abgelehnt wird jeder offene Antrag (hier gibt es kein „Gespräch“) */
export const REJECTABLE: RequestStatus[] = ["SUBMITTED", "IN_REVIEW", "QUESTION"];

export const DM_CLOSED_OUTCOME = { key: "dms_geschlossen", label: "Abgelehnt – DMs geschlossen", category: "REJECTED" as const };

export const dmCheckCustomId = (requestId: string) => ids.dmCheck(requestId);

const unix = (d: Date) => Math.floor(d.getTime() / 1000);
const hoursText = (h: number) => `${h} Stunde${h === 1 ? "" : "n"}`;

/** So öffnet man DMs für unseren Server (Discord-Text). */
export const HOW_TO_OPEN_DMS = [
  "• PC: Rechtsklick auf den Nordverkehr-Server → **Privatsphäre-Einstellungen** → **Direktnachrichten** einschalten",
  "• Handy: Servername antippen → **Mehr** (⋯) → **Privatsphäre-Einstellungen** → **Direktnachrichten** einschalten",
];

/** Hinweis im privaten Thread (rein, für Tests). */
export function dmNoticeMessage(p: {
  discordId: string;
  publicId: string;
  typeTitle: string;
  deadline: Date;
  appUrl: string;
  requestId: string;
  installUrl?: string | null;
}): RESTPostAPIChannelMessageJSONBody {
  const t = unix(p.deadline);
  return {
    content: [
      `<@${p.discordId}> Hey! Wir konnten dir keine Direktnachricht schicken – deine DMs sind zu.`,
      `Per DM sagen wir dir Bescheid, wenn sich bei deinem Antrag **${p.publicId}** (${p.typeTitle}) etwas tut: Rückfragen und die Entscheidung.`,
      "",
      "**So machst du deine DMs auf**",
      ...HOW_TO_OPEN_DMS,
      ...(p.installUrl ? ["• Oder ohne Einstellungen: unsere App mit „**App hinzufügen**“ zu deinen Apps hinzufügen – dann kommen unsere DMs immer an"] : []),
      "",
      `⏰ Sind deine DMs bis **<t:${t}:t>** (<t:${t}:R>) nicht offen, wird der Antrag automatisch abgelehnt. Danach kannst du ihn aber direkt neu stellen – ohne Sperrfrist.`,
      "Wenn du sie aufgemacht hast, drück einfach auf den Knopf. 👇",
    ].join("\n"),
    allowed_mentions: { users: [p.discordId] },
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 3, label: "DMs sind offen – jetzt prüfen", emoji: { name: "✅" }, custom_id: dmCheckCustomId(p.requestId) },
          ...(p.installUrl ? [{ type: 2, style: 5, label: "App hinzufügen", emoji: { name: "📲" }, url: p.installUrl }] : []),
          { type: 2, style: 5, label: "Zum Antrag", url: `${p.appUrl}/antraege/${p.requestId}` },
        ],
      },
    ],
  };
}

export const probeMessage = (): RESTPostAPIChannelMessageJSONBody => ({
  content: "✅ Deine DMs sind offen – danke! Nachrichten vom Nordverkehr-Support bekommst du ab jetzt wieder hier.",
});

export type DeadlineStep = "close" | "probe" | "wait";

/** Was ist bei einer laufenden Frist jetzt zu tun? (rein, für Tests) */
export function deadlineStep(r: { status: RequestStatus; dmDeadlineAt: Date }, lastProbeAt: Date | null, now: Date): DeadlineStep {
  if (!OPEN_REQUEST.includes(r.status)) return "close";
  if (now >= r.dmDeadlineAt) return "probe"; // letzter Versuch vor der Absage
  if (!lastProbeAt || now.getTime() - lastProbeAt.getTime() >= PROBE_EVERY_MS) return "probe";
  return "wait";
}

export interface NoticeCandidate {
  status: RequestStatus;
  isTest: boolean;
  discordId: string;
  dmOptOut: boolean;
  guildBanned: boolean;
  dmDeadlineAt: Date | null;
  dmNoticeAt: Date | null;
  dmNoticeManualAt: Date | null;
}

/** Darf der Hinweis jetzt gestartet werden? null = ja, sonst der Grund (rein, für Tests). */
export function noticeBlockReason(r: NoticeCandidate, mode: "auto" | "manual", hours: number): string | null {
  if (hours <= 0) return "Die Frist bei geschlossenen DMs ist ausgeschaltet (Verwaltung → Einstellungen → Anträge).";
  if (!OPEN_REQUEST.includes(r.status)) return "Der Antrag ist nicht mehr offen.";
  if (r.isTest || isTestDiscordId(r.discordId)) return "Testantrag – kein Hinweis.";
  if (r.dmOptOut) return "Die Person hat DMs im Portal selbst abgeschaltet.";
  if (r.guildBanned) return "Die Person ist vom Discord gebannt und sieht keinen Thread auf dem Server – der Hinweis steht nur im Portal.";
  if (r.dmDeadlineAt) return "Die Frist läuft schon.";
  if (mode === "manual" && r.dmNoticeManualAt) return "Den Hinweis hat das Team für diesen Antrag schon einmal ausgelöst.";
  if (mode === "auto" && r.dmNoticeAt) return "Der Hinweis wurde schon verschickt.";
  return null;
}

const requestSelect = {
  id: true,
  publicId: true,
  status: true,
  isTest: true,
  dmDeadlineAt: true,
  dmNoticeAt: true,
  dmNoticeManualAt: true,
  dmNoticeThreadId: true,
  type: { select: { title: true } },
  applicant: { select: { id: true, discordId: true, dmOptOut: true, guildBanned: true, dmProbeAt: true, dmClosedAt: true } },
} as const;

async function loadRequest(id: string) {
  return db.request.findUnique({ where: { id }, select: requestSelect });
}
type Req = NonNullable<Awaited<ReturnType<typeof loadRequest>>>;

async function settingsHours() {
  const { getSettings } = await import("@/lib/settings");
  return (await getSettings())["requests.dmDeadlineHours"];
}

async function appUrl() {
  const { publicEnv } = await import("@/lib/env");
  return publicEnv.appUrl;
}

/** Zeile im Discord-Log (falls eingerichtet). Fehler sind egal. */
async function log(text: string, requestId: string, tone: "default" | "warn" = "default") {
  const channelId = process.env.DISCORD_LOG_CHANNEL_ID;
  if (!channelId) return;
  try {
    const { enqueue } = await import("@/lib/discord/outbox-db");
    const { buildLogLine } = await import("@/lib/discord/messages");
    await enqueue({ type: "CHANNEL_MESSAGE", channelId, kind: "log", message: buildLogLine(text, { url: `${await appUrl()}/team/antraege/${requestId}`, tone }) });
  } catch (e) {
    console.error("[dm-deadline] Log", e);
  }
}

/**
 * Hinweis im privaten Thread + Frist starten. `auto` = nach gescheiterter DM,
 * `manual` = Team-Knopf (einmal pro Antrag).
 */
export async function startDmNotice(
  requestId: string,
  opts: { mode: "auto" } | { mode: "manual"; actorId: string; actorName: string },
  api: DiscordApi = getDiscordApi(),
  now = new Date(),
): Promise<{ ok: true; deadline: Date } | { ok: false; error: string }> {
  const hours = await settingsHours();
  const r = await loadRequest(requestId);
  if (!r) return { ok: false, error: "Antrag nicht gefunden." };
  const block = noticeBlockReason(
    {
      status: r.status,
      isTest: r.isTest,
      discordId: r.applicant.discordId,
      dmOptOut: r.applicant.dmOptOut,
      guildBanned: r.applicant.guildBanned,
      dmDeadlineAt: r.dmDeadlineAt,
      dmNoticeAt: r.dmNoticeAt,
      dmNoticeManualAt: r.dmNoticeManualAt,
    },
    opts.mode,
    hours,
  );
  if (block) return { ok: false, error: block };
  const channelId = process.env.DISCORD_TICKET_CHANNEL_ID;
  if (!channelId) return { ok: false, error: "Kein Support-Kanal eingerichtet (DISCORD_TICKET_CHANNEL_ID) – dort landet der Hinweis." };
  if (!api.createPrivateThread || !api.addThreadMember) return { ok: false, error: "Die Discord-Anbindung kann keine privaten Threads." };

  const deadline = new Date(now.getTime() + hours * 3_600_000);
  // Atomar reservieren: zwei gleichzeitige Auslöser starten nie zwei Hinweise
  const claimed = await db.request.updateMany({
    where: { id: r.id, dmDeadlineAt: null, ...(opts.mode === "manual" ? { dmNoticeManualAt: null } : { dmNoticeAt: null }) },
    data: { dmDeadlineAt: deadline, dmNoticeAt: now, ...(opts.mode === "manual" ? { dmNoticeManualAt: now } : {}) },
  });
  if (claimed.count !== 1) return { ok: false, error: "Der Hinweis läuft schon." };
  // Automatisch: die DM ist gerade gescheitert → nächster Versuch in ein paar Minuten. Von Hand: gleich prüfen.
  await db.user.update({ where: { id: r.applicant.id }, data: opts.mode === "auto" ? { dmProbeAt: now, dmClosedAt: now } : { dmProbeAt: null } });

  const { installUrlIfEnabled } = await import("@/lib/discord/app-install");
  let threadId: string | null = null;
  try {
    threadId = await api.createPrivateThread(channelId, `DMs öffnen · ${r.publicId}`, 1440);
    await api.addThreadMember(threadId, r.applicant.discordId);
    await api.postMessage(
      threadId,
      dmNoticeMessage({
        discordId: r.applicant.discordId,
        publicId: r.publicId,
        typeTitle: r.type.title,
        deadline,
        appUrl: await appUrl(),
        requestId: r.id,
        installUrl: await installUrlIfEnabled(),
      }),
    );
  } catch (err) {
    const e = classifyDiscordError(err);
    if (threadId) await api.closeThread?.(threadId).catch(() => {});
    // Zurücksetzen – ohne zugestellten Hinweis keine Frist (von Hand darf das Team es dann erneut versuchen)
    await db.request.update({
      where: { id: r.id },
      data: { dmDeadlineAt: null, dmNoticeAt: r.dmNoticeAt, ...(opts.mode === "manual" ? { dmNoticeManualAt: null } : {}) },
    });
    await log(`⚠️ **${r.publicId}**: Hinweis „DMs öffnen“ konnte nicht gepostet werden – ${e.message.slice(0, 200)}`, r.id, "warn");
    return { ok: false, error: `Discord hat den Hinweis nicht angenommen: ${e.message.slice(0, 160)}` };
  }
  await db.request.update({ where: { id: r.id }, data: { dmNoticeThreadId: threadId } });
  const { audit } = await import("@/lib/audit");
  await audit("request.dm_notice", {
    actorId: opts.mode === "manual" ? opts.actorId : null,
    targetType: "request",
    targetId: r.id,
    meta: { mode: opts.mode, deadline: deadline.toISOString() },
  });
  const by = opts.mode === "manual" ? `von ${opts.actorName}` : "automatisch";
  await log(`📭 **${r.publicId}** (${r.type.title}): DMs zu → Hinweis im privaten Thread (${by}). Frist bis <t:${unix(deadline)}:t>, danach automatische Absage.`, r.id);
  return { ok: true, deadline };
}

/** Test-DM. true = zugestellt, false = DMs (noch) zu. Wirft bei anderen Fehlern. */
async function probe(api: DiscordApi, discordId: string): Promise<boolean> {
  try {
    const ch = await api.openDm(discordId);
    await api.postMessage(ch, probeMessage());
    return true;
  } catch (err) {
    const e = classifyDiscordError(err);
    if (e.kind === "dm_closed") return false;
    throw e;
  }
}

/** Thread-Posts und Neuzustellung: im Timer sofort, bei Knöpfen nach der Antwort (Discord wartet nur 3 s). */
export type Later = (fn: () => Promise<void>) => void | Promise<void>;
const NOW: Later = (fn) => fn();

async function postAndClose(api: DiscordApi, threadId: string | null, text: string) {
  if (!threadId) return;
  await api.postMessage(threadId, { content: text, allowed_mentions: { parse: [] } }).catch(() => {});
  await api.closeThread?.(threadId).catch(() => {});
}

/**
 * DMs sind (wieder) offen: Merker weg, laufende Fristen dieser Person beenden,
 * Threads schließen und liegengebliebene DMs (Tickets und Anträge) neu zustellen.
 */
export async function resolveDmsOpen(userId: string, api: DiscordApi, now = new Date(), later: Later = NOW): Promise<{ redelivered: number; ended: number }> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, discordId: true } });
  if (!user) return { redelivered: 0, ended: 0 };
  await db.user.update({ where: { id: user.id }, data: { dmClosedAt: null } });

  const running = await db.request.findMany({ where: { applicantId: user.id, dmDeadlineAt: { not: null } }, select: { id: true, publicId: true, dmNoticeThreadId: true } });
  let ended = 0;
  for (const r of running) {
    const done = await db.request.updateMany({ where: { id: r.id, dmDeadlineAt: { not: null } }, data: { dmDeadlineAt: null } });
    if (done.count !== 1) continue;
    ended++;
    await later(() => postAndClose(api, r.dmNoticeThreadId, "✅ Danke, deine DMs sind offen – alles läuft normal weiter. Diesen Thread brauchst du nicht mehr."));
    await log(`📬 **${r.publicId}**: DMs jetzt offen – Frist beendet.`, r.id);
  }

  // Gescheiterte DMs wegen geschlossener DMs (letzte 14 Tage) noch einmal schicken – Erinnerungen nicht
  const since = new Date(now.getTime() - REDELIVER_DAYS * 86_400_000);
  const failed = await db.outboxJob.findMany({
    where: {
      type: "DM",
      status: "FAILED",
      createdAt: { gte: since },
      result: { path: ["dmClosed"], equals: "true" },
      payload: { path: ["discordUserId"], equals: user.discordId },
    },
    select: { id: true, payload: true, ticketMessageId: true, requestMessageId: true },
    take: 20,
  });
  const retry = failed.filter((j) => (j.payload as { purpose?: string }).purpose !== "ticket_reminder");
  if (retry.length) {
    await db.outboxJob.updateMany({ where: { id: { in: retry.map((j) => j.id) } }, data: { status: "PENDING", runAt: new Date(), attempts: 0, lockedAt: null, lastError: null } });
    const tm = retry.map((j) => j.ticketMessageId).filter((x): x is string => !!x);
    const rm = retry.map((j) => j.requestMessageId).filter((x): x is string => !!x);
    if (tm.length) await db.ticketMessage.updateMany({ where: { id: { in: tm } }, data: { deliveryStatus: "PENDING", deliveryError: null } });
    if (rm.length) await db.requestMessage.updateMany({ where: { id: { in: rm } }, data: { deliveryStatus: "PENDING", deliveryError: null } });
    const ids = retry.map((j) => j.id);
    await later(async () => {
      const { runOutbox } = await import("@/lib/discord/outbox-db");
      await runOutbox({ ids }).then(() => undefined).catch((e) => console.error("[dm-deadline] Neuzustellung", e));
    });
  }
  return { redelivered: retry.length, ended };
}

/** Frist abgelaufen, DMs noch zu → offenen Antrag automatisch ablehnen (ohne Sperrfrist). */
async function expire(api: DiscordApi, r: Req, hours: number, now: Date, later: Later) {
  const cleared = await db.request.updateMany({ where: { id: r.id, dmDeadlineAt: { not: null } }, data: { dmDeadlineAt: null } });
  if (cleared.count !== 1) return;
  const url = await appUrl();
  const reason = `Deine DMs waren nach ${hoursText(hours)} noch geschlossen – ohne DMs können wir dich nicht erreichen.`;
  const won = REJECTABLE.includes(r.status)
    ? await db.request.updateMany({
        where: { id: r.id, status: { in: REJECTABLE } },
        data: {
          status: "DECIDED",
          outcomeKey: DM_CLOSED_OUTCOME.key,
          outcomeLabel: DM_CLOSED_OUTCOME.label,
          outcomeCategory: DM_CLOSED_OUTCOME.category,
          decisionReason: reason,
          decidedAt: now,
          decidedById: null,
          approvedById: null,
        },
      })
    : { count: 0 };
  if (!won.count) {
    await later(() => postAndClose(api, r.dmNoticeThreadId, "ℹ️ Die Frist ist abgelaufen. Das Team meldet sich bei dir im Portal – mach am besten trotzdem deine DMs auf."));
    return;
  }
  // Offene Entscheidungsvorschläge sind damit erledigt. Keine Sperrfrist (Cooldown) – sofort neu stellen geht.
  await db.requestDecision.updateMany({ where: { requestId: r.id, status: "PENDING" }, data: { status: "SUPERSEDED" } });
  await db.requestMessage.create({
    data: {
      requestId: r.id,
      authorName: "System",
      kind: "SYSTEM",
      body: `Entscheidung: ${DM_CLOSED_OUTCOME.label}\n\nBegründung: ${reason}\n\nMach deine DMs auf (Rechtsklick auf den Nordverkehr-Server → Privatsphäre-Einstellungen → Direktnachrichten) oder füg unsere App zu deinen Apps hinzu – dann kannst du den Antrag direkt neu stellen, ohne Sperrfrist.`,
      deliveryStatus: "NOT_SENT",
    },
  });
  const { audit } = await import("@/lib/audit");
  await audit("request.dm_auto_reject", { actorId: null, targetType: "request", targetId: r.id, meta: { hours } });
  await later(() =>
    postAndClose(
      api,
      r.dmNoticeThreadId,
      `❌ Deine DMs waren nach ${hoursText(hours)} noch zu – deshalb wurde der Antrag **${r.publicId}** automatisch abgelehnt.\nKein Drama: Mach deine DMs auf und stell ihn einfach neu (keine Sperrfrist): ${url}/antraege`,
    ),
  );
  await log(`⏰ **${r.publicId}** (${r.type.title}): DMs nach ${hoursText(hours)} noch zu → automatisch abgelehnt (ohne Sperrfrist).`, r.id, "warn");
}

type StepResult = "open" | "closed" | "expired" | "ended" | "waiting";

/** Eine laufende Frist bearbeiten. `force` = sofort prüfen (Knopf). */
async function step(api: DiscordApi, r: Req, hours: number, now: Date, force: boolean, later: Later): Promise<StepResult> {
  if (!r.dmDeadlineAt) return "ended";
  const next = force ? (OPEN_REQUEST.includes(r.status) ? "probe" : "close") : deadlineStep({ status: r.status, dmDeadlineAt: r.dmDeadlineAt }, r.applicant.dmProbeAt, now);
  if (next === "wait") return "waiting";
  if (next === "close") {
    // Zurückgezogen oder vom Team entschieden → Frist und Thread beenden
    await db.request.update({ where: { id: r.id }, data: { dmDeadlineAt: null } });
    await later(() => postAndClose(api, r.dmNoticeThreadId, "ℹ️ Dein Antrag ist abgeschlossen – dieser Thread wird geschlossen."));
    return "ended";
  }
  await db.user.update({ where: { id: r.applicant.id }, data: { dmProbeAt: now } });
  if (await probe(api, r.applicant.discordId)) {
    await resolveDmsOpen(r.applicant.id, api, now, later);
    return "open";
  }
  await db.user.update({ where: { id: r.applicant.id }, data: { dmClosedAt: now } });
  if (now >= r.dmDeadlineAt) {
    await expire(api, r, hours, now, later);
    return "expired";
  }
  return "closed";
}

/** Timer (jede Minute): alle laufenden Fristen – pro Person höchstens eine Test-DM. */
export async function runDmDeadlines(api: DiscordApi = getDiscordApi(), now = new Date()): Promise<number> {
  const due = await db.request.findMany({ where: { dmDeadlineAt: { not: null } }, select: requestSelect, orderBy: { dmDeadlineAt: "asc" }, take: 50 });
  if (!due.length) return 0;
  const hours = await settingsHours();
  const probed = new Map<string, StepResult>();
  let n = 0;
  for (const r of due) {
    try {
      const seen = probed.get(r.applicant.id);
      if (seen === "open") continue; // schon aufgelöst (alle Fristen der Person beendet)
      // Gleiche Person schon geprüft und DMs zu: nur noch abgelaufene Fristen bearbeiten
      if (seen === "closed" || seen === "expired") {
        if (now >= r.dmDeadlineAt! && OPEN_REQUEST.includes(r.status)) {
          await expire(api, r, hours, now, NOW);
          n++;
        }
        continue;
      }
      const res = await step(api, r, hours, now, false, NOW);
      if (res !== "waiting" && res !== "ended") probed.set(r.applicant.id, res);
      if (res !== "waiting" && res !== "closed") n++;
    } catch (e) {
      console.error("[dm-deadline]", r.publicId, e);
    }
  }
  return n;
}

/**
 * „DMs sind offen – jetzt prüfen“ (Portal oder Discord-Thread). Nur für die eigene Person.
 * Mit `requestId` (Thread-Knopf) muss der Antrag der Person gehören.
 */
export async function checkDmNow(
  userId: string,
  opts: { requestId?: string; later?: Later; api?: DiscordApi; now?: Date } = {},
): Promise<{ ok: boolean; message: string }> {
  const now = opts.now ?? new Date();
  const later = opts.later ?? NOW;
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, discordId: true, dmOptOut: true, dmProbeAt: true, dmClosedAt: true, guildBanned: true, isTest: true } });
  if (!user) return { ok: false, message: "Konto nicht gefunden." };
  if (opts.requestId) {
    const own = await db.request.findFirst({ where: { id: opts.requestId, applicantId: user.id }, select: { id: true } });
    if (!own) return { ok: false, message: "Das ist nicht dein Antrag." };
  }
  if (user.dmOptOut) return { ok: false, message: "Du hast DMs vom Support unter „Konto“ selbst abgeschaltet – schalte sie dort zuerst wieder ein." };
  if (user.isTest || isTestDiscordId(user.discordId)) return { ok: true, message: "Testkonto – keine echte Prüfung." };
  if (user.dmProbeAt && now.getTime() - user.dmProbeAt.getTime() < PROBE_BUTTON_MIN_MS) return { ok: false, message: "Gerade eben geprüft – versuch es in ein paar Sekunden noch mal." };
  const running = await db.request.findMany({ where: { applicantId: user.id, dmDeadlineAt: { not: null } }, select: requestSelect });
  if (!user.dmClosedAt && !running.length) return { ok: true, message: "Alles gut – unsere letzte DM an dich ist angekommen." };

  const api = opts.api ?? getDiscordApi();
  await db.user.update({ where: { id: user.id }, data: { dmProbeAt: now } });
  try {
    if (await probe(api, user.discordId)) {
      const r = await resolveDmsOpen(user.id, api, now, later);
      const { audit } = await import("@/lib/audit");
      await audit("user.dm_open", { actorId: user.id, targetType: "user", targetId: user.id, meta: { redelivered: r.redelivered, ended: r.ended } });
      return {
        ok: true,
        message: `✅ Passt – deine DMs sind offen. Du hast gerade eine DM von uns bekommen.${r.redelivered ? ` ${r.redelivered} liegengebliebene Nachricht${r.redelivered === 1 ? " kommt" : "en kommen"} jetzt nach.` : ""}`,
      };
    }
  } catch (e) {
    console.error("[dm-deadline] Prüfung", e);
    return { ok: false, message: "Discord hat gerade nicht geantwortet – versuch es gleich noch mal." };
  }
  await db.user.update({ where: { id: user.id }, data: { dmClosedAt: now } });
  // Abgelaufene Fristen gleich mit erledigen
  const hours = await settingsHours();
  let expired = 0;
  for (const r of running) {
    if (r.dmDeadlineAt && now >= r.dmDeadlineAt && OPEN_REQUEST.includes(r.status)) {
      await expire(api, r, hours, now, later);
      expired++;
    }
  }
  if (expired) return { ok: false, message: "❌ Die Frist ist leider abgelaufen – der Antrag wurde abgelehnt. Mach deine DMs auf und stell ihn einfach neu (ohne Sperrfrist)." };
  return {
    ok: false,
    message: user.guildBanned
      ? "❌ Wir erreichen dich noch nicht per DM. Füg unsere App mit „App hinzufügen“ zu deinen Apps hinzu und drück dann noch mal."
      : "❌ Deine DMs sind noch zu. Rechtsklick auf den Nordverkehr-Server → Privatsphäre-Einstellungen → „Direktnachrichten“ einschalten (oder „App hinzufügen“), dann noch mal drücken.",
  };
}

/** Für das Portal: Hinweis-Zustand der eingeloggten Person. */
export async function dmNoticeState(user: Pick<User, "id" | "dmClosedAt" | "dmOptOut">) {
  if (user.dmOptOut) return null;
  const running = await db.request.findMany({
    where: { applicantId: user.id, dmDeadlineAt: { not: null } },
    select: { id: true, publicId: true, dmDeadlineAt: true },
    orderBy: { dmDeadlineAt: "asc" },
  });
  if (!user.dmClosedAt && !running.length) return null;
  return { closedAt: user.dmClosedAt, deadlines: running.map((r) => ({ id: r.id, publicId: r.publicId, until: r.dmDeadlineAt! })) };
}
