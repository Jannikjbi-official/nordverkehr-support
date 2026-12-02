/**
 * Integrationstest gegen ein echtes Postgres (eingebettet oder TEST_DATABASE_URL)
 * und eine gefälschte Discord-API. Prüft die Abläufe Ende-zu-Ende über die
 * Services – inkl. der echten Prisma-Filter für Sichtbarkeit.
 *
 *   npm run test:integration
 */
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "./postgres";
import type { DiscordApi } from "@/lib/discord/client";

let testDb: TestDatabase;
type Mods = {
  db: typeof import("@/lib/db").db;
  tickets: typeof import("@/lib/tickets/service");
  requests: typeof import("@/lib/requests/service");
  queries: typeof import("@/lib/team/queries");
  outbox: typeof import("@/lib/discord/outbox-db");
  client: typeof import("@/lib/discord/client");
  bugs: typeof import("@/lib/bugs/service");
  refunds: typeof import("@/lib/refunds/service");
};
let m: Mods;

// Gefälschte Discord-API: merkt sich alle Aufrufe
const calls: string[] = [];
let nextId = 5000;
/** Diese Discord-IDs haben DMs zu (Discord antwortet mit 50278) */
const closedDms = new Set<string>();
const fakeApi: DiscordApi = {
  getMember: async () => null,
  getBan: async () => null,
  openDm: async (u) => (calls.push(`dm:${u}`), `dm-${u}`),
  postMessage: async (ch) => {
    if (ch.startsWith("dm-") && closedDms.has(ch.slice(3))) {
      const { DiscordRequestError } = await import("@/lib/discord/client");
      throw new DiscordRequestError("Der Nutzer hat Direktnachrichten deaktiviert.", "dm_closed", 50278, 403);
    }
    const id = String(nextId++);
    calls.push(`post:${ch}:${id}`);
    return id;
  },
  editMessage: async () => {},
  deleteMessage: async () => {},
  createPrivateThread: async (channelId) => {
    const id = String(nextId++);
    calls.push(`thread:${channelId}:${id}`);
    return id;
  },
  addThreadMember: async (threadId, userId) => void calls.push(`member:${threadId}:${userId}`),
  closeThread: async (threadId) => void calls.push(`close:${threadId}`),
};

beforeAll(async () => {
  testDb = await startTestDatabase();
  const url = testDb.url;
  Object.assign(process.env, {
    DATABASE_URL: url,
    DISCORD_BOT_TOKEN: "test-token",
    DISCORD_GUILD_ID: "100000000000000000",
    DISCORD_TICKET_CHANNEL_ID: "200000000000000000",
    NEXT_PUBLIC_APP_URL: "https://support.example",
  });
  // Asynchron, damit die Event-Loop (und die Log-Ausgabe der DB) nicht blockiert
  await promisify(exec)("npx prisma db push --skip-generate", { env: { ...process.env, DATABASE_URL: url, CHECKPOINT_DISABLE: "1" }, timeout: 120_000 });
  m = {
    db: (await import("@/lib/db")).db,
    tickets: await import("@/lib/tickets/service"),
    requests: await import("@/lib/requests/service"),
    queries: await import("@/lib/team/queries"),
    outbox: await import("@/lib/discord/outbox-db"),
    client: await import("@/lib/discord/client"),
    bugs: await import("@/lib/bugs/service"),
    refunds: await import("@/lib/refunds/service"),
  };
  m.client.setDiscordApiForTests(fakeApi);
  const { ensureBaseData } = await import("@/lib/setup/base-seed");
  const { seedDemo } = await import("@/lib/setup/demo");
  await ensureBaseData(m.db);
  await seedDemo(m.db);
}, 240_000);

