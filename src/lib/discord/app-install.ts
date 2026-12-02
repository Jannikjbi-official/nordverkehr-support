/**
 * „App zu meinen Apps hinzufügen“ (User-Install): Hat jemand unsere App so
 * hinzugefügt, kommen Bot-DMs auch dann an, wenn er DMs für den Discord-Server
 * ausgeschaltet hat (sonst lehnt Discord mit 50007 bzw. 50278 ab).
 *
 * Das geht direkt beim Login: Scope `applications.commands` + `integration_type=1`
 * – Discord zeigt dann „Dir Direktnachrichten senden“. Ein Login nur mit `identify`
 * installiert nichts. Voraussetzung: Im Developer Portal ist „User Install“ erlaubt
 * (GET /applications/@me → `integration_types_config` enthält "1"). Solange das aus
 * ist, bleibt der Login bei `identify` – sonst würde Discord den Login ablehnen.
 */

/** Reiner Install-Link (ohne Login) für den Knopf „App hinzufügen“. */
export const appInstallUrl = (clientId: string | null | undefined) =>
  clientId && /^\d{15,25}$/.test(clientId) ? `https://discord.com/oauth2/authorize?client_id=${clientId}&integration_type=1&scope=applications.commands` : null;

export const LOGIN_SCOPE_BASE = "identify";
export const LOGIN_SCOPE_WITH_INSTALL = "identify applications.commands";

/** Zusätzliche Parameter für die Discord-Anmeldung (rein, für Tests). */
export function loginAuthorizationParams(userInstall: boolean): Record<string, string> {
  return userInstall ? { scope: LOGIN_SCOPE_WITH_INSTALL, integration_type: "1" } : {};
}

interface AppInfo {
  id?: string;
  integration_types_config?: Record<string, unknown>;
}

/** Ist User-Install erlaubt UND ist die Login-App dieselbe wie der Bot? (rein, für Tests) */
export function userInstallReady(app: AppInfo | null, loginClientId: string | null | undefined): boolean {
  if (!app?.id || !loginClientId || app.id !== loginClientId) return false;
  return Object.prototype.hasOwnProperty.call(app.integration_types_config ?? {}, "1");
}

const TTL_OK = 10 * 60_000;
const TTL_ERROR = 60_000;
let cache: { value: boolean; until: number } | null = null;

/**
 * Darf der Login die App gleich mit hinzufügen? Fragt Discord höchstens alle 10 Minuten.
 * Bei Fehlern: der letzte bekannte Wert, sonst „nein“ (Login bleibt dann einfach bei identify).
 */
export async function isUserInstallEnabled(): Promise<boolean> {
  if (cache && cache.until > Date.now()) return cache.value;
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token || !process.env.AUTH_DISCORD_ID) return false;
  try {
    const res = await fetch("https://discord.com/api/v10/applications/@me", {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const value = userInstallReady((await res.json()) as AppInfo, process.env.AUTH_DISCORD_ID);
    cache = { value, until: Date.now() + TTL_OK };
    return value;
  } catch (e) {
    console.warn("[app-install] Discord nicht erreichbar:", (e as Error).message);
    const value = cache?.value ?? false;
    cache = { value, until: Date.now() + TTL_ERROR };
    return value;
  }
}

/** Install-Link nur, wenn User-Install wirklich erlaubt ist (sonst zeigt Discord eine Fehlerseite). */
export async function installUrlIfEnabled(): Promise<string | null> {
  return (await isUserInstallEnabled()) ? appInstallUrl(process.env.AUTH_DISCORD_ID) : null;
}

/** Nur für Tests. */
export function resetUserInstallCacheForTests(value: boolean | null = null) {
  cache = value === null ? null : { value, until: Date.now() + TTL_OK };
}
