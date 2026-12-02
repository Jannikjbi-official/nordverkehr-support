/**
 * Läuft einmal beim Start des Servers (Next.js).
 *
 * Einziger Zeitgeber im Support-Center: DM-Fristen bei geschlossenen DMs
 * (lib/requests/dm-deadline.ts). Jede Minute ein Blick in die Datenbank – nur wenn
 * eine Frist läuft, gibt es alle paar Minuten eine Test-DM. Mehrere Instanzen
 * arbeiten über eine Sperre in der DB nie gleichzeitig.
 *
 * Aus: DM_DEADLINE_TIMER=0 (z. B. lokal). In Tests und beim Build läuft nichts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.DM_DEADLINE_TIMER === "0") return;
  if (!process.env.DISCORD_BOT_TOKEN) return;

  const tick = async () => {
    try {
      const { acquireLease } = await import("@/lib/housekeeping");
      if (!(await acquireLease("dm-deadlines", 50_000))) return;
      const { runDmDeadlines } = await import("@/lib/requests/dm-deadline");
      await runDmDeadlines();
    } catch (e) {
      console.error("[dm-deadline] Zeitgeber", e);
    }
  };
  const timer = setInterval(tick, 60_000);
  timer.unref?.();
}