afterAll(async () => {
  await testDb?.stop((schema) => m.db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`));
  await m?.db.$disconnect().catch(() => {});
});

const user = (username: string) => m.db.user.findFirstOrThrow({ where: { username } });
const viewer = async (username: string) => {
  const u = await user(username);
  return { u, v: m.tickets.viewerOf(u, u.teamLevel) };
};

describe("Sichtbarkeit bei Beschwerden über Teammitglieder (echte Prisma-Filter)", () => {
  it("der beschuldigte Supporter sieht die Beschwerde nicht – auch nicht per Suche", async () => {
    const { v } = await viewer("jonas.support");
    const list = await m.queries.listTeamTickets(v, { status: "alle" });
    expect(list.map((t) => t.subject)).not.toContain("Beschwerde über Supporter");
    expect(list.length).toBeGreaterThan(0);
    const search = await m.queries.listTeamTickets(v, { status: "alle", q: "unfreundlich" });
    expect(search).toHaveLength(0);
  });

  it("Moderation (nicht beschuldigt) und Leitung sehen sie", async () => {
    for (const name of ["hanna.mod", "ole.leitung"]) {
      const { v } = await viewer(name);
      const list = await m.queries.listTeamTickets(v, { status: "alle" });
      expect(list.map((t) => t.subject)).toContain("Beschwerde über Supporter");
    }
  });

  it("direkter Aufruf per ID schlägt für den Beschuldigten fehl", async () => {
    const { v } = await viewer("jonas.support");
    const t = await m.db.ticket.findFirstOrThrow({ where: { subject: "Beschwerde über Supporter" } });
    await expect(m.tickets.loadTicketForTeam(v, t.id)).rejects.toThrow("nicht gefunden");
  });

  it("Moderation trägt einen Beschuldigten nach → dieser verliert sofort den Zugriff", async () => {
    const { u: hanna, v } = await viewer("hanna.mod");
    const kai = await user("kai.mod");
    const t = await m.db.ticket.findFirstOrThrow({ where: { subject: "VDM am Hafen" } });
    await m.tickets.updateTicketMeta({ viewer: v, actor: hanna, ticketId: t.id, accusedUserIds: [kai.id] });
    const { v: kaiV } = await viewer("kai.mod");
    await expect(m.tickets.loadTicketForTeam(kaiV, t.id)).rejects.toThrow();
    const jonas = await viewer("jonas.support");
    await expect(m.tickets.loadTicketForTeam(jonas.v, t.id)).rejects.toThrow(); // jetzt vertraulich → Support raus
  });
});

describe("Vier-Augen-Prinzip (Entbannung)", () => {
  it("Vorschlag der aussprechenden Moderatorin entscheidet nicht – eine andere Person muss zustimmen", async () => {
    const r = await m.db.request.findFirstOrThrow({ where: { type: { slug: "entbannung" } } });
    const hanna = await viewer("hanna.mod");
    const proposal = await m.requests.proposeDecision(hanna.v, hanna.u, r.id, "bewaehrung", "Einsicht gezeigt, auf Bewährung zurück.");
    expect(proposal.decided).toBe(false);
    // Eigener Vorschlag + Aussprechende: nicht bestätigbar
    await expect(m.requests.approveDecision(hanna.v, hanna.u, proposal.decisionId)).rejects.toThrow();
    // Support darf Entbannungen nicht einmal sehen
    const jonas = await viewer("jonas.support");
    await expect(m.requests.approveDecision(jonas.v, jonas.u, proposal.decisionId)).rejects.toThrow();
    expect((await m.db.request.findUniqueOrThrow({ where: { id: r.id } })).status).not.toBe("DECIDED");
    // Zweite Moderation stimmt zu → entschieden
    const kai = await viewer("kai.mod");
    await m.requests.approveDecision(kai.v, kai.u, proposal.decisionId);
    const after = await m.db.request.findUniqueOrThrow({ where: { id: r.id } });
    expect(after.status).toBe("DECIDED");
    expect(after.outcomeLabel).toBe("Aufgehoben auf Bewährung");
    expect(after.decidedById).toBe(hanna.u.id);
    expect(after.approvedById).toBe(kai.u.id);
    const audit = await m.db.auditLog.findFirst({ where: { action: "request.decide", targetId: r.id } });
    expect(audit?.meta).toMatchObject({ fourEyes: true });
  });

  it("auch ohne Vier-Augen-Pflicht entscheidet die aussprechende Person nie allein", async () => {
    await m.db.requestType.update({ where: { slug: "einspruch" }, data: { fourEyes: false } });
    const r = await m.db.request.findFirstOrThrow({ where: { type: { slug: "einspruch" } } }); // Strafe von Kai
    const kai = await viewer("kai.mod");
    const res = await m.requests.proposeDecision(kai.v, kai.u, r.id, "abgelehnt", "Clip zeigt die Reparatur nicht.");
    expect(res.decided).toBe(false);
    await m.db.requestType.update({ where: { slug: "einspruch" }, data: { fourEyes: true } });
  });
});

describe("Gebannte Spieler & Sperrfristen", () => {
  it("Gebannte können nur den Entbannungsantrag stellen – und nur einen offenen", async () => {
    const tjark = await user("tjark99");
    await expect(
      m.requests.submitRequest({ user: tjark, banned: true, typeSlug: "namensaenderung", answers: { current_name: "a", new_name: "b", reason: "c" }, honesty: false }),
    ).rejects.toThrow("Entbannungsantrag");
    const answers = { ingame_name: "Tjark", ban_ref: "BAN-1042", ban_type: "Temporärer Bann", ban_reason: "CL", own_view: "Neue Sicht der Dinge", why_lift: "Einsicht", future: "Besser" };
    const first = await m.requests.submitRequest({ user: tjark, banned: true, typeSlug: "entbannung", answers, honesty: true });
    expect(first.request.issuedByDiscordId).toBe((await user("hanna.mod")).discordId); // über Ban-ID zugeordnet
    await expect(m.requests.submitRequest({ user: tjark, banned: true, typeSlug: "entbannung", answers: { ...answers, own_view: "Noch ein Versuch mit ganz anderem Text" }, honesty: true })).rejects.toThrow("offenen Antrag");
  });

  it("Ehrlichkeits-Bestätigung ist Pflicht", async () => {
    const mia = await user("mia.elbe");
    await expect(
      m.requests.submitRequest({ user: mia, banned: false, typeSlug: "rueckerstattung", answers: { ingame_name: "Mia", date: "2026-11-10", time: "20:00", lost: "5000 $", how: "Bug", evidence: "https://medal.tv/x" }, honesty: false }),
    ).rejects.toThrow("ehrlich");
  });

  it("Ablehnung setzt die Sperrfrist der Antragsart", async () => {
    const mia = await user("mia.elbe");
    const { request } = await m.requests.submitRequest({ user: mia, banned: false, typeSlug: "namensaenderung", answers: { current_name: "Mia Hansen", new_name: "Mia Petersen", reason: "Heirat" }, honesty: false });
    const jonas = await viewer("jonas.support");
    const r = await m.requests.proposeDecision(jonas.v, jonas.u, request.id, "abgelehnt", "Die Heirat ist im RP nicht nachvollziehbar.");
    expect(r.decided).toBe(true);
    const type = await m.db.requestType.findUniqueOrThrow({ where: { slug: "namensaenderung" } });
    const elig = await m.requests.eligibilityFor(mia, type, false);
    expect(elig.ok).toBe(false);
    expect(elig.ok === false && elig.reason).toContain("Sperrfrist");
  });

  it("Angenommene Namensänderung: Bescheid als PDF nur für Antragsteller/Team, Prüfcode gültig", async () => {
    const lena = await m.db.user.create({ data: { discordId: "666666666666666666", username: "lena", globalName: "Lena", discordCreatedAt: new Date(), inGuild: true } });
    const { request } = await m.requests.submitRequest({ user: lena, banned: false, typeSlug: "namensaenderung", answers: { current_name: "Lena Brandt", new_name: "Lena Ahrens", reason: "Heirat im RP mit Tom Ahrens." }, honesty: false });
    const jonas = await viewer("jonas.support");
    const r = await m.requests.proposeDecision(jonas.v, jonas.u, request.id, "angenommen", "Passt, Heirat ist im RP belegt.");
    expect(r.decided).toBe(true);
    const cert = await import("@/lib/requests/certificate-db");
    const { verificationCode } = await import("@/lib/requests/certificate");
    const asPlayer = await cert.certificatePdfFor(request.id, lena, { userId: lena.id, discordId: lena.discordId, teamLevel: "NONE" });
    expect(asPlayer && Buffer.from(asPlayer.pdf.slice(0, 5)).toString()).toBe("%PDF-");
    const mia = await user("mia.elbe");
    expect(await cert.certificatePdfFor(request.id, mia, { userId: mia.id, discordId: mia.discordId, teamLevel: "NONE" })).toBeNull();
    expect(await cert.certificatePdfFor(request.id, jonas.u, jonas.v)).not.toBeNull();
    const msgs = await m.db.requestMessage.findMany({ where: { requestId: request.id, kind: "SYSTEM" } });
    expect(msgs.some((x) => x.body.includes("Rathaus"))).toBe(true);
    const ok = await cert.verifyCertificate(request.publicId.toLowerCase(), verificationCode(request.id).toLowerCase());
    expect(ok).toMatchObject({ ok: true, currentName: "Lena Brandt", newName: "Lena Ahrens" });
    expect(await cert.verifyCertificate(request.publicId, "AAAAA-AAAAA")).toEqual({ ok: false });
  });
});

describe("Tickets: Web + DM (ohne Discord-Threads)", () => {
  it("Team-Antwort im Web geht per DM raus, nichts landet in einem Thread", async () => {
    const player = await m.db.user.create({ data: { discordId: "555555555555555555", username: "echt", globalName: "Echter Spieler", discordCreatedAt: new Date() } });
    const { ticket } = await m.tickets.createTicket({ creator: player, category: "technik", subject: "Kein Ton", body: "Ich höre niemanden im Voice, seit heute.", fields: { area: "TeamSpeak / SaltyChat" }, source: "WEB" });
    calls.length = 0;
    const { u: hanna, v } = await viewer("hanna.mod");
    const { jobIds } = await m.tickets.addTeamMessage({ viewer: v, actor: hanna, ticketId: ticket.id, body: "Moin, ist SaltyChat aktiviert?" });
    await m.outbox.runOutbox({ ids: jobIds });
    expect(calls.some((c) => c.startsWith("dm:555555555555555555"))).toBe(true);
    expect(calls.some((c) => c.includes("thread"))).toBe(false);
    const msg = await m.db.ticketMessage.findFirstOrThrow({ where: { ticketId: ticket.id, kind: "TEAM" } });
    expect(msg.deliveryStatus).toBe("SENT");

    // Spieler antwortet im Portal → Ticket wieder in Bearbeitung
    await m.tickets.addPlayerMessage({ user: player, ticketId: ticket.id, body: "Ja, ist an. Geht trotzdem nicht." });
    const after = await m.db.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(after.status).toBe("IN_PROGRESS");
    expect(after.firstResponseAt).not.toBeNull();
  });

  it("Beschwerden über Teammitglieder sieht die beschuldigte Person nie", async () => {
    const player = await m.db.user.findFirstOrThrow({ where: { discordId: "555555555555555555" } });
    const ole = await user("ole.leitung");
    const { ticket } = await m.tickets.createTicket({
      creator: player,
      category: "teambeschwerde",
      subject: "Problem mit der Leitung",
      body: "Ich wurde ohne Grund aus dem Talk geworfen.",
      fields: { situation: "Im Discord", date: "2026-11-10", time: "20:00" },
      accusedUserIds: [ole.id],
      source: "WEB",
    });
    expect(ticket.sensitivity).toBe("TEAM_COMPLAINT");
    const { v } = await viewer("ole.leitung");
    await expect(m.tickets.loadTicketForTeam(v, ticket.id)).rejects.toThrow();
  });

  it("maximal offene Tickets pro Spieler", async () => {
    const player = await m.db.user.findFirstOrThrow({ where: { discordId: "555555555555555555" } });
    await m.tickets.createTicket({ creator: player, category: "sonstiges", subject: "Drittes Ticket", body: "Noch eine ganz andere Frage zum Server.", fields: {}, source: "WEB" });
    await expect(m.tickets.createTicket({ creator: player, category: "sonstiges", subject: "Viertes Ticket", body: "Und noch eine weitere, völlig neue Frage.", fields: {}, source: "WEB" })).rejects.toThrow("offene Tickets");
  });
});

describe("Bug-Tracker, Rückerstattung, Bewertung (neue Funktionen)", () => {
  const playerOf = async (discordId: string, username: string) =>
    m.db.user.upsert({ where: { discordId }, create: { discordId, username, discordCreatedAt: new Date("2020-01-01"), inGuild: true }, update: {} });

  it("Bug aus einem Ticket: öffentlich nur Team-Text, Abstimmung, Status-Hinweis im Ticket", async () => {
    const player = await playerOf("666666666666666666", "bugmelder");
    const voter = await playerOf("666666666666666667", "betroffen");
    const { ticket } = await m.tickets.createTicket({ creator: player, category: "bug", subject: "Tank leer nach Tanken", body: "Nach dem Tanken zeigt die Anzeige wieder leer an.", fields: { where: "Tankstelle Paleto", steps: "Tanken, losfahren" }, source: "WEB" });
    const { u: jonas, v } = await viewer("jonas.support");

    await expect(m.bugs.createBug(jonas, v, { title: "Tankanzeige", description: "Melder <@666666666666666666> sagt …", ticketId: ticket.id })).rejects.toThrow("Discord-ID");
    const bug = await m.bugs.createBug(jonas, v, { title: "Tankanzeige springt auf leer", description: "Nach dem Tanken zeigt die Anzeige wieder 0 % an.", ticketId: ticket.id });
    expect(bug.publicId).toMatch(/^NVB-\d{4}-\d{4}$/);
    expect((await m.db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).bugId).toBe(bug.id);

    // Öffentliche Auswahl enthält keine Ticket-Daten
    const pub = await m.db.bugReport.findUniqueOrThrow({ where: { id: bug.id }, select: m.bugs.PUBLIC_BUG_SELECT });
    expect(JSON.stringify(pub)).not.toContain("bugmelder");
    expect(pub._count.tickets).toBe(1);

    expect(await m.bugs.toggleBugVote(voter, bug.id)).toEqual({ voted: true, votes: 1 });
    expect(await m.bugs.toggleBugVote(player, bug.id)).toEqual({ voted: true, votes: 2 });
    expect(await m.bugs.toggleBugVote(voter, bug.id)).toEqual({ voted: false, votes: 1 });

    await m.bugs.updateBug(jonas, bug.id, { title: bug.title, description: bug.description, status: "FIXED" });
    const sys = await m.db.ticketMessage.findFirst({ where: { ticketId: ticket.id, kind: "SYSTEM", body: { contains: "Behoben" } } });
    expect(sys).not.toBeNull();
    // Behoben: keine neuen Stimmen mehr
    await expect(m.bugs.toggleBugVote(voter, bug.id)).rejects.toThrow("behoben");
  });

  it("Rückerstattung: nur Moderation sieht und entscheidet, Ergebnis im Ticket", async () => {
    const player = await playerOf("777777777777777777", "verlierer");
    const { ticket } = await m.tickets.createTicket({
      creator: player,
      category: "rueckerstattung",
      subject: "Items nach Neustart weg",
      body: "Nach dem Restart um 20 Uhr war mein Inventar leer.",
      fields: { lossType: "Items", what: "3× Reparaturkasten", date: "2026-12-01", time: "20:00", how: "Server-Neustart", evidence: "https://medal.tv/clips/abc", ingame: "Lars Petersen" },
      source: "WEB",
    });
    expect(ticket.sensitivity).toBe("MOD_ONLY");
    // Beweis-Link landet auch als Anhang
    expect(await m.db.attachment.count({ where: { ticketId: ticket.id, kind: "LINK" } })).toBe(1);

    const { u: jonas, v: vSupport } = await viewer("jonas.support");
    await expect(m.refunds.decideRefund(vSupport, jonas, ticket.id, { outcome: "APPROVED", granted: "x", reason: "passt so" })).rejects.toThrow();

    const { u: hanna, v } = await viewer("hanna.mod");
    await expect(m.refunds.decideRefund(v, hanna, ticket.id, { outcome: "APPROVED", granted: "", reason: "Clip eindeutig" })).rejects.toThrow("erstattet");
    await expect(m.refunds.completeRefund(v, hanna, ticket.id)).rejects.toThrow("genehmigt");
    await m.refunds.decideRefund(v, hanna, ticket.id, { outcome: "PARTIAL", granted: "2× Reparaturkasten", reason: "Im Clip sind nur zwei zu sehen." });
    const review = await m.db.refundReview.findUniqueOrThrow({ where: { ticketId: ticket.id } });
    expect(review.outcome).toBe("PARTIAL");
    expect(await m.db.ticketMessage.count({ where: { ticketId: ticket.id, kind: "SYSTEM", body: { contains: "Teilweise genehmigt" } } })).toBe(1);
    await m.refunds.completeRefund(v, hanna, ticket.id);
    await expect(m.refunds.decideRefund(v, hanna, ticket.id, { outcome: "REJECTED", reason: "doch nicht" })).rejects.toThrow("erledigt");
  });

  it("Bewertung erst nach dem Schließen, mit Kommentar", async () => {
    const player = await playerOf("888888888888888888", "bewerter");
    const { ticket } = await m.tickets.createTicket({ creator: player, category: "sonstiges", subject: "Kurze Frage", body: "Wann ist der nächste Server-Neustart?", fields: {}, source: "WEB" });
    await expect(m.tickets.rateTicket(player, ticket.id, 5)).rejects.toThrow("geschlossen");
    await m.tickets.closeByPlayer(player, ticket.id);
    await m.tickets.rateTicket(player, ticket.id, 2, "Hat lange gedauert");
    const t = await m.db.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(t.rating).toBe(2);
    expect(t.ratingComment).toBe("Hat lange gedauert");
  });
});

describe("Team-Übersicht für jannikjbi.de", () => {
  const playerOf = async (discordId: string, username: string) =>
    m.db.user.upsert({ where: { discordId }, create: { discordId, username, discordCreatedAt: new Date("2020-01-01"), inGuild: true }, update: {} });
  const call = async (auth?: string) => {
    const { GET } = await import("@/app/api/team-uebersicht/route");
    return GET(new Request("https://support.example/api/team-uebersicht", { headers: auth ? { authorization: auth } : {} }));
  };

  it("ohne Variable oder mit falschem Token: 404", async () => {
    delete process.env.TEAM_UEBERSICHT_TOKEN;
    expect((await call("Bearer irgendwas")).status).toBe(404);
    process.env.TEAM_UEBERSICHT_TOKEN = "geheimes-test-token-123";
    expect((await call()).status).toBe(404);
    expect((await call("Bearer falsch")).status).toBe(404);
    expect((await call("geheimes-test-token-123")).status).toBe(404);
  });

  it("mit Token: nur Zahlen, neue Tickets werden gezählt", async () => {
    process.env.TEAM_UEBERSICHT_TOKEN = "geheimes-test-token-123";
    const before = await call("Bearer geheimes-test-token-123");
    expect(before.status).toBe(200);
    expect(before.headers.get("cache-control")).toBe("no-store");
    const a = (await before.json()) as { portal: string; url: string; stand: string; punkte: { label: string; anzahl: number; href: string; aeltestesSeit: string | null; dringend: boolean }[] };
    expect(a.portal).toBe("NV-Support");
    expect(a.url).toBe("https://support.example");
    expect(a.punkte.map((p) => p.label)).toContain("Rückerstattungen zur Prüfung");
    for (const p of a.punkte) {
      expect(p.href.startsWith("https://support.example/team/")).toBe(true);
      expect(Object.keys(p).sort()).toEqual(["aeltestesSeit", "anzahl", "dringend", "href", "label"]);
      if (p.anzahl === 0) expect(p.aeltestesSeit).toBeNull();
    }

    const player = await playerOf("777777777777777777", "uebersicht");
    await m.tickets.createTicket({ creator: player, category: "sonstiges", subject: "Geheimer Betreff XYZ", body: "Inhalt, der nie in der Übersicht stehen darf.", fields: {}, source: "WEB" });
    const res = await call("Bearer geheimes-test-token-123");
    const text = await res.text();
    expect(text).not.toContain("Geheimer Betreff");
    expect(text).not.toContain("uebersicht");
    const b = JSON.parse(text) as typeof a;
    const label = "Neue Tickets ohne Antwort";
    expect(b.punkte.find((p) => p.label === label)!.anzahl).toBe(a.punkte.find((p) => p.label === label)!.anzahl + 1);
    delete process.env.TEAM_UEBERSICHT_TOKEN;
  });
});

describe("Beschwerde über Teammitglied (eigene Kategorie)", () => {
  const playerOf = async (discordId: string, username: string) =>
    m.db.user.upsert({ where: { discordId }, create: { discordId, username, discordCreatedAt: new Date("2020-01-01"), inGuild: true }, update: {} });
  const complain = async (discordId: string, accused: string[], extra: Record<string, unknown> = {}) => {
    const player = await playerOf(discordId, `beschwerde-${discordId.slice(-3)}`);
    const ids = await Promise.all(accused.map(async (u) => (await user(u)).id));
    const { ticket } = await m.tickets.createTicket({
      creator: player,
      category: "teambeschwerde",
      subject: "Unfaire Behandlung",
      body: `Fall ${discordId}: Ich wurde ohne Erklärung aus dem Support-Talk geworfen.`,
      fields: { situation: "Im Discord", date: "2026-12-01", time: "21:00", ...extra },
      accusedUserIds: ids,
      source: "WEB",
    });
    return ticket;
  };
  const sees = async (username: string, ticketId: string) => {
    const { v } = await viewer(username);
    const inList = (await m.queries.listTeamTickets(v, { status: "alle" })).some((t) => t.id === ticketId);
    const direct = await m.tickets.loadTicketForTeam(v, ticketId).then(() => true, () => false);
    expect(inList, `${username}: Liste und Einzelansicht gleich`).toBe(direct);
    return direct;
  };

  it("über Support: Moderation und Leitung, nie Support", async () => {
    const t = await complain("610000000000000001", ["jonas.support"]);
    expect(t.sensitivity).toBe("TEAM_COMPLAINT");
    expect(t.complaintLevel).toBe("MODERATION");
    expect(await sees("jonas.support", t.id)).toBe(false);
    expect(await sees("hanna.mod", t.id)).toBe(true);
    expect(await sees("ole.leitung", t.id)).toBe(true);
  });

  it("über Moderation: nur die Leitung – auch die andere Moderation nicht", async () => {
    const t = await complain("610000000000000002", ["hanna.mod"]);
    expect(t.complaintLevel).toBe("LEITUNG");
    expect(await sees("hanna.mod", t.id)).toBe(false);
    expect(await sees("kai.mod", t.id)).toBe(false);
    expect(await sees("ole.leitung", t.id)).toBe(true);
  });

  it("Spieler wählt „nur Leitung“", async () => {
    const t = await complain("610000000000000003", ["jonas.support"], { onlyLeitung: true });
    expect(t.complaintLevel).toBe("LEITUNG");
    expect(await sees("kai.mod", t.id)).toBe(false);
    expect(await sees("ole.leitung", t.id)).toBe(true);
  });

  it("über die einzige Leitung: dann die Moderation – nie niemand", async () => {
    const t = await complain("610000000000000004", ["ole.leitung"]);
    expect(t.complaintLevel).toBe("MODERATION");
    expect(await sees("ole.leitung", t.id)).toBe(false);
    expect(await sees("hanna.mod", t.id)).toBe(true);
  });

  it("niemand ausgewählt: nur die Leitung", async () => {
    const t = await complain("610000000000000005", []);
    expect(await sees("hanna.mod", t.id)).toBe(false);
    expect(await sees("ole.leitung", t.id)).toBe(true);
  });

  it("nicht über Discord", async () => {
    const player = await playerOf("610000000000000006", "beschwerde-dc");
    await expect(
      m.tickets.createTicket({ creator: player, category: "teambeschwerde", subject: "Über Discord", body: "Versuch über das Discord-Formular.", fields: {}, source: "DISCORD", lenient: true }),
    ).rejects.toThrow("nur im Portal");
  });
});

describe("Beschwerde über den Inhaber und Bausteine", () => {
  const playerOf = async (discordId: string, username: string) =>
    m.db.user.upsert({ where: { discordId }, create: { discordId, username, discordCreatedAt: new Date("2020-01-01"), inGuild: true }, update: {} });
  const complain = async (discordId: string, accused: string[]) => {
    const player = await playerOf(discordId, `inhaber-${discordId.slice(-3)}`);
    const ids = await Promise.all(accused.map(async (u) => (await user(u)).id));
    return (await m.tickets.createTicket({ creator: player, category: "teambeschwerde", subject: "Über den Chef", body: `Fall ${discordId}: Ich finde die Entscheidung unfair.`, fields: { situation: "Im Discord", date: "2026-12-01", time: "21:00" }, accusedUserIds: ids, source: "WEB" })).ticket;
  };

  it("nur gegen den Inhaber: automatische Antwort, gemischt nicht", async () => {
    const { saveSettings } = await import("@/lib/settings");
    const ole = await user("ole.leitung");
    await saveSettings({ "complaints.ownerDiscordIds": ole.discordId, "complaints.ownerReply": "Moin {name}, gegen den Inhaber kann niemand etwas machen." });

    const t = await complain("620000000000000001", ["ole.leitung"]);
    const auto = await m.db.ticketMessage.findMany({ where: { ticketId: t.id, kind: "TEAM" } });
    expect(auto).toHaveLength(1);
    expect(auto[0].authorName).toBe("NV Support (automatisch)");
    expect(auto[0].body).toBe("Moin inhaber-001, gegen den Inhaber kann niemand etwas machen.");
    const after = await m.db.ticket.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.status).toBe("WAITING_PLAYER");
    expect(after.firstResponseAt).not.toBeNull();

    const mixed = await complain("620000000000000002", ["ole.leitung", "jonas.support"]);
    expect(await m.db.ticketMessage.count({ where: { ticketId: mixed.id, kind: "TEAM" } })).toBe(0);
    await saveSettings({ "complaints.ownerDiscordIds": "" });
    const off = await complain("620000000000000003", ["ole.leitung"]);
    expect(await m.db.ticketMessage.count({ where: { ticketId: off.id, kind: "TEAM" } })).toBe(0);
  });

  it("neue Standard-Bausteine kommen einmal dazu, gelöschte nicht zurück", async () => {
    const { ensureBaseData } = await import("@/lib/setup/base-seed");
    const { TEMPLATES } = await import("@/lib/setup/seed-data");
    const added = TEMPLATES.filter((t) => t.added).map((t) => t.title);
    expect(added.length).toBeGreaterThanOrEqual(11);
    expect(await m.db.messageTemplate.count({ where: { ticketCategory: "teambeschwerde" } })).toBe(6);

    // Ältere Datenbank: ohne Merkliste und ohne die neuen Bausteine
    await m.db.setting.deleteMany({ where: { key: "seed.templateTitles" } });
    await m.db.messageTemplate.deleteMany({ where: { title: { in: added } } });
    await m.db.messageTemplate.deleteMany({ where: { title: "Übernommen" } }); // vom Team gelöscht
    await ensureBaseData(m.db);
    expect(await m.db.messageTemplate.count({ where: { title: { in: added } } })).toBe(added.length);
    expect(await m.db.messageTemplate.count({ where: { title: "Übernommen" } })).toBe(0);

    // Team löscht einen neuen Baustein → bleibt weg
    await m.db.messageTemplate.deleteMany({ where: { title: "Teambeschwerde: berechtigt" } });
    await ensureBaseData(m.db);
    expect(await m.db.messageTemplate.count({ where: { title: "Teambeschwerde: berechtigt" } })).toBe(0);
    expect(await m.db.messageTemplate.count({ where: { title: "Beschwerde: angekommen" } })).toBe(1);
  });
});

describe("DMs geschlossen: Hinweis, Frist, automatische Absage", () => {
  const real = (discordId: string, username: string, extra: { guildBanned?: boolean } = {}) =>
    m.db.user.upsert({ where: { discordId }, create: { discordId, username, discordCreatedAt: new Date("2020-01-01"), inGuild: true, ...extra }, update: {} });
  const dl = () => import("@/lib/requests/dm-deadline");
  const nameChange = (n: number) => ({ current_name: `Ali Zu ${n}`, new_name: `Ali Auf ${n}`, reason: `Neuer Name im RP, Fall ${n}.` });

  beforeAll(async () => {
    const { resetUserInstallCacheForTests } = await import("@/lib/discord/app-install");
    resetUserInstallCacheForTests(false); // kein echter Discord-Aufruf im Test
  });

  it("Eingangsbestätigung scheitert (50278) → privater Thread + Frist; danach Absage ohne Sperrfrist", async () => {
    const p = await real("630000000000000001", "dmzu-eins");
    closedDms.add(p.discordId);
    const { request, jobIds } = await m.requests.submitRequest({ user: p, banned: false, typeSlug: "namensaenderung", answers: nameChange(1), honesty: false });
    calls.length = 0;
    await m.outbox.runOutbox({ ids: jobIds });

    const r = await m.db.request.findUniqueOrThrow({ where: { id: request.id } });
    expect(r.dmDeadlineAt).not.toBeNull();
    expect(r.dmNoticeThreadId).toBeTruthy();
    expect(r.dmDeadlineAt!.getTime() - r.dmNoticeAt!.getTime()).toBe(2 * 3_600_000); // Standard: 2 Stunden
    expect(calls.some((c) => c.startsWith("thread:200000000000000000:"))).toBe(true); // im Support-Kanal
    expect(calls).toContain(`member:${r.dmNoticeThreadId}:${p.discordId}`);
    expect((await m.db.user.findUniqueOrThrow({ where: { id: p.id } })).dmClosedAt).not.toBeNull();
    expect((await m.db.requestMessage.findFirstOrThrow({ where: { requestId: r.id, kind: "SYSTEM" } })).deliveryStatus).toBe("DM_CLOSED");
    const { dmNoticeState, runDmDeadlines } = await dl();
    expect((await dmNoticeState(await m.db.user.findUniqueOrThrow({ where: { id: p.id } })))?.deadlines.map((d) => d.id)).toEqual([r.id]);

    // Kurz danach: keine neue Test-DM (nur alle paar Minuten)
    calls.length = 0;
    await runDmDeadlines(fakeApi, new Date(r.dmNoticeAt!.getTime() + 60_000));
    expect(calls.filter((c) => c.startsWith("dm:"))).toEqual([]);

    // Frist abgelaufen, DMs noch zu → automatisch abgelehnt, eigener Grund, keine Sperrfrist
    await runDmDeadlines(fakeApi, new Date(r.dmDeadlineAt!.getTime() + 1000));
    const done = await m.db.request.findUniqueOrThrow({ where: { id: r.id } });
    expect(done.status).toBe("DECIDED");
    expect(done.outcomeKey).toBe("dms_geschlossen");
    expect(done.outcomeCategory).toBe("REJECTED");
    expect(done.dmDeadlineAt).toBeNull();
    expect(await m.db.cooldown.count({ where: { requestId: r.id } })).toBe(0);
    const type = await m.db.requestType.findUniqueOrThrow({ where: { slug: "namensaenderung" } });
    expect((await m.requests.eligibilityFor(p, type, false)).ok).toBe(true); // sofort neu stellen
    expect(calls).toContain(`close:${r.dmNoticeThreadId}`);
    expect(await m.db.auditLog.count({ where: { action: "request.dm_auto_reject", targetId: r.id } })).toBe(1);
  });

  it("DMs wieder offen („jetzt prüfen“) → Frist endet, liegengebliebene DM wird zugestellt", async () => {
    const p = await real("630000000000000002", "dmzu-zwei");
    closedDms.add(p.discordId);
    const { request, jobIds } = await m.requests.submitRequest({ user: p, banned: false, typeSlug: "namensaenderung", answers: nameChange(2), honesty: false });
    await m.outbox.runOutbox({ ids: jobIds });
    const r = await m.db.request.findUniqueOrThrow({ where: { id: request.id } });
    expect(r.dmDeadlineAt).not.toBeNull();
    const { checkDmNow } = await dl();

    // Noch zu → bleibt, Frist läuft weiter; direkt nochmal drücken wird gebremst
    const t1 = new Date(r.dmNoticeAt!.getTime() + 30_000);
    expect((await checkDmNow(p.id, { api: fakeApi, now: t1 })).ok).toBe(false);
    expect((await checkDmNow(p.id, { api: fakeApi, now: new Date(t1.getTime() + 5000) })).message).toContain("Gerade eben");

    closedDms.delete(p.discordId);
    calls.length = 0;
    const res = await checkDmNow(p.id, { requestId: r.id, api: fakeApi, now: new Date(t1.getTime() + 60_000) });
    expect(res.ok).toBe(true);
    expect(res.message).toContain("1 liegengebliebene Nachricht kommt");
    const after = await m.db.request.findUniqueOrThrow({ where: { id: r.id } });
    expect(after.dmDeadlineAt).toBeNull();
    expect(after.status).toBe("SUBMITTED");
    expect((await m.db.user.findUniqueOrThrow({ where: { id: p.id } })).dmClosedAt).toBeNull();
    expect((await m.db.requestMessage.findFirstOrThrow({ where: { requestId: r.id, kind: "SYSTEM" } })).deliveryStatus).toBe("SENT");
    expect(calls).toContain(`close:${r.dmNoticeThreadId}`);
    // Fremder Antrag: kein Prüfen
    const other = await real("630000000000000009", "dmzu-fremd");
    expect((await checkDmNow(other.id, { requestId: r.id, api: fakeApi })).message).toContain("nicht dein Antrag");
  });

  it("Team löst den Hinweis einmal von Hand aus", async () => {
    const p = await real("630000000000000003", "dmzu-drei");
    const { request, jobIds } = await m.requests.submitRequest({ user: p, banned: false, typeSlug: "namensaenderung", answers: nameChange(3), honesty: false });
    await m.outbox.runOutbox({ ids: jobIds }); // DMs offen: Bestätigung kommt an, kein Hinweis
    expect((await m.db.request.findUniqueOrThrow({ where: { id: request.id } })).dmDeadlineAt).toBeNull();
    const { startDmNotice, checkDmNow } = await dl();
    const ole = await user("ole.leitung");
    const first = await startDmNotice(request.id, { mode: "manual", actorId: ole.id, actorName: "Ole" }, fakeApi);
    expect(first.ok).toBe(true);
    expect(await startDmNotice(request.id, { mode: "manual", actorId: ole.id, actorName: "Ole" }, fakeApi)).toEqual({ ok: false, error: "Die Frist läuft schon." });
    // DMs sind offen → Frist endet bei der ersten Prüfung
    await checkDmNow(p.id, { api: fakeApi });
    expect((await m.db.request.findUniqueOrThrow({ where: { id: request.id } })).dmDeadlineAt).toBeNull();
    const again = await startDmNotice(request.id, { mode: "manual", actorId: ole.id, actorName: "Ole" }, fakeApi);
    expect(again.ok === false && again.error).toContain("schon einmal");
  });

  it("gebannt: kein Thread, keine Frist – nur der Hinweis im Portal", async () => {
    const p = await real("630000000000000004", "dmzu-gebannt", { guildBanned: true });
    closedDms.add(p.discordId);
    const { request, jobIds } = await m.requests.submitRequest({ user: p, banned: false, typeSlug: "namensaenderung", answers: nameChange(4), honesty: false });
    calls.length = 0;
    await m.outbox.runOutbox({ ids: jobIds });
    expect((await m.db.request.findUniqueOrThrow({ where: { id: request.id } })).dmDeadlineAt).toBeNull();
    expect(calls.some((c) => c.startsWith("thread:"))).toBe(false);
    const { dmNoticeState } = await dl();
    const state = await dmNoticeState(await m.db.user.findUniqueOrThrow({ where: { id: p.id } }));
    expect(state?.closedAt).not.toBeNull();
    expect(state?.deadlines).toEqual([]);
  });

  it("Tickets: DMs zu → nur Hinweis im Portal, nie Frist oder Absage", async () => {
    const p = await real("630000000000000005", "dmzu-ticket");
    closedDms.add(p.discordId);
    const job = await m.outbox.enqueue({ type: "DM", discordUserId: p.discordId, purpose: "ticket_reply", message: { content: "Antwort vom Team" } });
    calls.length = 0;
    await m.outbox.runOutbox({ ids: [job.id] });
    expect((await m.db.user.findUniqueOrThrow({ where: { id: p.id } })).dmClosedAt).not.toBeNull();
    expect(calls.some((c) => c.startsWith("thread:"))).toBe(false);
    expect(await m.db.request.count({ where: { applicantId: p.id } })).toBe(0);
  });
});
