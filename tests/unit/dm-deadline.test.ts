import { describe, expect, it } from "vitest";
import { DiscordAPIError } from "@discordjs/rest";
import { classifyDiscordError, type DiscordApi } from "@/lib/discord/client";
import { executeJob, type OutboxJobLike } from "@/lib/discord/outbox";
import { ids, parseCustomId } from "@/lib/discord/interactions";
import { appInstallUrl, loginAuthorizationParams, userInstallReady } from "@/lib/discord/app-install";
import { DM_CLOSED_OUTCOME, PROBE_EVERY_MS, deadlineStep, dmCheckCustomId, dmNoticeMessage, noticeBlockReason, type NoticeCandidate } from "@/lib/requests/dm-deadline";

const apiError = (code: number, status = 403) =>
  new DiscordAPIError({ code, message: "Cannot send messages to this user" }, code, status, "POST", "https://discord.com/api/v10/channels/1/messages", { body: {} });

describe("DMs zu: 50007 und 50278", () => {
  it("50278 („no mutual guilds“ – Server-DMs aus) heißt wie 50007 „DMs zu“", () => {
    expect(classifyDiscordError(apiError(50278)).kind).toBe("dm_closed");
    expect(classifyDiscordError(apiError(50007)).kind).toBe("dm_closed");
    expect(classifyDiscordError(apiError(50278)).retryable).toBe(false);
  });

  it("andere Fehler bleiben, was sie sind", () => {
    expect(classifyDiscordError(apiError(50001)).kind).toBe("forbidden");
    expect(classifyDiscordError(apiError(0, 503)).kind).toBe("server");
  });

  it("Outbox: DM mit 50278 scheitert als „DMs geschlossen“ – ohne erneute Versuche", async () => {
    const api: DiscordApi = {
      getMember: async () => null,
      getBan: async () => null,
      openDm: async () => "dm-1",
      postMessage: async () => {
        throw apiError(50278);
      },
      editMessage: async () => {},
      deleteMessage: async () => {},
    };
    const job: OutboxJobLike = {
      id: "j1",
      type: "DM",
      payload: { type: "DM", discordUserId: "312345678901234567", purpose: "request_confirmation", message: { content: "x" } },
      attempts: 0,
      maxAttempts: 5,
      ticketMessageId: null,
      requestMessageId: "m1",
      ticketId: null,
    };
    expect(await executeJob(job, api)).toEqual({ kind: "failed", error: "Der Nutzer hat Direktnachrichten deaktiviert.", dmClosed: true });
  });
});

describe("Login fügt die App hinzu (User-Install)", () => {
  it("nur mit erlaubtem User-Install: applications.commands + integration_type=1", () => {
    expect(loginAuthorizationParams(true)).toEqual({ scope: "identify applications.commands", integration_type: "1" });
    expect(loginAuthorizationParams(false)).toEqual({});
  });

  it("User-Install erlaubt = Login-App ist der Bot UND integration_types_config enthält „1“", () => {
    expect(userInstallReady({ id: "111111111111111111", integration_types_config: { "0": {}, "1": {} } }, "111111111111111111")).toBe(true);
    expect(userInstallReady({ id: "111111111111111111", integration_types_config: { "0": {} } }, "111111111111111111")).toBe(false);
    expect(userInstallReady({ id: "111111111111111111", integration_types_config: { "1": {} } }, "222222222222222222")).toBe(false);
    expect(userInstallReady(null, "111111111111111111")).toBe(false);
  });

  it("reiner Install-Link ohne response_type=code", () => {
    const url = appInstallUrl("111111111111111111")!;
    expect(url).toBe("https://discord.com/oauth2/authorize?client_id=111111111111111111&integration_type=1&scope=applications.commands");
    expect(url).not.toContain("response_type");
    expect(appInstallUrl("nope")).toBeNull();
    expect(appInstallUrl(undefined)).toBeNull();
  });
});

