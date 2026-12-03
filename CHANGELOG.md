# Changelog – Nordverkehr Support-Center

Neueste Änderungen oben.

## 03.12.2026 – Kompakteres Portal und eigenes Logo

### Geändert
- **Alles kompakter:** Grundschrift 14 px statt 16/17 px, Abstände, Überschriften, Karten, Knöpfe, Eingabefelder und Tabellenzeilen zentral verkleinert (Design-Tokens in `globals.css`, `html` auf 87,5 %). Fließtext bleibt bei ~13 px, Hero und Header deutlich flacher.
- **Handy:** Knöpfe und Felder bleiben auf Touch-Geräten mindestens 36 px hoch; Eingabefelder nutzen dort 16 px, damit iOS beim Antippen nicht hineinzoomt.

### Neu
- **Eigenes Logo fürs Support-Center:** das rote „n“ der Marke mit einem Hilfe-Badge („?“). Im Header, auf der Login-Seite, als Favicon/App-Icon, als Bild in Discord-Nachrichten (`/support-logo.png`) und im PDF-Bescheid.

### Technik
- **Kleinere Docker-Images:** Web-Image ~216 MB statt ~289 MB (Node ohne npm/npx/corepack/yarn, Prisma-Dateien nur für Postgres). Setup-Image ~380 MB statt ~1,7 GB: Das Setup-Skript wird mit esbuild gebündelt und braucht nur noch `prisma`, `@prisma/client`, `@prisma/adapter-pg` und `dotenv` (Versionen aus dem Lockfile) statt aller Pakete samt Dev-Werkzeugen. Startbefehl kommt aus dem Dockerfile (`node setup.mjs`); in der Server-Compose wurde dafür der alte `command` (`npx tsx …`) entfernt.

## 03.12.2026 – DMs kommen auch bei geschlossenen Server-DMs an

### Neu
- **Login fügt unsere App gleich hinzu:** Ist im Discord Developer Portal „User Install“ erlaubt, fragt der Discord-Login zusätzlich `applications.commands` mit `integration_type=1` an. Discord zeigt dann „Dir Direktnachrichten senden“, und Bot-DMs kommen auch an, wenn jemand DMs für den Server ausgeschaltet hat. Solange User-Install aus ist, bleibt der Login wie bisher bei `identify` (sonst würde Discord den Login ablehnen). Wirkt erst nach einem frischen Login.
- **Eingangsbestätigung per DM** beim Einreichen eines Antrags – damit merken wir geschlossene DMs gleich am Anfang.
- **Hinweis bei geschlossenen DMs:** Kommt eine DM nicht an, sieht die Person im Portal (Dashboard, Tickets, Anträge) einen Hinweis mit Anleitung, Knopf „App hinzufügen“ und Knopf „DMs sind offen – jetzt prüfen“ (Test-DM; klappt sie, gehen liegengebliebene DMs der letzten 14 Tage noch einmal raus).
- **Frist bei Anträgen:** Zusätzlich erwähnt der Bot die Person in einem privaten Thread im Support-Kanal (mit denselben Knöpfen). Während der Frist (Einstellung „Frist bei geschlossenen DMs“, Standard 2 Stunden, 0 = aus) schickt der Server alle 5 Minuten eine kurze Test-DM. Klappt sie, endet die Frist. Sind die DMs nach Ablauf noch zu, wird ein offener Antrag automatisch abgelehnt – eigenes Ergebnis „Abgelehnt – DMs geschlossen“, **ohne Sperrfrist**.
- **Team:** Auf der Antragsseite steht, ob DMs ankommen; der Hinweis „DMs öffnen“ lässt sich pro Antrag einmal von Hand auslösen.
- Hilfe-Artikel „Keine DMs vom Bot? So machst du sie auf“.

### Angepasst an das Support-Center (bewusst anders als im Treffpunkt)
- **Tickets:** nur der Hinweis im Portal, nie Frist oder automatisches Schließen.
- **Kein Gespräch-Status:** abgelehnt werden kann jeder offene Antrag (eingereicht, in Prüfung, Rückfrage), entschiedene nie.
- **Vom Discord gebannte Personen:** kein Thread (sie sehen den Server nicht) und keine Frist – ein Entbannungsantrag wird nie wegen DMs abgelehnt. Im Portal sehen sie den Hinweis mit „App hinzufügen“.
- Wer DMs unter „Konto“ selbst abgeschaltet hat, bekommt weder Hinweis noch Frist.
- Thread im Support-Kanal statt eines eigenen Bewerbungs-Kanals; Zeitgeber im Server-Prozess (`instrumentation.ts`, jede Minute) statt eines eigenen Workers.

