import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";
import { getDatabase } from "@/lib/db/database";

const ALLOWED_ACTIONS = new Set([
  "confirm_other_phone",
  "convert_to_rnr",
  "relink_call",
  "mark_unlogged_rnr",
  "dismiss_unlogged_call",
]);

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    const action = String(body?.action || "").trim();
    if (!ALLOWED_ACTIONS.has(action)) {
      return NextResponse.json({ error: "Invalid reconciliation action" }, { status: 400 });
    }

    const rawActivityId = body?.activityId ?? body?.activity_id;
    const rawCallLogId = body?.callLogId ?? body?.call_log_id;
    const activityId = rawActivityId !== undefined && rawActivityId !== null ? Number(rawActivityId) : undefined;
    const callLogId = rawCallLogId !== undefined && rawCallLogId !== null ? Number(rawCallLogId) : undefined;
    const otherPhoneChannel =
      typeof (body?.otherPhoneChannel ?? body?.other_phone_channel) === "string"
        ? String(body?.otherPhoneChannel ?? body?.other_phone_channel).trim()
        : undefined;
    const notes = typeof body?.notes === "string" ? body.notes : undefined;

    const db = getDatabase();

    // Authorization check for non-supervisors
    if (!session.permissions.canViewAllLeads) {
      if (activityId) {
        const actRow = db
          .prepare(
            `SELECT la.id, la.performed_by_id, l.assigned_to
             FROM lead_activities la
             JOIN leads l ON l.id = la.lead_id
             WHERE la.id = ?`
          )
          .get(activityId) as { id: number; performed_by_id?: string | null; assigned_to?: string | null } | undefined;
        if (!actRow) {
          return NextResponse.json({ error: "Activity not found" }, { status: 404 });
        }
        if (actRow.assigned_to !== session.user.id && actRow.performed_by_id !== session.user.id) {
          return NextResponse.json({ error: "Access denied" }, { status: 403 });
        }
      } else if (callLogId) {
        const callRow = db
          .prepare(
            `SELECT cs.id, cs.user_id, l.assigned_to
             FROM callsync_logs cs
             LEFT JOIN leads l ON l.id = cs.lead_id
             WHERE cs.id = ?`
          )
          .get(callLogId) as { id: number; user_id?: string | null; assigned_to?: string | null } | undefined;
        if (!callRow) {
          return NextResponse.json({ error: "Call log not found" }, { status: 404 });
        }
        if (callRow.assigned_to !== session.user.id && callRow.user_id !== session.user.id) {
          return NextResponse.json({ error: "Access denied" }, { status: 403 });
        }
      }
    }

    const result = CallSyncService.resolveReconciliationItem(
      {
        action: action as any,
        activityId: activityId && Number.isFinite(activityId) ? activityId : undefined,
        callLogId: callLogId && Number.isFinite(callLogId) ? callLogId : undefined,
        otherPhoneChannel,
        notes,
      },
      session.user
    );

    return NextResponse.json(result);
  } catch (err: any) {
    const message = err?.message || "Failed to resolve reconciliation item";
    const status = message.includes("not found") ? 404 : message.includes("required") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
