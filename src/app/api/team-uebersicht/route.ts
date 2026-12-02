import { bearerMatches } from "@/lib/cron";
import { publicEnv } from "@/lib/env";
import { buildTeamOverview } from "@/lib/team/overview";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Team-Übersicht für jannikjbi.de (Admin → Team): offene Arbeit als Zahlen.
 * Nur mit `Authorization: Bearer <TEAM_UEBERSICHT_TOKEN>`; ohne Variable oder
 * mit falschem Token sieht die Adresse aus, als gäbe es sie nicht (404).
 */
export async function GET(req: Request) {
  if (!bearerMatches(req, process.env.TEAM_UEBERSICHT_TOKEN)) {
    return new Response("Not Found", { status: 404, headers: NO_STORE });
  }
  const overview = await buildTeamOverview(publicEnv.appUrl);
  return Response.json(overview, { headers: NO_STORE });
}
