import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { processEmailCampaignBatch } from "@/lib/services/email-campaigns";
import { assertLocalDatabaseSafety } from "@/scripts/local-database-safety.mjs";

export const maxDuration = 300;

function schedulerAuthorised(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || !auth) {
    return false;
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(auth);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function previewSchedulerGate(request: Request) {
  if (
    process.env.VERCEL_ENV !== "preview" ||
    process.env.VERCEL_GIT_COMMIT_REF !== "preview" ||
    !schedulerAuthorised(request)
  ) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    assertLocalDatabaseSafety(process.env);
  } catch {
    return NextResponse.json({ error: "Neon Preview no verificado" }, { status: 503 });
  }
}

export function GET(request: Request) {
  const denied = previewSchedulerGate(request);
  return denied ?? NextResponse.json({ ok: true, preview: true, dryRun: true });
}

export async function POST(request: Request) {
  const denied = previewSchedulerGate(request);
  if (denied) {
    return denied;
  }
  const started = Date.now();
  let processed = 0;
  // Drain due work across campaigns, leaving room for the final batch to finish.
  while (Date.now() - started < 45_000 && processed < 250) {
    const result = await processEmailCampaignBatch();
    processed += result.processed;
    if (!result.processed) {
      break;
    }
  }
  return NextResponse.json({ ok: true, processed });
}
