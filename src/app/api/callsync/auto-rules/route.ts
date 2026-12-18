import { NextRequest, NextResponse } from "next/server";
import { getDatabase, withDbRetry } from "@/lib/db/database";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";
import type { CallSyncAutoDispositionRule } from "@/types/crm";

export const dynamic = "force-dynamic";

const VALID_DIRECTIONS = new Set(["outbound", "inbound", "any"]);
const VALID_DURATION_OPS = new Set(["eq_zero", "lt", "gte", "between"]);

function parseOptionalSeconds(val: unknown, fieldName: string): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`${fieldName} must be a non-negative number`);
  }
  return Math.floor(num);
}

function normalizeRules(rawRules: unknown[]): CallSyncAutoDispositionRule[] {
  return rawRules.map((item, idx) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Rule at index ${idx} must be an object`);
    }
    const r = item as Record<string, unknown>;

    const name = typeof r.name === "string" ? r.name.trim() : "";
    if (!name) {
      throw new Error(`Rule at index ${idx} must have a non-empty name`);
    }

    const id =
      typeof r.id === "string" && r.id.trim()
        ? r.id.trim()
        : `rule_${Date.now()}_${idx + 1}`;

    const direction = typeof r.direction === "string" ? r.direction : "any";
    if (!VALID_DIRECTIONS.has(direction)) {
      throw new Error(`Rule "${name}" has invalid direction: ${direction}`);
    }

    const durationOp = typeof r.duration_op === "string" ? r.duration_op : "eq_zero";
    if (!VALID_DURATION_OPS.has(durationOp)) {
      throw new Error(`Rule "${name}" has invalid duration_op: ${durationOp}`);
    }

    const rawMin = Number(r.duration_min_sec ?? 0);
    const rawMax = Number(r.duration_max_sec ?? 0);
    if (!Number.isFinite(rawMin) || rawMin < 0 || !Number.isFinite(rawMax) || rawMax < 0) {
      throw new Error(`Rule "${name}" has invalid duration bounds`);
    }

    const duration_min_sec = durationOp === "eq_zero" ? 0 : Math.floor(rawMin);
    const duration_max_sec = durationOp === "eq_zero" ? 0 : Math.floor(rawMax);
    if (durationOp === "between" && duration_max_sec < duration_min_sec) {
      throw new Error(`Rule "${name}" max duration must be >= min duration`);
    }

    const ring_min_sec = parseOptionalSeconds(r.ring_min_sec, "ring_min_sec");
    const ring_max_sec = parseOptionalSeconds(r.ring_max_sec, "ring_max_sec");
    if (ring_min_sec !== null && ring_max_sec !== null && ring_max_sec < ring_min_sec) {
      throw new Error(`Rule "${name}" ring_max_sec must be >= ring_min_sec`);
    }

    const enabled = Boolean(r.enabled);
    const disposition_id =
      typeof r.disposition_id === "string" ? r.disposition_id.trim() : "";
    if (enabled && !disposition_id) {
      throw new Error(`Rule "${name}" requires a disposition when enabled`);
    }

    const sub_disposition_id =
      typeof r.sub_disposition_id === "string" && r.sub_disposition_id.trim()
        ? r.sub_disposition_id.trim()
        : null;

    return {
      id,
      name,
      enabled,
      direction: direction as CallSyncAutoDispositionRule["direction"],
      duration_op: durationOp as CallSyncAutoDispositionRule["duration_op"],
      duration_min_sec,
      duration_max_sec,
      ring_min_sec,
      ring_max_sec,
      disposition_id,
      sub_disposition_id,
      mark_unreachable: Boolean(r.mark_unreachable),
      priority: idx + 1,
    };
  });
}

export async function GET(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const db = getDatabase();
    const rules = CallSyncService.getAutoDispositionRules(true, db);
    const dispositions = db
      .prepare("SELECT * FROM dispositions WHERE is_active = 1 ORDER BY display_order ASC, score DESC")
      .all();
    const subDispositions = db
      .prepare("SELECT * FROM sub_dispositions WHERE is_active = 1 ORDER BY display_order ASC")
      .all();

    return NextResponse.json({ rules, dispositions, subDispositions });
  } catch (error: any) {
    console.error("Failed to fetch CallSync auto-disposition rules:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch CallSync auto-disposition rules" },
      { status: 500 }
    );
  }
}

async function handleSave(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request, "canManageCampaigns");
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    if (!body || !Array.isArray(body.rules)) {
      return NextResponse.json({ error: "rules must be an array" }, { status: 400 });
    }

    const rules = normalizeRules(body.rules);
    const db = getDatabase();

    withDbRetry(() => {
      db.prepare(
        `INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config, updated_at)
         VALUES (
           'callsync_auto_disposition',
           'CallSync Auto-Disposition Rules',
           'Automatic disposition rules evaluated on unlogged CallSync calls',
           'callsync_auto_disposition',
           1,
           ?,
           CURRENT_TIMESTAMP
         )
         ON CONFLICT(id) DO UPDATE SET
           config = excluded.config,
           policy_type = 'callsync_auto_disposition',
           is_enabled = 1,
           updated_at = CURRENT_TIMESTAMP`
      ).run(JSON.stringify({ rules }));
    });

    return NextResponse.json({ success: true, rules });
  } catch (error: any) {
    const msg = error?.message || "Failed to save CallSync auto-disposition rules";
    const isValidation =
      msg.includes("Rule ") || msg.includes("rules must") || msg.includes("ring_");
    return NextResponse.json({ error: msg }, { status: isValidation ? 400 : 500 });
  }
}

export async function PUT(request: NextRequest) {
  return handleSave(request);
}

export async function PATCH(request: NextRequest) {
  return handleSave(request);
}
