import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { WebhookService } from "@/lib/services/webhookService";
import { JobsService } from "@/lib/services/jobsService";
import { SyncService } from "@/lib/services/syncService";
import { logServerError } from "@/lib/db/database";
import { BulkAssignRequest } from "@/types/crm";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request, "canAssignLeads");
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  const currentUser = session.user;

  try {
    const body = (await request.json()) as BulkAssignRequest & { async?: boolean };

    if (!body.mode) {
      return NextResponse.json(
        { error: "Assignment mode ('auto', 'quota', or 'single') is required.", code: "INVALID_MODE" },
        { status: 400 }
      );
    }

    const effectiveCampaignId = body.campaign_id || body.filter_params?.campaign_id?.[0] || null;
    if (!effectiveCampaignId) {
      return NextResponse.json(
        { error: "Please select a Campaign before creating an assignment." },
        { status: 400 }
      );
    }
    body.campaign_id = effectiveCampaignId;

    if (body.async) {
      const targetIds = body.lead_ids && body.lead_ids.length > 0 && !body.apply_to_all_filtered
        ? body.lead_ids
        : LeadsService.getTargetLeadIds(body.filter_params || {}, body.total_to_assign);

      const batchId =
        body.assignment_batch_id ||
        `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const batchName =
        body.assignment_name?.trim() ||
        `Batch — ${new Date().toLocaleString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`;

      const job = JobsService.enqueueJob({
        jobType: "bulk_assign",
        title: `Assign ${targetIds.length.toLocaleString()} Leads (${batchName})`,
        totalItems: targetIds.length,
        createdBy: currentUser,
        run: async ({ updateProgress, yieldLoop }) => {
          const CHUNK_SIZE = 350;
          let affectedTotal = 0;
          let skippedTotal = 0;

          for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
            const chunkIds = targetIds.slice(i, i + CHUNK_SIZE);
            const res = LeadsService.bulkAssign(
              {
                ...body,
                assignment_batch_id: batchId,
                assignment_name: batchName,
                lead_ids: chunkIds,
                apply_to_all_filtered: false,
              },
              currentUser
            );
            affectedTotal += res.affectedCount || 0;
            skippedTotal += res.skippedLockedCount || 0;
            updateProgress(Math.min(i + chunkIds.length, targetIds.length), affectedTotal, skippedTotal);
            await yieldLoop();
          }

          return {
            affectedCount: affectedTotal,
            skippedLockedCount: skippedTotal,
            batchName,
          };
        },
      });

      return NextResponse.json(
        {
          success: true,
          async: true,
          job,
          message: `Queued "${batchName}" (${targetIds.length.toLocaleString()} leads) in background.`,
        },
        { status: 202 }
      );
    }

    const result = LeadsService.bulkAssign(body, currentUser);
    if (result.affectedCount > 0) {
      try {
        SyncService.publish("leads_bulk_updated", "bulk_assign", {
          userId: currentUser.id,
          data: { affectedCount: result.affectedCount, mode: body.mode },
        });
      } catch {}
    }
    WebhookService.dispatch("lead.assigned", {
      mode: body.mode,
      assigned_to: (body as any).target_user_id || null,
      assigned_count: (result as any)?.assignedCount ?? 0,
      lead_id: Array.isArray(body.lead_ids) && body.lead_ids.length === 1 ? body.lead_ids[0] : null,
      lead_ids: body.lead_ids || [],
      actor: currentUser?.name,
    });
    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Bulk assign error:", error);
    logServerError({
      errorCode: error?.code || "BULK_ASSIGN_ERROR",
      message: error?.message || "Failed to process bulk assignment",
      details: error?.stack,
      endpoint: "/api/leads/bulk-assign",
      httpStatus: 500,
      userId: currentUser?.id,
      userName: currentUser?.name,
    });

    return NextResponse.json(
      {
        error: error?.message || "Failed to process bulk assignment",
        code: error?.code || "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}
