# Nordverkehr Support-Center

Hilfe-Center, Tickets und Anträge für **Nordverkehr** (Hamburg-Roleplay, Start auf GTA 5 / FiveM, später GTA 6) – im Web **und** über Discord, alles landet an einem Ort.

**Live:** `https://support.nordverkehr.xyz` · **Lizenz:** [AGPL-3.0](LICENSE) · Name und Logo „Nordverkehr“ sind nicht freigegeben – siehe [NOTICE.md](NOTICE.md).

---

## Inhalt

- [Funktionen](#funktionen)
- [Architektur: ein Container, kein Worker](#architektur-ein-container-kein-worker)
- [Ein Bot, zwei Apps](#ein-bot-zwei-apps)
- [Schnellstart (lokal)](#schnellstart-lokal)
- [Deployment](#deployment) – Server (Docker), Auto-Deploy, Domain, Discord
- [Umgebungsvariablen](#umgebungsvariablen)
- [Rollen & Rechte](#rollen--rechte)
- [Betrieb](#betrieb) – Hintergrundarbeiten, Worker-Frage, KI, Datenschutz
- [Entwicklung](#entwicklung) – Struktur, Skripte, Tests
- [Lizenz](#lizenz)

---

## Funktionen

### Hilfe-Center (öffentlich)
- Startseite „Wobei können wir *helfen?*“ mit großer Suche (Live-Vorschläge) und 8 Kategorien.
- Artikel in Markdown mit Inhaltsverzeichnis, „Zuletzt aktualisiert“, verwandten Artikeln und anonymem „Hat dir das geholfen?“ (+ Kommentar).
- **Volltextsuche mit Tippfehler-Toleranz** (eigener Index, kein Datenbank-Volltextindex nötig): „whitlist“, „salty chat“, „metagamming“ finden die richtigen Artikel. Suchbegriffe ohne Treffer landen anonym in der Statistik.
- **Statusseite:** Gameserver (FiveM, Spieler online, 60 s gecacht), TeamSpeak, bekannte Probleme und Wartungen.
- **Bug-Tracker** (`/bugs`): bekannte Fehler mit Status gemeldet → bekannt → in Arbeit → behoben, Suche, Sortierung nach Stimmen. Eingeloggte Spieler stimmen mit „Betrifft mich auch“ ab. Titel und Beschreibung schreibt das Team selbst – öffentlich sind nie Ticket-Inhalte, nur die Anzahl der Meldungen (Discord-IDs, E-Mails, Telefonnummern, Tebex- und Ticket-IDs werden beim Speichern abgelehnt).
- 14 Start-Artikel (u. a. „SaltyChat verbindet nicht“, „Wie komme ich auf die Whitelist?“, „FiveM startet nicht“, „Was ist Metagaming?“, „Wie stelle ich einen Entbannungsantrag?“).

### Tickets – im Portal, Benachrichtigung per Discord-DM
- Kategorien Technik, Spielerbeschwerde, Bug, Frage zum Regelwerk, Shop & Zahlung, **Rückerstattung (Items/Geld)**, Sonstiges – je Kategorie eigene Pflichtfelder (Beschwerde: Datum, Uhrzeit, Beteiligte, Clip-Link oder Begründung; Rückerstattung: was, wann, wie, Beweis-Links).
- **Rückerstattung:** nur Moderation/Leitung sieht und prüft; Ergebnis (genehmigt / teilweise / abgelehnt) mit „was wird erstattet“ und Begründung, die der Spieler im Ticket und per DM bekommt; danach „im Spiel erstattet“ abhaken.
- Vor dem Absenden: passende Hilfe-Artikel („Vielleicht hilft dir das schon“).
- Anhänge: Screenshots (neu codiert, ohne Metadaten, max. 8 MB, max. 5) und Clip-Links (YouTube, Twitch, Medal).
- **Discord:** Panel mit Knopf → Kategorie-Auswahl → Formular → Ticket im Portal. Geschrieben wird **nur im Portal** (keine Threads, kein Abgleich); Discord liefert DMs bei Antworten und die Bewertungs-Knöpfe.
- Status offen → in Bearbeitung → wartet auf Spieler → gelöst → geschlossen, automatisch nach Antworten. DM vom NV Lotse bei jeder Antwort (abschaltbar).
- Bewertung 1–5 Sterne + Kommentar nach dem Schließen – im Portal oder per Knopf in der DM (danach „Kommentar hinzufügen“ öffnet ein Discord-Fenster), Auto-Schließen nach X Tagen mit Erinnerung vorher, Transkript für Spieler und Team.

### Anträge (getrennt von Tickets)
- Entbannung, Einspruch gegen Verwarnung/Strafe, Namensänderung, Charakter-Tod (CK), Rückerstattung (alt – neu als Ticket-Kategorie), Fraktionswechsel/-gründung, Sonstiges – **im Team-Bereich frei verwaltbar** (Felder, Pflichtangaben, wer sieht/entscheidet, Vier-Augen, Sperrfristen je Bannart).
- **Gebannte Spieler** loggen sich ganz normal mit Discord ein und sehen **nur** den Entbannungsantrag und den Stand ihrer Anträge.
- Ehrlichkeits-Checkbox, nur ein offener Antrag je Art, Sperrfrist nach Ablehnung.
- **Vier-Augen-Prinzip:** Vorschlag + Zustimmung einer zweiten Person (Moderation/Leitung). Wer die Strafe ausgesprochen hat, zählt nie als zweite Person.
- Ergebnisse mit Pflicht-Begründung, die der Spieler sieht; interne Diskussion, Pro/Contra-Abstimmung, Bausteine je Antragsart, Audit-Log, optional Discord-Log-Channel.
- **Bescheid als PDF:** Wird eine Namensänderung angenommen, bekommt der Spieler im Portal (und per Hinweis in der DM) einen Bescheid zum Herunterladen, den er ingame im Rathaus abgibt. Jeder Bescheid hat einen Prüfcode; das Rathaus prüft die Echtheit öffentlich unter `/bescheid/pruefen` (zeigt nur Charakternamen und Datum). Der Code hängt an `AUTH_SECRET` – wird der geändert, werden alte Codes ungültig. Weitere Antragsarten: `CERTIFICATE_TYPE_SLUGS` in `src/lib/requests/certificate.ts`.
- Schnittstelle für Bann-Daten aus dem Bann-System (z. B. txAdmin) vorbereitet: `src/lib/requests/ban-provider.ts`.

### Team-Bereich
- Tickets als Liste und **Kanban** (Drag & Drop), Filter, Suche, Priorität, Tags, Claim, Weitergabe, interne Notizen.
- Nachrichtenbausteine mit Platzhaltern und Live-Vorschau.
- **Spieler-Akte** pro Discord-ID: Tickets, Anträge, Verwarnungen/Strafen mit Verlauf (eingetragen, aufgehoben, abgelaufen), Notizen und eine gemeinsame Zeitleiste. Verwarnungen trägt das ganze Team ein (optional mit Bezug zu einem Ticket), Bann/Kick/Jail/Geldstrafe nur Moderation/Leitung. Suche auch nach Discord-IDs ohne Portal-Konto (Akte per Bot mit Discord-Profil anlegen); aktive Einträge stehen auch im Ticket.
- **Bug-Tracker** im Team: Einträge anlegen/bearbeiten, Tickets verknüpfen (direkt aus dem Ticket), Bug-Tickets ohne Eintrag auf einen Blick. Statuswechsel schreibt einen Hinweis in die verknüpften Tickets.
- **Bewertungen:** Schnitt, Quote, Verteilung, nach Kategorie und Teammitglied (Einzelwerte nur Moderation/Leitung), Kommentare mit Sterne-Filter.
- Artikel-Editor mit Vorschau und Entwurf/Veröffentlicht, Statusseite pflegen.
- Statistiken (Kategorie/Zeitraum, erste Antwort, Lösungszeit, Zufriedenheit, Auslastung, Suchen ohne Treffer, Artikel mit vielen „Nein“), Audit-Log, CSV-Export.
- **KI (optional):** Antwort-Entwürfe auf Basis der Hilfe-Artikel, Zusammenfassungen, Vorschlag für Kategorie/Priorität. Bei Anträgen nur neutrale Zusammenfassung. Die KI sendet nie selbst und entscheidet nichts.

---

## Architektur: ein Container, kein Worker

Das Support-Center läuft als **ein Docker-Container** auf einem eigenen Server (DeinServerHost.de, Standort bei Frankfurt am Main), daneben Postgres im selben Compose-Projekt. Davor: Cloudflare → Caddy (Reverse Proxy) → Container. Einen dauerhaft verbundenen Discord-Bot (Gateway) braucht das Support-Center **nicht**:

```
 Spieler/Team (Browser) ──► Cloudflare ──► Caddy ──► nv-support (Next.js, Standalone) ──► Postgres (Container „db“)
                                                       │  Seiten, Server Actions, API
 Discord (HTTP-Interaktionen) ─────────────────────────┤  /api/discord/interactions  ── Weiterleitung ──► bewerbung.nordverkehr.xyz
                                                       │  Outbox → Discord REST (DMs, Log)
                                                       └─ einziger Zeitgeber: DM-Fristen (instrumentation.ts), sonst alles auf Abruf
```

| Richtung | Wie |
|---|---|
| Knöpfe, Formulare, Slash-Befehle | HTTP-Interactions-Endpoint (Signatur geprüft) |
| Web → Discord | Outbox: Nachricht wird gespeichert und sofort per REST gepostet; Wiederholung mit Backoff |
| Discord → Web | nur über Panel/Formular (neues Ticket) und Bewertungs-Knöpfe – Antworten laufen ausschließlich im Portal |
| Auto-Close, Erinnerungen, Löschfristen | **nur auf Abruf:** wenn das Team die Team-Übersicht öffnet (höchstens alle 30 Min., Sperre in der DB) oder per Knopf in der Verwaltung – keine Cron-Jobs, keine Arbeit bei normalen Seitenaufrufen |

Was ohne Worker anders ist: Rollenänderungen greifen nach höchstens 5 Minuten (Cache `ROLE_CACHE_TTL_SECONDS`), nicht sofort. Die Prüfung passiert nur beim Seitenaufruf selbst, nie im Hintergrund.

---

## Ein Bot, zwei Apps

Bewerbungsportal und Support-Center nutzen **denselben Bot „NV Lotse“**. Discord erlaubt pro Bot aber nur **eine** Interactions-URL. Lösung:

- **Das Support-Center ist der Router.** Die Interactions-URL zeigt auf `https://support.nordverkehr.xyz/api/discord/interactions`.
- Alles mit Präfix `nvs:` und die Befehle `/ticket`, `/antrag`, `/support-panel` bearbeitet das Support-Center.
- Alles andere (`nv:…`-Knöpfe, `/bewerbung`, `/offen`, `/claim`) wird **unverändert** (Original-Body + Signatur-Header) an `INTERACTIONS_FORWARD_URL` weitergereicht. Das Bewerbungsportal prüft die Discord-Signatur wie bisher – am Routing muss dort nichts geändert werden.
- Slash-Befehle werden **einzeln per POST** registriert (nie `PUT`/Bulk-Overwrite) – die Befehle beider Apps bleiben bestehen.
- Eigene Datenbank (`nordverkehr_support`) und zusätzlich Collection-Präfix `sup_` – keine Kollision, selbst bei falscher URL.

**Einzige Änderung im Bewerbungsportal:** Dessen Admin-Knopf „Knopf ‚Übernehmen‘ einrichten“ würde die Interactions-URL wieder auf sich selbst setzen. Der Patch [`docs/bewerbungsportal-interactions.patch`](docs/bewerbungsportal-interactions.patch) (≈ 20 Zeilen) sorgt dafür, dass er das nicht mehr tut, sobald `DISCORD_INTERACTIONS_ROUTER_URL` gesetzt ist:

```bash
cd nordverkehr-bewerbungsportal
```
```bash
git apply ../nordverkehr-support/docs/bewerbungsportal-interactions.patch
```

Danach im Bewerbungsportal `DISCORD_INTERACTIONS_ROUTER_URL=https://support.nordverkehr.xyz/api/discord/interactions` setzen und neu deployen.

> Risiko: Discord erwartet eine Antwort in 3 Sekunden. Die Weiterleitung kostet einen zusätzlichen Hop (beide auf demselben Server, typisch < 100 ms). Antwortet das Bewerbungsportal nicht, bekommt der Nutzer eine ehrliche Meldung statt „Interaktion fehlgeschlagen“. Fällt das Support-Center aus, gehen auch die Knöpfe des Bewerbungsportals nicht.

---

## Schnellstart (lokal)

Voraussetzung: Node.js 22 (≥ 22.12).

```bash
npm install
```
```bash
cp .env.example .env
```

In `.env` mindestens `AUTH_SECRET` setzen und für den Start ohne Discord `DEV_LOGIN="true"` eintragen (`DISCORD_GUILD_ID` leer lassen). Dann in einem eigenen Terminal ein lokales Postgres starten (eingebettet, ohne Docker; Port 54329, Daten in `.data/postgres`). Alternativ geht jede andere Postgres-Datenbank – dann nur `DATABASE_URL` anpassen:

```bash
npm run db:dev
```

Im zweiten Terminal:

```bash
npm run db:push
```
```bash
npm run db:seed
```
```bash
npm run dev
```

→ http://localhost:3000. Auf `/login` gibt es einen **Dev-Login** für die Demo-Nutzer: Ole (Leitung), Hanna und Kai (Moderation), Jonas (Support), Finn und Mia (Spieler), Tjark (vom Discord gebannt). Die Demo enthält u. a. eine Beschwerde über Jonas (die Jonas nicht sieht), einen Entbannungsantrag von Tjark (Bann ausgesprochen von Hanna) und eine geplante Wartung. Demo-Nutzer bekommen nie DMs. In Produktion ist der Dev-Login immer aus.

---

## Deployment

### 1. GitHub

Das Repository heißt `nordverkehr-support`. Keine Secrets committen – `.env*` ist ignoriert, nur `.env.example` liegt im Repo.

```bash
git push -u origin main
```

### 2. Server (Docker Compose)

Auf dem Server liegt das Projekt unter `/opt/nv-support`. Server-eigene Dateien (nicht im Repo): `.env` (alle [Umgebungsvariablen](#umgebungsvariablen)), `docker-compose.server.yml` (Dienste `db`, `nv-support`, `setup`, `presence`) und `build-public.env` (die `NEXT_PUBLIC_…`-Werte für den Build). Einstellungen pflegt man am einfachsten im Admin-Panel (Eintrag „Nordverkehr Support“).

Das [`Dockerfile`](Dockerfile) baut zwei Images aus derselben Grundlage:

| Image | Inhalt | Wofür |
|---|---|---|
| `nv-support` (Stufe `runner`) | nur `server.js`, die benötigten Pakete, `public/` und `.next/static` – Next.js „standalone“ | die laufende App, startet mit `node server.js` als Nutzer `node` |
| `nv-support-setup` (Stufe `setup`) | kompletter Quelltext mit allen Werkzeugen (Prisma CLI, tsx) | Schema-Abgleich (`prisma db push`, ohne `--accept-data-loss`) und Basisdaten (Kategorien, Artikel, Antragsarten, Bausteine – nur Fehlendes, nie überschreiben) |

```bash
docker compose run --rm --build setup
```
```bash
docker compose up -d --build nv-support
```

Würde eine Schema-Änderung Daten löschen, bricht `db push` ab – dann bewusst und von Hand entscheiden. Neue Standard-Bausteine und -Artikel werden einmal nachgetragen; was das Team gelöscht hat, kommt nicht zurück.

### 3. Auto-Deploy

`projekt-deploy@nv-support.timer` prüft regelmäßig den Branch aus `/etc/projekt-deploy/nv-support.conf`. Bei neuen Commits: App-Image bauen → `MIGRATE` (Setup: Schema + Basisdaten) → `docker compose up -d`. Schlägt Build oder Setup fehl, läuft die alte Version weiter. Log: `/var/log/projekt-deploy-nv-support.log` („OK: <commit> ist live“).

**Keine Cron-Jobs:** Bis auf die DM-Fristen (siehe unten) arbeitet das Portal nur auf Abruf (siehe [Hintergrundarbeiten](#hintergrundarbeiten)). `/api/cron/housekeeping` gibt es weiterhin – mit `Authorization: Bearer <CRON_SECRET>` kann man es bei Bedarf manuell oder über einen externen Scheduler aufrufen.

### 4. Domain `support.nordverkehr.xyz`

Die Domain liegt bei Cloudflare (Proxy an) und zeigt auf den Server. Caddy (im Compose-Projekt `toki-web`, Netzwerk `toki-edge`) leitet `support.nordverkehr.xyz` an `nv-support:3000` weiter und holt das Zertifikat selbst. `NEXT_PUBLIC_APP_URL` muss `https://support.nordverkehr.xyz` sein (steht in `build-public.env`, wird beim Bauen eingebaut).

### 5. Discord Developer Portal (App „NV Lotse“)

1. **OAuth2 → Redirects** ergänzen (die des Bewerbungsportals bleiben):
   - `https://support.nordverkehr.xyz/api/auth/callback/discord`
   - `http://localhost:3000/api/auth/callback/discord` (Entwicklung)
2. **Bot-Rechte** auf dem Server (Bot-Rolle bzw. im Ticket-Channel):
   - Kanäle ansehen, Nachrichten senden, Links einbetten, Nachrichtenverlauf lesen
   - **Mitglieder bannen** – nur, um die Bannliste lesen zu können (Erkennung gebannter Spieler). Der Bot bannt niemanden.
3. **Panel-Channel** anlegen (z. B. `#support`): Spieler dürfen lesen, aber nicht schreiben. Dort liegt nur das Panel.
4. Im Portal als Leitung: *Team-Bereich → Einstellungen & Discord*:
   - **Befehle registrieren** (`/ticket`, `/antrag`, `/support-panel`)
   - **Interactions-URL setzen** (erst, wenn `INTERACTIONS_FORWARD_URL` gesetzt und der Patch im Bewerbungsportal eingespielt ist)
   - **Panel posten** (oder in Discord `/support-panel` im Ticket-Channel)
   - Die Diagnose oben zeigt, ob Token, URL, Rollen und Channels passen.

> Alle Tickets laufen nur im Portal – auch Beschwerden über Teammitglieder, die die beschuldigte Person dort nie sieht.

---

## Umgebungsvariablen

| Name | Wofür | Woher | Pflicht |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Adresse des Support-Centers (Links in DMs, Interactions-URL) | `https://support.nordverkehr.xyz` | ✅ |
| `NEXT_PUBLIC_MAIN_SITE_URL` | Hauptseite (Navigation, Impressum, Regelwerk) | `https://nordverkehr.xyz` | optional (Standard) |
| `NEXT_PUBLIC_BEWERBUNG_URL` | Link zum Bewerbungsportal | `https://bewerbung.nordverkehr.xyz` | optional (Standard) |
| `NEXT_PUBLIC_DISCORD_INVITE` | Discord-Einladung | dauerhafter Invite-Link | optional (Standard) |
| `NEXT_PUBLIC_RULES_URL` | Regelwerk | Standard `<Hauptseite>/regeln` | optional |
| `DATABASE_URL` | Postgres (Container `db`) | `postgresql://support:<passwort>@db:5432/nordverkehr_support` | ✅ |
| `DATABASE_URL_UNPOOLED` | Postgres direkt, nur nötig, wenn `DATABASE_URL` über einen Pooler läuft | – | optional |
| `AUTH_SECRET` | Verschlüsselung der Sitzungen | `npx auth secret` | ✅ |
| `AUTH_DISCORD_ID` | Discord-Login | Developer Portal → OAuth2 → Client ID | ✅ |
| `AUTH_DISCORD_SECRET` | Discord-Login | Developer Portal → OAuth2 → Client Secret | ✅ |
| `AUTH_TRUST_HOST` | Host-Header hinter Caddy/Cloudflare vertrauen | `true` | ✅ |
| `DISCORD_BOT_TOKEN` | Bot „NV Lotse“ (derselbe wie im Bewerbungsportal) | Developer Portal → Bot → Token | ✅ |
| `DISCORD_PUBLIC_KEY` | Signaturprüfung der Interaktionen | Developer Portal → General → Public Key | optional (sonst per Token geholt) |
| `DISCORD_GUILD_ID` | Nordverkehr-Server | Rechtsklick auf Server → ID kopieren (Entwicklermodus) | ✅ |
| `SUPPORT_ROLE_ID` | Rolle Support | Rechtsklick auf Rolle → ID kopieren | ✅ |
| `MODERATION_ROLE_ID` | Rolle Moderation | ebenso | ✅ |
| `LEITUNG_ROLE_ID` | Rolle Leitung | ebenso | ✅ |
| `DISCORD_TICKET_CHANNEL_ID` | Channel für das Ticket-Panel | Rechtsklick auf Channel → ID | optional |
| `DISCORD_LOG_CHANNEL_ID` | Log neuer Tickets/Anträge und Entscheidungen | Rechtsklick auf Channel → ID | optional |
| `INTERACTIONS_FORWARD_URL` | Weiterleitung fremder Interaktionen ans Bewerbungsportal | `https://bewerbung.nordverkehr.xyz/api/discord/interactions` | ✅ (sonst gehen dessen Knöpfe nicht) |
| `ROLE_CACHE_TTL_SECONDS` | Wie oft Rollen neu geprüft werden | Standard 60 | optional |
| `BAN_CACHE_TTL_SECONDS` | Wie oft der Bann-Status neu geprüft wird | Standard 300 | optional |
| `CRON_SECRET` | Schutz von `/api/cron/housekeeping` | zufällig, ≥ 16 Zeichen (`openssl rand -hex 24`) | ✅ |
| `TEAM_UEBERSICHT_TOKEN` | Zugriff von jannikjbi.de auf `/api/team-uebersicht` (offene Arbeit als Zahlen) | zufällig, ≥ 32 Zeichen; leer = Schnittstelle aus (404) | – |
| `TICKET_ID_PREFIX` / `REQUEST_ID_PREFIX` | ID-Präfixe | Standard `NVS` / `NVA` | optional |
| `FIVEM_SERVER_URL` | Statusseite: Server direkt (`/dynamic.json`) | z. B. `http://<IP>:30120` | optional |
| `FIVEM_CFX_CODE` | Statusseite: alternativ cfx.re-Join-Code | Server-Browser / `cfx.re/join/<code>` | optional |
| `TEAMSPEAK_WEBQUERY_URL` / `TEAMSPEAK_WEBQUERY_KEY` | TeamSpeak-Status inkl. Nutzerzahl (WebQuery, TS3 ≥ 3.12) | TeamSpeak-Server-Konfiguration | optional |
| `TEAMSPEAK_HOST` / `TEAMSPEAK_PORT` | TeamSpeak nur als „erreichbar ja/nein“ (TCP) | Server-Adresse, Port z. B. 10011 | optional |
| `ANTHROPIC_API_KEY` | KI-Entwürfe (kostenpflichtig) | [Claude Console](https://platform.claude.com) → API Keys | optional |
| `NEXT_PUBLIC_SHOP_URL` | Tebex-Shop, z. B. `https://nordverkehr.tebex.io` – zeigt Shop, AGB, Impressum und Datenschutz von Tebex im Footer und in den Shop-Artikeln | Tebex-Dashboard | optional |
| `PUSHER_APP_ID`, `PUSHER_SECRET`, `NEXT_PUBLIC_PUSHER_KEY`, `NEXT_PUBLIC_PUSHER_CLUSTER` | Nachrichten erscheinen **sofort** beim Gegenüber (Push) | [pusher.com](https://pusher.com) → Channels → App anlegen (Cluster `eu`) → App Keys | empfohlen |
| `AI_MODEL_DEFAULT` / `AI_MODEL_FAST` | Modelle | Standard `claude-sonnet-5-5` / `claude-haiku-5-5` | optional |
| `DEV_LOGIN` | Dev-Login ohne Discord – **nur lokal** | `true` | nie in Produktion |

Im **Bewerbungsportal** zusätzlich: `DISCORD_INTERACTIONS_ROUTER_URL=https://support.nordverkehr.xyz/api/discord/interactions` (nach Einspielen des Patches).

---

## Rollen & Rechte

Rollen kommen aus Discord und werden serverseitig geprüft (Bot, Cache 5 Min., fail closed; Prüfung in jeder Seite, Action und API).

| | Support | Moderation | Leitung |
|---|:-:|:-:|:-:|
| Team-Bereich, normale Tickets, Artikel, Statusseite | ✅ | ✅ | ✅ |
| Beschwerden über Teammitglieder | – | ✅ ¹ | ✅ ¹ |
| Entbannung, Einspruch, Rückerstattung, CK | – | ✅ | ✅ |
| Namensänderung, Fraktion, Sonstiges sehen | ✅ | ✅ | ✅ |
| Entscheiden | je Antragsart | je Antragsart | ✅ |
| Banns/Verwarnungen im Spielerprofil, Strafen eintragen | – | ✅ | ✅ |
| Bausteine bearbeiten | – | ✅ | ✅ |
| Antragsarten, Einstellungen, Discord, Audit-Log, CSV-Export | – | – | ✅ |

¹ Nie, wenn die Person selbst beschuldigt ist – gilt für Liste, Detail, Suche, Statistik, Profil, Export, KI und Discord. Ist der Beschuldigte noch unbekannt, sieht nur die Leitung das Ticket.

**Vier-Augen-Prinzip** (Entbannung, Einspruch; je Antragsart schaltbar): A schlägt Ergebnis + Begründung vor, B (≠ A, Moderation/Leitung) stimmt zu. Wer die Strafe ausgesprochen hat (Feld im Antrag, automatisch über die Ban-ID), entscheidet nie allein und zählt nie als zweite Person – auch bei Antragsarten ohne Vier-Augen-Pflicht.

---

## Betrieb

### Live-Nachrichten
Eigene Nachrichten erscheinen beim Senden sofort. Damit sie auch **beim Gegenüber sofort** auftauchen, schickt der Server nach jeder Änderung ein Signal über Pusher Channels. Die Signale enthalten **keine Inhalte** – nur „hier hat sich etwas geändert“; der Browser lädt die Daten danach selbst mit voller Rechteprüfung. Interne Notizen, Kommentare und Abstimmungen gehen nur auf Team-Kanäle.

Einrichten (5 Minuten): auf pusher.com einen Account anlegen → *Channels* → *Create app* (Cluster **eu**) → *App Keys* → die vier Werte in der `.env` bzw. `build-public.env` (Admin-Panel) eintragen → neu bauen (die `NEXT_PUBLIC_…`-Werte werden beim Build eingebaut). Der kostenlose Plan (200.000 Nachrichten/Tag, 100 gleichzeitige Verbindungen) reicht für ein RP-Projekt locker. Alternativ selbst gehostet mit [Soketi](https://soketi.app) (`PUSHER_HOST` usw., siehe `.env.example`).

Ohne Pusher fragt keine Seite von selbst nach – Neues von anderen siehst du beim nächsten Seitenaufruf. (Bewusst so: keine Pings, keine Hintergrund-Abfragen.)

### Hintergrundarbeiten
Es gibt **keine Hintergrund-Jobs** (keine Crons, keine Pings, keine Prüfungen bei normalen Seitenaufrufen) – mit einer Ausnahme: Der Server-Prozess schaut jede Minute nach laufenden **DM-Fristen** (`src/instrumentation.ts`, `src/lib/requests/dm-deadline.ts`). Läuft keine, ist das eine einzige kleine Datenbankabfrage; läuft eine, gibt es alle 5 Minuten eine Test-DM an die betroffene Person. Abschalten: `DM_DEADLINE_TIMER=0`. Die fälligen Aufgaben – Outbox-Wiederholungen, Erinnerungen, Auto-Close, Schließen gelöster Tickets, Archivieren entschiedener Anträge, einmal täglich die Löschfristen – laufen, wenn das Team die **Team-Übersicht** öffnet (höchstens alle 30 Min.) oder per Knopf unter *Einstellungen & Discord → Hintergrundarbeiten jetzt ausführen*. DMs gehen direkt beim Antworten raus; nur fehlgeschlagene werden später nachgeholt. Basisdaten (Kategorien, Artikel, Bausteine …) legt das **Setup** beim Deploy an, nicht die laufende Seite.

### Geschlossene DMs

Discord lehnt Bot-DMs mit **50007** oder **50278** („no mutual guilds“) ab, wenn jemand DMs für den Server ausgeschaltet hat – beides gilt als „DMs geschlossen“.

- **Login:** Ist im Developer Portal unter *Installation* „User Install“ erlaubt (`GET /applications/@me` → `integration_types_config` enthält `"1"`), fragt der Login zusätzlich `applications.commands` + `integration_type=1` an. Discord zeigt dann „Dir Direktnachrichten senden“; danach kommen Bot-DMs immer an. Ohne User-Install bleibt der Login bei `identify`. Die Login-App (`AUTH_DISCORD_ID`) muss dieselbe Application wie der Bot sein.
- **Portal:** Hinweis mit Anleitung, „App hinzufügen“ (reiner Install-Link) und „DMs sind offen – jetzt prüfen“ (Test-DM, danach werden liegengebliebene DMs neu zugestellt).
- **Anträge:** zusätzlich privater Thread im Support-Kanal (`DISCORD_TICKET_CHANNEL_ID`; der Bot braucht dort „Private Threads erstellen“ und „Nachrichten in Threads senden“) und eine Frist (Einstellung „Frist bei geschlossenen DMs“, Standard 2 h, 0 = aus). Danach wird ein offener Antrag automatisch abgelehnt („Abgelehnt – DMs geschlossen“, ohne Sperrfrist). Nie bei Tickets, nie bei vom Discord gebannten Personen, nie bei selbst abgeschalteten DMs. Das Team kann den Hinweis pro Antrag einmal von Hand auslösen.

### Brauchen wir einen Worker?
**Nein.** Das Support-Center läuft komplett in einem Container (plus Postgres). Der Worker des Bewerbungsportals (falls ihr ihn betreibt) kann weiterlaufen – er arbeitet nur mit der Datenbank des Portals und berührt das Support-Center nicht; den Bot-Status („online“) setzt weiterhin nur er. Ein gemeinsamer Worker für beide Projekte wäre möglich, koppelt aber Deployments und Fehler beider Apps – nicht empfohlen.

### KI (optional)
Nur über die Claude API von Anthropic, kostenpflichtig nach Verbrauch. API-Konto in der [Claude Console](https://platform.claude.com) mit Prepaid-Guthaben (5–10 $ reichen lange), Ausgabenlimit setzen, Key als `ANTHROPIC_API_KEY`. Im Portal unter *Einstellungen* einschalten; Monatsbudget (Standard 10 $), Anfragen pro Stunde und Tokens pro Tag begrenzen die Kosten. An Anthropic gehen keine Namen, Discord-IDs oder Bilder; Spielertexte stehen in Datenblöcken mit Zufallsnamen und werden auf Manipulationsversuche geprüft.

### Datenschutz & Sicherheit
- DSGVO-Hinweis mit Versionsbestätigung beim ersten Ticket/Antrag, Datenexport (JSON) und Konto-Löschung unter `/konto`.
- Löschfristen (einstellbar): Tickets 12 Monate nach Schließen, Anträge 24 Monate, Bild-Anhänge 90 Tage, Suchbegriffe 90 Tage, Audit-Log 24 Monate.
- zod-Validierung überall, CSRF über Origin-Prüfung (Server Actions automatisch, API-Routen explizit), Rate Limits in der DB, Honeypot + Mindest-Ausfüllzeit, Copy-Paste-/Zeichensalat-Erkennung, max. offene Tickets pro Spieler.
- Uploads: echte Bildprüfung mit sharp, Neucodierung als WebP ohne Metadaten, Auslieferung nur an Berechtigte mit `Content-Security-Policy: sandbox`.
- Discord: Ed25519-Signaturprüfung mit Zeitfenster, Rechte aus der signierten Interaktion, keine Pings in gespiegelten Nachrichten.

---

## Entwicklung

### Struktur

```
src/
  app/              Seiten (Hilfe, Status, Tickets, Anträge, Konto, Team), API-Routen, Server Actions
  components/       UI (help/, tickets/, requests/, team/, layout/), Markdown-Renderer
  lib/
    perms.ts        zentrale Rechte-Logik (Sichtbarkeit, Beschwerden, Vier-Augen)
    auth/           Login, Rollen- und Bannprüfung, Routen-Schutz
    tickets/        Kategorien, Status, Service, Discord-Abgleich, Transkript, Auto-Close
    requests/       Antragsarten, Sperrfristen, Service, Bann-Schnittstelle
    discord/        REST-Client, Outbox, Interaktionen, Router, Nachrichten, Einrichtung
    help/           Suche (Tippfehler-Toleranz), Artikel-Service
    status/         FiveM- und TeamSpeak-Status
    ai/             Claude-Anbindung, Schutzschicht, Entwürfe/Zusammenfassungen
    setup/          Startdaten, Seed-Artikel, Demo-Daten
  (kein Proxy: jede Seite/API prüft Login, Bann und Rolle selbst)
prisma/             Schema (PostgreSQL, Tabellen mit Präfix sup_), Seed
tests/              unit/ (Vitest), integration/ (echtes Postgres)
docs/               Plan, Patch fürs Bewerbungsportal
```

### Skripte

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklung |
| `npm run build` / `npm start` | Produktion |
| `npm test` | Unit-Tests (Rechte, Vier-Augen, Bann-Zugriff, Router, Sync, Sperrfristen, Suche, Spam …) |
| `npm run test:integration` | Integrationstests gegen echtes Postgres (eingebettet; oder `TEST_DATABASE_URL` setzen – dann in einem frischen Schema, das danach gelöscht wird) |
| `npm run lint` / `npm run typecheck` | Qualität |
| `npm run db:dev` | lokales Postgres (eingebettet, Port 54329, Daten in `.data/postgres`) |
| `npm run db:push` | Schema + Indizes |
| `npm run db:seed` | Basisdaten + Demo (ohne Demo: `SEED_DEMO=false`) |

---

## Lizenz

Quellcode: **GNU Affero General Public License v3.0** – siehe [LICENSE](LICENSE). Basiert auf dem [Nordverkehr Bewerbungsportal](https://github.com/Jannikjbi-official/nordverkehr-bewerbungsportal) (AGPL-3.0). Wer eine veränderte Version öffentlich betreibt, muss deren Quellcode zugänglich machen.

Name, Logo und Wortmarke „Nordverkehr“ sind nicht Teil der Lizenz – siehe [NOTICE.md](NOTICE.md). Nordverkehr ist ein Roleplay-Projekt und steht in keiner Verbindung zu Rockstar Games oder Take-Two Interactive.
