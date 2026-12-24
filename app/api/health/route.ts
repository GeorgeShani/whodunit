/**
 * GET /api/health: a non-secret liveness probe that never touches the model.
 * `runtimeCache` says whether the cost limits and the accusation cache record (docs/OPERATIONS.md) are shared across
 * instances ("vercel") or only per instance ("memory").
 * `db` is the closed-games database (#39): "ok" (SELECT 1 answered within ~3 s), "unreachable" (error or timeout:
 * accusations fail closed with a 503 until it's back; e.g. a paused Supabase project) or "unconfigured" (no
 * DATABASE_URL: the cache-only record applies). Always 200: health reports the state, it doesn't fail on it.
 * `dbDiagnostic` (when DATABASE_URL is set): the URL's non-secret shape (host kind, port, user shape, paste-mistake
 * booleans) and the connection error class, see lib/db-diagnostic.ts. Never the URL, user or password.
 * On a preview only, the outage switch (lib/test-outage.ts) reports `db: "unreachable", simulatedOutage: true`.
 * `caseData`: per public case, where its private side is read from: "private" (a private mirror has cases/<id>/) or
 * "public" (the repo files only). Names only, never contents.
 * Also the target of the daily keep-awake cron in vercel.json (docs/OPERATIONS.md).
 */
import { NextResponse } from "next/server";
import { dbHealthReport } from "@/lib/closed-games";
import { runtimeCacheBackend } from "@/lib/runtime-kv";
import { simulatedDbOutage } from "@/lib/test-outage";
import { caseDataSources } from "@/lib/case-data-health";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
  // Preview-only outage switch (lib/test-outage.ts): report the pretend outage so QA can confirm it took effect.
  if (simulatedDbOutage(request?.headers)) {
    return NextResponse.json({ ok: true, runtimeCache: runtimeCacheBackend(), db: "unreachable", simulatedOutage: true, caseData: caseDataSources() }, { headers: { "cache-control": "no-store" } });
  }
  const report = await dbHealthReport();
  return NextResponse.json({ ok: true, runtimeCache: runtimeCacheBackend(), ...report, caseData: caseDataSources() }, { headers: { "cache-control": "no-store" } });
}
