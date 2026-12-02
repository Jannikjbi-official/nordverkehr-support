import { describe, expect, it } from "vitest";
import { BUG_STATUSES, findPrivateData, isBugStatus, parseBugSort } from "@/lib/bugs/model";
import { checkRefundDecision, refundResultText } from "@/lib/refunds/model";
import { TICKET_CATEGORIES, displayFields, fieldsSchema, getCategory, linkLines } from "@/lib/tickets/categories";
import { canIssueSanction, visibleSanctionKinds, type Viewer } from "@/lib/perms";
import { ids, parseCustomId } from "@/lib/discord/interactions";
import { ratingSummary } from "@/lib/team/ratings";
import { isActiveSanction } from "@/lib/sanctions";
import { oldestOf, overviewPoint } from "@/lib/team/overview-model";
import { bearerMatches } from "@/lib/cron";

const v = (teamLevel: Viewer["teamLevel"], discordId = "111"): Viewer => ({ userId: `u-${discordId}`, discordId, teamLevel });

describe("Bug-Tracker", () => {
  it("vier Status in fester Reihenfolge", () => {
    expect(BUG_STATUSES).toEqual(["REPORTED", "KNOWN", "IN_PROGRESS", "FIXED"]);
    expect(isBugStatus("FIXED")).toBe(true);
    expect(isBugStatus("CLOSED")).toBe(false);
    expect(parseBugSort("neu")).toBe("neu");
    expect(parseBugSort("<script>")).toBe("stimmen");
  });

  it("erkennt private Daten im öffentlichen Text", () => {
    expect(findPrivateData("Spieler <@123456789012345678> hat den Bug")).toContain("Discord-ID");
    expect(findPrivateData("ID 123456789012345678")).toContain("Discord-ID");
    expect(findPrivateData("Mail an max@example.com")).toContain("E-Mail-Adresse");
    expect(findPrivateData("Kauf tbx-abc123def456")).toContain("Tebex-Transaktions-ID");
    expect(findPrivateData("siehe NVS-2026-0012")).toContain("Ticket-/Antrags-Nummer");
    expect(findPrivateData("ruf an: +49 170 1234567")).toContain("Telefonnummer");
  });

  it("normale Bug-Beschreibungen gehen durch", () => {
    expect(findPrivateData("Tankanzeige springt nach dem Tanken auf 0 %. Passiert bei 3 von 5 Versuchen an der Tankstelle Paleto.")).toEqual([]);
    expect(findPrivateData("Kosten 12.500 $ werden doppelt abgebucht")).toEqual([]);
  });
});

describe("Rückerstattung: Kategorie", () => {
  const cat = getCategory("rueckerstattung")!;
  const ok = {
    lossType: "Items",
    what: "3× Reparaturkasten",
    date: "2026-12-01",
    time: "20:15",
    how: "Server-Neustart beim Umladen",
    evidence: "https://medal.tv/clips/abc\nhttps://youtu.be/xyz",
    ingame: "Tjark Hansen",
  };

  it("gibt es, nur für Moderation/Leitung sichtbar", () => {
    expect(cat).toBeDefined();
    expect(cat.sensitivity).toBe("MOD_ONLY");
  });

  it("Pflichtfelder: was, wann, wie, Beweis-Links", () => {
    expect(fieldsSchema(cat).safeParse(ok).success).toBe(true);
    for (const key of ["what", "date", "time", "how", "evidence", "ingame"]) {
      expect(fieldsSchema(cat).safeParse({ ...ok, [key]: "" }).success, key).toBe(false);
    }
  });

  it("Beweis-Links nur von erlaubten Seiten, mehrere erlaubt", () => {
    expect(fieldsSchema(cat).safeParse({ ...ok, evidence: "https://evil.example/clip" }).success).toBe(false);
    expect(fieldsSchema(cat).safeParse({ ...ok, evidence: "kein link" }).success).toBe(false);
    expect(linkLines(" https://a.medal.tv/x \n\n https://twitch.tv/y ")).toEqual(["https://a.medal.tv/x", "https://twitch.tv/y"]);
  });

  it("Discord-Formular: Freitext für das Datum, Beweis-Links trotzdem geprüft", () => {
    const lenient = fieldsSchema(cat, { lenient: true });
    expect(lenient.safeParse({ what: "Auto weg", date: "gestern Abend", evidence: "https://medal.tv/c/1" }).success).toBe(true);
    expect(lenient.safeParse({ what: "Auto weg", date: "gestern", evidence: "https://example.com" }).success).toBe(false);
  });

  it("Anzeige kennt den Feldtyp (Links einzeln verlinkbar)", () => {
    const f = displayFields("rueckerstattung", ok).find((x) => x.label === "Beweis-Links");
    expect(f?.type).toBe("links");
  });
});