describe("Frist bei geschlossenen DMs", () => {
  const base: NoticeCandidate = {
    status: "SUBMITTED",
    isTest: false,
    discordId: "312345678901234567",
    dmOptOut: false,
    guildBanned: false,
    dmDeadlineAt: null,
    dmNoticeAt: null,
    dmNoticeManualAt: null,
  };

  it("Hinweis nur bei offenen Anträgen echter Personen, Frist an", () => {
    expect(noticeBlockReason(base, "auto", 2)).toBeNull();
    expect(noticeBlockReason({ ...base, status: "QUESTION" }, "manual", 2)).toBeNull();
    expect(noticeBlockReason(base, "auto", 0)).toContain("ausgeschaltet");
    expect(noticeBlockReason({ ...base, status: "DECIDED" }, "auto", 2)).toContain("nicht mehr offen");
    expect(noticeBlockReason({ ...base, discordId: "0123" }, "auto", 2)).toContain("Test");
    expect(noticeBlockReason({ ...base, dmOptOut: true }, "auto", 2)).toContain("selbst abgeschaltet");
    // Gebannt: sieht keinen Thread auf dem Server → nie Frist (Entbannung wird nie wegen DMs abgelehnt)
    expect(noticeBlockReason({ ...base, guildBanned: true }, "manual", 2)).toContain("gebannt");
  });

  it("Team kann den Hinweis einmal von Hand auslösen, automatisch nur einmal", () => {
    const now = new Date();
    expect(noticeBlockReason({ ...base, dmDeadlineAt: now }, "manual", 2)).toContain("läuft schon");
    expect(noticeBlockReason({ ...base, dmNoticeManualAt: now }, "manual", 2)).toContain("schon einmal");
    expect(noticeBlockReason({ ...base, dmNoticeAt: now }, "auto", 2)).toContain("schon verschickt");
    // Nach einem automatischen Hinweis darf das Team noch einmal von Hand
    expect(noticeBlockReason({ ...base, dmNoticeAt: now }, "manual", 2)).toBeNull();
  });

  it("Test-DM alle paar Minuten, nach Ablauf ein letzter Versuch, entschiedene Anträge beenden die Frist", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    const deadline = new Date("2026-12-03T14:00:00Z");
    expect(deadlineStep({ status: "SUBMITTED", dmDeadlineAt: deadline }, null, now)).toBe("probe");
    expect(deadlineStep({ status: "SUBMITTED", dmDeadlineAt: deadline }, new Date(now.getTime() - 60_000), now)).toBe("wait");
    expect(deadlineStep({ status: "IN_REVIEW", dmDeadlineAt: deadline }, new Date(now.getTime() - PROBE_EVERY_MS), now)).toBe("probe");
    expect(deadlineStep({ status: "QUESTION", dmDeadlineAt: new Date(now.getTime() - 1) }, now, now)).toBe("probe");
    expect(deadlineStep({ status: "DECIDED", dmDeadlineAt: deadline }, null, now)).toBe("close");
    expect(deadlineStep({ status: "WITHDRAWN", dmDeadlineAt: deadline }, null, now)).toBe("close");
  });

  it("Thread-Hinweis: Erwähnung nur der Person, Anleitung, Knöpfe „jetzt prüfen“ und „App hinzufügen“", () => {
    const deadline = new Date("2026-12-03T14:00:00Z");
    const msg = dmNoticeMessage({
      discordId: "312345678901234567",
      publicId: "NVA-2026-0042",
      typeTitle: "Namensänderung",
      deadline,
      appUrl: "https://support.example",
      requestId: "abcdefghij12",
      installUrl: appInstallUrl("111111111111111111"),
    });
    expect(msg.content).toContain("<@312345678901234567>");
    expect(msg.content).toContain("Privatsphäre-Einstellungen");
    expect(msg.content).toContain(`<t:${Math.floor(deadline.getTime() / 1000)}:t>`);
    expect(msg.content).toContain("ohne Sperrfrist");
    expect(msg.allowed_mentions).toEqual({ users: ["312345678901234567"] });
    const buttons = (msg.components?.[0] as { components: { label: string; custom_id?: string; url?: string }[] }).components;
    expect(buttons.map((b) => b.label)).toEqual(["DMs sind offen – jetzt prüfen", "App hinzufügen", "Zum Antrag"]);
    expect(parseCustomId(buttons[0].custom_id!)).toEqual({ kind: "dmCheck", requestId: "abcdefghij12" });
    expect(buttons[2].url).toBe("https://support.example/antraege/abcdefghij12");

    const noInstall = dmNoticeMessage({ discordId: "1", publicId: "X", typeTitle: "Y", deadline, appUrl: "https://a", requestId: "abcdefghij12", installUrl: null });
    const labels = (noInstall.components?.[0] as { components: { label: string }[] }).components.map((b) => b.label);
    expect(labels).not.toContain("App hinzufügen");
    expect(noInstall.content).not.toContain("App hinzufügen");
  });

  it("Knopf-ID gehört zum Support-Center (nvs:) und ist sauber", () => {
    expect(dmCheckCustomId("abcdefghij12")).toBe(ids.dmCheck("abcdefghij12"));
    expect(dmCheckCustomId("abcdefghij12").startsWith("nvs:")).toBe(true);
    expect(parseCustomId("nvs:dmcheck:../x")).toBeNull();
  });

  it("eigenes Ergebnis „DMs geschlossen“ zählt als Ablehnung", () => {
    expect(DM_CLOSED_OUTCOME).toEqual({ key: "dms_geschlossen", label: "Abgelehnt – DMs geschlossen", category: "REJECTED" });
  });
});