### Geändert
- Discord-Fehler **50278** („no mutual guilds“ – kommt bei ausgeschalteten Server-DMs, obwohl die Person auf dem Server ist) zählt wie 50007 als „DMs geschlossen“ und wird nicht mehr wiederholt.

### Technik
- Neue Spalten (additiv): `sup_users.dmClosedAt`, `sup_users.dmProbeAt`, `sup_requests.dmNoticeAt`, `dmDeadlineAt` (mit Index), `dmNoticeThreadId`, `dmNoticeManualAt`.
- Der Bot braucht im Support-Kanal „Private Threads erstellen“ und „Nachrichten in Threads senden“.

## 02.12.2026 – Beschwerde über Teammitglied, Bausteine, schlankes Deployment

### Neu
- **Eigene Ticket-Kategorie „Beschwerde über Teammitglied“** (nur im Portal, nie per Discord). Der Spieler wählt aus, um wen es geht (bis zu 5), dazu Ort, Datum, Uhrzeit und optional einen Clip. Die betroffene Person sieht das Ticket nie.
- **Wer bearbeitet die Beschwerde?** Automatisch eine Stufe über der betroffenen Person: über Support → Moderation und Leitung; über Moderation oder Leitung, ohne Auswahl oder wenn der Spieler „Nur die Leitung“ ankreuzt → nur die Leitung. Ist die beschuldigte Person die einzige in der Leitung, übernimmt die Moderation (so landet keine Beschwerde im Nichts). Gilt für Liste, Ticket, Suche, Anhänge und Exporte.
- **Beschwerde über den Inhaber:** Richtet sich eine Teambeschwerde nur gegen den Inhaber, antwortet das System automatisch (im Ticket und per DM). Discord-ID(s) und Text unter Team → Verwaltung → Einstellungen → „Teambeschwerden“. Die Antwort erscheint als normale Team-Nachricht von „NV Support (automatisch)“ und zählt in keiner Personen-Statistik.
- **Spieler-Akte von Teammitgliedern:** Abschnitt „Beschwerden über …“ – nur für die, die diese Beschwerden ohnehin sehen dürfen, nie für die Person selbst.
- **Neue Bausteine** für Spielerbeschwerden (angekommen, Angaben fehlen, Clip unvollständig, Maßnahme ergriffen, kein Regelverstoß) und Teambeschwerden (angekommen, Rückfrage, Gespräch geführt, berechtigt, Vorgehen war in Ordnung, eigentlich Einspruch). Neue Standard-Bausteine werden in bestehenden Datenbanken einmal nachgetragen; gelöschte kommen nicht zurück.

### Geändert
- „Spielerbeschwerde“ ist nur noch für Spieler – die Checkbox „betrifft ein Teammitglied“ ist durch die eigene Kategorie ersetzt.
- Discord-Panel: Hinweis und Knopf „🛡️ Beschwerde über Teammitglied“ (Panel neu posten mit `/support-panel`).
- **Datenschutzerklärung:** Hosting stimmt jetzt (eigener Server bei DeinServerHost.de, Standort bei Frankfurt am Main, davor Cloudflare) statt Vercel/Neon; Pusher (Live-Aktualisierung) ergänzt.
- **Docker-Image viel kleiner:** Next.js „standalone“ statt komplettem Projektordner; läuft als Nutzer `node`. Schema-Abgleich und Basisdaten laufen in einem eigenen Setup-Image beim Deploy.
- Vercel ist raus: `vercel.json` gelöscht, README (Architektur, Deployment, Variablen) und Code-Kommentare beschreiben den eigenen Server.

### Technik
- Neue Spalte `sup_tickets.complaintLevel` (additiv).

## 02.12.2026 – Team-Übersicht für jannikjbi.de

