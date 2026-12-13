import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { DispositionSopService } from "@/lib/services/dispositionSopService";
import { CallSyncService } from "@/lib/services/callSyncService";
import { WebhookService } from "@/lib/services/webhookService";
import { getDatabase } from "@/lib/db/database";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const { id } = await context.params;
    const leadId = parseInt(id, 10);
    if (isNaN(leadId)) {
      return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
    }

    const lead = LeadsService.getLeadById(leadId);
    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const body = await request.json();
    const {
      disposition_id,
      sub_disposition_id,
      notes,
      callback_at,
      status,
      call_outcome,
      call_log_id,
      call_source,
      other_phone_channel,
      other_phone_call_id,
    } = body;

    const db = getDatabase();

    // Relaxed counselor IDOR check: allow assigned counselor OR Caller B with a synced call on this lead in last 24h (or matching call_log_id)
    if (!session.permissions.canViewAllLeads && lead.assigned_to !== session.user.id) {
      const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const callerBCall = db
        .prepare(
          `SELECT id FROM callsync_logs
           WHERE lead_id = ? AND user_id = ?
             AND (call_timestamp >= ? OR id = ?)
           LIMIT 1`
        )
        .get(leadId, session.user.id, cutoff24h, Number(call_log_id) || -1);
      if (!callerBCall) {
        return NextResponse.json(
          { error: "Access denied. You can only log dispositions for your assigned leads." },
          { status: 403 }
        );
      }
    }

    const validCallSources = new Set(["callsync", "other_phone", "whatsapp", "in_person"]);
    const validOtherChannels = new Set(["personal_sim", "whatsapp", "alternate_number", "in_person"]);
    const normalizedCallSource: "callsync" | "other_phone" | "whatsapp" | "in_person" =
      typeof call_source === "string" && validCallSources.has(call_source)
        ? (call_source as any)
        : "callsync";
    const normalizedOtherChannel: string | null =
      typeof other_phone_channel === "string" && validOtherChannels.has(other_phone_channel)
        ? other_phone_channel
        : null;

    // Determine if this disposition is unreachable vs connected
    let dispRow: { category?: string | null; code?: string | null } | undefined;
    if (disposition_id) {
      dispRow = db
        .prepare("SELECT category, code FROM dispositions WHERE id = ?")
        .get(disposition_id) as { category?: string | null; code?: string | null } | undefined;
    }
    const isUnreachableOutcome =
      call_outcome === "unreachable" ||
      call_outcome === "no_answer" ||
      call_outcome === "busy" ||
      call_outcome === "switched_off" ||
      dispRow?.category === "unreachable" ||
      ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(dispRow?.code || "");

    let callVerified: true | "pending" | "exempt" | null = null;
    let resolvedCallLogId: number | null = null;
    let verificationFlag:
      | null
      | "mismatch_unanswered"
      | "mismatch_short_call"
      | "mismatch_connected_rnr" = null;

    if (normalizedCallSource === "other_phone") {
      const requestedUnlinkedId = Number(other_phone_call_id || call_log_id);
      if (!Number.isFinite(requestedUnlinkedId) || requestedUnlinkedId <= 0) {
        return NextResponse.json(
          { error: "Select an unlinked phone number from your last 24h CallSync log to use Other Phone." },
          { status: 400 }
        );
      }

      const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const unlinkedCall = db
        .prepare(
          `SELECT id, duration_sec FROM callsync_logs
           WHERE id = ? AND user_id = ? AND lead_id IS NULL AND call_timestamp >= ?`
        )
        .get(requestedUnlinkedId, session.user.id, cutoff24h) as
        | { id: number; duration_sec: number }
        | undefined;

      if (!unlinkedCall) {
        return NextResponse.json(
          { error: "Selected call is not an unlinked call from your own CallSync log in the last 24 hours." },
          { status: 400 }
        );
      }

      // Auto-link this call & save its number to the lead's alternate_contacts
      CallSyncService.linkUnmatchedCallToLead(unlinkedCall.id, leadId, "Alternate", session.user);

      // Verify outcome against the linked call's real duration
      resolvedCallLogId = unlinkedCall.id;
      callVerified = true;
      const dur = Number(unlinkedCall.duration_sec || 0);
      if (!isUnreachableOutcome) {
        if (dur === 0) verificationFlag = "mismatch_unanswered";
        else if (dur < CallSyncService.MIN_CONNECTED_SEC) verificationFlag = "mismatch_short_call";
      } else if (dur >= CallSyncService.MIN_CONNECTED_SEC) {
        verificationFlag = "mismatch_connected_rnr";
      }
    } else if (normalizedCallSource !== "callsync") {
      callVerified = "exempt";
    } else {
      if (typeof call_log_id === "number" && Number.isFinite(call_log_id) && call_log_id > 0) {
        const matchedCall = db
          .prepare("SELECT id, duration_sec FROM callsync_logs WHERE id = ? AND lead_id = ?")
          .get(call_log_id, leadId) as { id: number; duration_sec: number } | undefined;
        if (matchedCall) {
          resolvedCallLogId = matchedCall.id;
          callVerified = true;
          const dur = Number(matchedCall.duration_sec || 0);
          if (!isUnreachableOutcome) {
            if (dur === 0) verificationFlag = "mismatch_unanswered";
            else if (dur < CallSyncService.MIN_CONNECTED_SEC) verificationFlag = "mismatch_short_call";
          } else if (dur >= CallSyncService.MIN_CONNECTED_SEC) {
            verificationFlag = "mismatch_connected_rnr";
          }
        }
      }

      const csCfg = CallSyncService.getRawSettings();
      if (resolvedCallLogId === null && csCfg.is_enabled && csCfg.company_key) {
        // Skip blocking syncNow() if synced < 45s ago
        const lastSyncedMs = csCfg.last_synced_at
          ? new Date(
              /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(csCfg.last_synced_at.trim())
                ? csCfg.last_synced_at.trim().replace(" ", "T") + "Z"
                : csCfg.last_synced_at
            ).getTime()
          : 0;
        const syncedRecently = !Number.isNaN(lastSyncedMs) && Date.now() - lastSyncedMs < 45_000;
        if (!syncedRecently) {
          await CallSyncService.syncNow({
            onlyUserId: session.user.role === "telecaller" ? session.user.id : undefined,
          }).catch(() => null);
        }

        const nowMs = Date.now();
        const recentCalls = CallSyncService.getRecentCallsForLead(leadId, 10);
        const unloggedInWindow = recentCalls.filter((c) => {
          if (c.is_already_logged) return false;
          const cMs = new Date(c.call_timestamp).getTime();
          return !Number.isNaN(cMs) && Math.abs(nowMs - cMs) <= CallSyncService.MATCH_WINDOW_MS;
        });

        // Avoid prematurely locking Connected outcomes to 0..4s calls when call_log_id is omitted
        const autoCall = isUnreachableOutcome
          ? unloggedInWindow.find((c) => Number(c.duration_sec || 0) === 0) ||
            unloggedInWindow.find((c) => Number(c.duration_sec || 0) < CallSyncService.MIN_CONNECTED_SEC)
          : unloggedInWindow.find((c) => Number(c.duration_sec || 0) >= CallSyncService.MIN_CONNECTED_SEC);

        if (autoCall) {
          resolvedCallLogId = autoCall.id;
          callVerified = true;
        } else {
          callVerified = "pending";
        }
      }
    }

    const updatedLead = LeadsService.updateLeadDisposition(
      leadId,
      disposition_id !== undefined ? disposition_id : null,
      notes,
      callback_at,
      status,
      sub_disposition_id !== undefined ? sub_disposition_id : null,
      session.user,
      call_outcome !== undefined ? call_outcome : null
    );

    if (
      callVerified !== null ||
      resolvedCallLogId !== null ||
      normalizedCallSource !== "callsync" ||
      normalizedOtherChannel !== null
    ) {
      try {
        const latestDisp = db
          .prepare(
            `SELECT id, metadata FROM lead_activities
             WHERE lead_id = ? AND activity_type IN ('disposition', 'call_attempt')
             ORDER BY id DESC LIMIT 1`
          )
          .get(leadId) as { id: number; metadata?: string | null } | undefined;
        if (latestDisp) {
          let meta: Record<string, any> = {};
          try {
            meta = latestDisp.metadata ? JSON.parse(latestDisp.metadata) : {};
          } catch {}
          if (callVerified !== null) meta.call_verified = callVerified;
          if (resolvedCallLogId !== null) meta.call_log_id = resolvedCallLogId;
          if (verificationFlag !== null) meta.verification_flag = verificationFlag;
          meta.call_source = normalizedCallSource;
          if (normalizedOtherChannel) meta.other_phone_channel = normalizedOtherChannel;
          db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(
            JSON.stringify(meta),
            latestDisp.id
          );
        }
      } catch {}
    }

    const sopTriggered = DispositionSopService.executeTriggersForDisposition({
      leadId,
      dispositionId: disposition_id || null,
      subDispositionId: sub_disposition_id || null,
      actor: session.user,
    });

    WebhookService.dispatch("disposition.logged", {
      lead_id: leadId,
      disposition_id: disposition_id || null,
      sub_disposition_id: sub_disposition_id || null,
      call_outcome: call_outcome || null,
      call_log_id: resolvedCallLogId,
      notes: notes || null,
      callback_at: callback_at || null,
      previous_status: lead.status,
      status: updatedLead?.status,
      actor: session.user.name,
    });

    if (updatedLead?.status && updatedLead.status !== lead.status) {
      WebhookService.dispatch("stage.changed", {
        lead_id: leadId,
        old_status: lead.status,
        new_status: updatedLead.status,
        actor: session.user.name,
      });
    }

    if (callback_at) {
      WebhookService.dispatch("callback.scheduled", {
        lead_id: leadId,
        callback_at,
        notes: notes || null,
        actor: session.user.name,
      });
    }

    return NextResponse.json({
      ...updatedLead,
      success: true,
      lead: updatedLead,
      sopTriggered,
      callVerified,
    });
  } catch (error: any) {
    console.error("Failed to update lead disposition:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update lead disposition" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return POST(request, context);
}

