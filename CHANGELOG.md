# Changelog – Nordverkehr Support-Center

Neueste Änderungen oben.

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