### Neu
- **Schnittstelle `GET /api/team-uebersicht`** für die Team-Übersicht auf jannikjbi.de (Admin → Team): neue Tickets ohne Antwort, Tickets mit Spieler-Antwort, offene Anträge, Entscheidungen zur Zustimmung, Rückerstattungen zur Prüfung bzw. noch im Spiel offen, Bug-Meldungen ohne Eintrag – je mit Anzahl, ältestem offenen Fall und „dringend“ ab 48 Stunden. Nur Zahlen, keine Namen oder Inhalte, Testdaten zählen nicht mit. Zugriff nur mit `Authorization: Bearer <TEAM_UEBERSICHT_TOKEN>`; ohne Variable oder mit falschem Token antwortet die Adresse mit 404.

## 02.12.2026 – Bug-Tracker, Spieler-Akte, Rückerstattung, Bewertungen

### Neu
- **Öffentlicher Bug-Tracker** unter `/bugs`: bekannte Fehler mit Status *gemeldet → bekannt → in Arbeit → behoben*, Fortschrittsleiste, Suche und Sortierung. Eingeloggte Spieler klicken „Betrifft mich auch“. Öffentlich ist nur, was das Team selbst schreibt – nie Ticket-Inhalte (nur die Anzahl der Meldungen). Private Daten (Discord-IDs, E-Mails, Telefonnummern, Tebex-/Ticket-IDs) lehnt das Formular ab.
- **Bug-Tracker im Team** (`/team/bugs`): Einträge anlegen und pflegen, Bug-Tickets direkt im Ticket verknüpfen oder als neuen Eintrag übernehmen, Liste der Bug-Tickets ohne Eintrag. Ändert sich der Status, steht ein Hinweis in den verknüpften offenen Tickets; Spieler sehen in ihrem Ticket den Link zum Eintrag.
- **Spieler-Akte** (`/team/spieler`): pro Person Tickets, Anträge, Verwarnungen/Strafen mit Verlauf, Notizen und eine Zeitleiste mit allem auf einen Blick. Verwarnungen trägt jetzt das ganze Team ein (optional mit Bezug zu einem Ticket); Bann, Kick, Jail und Geldstrafe weiterhin nur Moderation/Leitung. Suche nach Discord-ID auch für Personen, die nie im Portal waren – Verwarnung direkt eintragen oder Akte mit Discord-Profil anlegen. Aktive Einträge stehen im Ticket neben dem Spieler.
- **Ticket-Kategorie „Rückerstattung (Items/Geld)“** mit Pflichtfeldern: was, wann (Datum + Uhrzeit), wie, Beweis-Links (YouTube/Twitch/Medal, ein Link pro Zeile), Ingame-Name. Sieht nur Moderation/Leitung. Prüfung im Ticket mit Ergebnis *genehmigt / teilweise / abgelehnt*, „was wird erstattet“ und Begründung – der Spieler bekommt das Ergebnis im Ticket und per DM. Danach „im Spiel erstattet“ abhaken.
- **Bewertungen** (`/team/bewertungen`): Schnitt, Bewertungsquote, Anteil zufrieden, Verteilung der Sterne, nach Kategorie und Teammitglied (Einzelwerte nur Moderation/Leitung, Support sieht die eigenen), Kommentare mit Sterne-Filter.
- **Discord-Bewertung mit Kommentar:** Nach dem Klick auf die Sterne in der DM gibt es „Kommentar hinzufügen“ – öffnet ein Discord-Fenster.

### Geändert
- Discord-Panel und Startseite nennen Rückerstattung jetzt bei den Tickets und verlinken den Bug-Tracker (Panel neu posten mit `/support-panel`, damit es im Discord sichtbar wird).
- Ein erneuter Sterne-Klick in der DM löscht einen vorhandenen Kommentar nicht mehr.
- Navigation: „Bugs“ im Portal, „Bug-Tracker“ und „Bewertungen“ im Team-Bereich, „Spieler“ heißt jetzt „Spieler-Akten“.

### Technik
- Neue Tabellen `sup_bugs`, `sup_bug_votes`, `sup_refund_reviews`; neue Spalten `sup_tickets.bugId` und `sup_sanctions.ticketId` – alles additiv.
- Integrationstests laufen auch unter Windows (eingebettetes Postgres mit UTF-8).