describe("Rückerstattung: Prüfung", () => {
  it("Genehmigt braucht „was wird erstattet“ und eine Begründung", () => {
    expect(checkRefundDecision({ outcome: "APPROVED", granted: "", reason: "Clip eindeutig" }).ok).toBe(false);
    expect(checkRefundDecision({ outcome: "APPROVED", granted: "3× Reparaturkasten", reason: "" }).ok).toBe(false);
    const r = checkRefundDecision({ outcome: "PARTIAL", granted: "2× Reparaturkasten", reason: "Nur zwei im Clip zu sehen" });
    expect(r.ok && r.outcome).toBe("PARTIAL");
  });

  it("Ablehnung ohne Erstattung, aber mit Begründung", () => {
    const r = checkRefundDecision({ outcome: "REJECTED", granted: "egal", reason: "Kein Beweis für den Verlust" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.granted).toBeNull();
    expect(checkRefundDecision({ outcome: "PENDING", reason: "xxxxx" }).ok).toBe(false);
  });

  it("Ergebnistext für Ticket und DM", () => {
    expect(refundResultText({ outcome: "APPROVED", granted: "12.500 $", reason: "Passt" })).toBe("Ergebnis der Prüfung: Genehmigt\nErstattet wird: 12.500 $\nBegründung: Passt");
  });
});

describe("Spieler-Akte: Verwarnungen", () => {
  it("Support sieht und vergibt nur Verwarnungen", () => {
    expect(visibleSanctionKinds(v("SUPPORT"))).toEqual(["WARNING"]);
    expect(canIssueSanction(v("SUPPORT"), "WARNING")).toBe(true);
    expect(canIssueSanction(v("SUPPORT"), "BAN")).toBe(false);
    expect(canIssueSanction(v("SUPPORT"), "KICK")).toBe(false);
  });

  it("Moderation/Leitung: alle Arten", () => {
    for (const level of ["MODERATION", "LEITUNG"] as const) {
      expect(visibleSanctionKinds(v(level))).toHaveLength(5);
      expect(canIssueSanction(v(level), "BAN")).toBe(true);
    }
  });

  it("Spieler ohne Team-Stufe: nichts", () => {
    expect(visibleSanctionKinds(v("NONE"))).toEqual([]);
    expect(canIssueSanction(v("NONE"), "WARNING")).toBe(false);
  });

  it("aktiv = nicht aufgehoben und nicht abgelaufen", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    expect(isActiveSanction({ liftedAt: null, endsAt: null }, now)).toBe(true);
    expect(isActiveSanction({ liftedAt: null, endsAt: new Date("2026-12-01T00:00:00Z") }, now)).toBe(false);
    expect(isActiveSanction({ liftedAt: new Date("2026-11-01T00:00:00Z"), endsAt: null }, now)).toBe(false);
  });
});

