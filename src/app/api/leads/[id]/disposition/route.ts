import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { DispositionSopService } from "@/lib/services/dispositionSopService";
import { CallSyncService } from "@/lib/services/callSyncService";
import { WebhookService } from "@/lib/services/webhookService";
import { FlowService } from "@/lib/services/flowService";
import { SyncService } from "@/lib/services/syncService";
import { WhatsappService } from "@/lib/services/whatsappService";
import { evaluateCallLogRule } from "@/types/flow";
import { getDatabase } from "@/lib/db/database";

const ALLOWED_LINKABLE_ACTIVITY_TYPES = new Set(["call", "whatsapp", "communication", "voice_broadcast"]);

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
      linked_activity_id,
    } = body;

    const db = getDatabase();

    let resolvedLinkedActivityId: number | null = null;
    let linkedMeta: Record<string, any> = {};
    if (linked_activity_id !== undefined && linked_activity_id !== null && linked_activity_id !== "") {
      const parsedLinkedId = Number(linked_activity_id);
      if (!Number.isInteger(parsedLinkedId) || parsedLinkedId <= 0) {
        return NextResponse.json({ error: "Invalid linked_activity_id" }, { status: 400 });
      }
      const linkedActivity = db
        .prepare("SELECT id, activity_type, metadata FROM lead_activities WHERE id = ? AND lead_id = ?")
        .get(parsedLinkedId, leadId) as
        | { id: number; activity_type?: string | null; metadata?: string | null }
        | undefined;
      if (!linkedActivity) {
        return NextResponse.json({ error: "Linked activity not found" }, { status: 404 });
      }
      if (!ALLOWED_LINKABLE_ACTIVITY_TYPES.has(String(linkedActivity.activity_type || "").toLowerCase())) {
        return NextResponse.json(
          { error: "Dispositions can only be attached to call, WhatsApp, or voice broadcast activities." },
          { status: 400 }
        );
      }
      resolvedLinkedActivityId = linkedActivity.id;
      if (linkedActivity.metadata) {
        try {
          linkedMeta = JSON.parse(linkedActivity.metadata) || {};
        } catch {}
      }
    }

    const explicitCallLogId =
      typeof call_log_id === "number" && Number.isFinite(call_log_id) && call_log_id > 0
        ? call_log_id
        : undefined;
    const linkedCallLogId =
      typeof linkedMeta.call_log_id === "number" &&
      Number.isFinite(linkedMeta.call_log_id) &&
      linkedMeta.call_log_id > 0
        ? linkedMeta.call_log_id
        : Number.isFinite(Number(linkedMeta.call_log_id)) && Number(linkedMeta.call_log_id) > 0
          ? Number(linkedMeta.call_log_id)
          : undefined;
    const adoptedFromLinked = explicitCallLogId === undefined && linkedCallLogId !== undefined;
    const effectiveCallLogId = explicitCallLogId ?? linkedCallLogId;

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
        .get(leadId, session.user.id, cutoff24h, Number(effectiveCallLogId) || -1);
      if (!callerBCall) {
        return NextResponse.json(
          { error: "Access denied. You can only log dispositions for your assigned leads." },
          { status: 403 }
        );
      }
    }

    const validCallSources = new Set(["callsync", "other_phone", "whatsapp", "in_person", "activity"]);
    const validOtherChannels = new Set(["personal_sim", "whatsapp", "alternate_number", "in_person"]);
    let normalizedCallSource: "callsync" | "other_phone" | "whatsapp" | "in_person" | "activity" =
      typeof call_source === "string" && validCallSources.has(call_source)
        ? (call_source as any)
        : "callsync";
    if (adoptedFromLinked) {
      normalizedCallSource = "callsync";
    } else if (
      resolvedLinkedActivityId !== null &&
      effectiveCallLogId === undefined &&
      normalizedCallSource !== "other_phone" &&
      (typeof call_source !== "string" || !validCallSources.has(call_source) || call_source === "callsync" || call_source === "activity")
    ) {
      normalizedCallSource = "activity";
    }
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

    // Read caller guardrail policy
    let enforceCooldownLock = true;
    let otherPhoneWindowMinutes = 30;
    let requireCallLogStrict = false;
    try {
      const guardrailRow = db
        .prepare("SELECT is_enabled, config FROM crm_policies WHERE id = 'call_verification_guardrail'")
        .get() as { is_enabled: number; config: string } | undefined;
      if (guardrailRow) {
        if (!guardrailRow.is_enabled) {
          enforceCooldownLock = false;
          otherPhoneWindowMinutes = 24 * 60;
          requireCallLogStrict = false;
        } else if (guardrailRow.config) {
          const gCfg = JSON.parse(guardrailRow.config);
          if (typeof gCfg.enforce_cooldown_lock === "boolean") enforceCooldownLock = gCfg.enforce_cooldown_lock;
          if (typeof gCfg.other_phone_window_minutes === "number" && gCfg.other_phone_window_minutes > 0) {
            otherPhoneWindowMinutes = gCfg.other_phone_window_minutes;
          }
          if (typeof gCfg.require_call_log_strict === "boolean") requireCallLogStrict = gCfg.require_call_log_strict;
        }
      }
    } catch {}

    // Enforce cooldown lock for non-admin/non-team_lead callers on unreachable attempts
    const isManager = ["admin", "team_lead"].includes(session.user.role);
    if (isUnreachableOutcome && enforceCooldownLock && !isManager && lead.cooldown_until) {
      const cdMs = new Date(lead.cooldown_until).getTime();
      if (!Number.isNaN(cdMs) && cdMs > Date.now()) {
        const retryAt = new Date(cdMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return NextResponse.json(
          { error: `Cooldown active until ${retryAt}. Wait for the retry window before logging another unreachable attempt.` },
          { status: 409 }
        );
      }
    }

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

      const cutoffOtherIso = new Date(Date.now() - otherPhoneWindowMinutes * 60 * 1000).toISOString();
      const unlinkedCall = db
        .prepare(
          `SELECT id, duration_sec FROM callsync_logs
           WHERE id = ? AND user_id = ? AND lead_id IS NULL AND call_timestamp >= ?`
        )
        .get(requestedUnlinkedId, session.user.id, cutoffOtherIso) as
        | { id: number; duration_sec: number }
        | undefined;

      if (!unlinkedCall) {
        return NextResponse.json(
          { error: `Selected call is not an unlinked call from your CallSync log in the last ${otherPhoneWindowMinutes} minutes.` },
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
      if (typeof effectiveCallLogId === "number" && Number.isFinite(effectiveCallLogId) && effectiveCallLogId > 0) {
        const matchedCall = db
          .prepare("SELECT id, duration_sec FROM callsync_logs WHERE id = ? AND lead_id = ?")
          .get(effectiveCallLogId, leadId) as { id: number; duration_sec: number } | undefined;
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

      const findAutoCallMatch = () => {
        const nowMs = Date.now();
        const recentCalls = CallSyncService.getRecentCallsForLead(leadId, 10);
        const unloggedInWindow = recentCalls.filter((c) => {
          if (c.is_already_logged) return false;
          const cMs = new Date(c.call_timestamp).getTime();
          return !Number.isNaN(cMs) && Math.abs(nowMs - cMs) <= CallSyncService.MATCH_WINDOW_MS;
        });

        // Avoid prematurely locking Connected outcomes to 0..4s calls when call_log_id is omitted
        return isUnreachableOutcome
          ? unloggedInWindow.find((c) => Number(c.duration_sec || 0) === 0) ||
              unloggedInWindow.find((c) => Number(c.duration_sec || 0) < CallSyncService.MIN_CONNECTED_SEC)
          : unloggedInWindow.find((c) => Number(c.duration_sec || 0) >= CallSyncService.MIN_CONNECTED_SEC);
      };

      // 1. Always check existing synced CallSync logs first (even if background auto-sync is off)
      if (resolvedCallLogId === null) {
        const existingAutoCall = findAutoCallMatch();
        if (existingAutoCall) {
          resolvedCallLogId = existingAutoCall.id;
          callVerified = true;
          const dur = Number(existingAutoCall.duration_sec || 0);
          if (!isUnreachableOutcome) {
            if (dur === 0) verificationFlag = "mismatch_unanswered";
            else if (dur < CallSyncService.MIN_CONNECTED_SEC) verificationFlag = "mismatch_short_call";
          } else if (dur >= CallSyncService.MIN_CONNECTED_SEC) {
            verificationFlag = "mismatch_connected_rnr";
          }
        }
      }

      // 2. Check whether this counselor has an inbuilt Mobile CallSync device or legacy CallSync API enabled.
      const hasMobileDevice = Boolean(
        db
          .prepare("SELECT 1 FROM mobile_sync_devices WHERE user_id = ? LIMIT 1")
          .get(session.user.id)
      );
      const hasLegacySync = Boolean(csCfg.is_enabled && csCfg.company_key);

      if (resolvedCallLogId === null && (hasMobileDevice || hasLegacySync)) {
        if (hasLegacySync) {
          const lastSyncedMs = csCfg.last_synced_at
            ? new Date(
                /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(csCfg.last_synced_at.trim())
                  ? csCfg.last_synced_at.trim().replace(" ", "T") + "Z"
                  : csCfg.last_synced_at
              ).getTime()
            : 0;
          const syncedRecently = !Number.isNaN(lastSyncedMs) && Date.now() - lastSyncedMs < 15_000;
          if (!syncedRecently) {
            setImmediate(() => {
              void CallSyncService.syncNow({
                onlyUserId: session.user.role === "telecaller" ? session.user.id : undefined,
              }).catch(() => {});
            });
          }
        }

        if (requireCallLogStrict && isUnreachableOutcome && !isManager) {
          return NextResponse.json(
            {
              error:
                "No matching synced call found yet. Please dial the number first and let the DreamDesk mobile app sync.",
            },
            { status: 400 }
          );
        }
        callVerified = "pending";
      } else if (resolvedCallLogId === null) {
        // No CallSync source configured for this counselor: check Voice Broadcast; otherwise mark exempt
        try {
          const cutoff15m = new Date(Date.now() - 15 * 60 * 1000).toISOString();
          const recentVb = db
            .prepare(
              `SELECT id, duration FROM vb_campaign_leads
               WHERE crm_lead_id = ? AND completed_at >= ?
               ORDER BY completed_at DESC LIMIT 1`
            )
            .get(leadId, cutoff15m) as { id: string; duration: number } | undefined;
          if (recentVb) {
            callVerified = true;
          } else {
            callVerified = "exempt";
          }
        } catch {
          callVerified = "exempt";
        }
      }
    }

    // Flow Studio Call-Log Eligibility Gate (block or warn based on direction/duration/ring/CallSync presence)
    const preSubName =
      typeof body?.sub_disposition_name === "string"
        ? body.sub_disposition_name
        : null;
    const overrideRequested = Boolean(body?.override_call_log_rule);
    let callLogRuleMeta: { status: "warn" | "overridden"; reason: string } | null = null;
    const preResolvedFlow = FlowService.resolveActionForDispositionLog(
      lead.campaign_id,
      disposition_id || null,
      preSubName
    );
    if (preResolvedFlow?.effective.call_log_rule?.enabled) {
      let targetCallRow: {
        call_type?: string | null;
        duration_sec?: number | null;
        ring_sec?: number | null;
      } | null = null;
      if (resolvedCallLogId !== null) {
        targetCallRow =
          (db
            .prepare(
              `SELECT call_type, duration_sec, ring_sec FROM callsync_logs WHERE id = ?`
            )
            .get(resolvedCallLogId) as {
            call_type?: string | null;
            duration_sec?: number | null;
            ring_sec?: number | null;
          } | undefined) || null;
      } else {
        targetCallRow =
          (db
            .prepare(
              `SELECT call_type, duration_sec, ring_sec FROM callsync_logs
               WHERE lead_id = ?
               ORDER BY call_timestamp DESC, id DESC LIMIT 1`
            )
            .get(leadId) as {
            call_type?: string | null;
            duration_sec?: number | null;
            ring_sec?: number | null;
          } | undefined) || null;
      }

      const evalRes = evaluateCallLogRule(
        preResolvedFlow.effective.call_log_rule,
        targetCallRow,
        {
          userRole: session.user.role,
          callSource: normalizedCallSource,
          overrideRequested,
        }
      );

      if (!evalRes.allowed) {
        return NextResponse.json(
          {
            error: evalRes.reason || "This disposition is not allowed for this call log.",
            call_log_rule_blocked: true,
            can_override: evalRes.canOverride,
          },
          { status: 400 }
        );
      }

      if (evalRes.mode === "warn" && evalRes.reason) {
        callLogRuleMeta = {
          status:
            overrideRequested && evalRes.canOverride ? "overridden" : "warn",
          reason: evalRes.reason,
        };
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
      normalizedOtherChannel !== null ||
      resolvedLinkedActivityId !== null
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
          if (resolvedLinkedActivityId !== null) meta.linked_activity_id = resolvedLinkedActivityId;
          if (callLogRuleMeta) {
            meta.call_log_rule_status = callLogRuleMeta.status;
            meta.call_log_rule_reason = callLogRuleMeta.reason;
          }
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

    // Execute Flow Studio linked actions (Campaign change, Assign user, Tags, WhatsApp)
    const flowActionsExecuted: string[] = [];
    let openWhatsapp = false;
    let freshLeadAfterActions = updatedLead;
    try {
      const subName = typeof body?.sub_disposition_name === "string" ? body.sub_disposition_name : null;
      const resolvedFlowAction = FlowService.resolveActionForDispositionLog(
        lead.campaign_id,
        disposition_id || null,
        subName
      );
      if (resolvedFlowAction) {
        const { actions, whatsapp_intent } = resolvedFlowAction.effective;

        if (actions.change_campaign_id && actions.change_campaign_id !== lead.campaign_id) {
          LeadsService.updateLeadField(leadId, "campaign_id", actions.change_campaign_id, {
            currentUser: session.user,
            overridePolicy: true,
          });
          flowActionsExecuted.push(`Campaign changed`);
        }

        if (actions.assign_to_user_id && actions.assign_to_user_id !== lead.assigned_to) {
          LeadsService.updateLeadField(leadId, "assigned_to", actions.assign_to_user_id, {
            currentUser: session.user,
            overridePolicy: true,
          });
          flowActionsExecuted.push(`Lead reassigned`);
          try {
            SyncService.publish("notification", "LEAD_HANDOFF", {
              entityId: leadId,
              userId: actions.assign_to_user_id,
              data: { leadId, from: session.user.name, reason: resolvedFlowAction.outcome.name },
            });
          } catch {}
        }

        if (
          (actions.add_tags && actions.add_tags.length > 0) ||
          (actions.remove_tags && actions.remove_tags.length > 0)
        ) {
          const currentTagsRow = db
            .prepare("SELECT tags FROM leads WHERE id = ?")
            .get(leadId) as { tags?: string | null } | undefined;
          let tagList: string[] = [];
          try {
            const parsed = JSON.parse(currentTagsRow?.tags || "[]");
            if (Array.isArray(parsed)) tagList = parsed.map((t) => String(t).trim()).filter(Boolean);
          } catch {}
          const removeSet = new Set((actions.remove_tags || []).map((t) => t.toLowerCase()));
          tagList = tagList.filter((t) => !removeSet.has(t.toLowerCase()));
          for (const t of actions.add_tags || []) {
            if (t && !tagList.some((x) => x.toLowerCase() === t.toLowerCase())) {
              tagList.push(t);
            }
          }
          db.prepare("UPDATE leads SET tags = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
            JSON.stringify(tagList),
            leadId
          );
          flowActionsExecuted.push("Tags updated");
        }

        if (actions.whatsapp_template_name) {
          try {
            await WhatsappService.sendMessage({
              leadId,
              messageType: "template",
              templateName: actions.whatsapp_template_name,
              user: session.user,
            });
            flowActionsExecuted.push(`WhatsApp sent (${actions.whatsapp_template_name})`);
          } catch {
            openWhatsapp = true;
            flowActionsExecuted.push(`WhatsApp queued (${actions.whatsapp_template_name})`);
          }
        } else if (whatsapp_intent) {
          openWhatsapp = true;
        }

        if (flowActionsExecuted.length > 0) {
          freshLeadAfterActions = LeadsService.getLeadById(leadId) || updatedLead;
          SyncService.publish("lead_updated", "FLOW_ACTIONS_EXECUTED", {
            entityId: leadId,
            userId: session.user.id,
            data: { actions: flowActionsExecuted },
          });
        }
      }
    } catch (flowActionErr) {
      console.warn("Flow linked action error (non-fatal):", flowActionErr);
    }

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
      ...freshLeadAfterActions,
      success: true,
      lead: freshLeadAfterActions,
      sopTriggered,
      callVerified,
      flowActionsExecuted,
      open_whatsapp: openWhatsapp,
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

