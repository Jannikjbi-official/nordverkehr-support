/**
 * Discord-Nachrichten des Support-Centers (Components V2, Nordverkehr-Design).
 * Rein – keine Datenbank, damit testbar.
 */
import type { RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10";
import {
  BODY_LIMIT,
  BRAND_COLOR,
  LOGO_URL,
  NEUTRAL_COLOR,
  WARN_COLOR,
  buttonRow,
  discordTime,
  linkButtons,
  section,
  separator,
  text,
  truncate,
  v2Message,
} from "@/lib/messages/embed";
import { ids } from "@/lib/discord/interactions";

/** Markdown/Erwähnungen aus Nutzertext entschärfen (kein @everyone, keine Pings) */
export const escapeMd = (s: string) => s.replace(/([\\*_~`|>#[\]])/g, "\\$1").replace(/@(everyone|here)/gi, "@\u200b$1");
const noPings = (s: string) => s.replace(/@(everyone|here)/gi, "@\u200b$1").replace(/<@[!&]?(\d+)>/g, "@$1");

/** DM an den Spieler bei einer Team-Antwort */
export function buildTicketReplyDm(input: { publicId: string; subject: string; authorName: string; body: string; url: string }): RESTPostAPIChannelMessageJSONBody {
  return v2Message(BRAND_COLOR, [
    section([`-# NORDVERKEHR // SUPPORT`, `## Neue Antwort auf ${input.publicId}`, `**${escapeMd(truncate(input.subject, 150))}**`], LOGO_URL),
    separator(),
    text(`**${escapeMd(input.authorName)}** schreibt:\n${truncate(noPings(input.body), BODY_LIMIT - 400)}`),
    separator(false),
    text(`-# ${discordTime(new Date())} · DMs abschalten: Portal → Konto`),
    linkButtons([{ label: "Im Portal antworten", url: input.url }]),
  ]);
}

/** DM: Status geändert / Erinnerung / geschlossen */
export function buildTicketNoticeDm(input: { publicId: string; title: string; body: string; url: string; rate?: { ticketId: string } | null }): RESTPostAPIChannelMessageJSONBody {
  return v2Message(input.rate ? BRAND_COLOR : NEUTRAL_COLOR, [
    section([`-# NORDVERKEHR // SUPPORT`, `## ${escapeMd(truncate(input.title, 150))}`, `Ticket ${input.publicId}`], LOGO_URL),
    separator(),
    text(truncate(input.body, 1500)),
    input.rate
      ? buttonRow([1, 2, 3, 4, 5].map((n) => ({ label: "★".repeat(n), customId: ids.rate(input.rate!.ticketId, n) })))
      : null,
    linkButtons([{ label: "Ticket öffnen", url: input.url }]),
  ]);
}

/** DM bei Anträgen (Rückfrage, Entscheidung) */
export function buildRequestDm(input: { publicId: string; typeTitle: string; title: string; body: string; url: string }): RESTPostAPIChannelMessageJSONBody {
  return v2Message(BRAND_COLOR, [
    section([`-# NORDVERKEHR // ANTRÄGE`, `## ${escapeMd(truncate(input.title, 150))}`, `${escapeMd(input.typeTitle)} · ${input.publicId}`], LOGO_URL),
    separator(),
    text(truncate(noPings(input.body), BODY_LIMIT - 300)),
    separator(false),
    text(`-# ${discordTime(new Date())} · Alles Weitere im Portal`),
    linkButtons([{ label: "Antrag öffnen", url: input.url }]),
  ]);
}

/** Log-Channel: neues Ticket, neuer Antrag, Entscheidung */
export function buildLogLine(line: string, opts: { url?: string | null; tone?: "default" | "warn" | "brand" } = {}): RESTPostAPIChannelMessageJSONBody {
  const color = opts.tone === "warn" ? WARN_COLOR : opts.tone === "brand" ? BRAND_COLOR : NEUTRAL_COLOR;
  return v2Message(color, [text(truncate(line, 1800)), text(`-# ${discordTime(new Date())}`), linkButtons([{ label: "Öffnen", url: opts.url }])]);
}

/** Support-Panel im Ticket-Channel */
export function buildPanelMessage(input: { helpUrl: string; requestsUrl: string }): RESTPostAPIChannelMessageJSONBody {
  return v2Message(BRAND_COLOR, [
    // Großes Banner oben (liegt im Portal unter /support-banner.png)
    { type: 12, items: [{ media: { url: LOGO_URL.replace(/\/support-logo\.png$/, "/support-banner.png") } }] } as never,
    section(
      [
        `-# NORDVERKEHR // SUPPORT`,
        `# Wobei können wir *helfen?*`,
        "Such dir aus, worum es geht – dann landet dein Anliegen direkt bei den richtigen Leuten.",
      ],
      LOGO_URL,
    ),
    separator(true, 2),
    text(
      [
        "### 🎮 Spiel & Roleplay  →  Portal",
        "Alles, was mit **IC**, dem Spiel oder dem Server zu tun hat: Technik & Verbindung, Bugs, Spielerbeschwerden, Fragen zum Regelwerk, Shop & Zahlung, Rückerstattung verlorener Items.",
        "> 🎫 **Ticket** – für Probleme und Fragen. Antworten vom Team bekommst du per DM, den Verlauf im Portal.",
        "> 📄 **Antrag** – für formelle Sachen mit Entscheidung: Entbannung, Einspruch, Namensänderung …",
        "> 🐞 **Bug-Tracker** – bekannte Fehler mit Stand; „Betrifft mich auch“ zeigt uns, was am meisten stört.",
      ].join("\n"),
    ),
    separator(true, 2),
    text(
      [
        "### 💬 Discord  →  Discord-Ticket",
        "Alles, was nur den **Discord** betrifft – Rollen, Kanäle, Nachrichten, Ärger im Chat oder im Voice – läuft über ein Discord-Ticket. Dafür kommt ein eigener Bot, bis dahin bitte noch etwas Geduld.",
      ].join("\n"),
    ),
    separator(true, 2),
    text("-# 🛡️ Beschwerde über ein Teammitglied? Nur im Portal – vertraulich, die betroffene Person sieht sie nie. Geht es um die Moderation, sieht es nur die Leitung."),
    buttonRow(
      [
        { label: "Ticket erstellen", customId: ids.panelTicket, emoji: "🎫", style: 1 },
        { label: "Antrag stellen", customId: ids.panelRequest, emoji: "📄" },
      ],
      { label: "Hilfe-Center", url: input.helpUrl },
    ),
    linkButtons([
      { label: "🐞 Bug-Tracker", url: `${input.helpUrl.replace(/\/$/, "")}/bugs` },
      { label: "🛡️ Beschwerde über Teammitglied", url: `${input.helpUrl.replace(/\/$/, "")}/tickets/neu?kategorie=teambeschwerde` },
    ]),
  ]);
}