describe("Bewertung nach dem Ticket", () => {
  const T = "clx0abcdefghij1234567890";

  it("Discord: Sterne, Kommentar-Knopf und Kommentar-Fenster", () => {
    expect(parseCustomId(ids.rate(T, 4))).toEqual({ kind: "rate", ticketId: T, stars: 4 });
    expect(parseCustomId(ids.rateComment(T, 2))).toEqual({ kind: "rateComment", ticketId: T, stars: 2 });
    expect(parseCustomId(ids.rateModal(T, 5))).toEqual({ kind: "rateModal", ticketId: T, stars: 5 });
    expect(parseCustomId(`nvs:t:ratec:${T}:6`)).toBeNull();
    expect(parseCustomId(`nvs:t:ratex:${T}:3`)).toBeNull();
    expect(ids.rateModal(T, 5).length).toBeLessThanOrEqual(100);
  });

  it("Auswertung: Schnitt, Verteilung, Gruppen", () => {
    const s = ratingSummary([
      { rating: 5, category: "technik", teamMemberId: "a" },
      { rating: 4, category: "technik", teamMemberId: "a" },
      { rating: 1, category: "bug", teamMemberId: "b" },
      { rating: 7, category: "bug", teamMemberId: "b" }, // ungültig → ignoriert
    ]);
    expect(s.count).toBe(3);
    expect(s.average).toBeCloseTo(10 / 3);
    expect(s.distribution).toEqual([1, 0, 0, 1, 1]);
    expect(s.positiveShare).toBeCloseTo(2 / 3);
    expect(s.byCategory[0]).toMatchObject({ key: "technik", count: 2, average: 4.5, low: 0 });
    expect(s.byMember.find((m) => m.key === "b")).toMatchObject({ count: 1, low: 1 });
    expect(ratingSummary([]).average).toBeNull();
  });
});

describe("Discord-Formulare", () => {
  it("Beschriftungen der angezeigten Felder passen in Discords 45 Zeichen", () => {
    // Das Fenster zeigt Betreff + max. 3 Zusatzfelder + Beschreibung
    for (const c of TICKET_CATEGORIES) {
      for (const f of c.discordFields.slice(0, 3)) expect(f.label.length, `${c.key}.${f.key}`).toBeLessThanOrEqual(45);
    }
    expect(getCategory("rueckerstattung")!.discordFields).toHaveLength(3);
  });
});

describe("Team-Übersicht", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const req = (auth?: string) => new Request("https://x/api", { headers: auth ? { authorization: auth } : {} });

  it("dringend erst ab mehr als 48 Stunden", () => {
    expect(overviewPoint("A", 2, new Date("2026-11-30T11:59:00Z"), "h", now).dringend).toBe(true);
    expect(overviewPoint("A", 2, new Date("2026-11-30T12:00:00Z"), "h", now).dringend).toBe(false);
    expect(overviewPoint("A", 1, new Date("2026-12-02T10:00:00Z"), "h", now)).toEqual({ label: "A", anzahl: 1, href: "h", aeltestesSeit: "2026-12-02T10:00:00.000Z", dringend: false });
  });

  it("nichts offen: kein Datum, nicht dringend", () => {
    expect(overviewPoint("A", 0, new Date("2020-01-01"), "h", now)).toMatchObject({ aeltestesSeit: null, dringend: false });
    expect(overviewPoint("A", 3, null, "h", now)).toMatchObject({ aeltestesSeit: null, dringend: false });
    expect(oldestOf([null, new Date("2026-12-01"), new Date("2026-11-01"), undefined])).toEqual(new Date("2026-11-01"));
    expect(oldestOf([null])).toBeNull();
  });

  it("Token: nur exakt `Bearer <Token>`, ohne Variable nie", () => {
    expect(bearerMatches(req("Bearer abc"), "abc")).toBe(true);
    expect(bearerMatches(req("Bearer abcd"), "abc")).toBe(false);
    expect(bearerMatches(req("abc"), "abc")).toBe(false);
    expect(bearerMatches(req(), "abc")).toBe(false);
    expect(bearerMatches(req("Bearer "), "")).toBe(false);
    expect(bearerMatches(req("Bearer undefined"), undefined)).toBe(false);
  });
});
