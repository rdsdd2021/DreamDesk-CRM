import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";
import { JobsService } from "@/lib/services/jobsService";
import { SyncService } from "@/lib/services/syncService";
import { getDatabase } from "@/lib/db/database";
import { FilterParams } from "@/types/crm";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  if (session.user.role !== "admin" && session.user.role !== "team_lead") {
    return NextResponse.json(
      { error: "Access denied. Team Lead or Admin role required." },
      { status: 403 }
    );
  }

  try {
    const { id } = await params;
    const db = getDatabase();

    const batch = db
      .prepare("SELECT id, name, filter_params, campaign_id FROM assignment_batches WHERE id = ?")
      .get(id) as
      | { id: string; name: string; filter_params: string | null; campaign_id: string | null }
      | undefined;

    if (!batch) {
      return NextResponse.json({ error: "Assignment batch not found." }, { status: 404 });
    }

    let filterObj: FilterParams = {};
    if (batch.filter_params) {
      try {
        filterObj = JSON.parse(batch.filter_params) as FilterParams;
      } catch {
        filterObj = {};
      }
    }

    const body = (await request.json()) as {
      mode?: "auto" | "quota";
      source?: "unassigned" | "rebalance_undialled";
      from_user_ids?: string[];
      selected_user_ids?: string[];
      user_quotas?: Record<string, number>;
      total_to_assign?: number;
    };

    const { mode, source = "unassigned", from_user_ids, selected_user_ids, user_quotas, total_to_assign } = body;

    if (mode !== "auto" && mode !== "quota") {
      return NextResponse.json(
        { error: "Assignment mode ('auto' or 'quota') is required." },
        { status: 400 }
      );
    }

    if (mode === "auto" && (!Array.isArray(selected_user_ids) || selected_user_ids.length === 0)) {
      return NextResponse.json(
        { error: "Please select at least one agent for auto assignment." },
        { status: 400 }
      );
    }

    if (
      mode === "quota" &&
      (!user_quotas || typeof user_quotas !== "object" || Object.keys(user_quotas).length === 0)
    ) {
      return NextResponse.json(
        { error: "Please specify quotas for at least one agent." },
        { status: 400 }
      );
    }

    let targetIds: number[] = [];
    if (source === "rebalance_undialled") {
      const targetUserSet =
        mode === "auto"
          ? selected_user_ids || []
          : Object.entries(user_quotas || {})
              .filter(([, q]) => Number(q) > 0)
              .map(([uid]) => uid);

      const fromClauses: string[] = [];
      const sqlParams: any[] = [batch.id];
      if (Array.isArray(from_user_ids) && from_user_ids.length > 0) {
        fromClauses.push(`abm.assigned_to IN (${from_user_ids.map(() => "?").join(",")})`);
        sqlParams.push(...from_user_ids);
      }
      if (targetUserSet.length > 0) {
        fromClauses.push(`abm.assigned_to NOT IN (${targetUserSet.map(() => "?").join(",")})`);
        sqlParams.push(...targetUserSet);
      }
      const extraWhere = fromClauses.length > 0 ? `AND ${fromClauses.join(" AND ")}` : "";
      const limitSql =
        typeof total_to_assign === "number" && total_to_assign > 0
          ? `LIMIT ${Math.floor(total_to_assign)}`
          : "";

      const rows = db
        .prepare(
          `SELECT DISTINCT abm.lead_id
           FROM assignment_batch_members abm
           JOIN leads l ON l.id = abm.lead_id
           WHERE abm.batch_id = ?
             AND abm.handed_off_at IS NULL
             AND l.assigned_to = abm.assigned_to
             AND l.status = 'New'
             AND COALESCE(l.attempt_count, 0) = 0
             ${extraWhere}
           ORDER BY abm.id DESC
           ${limitSql}`
        )
        .all(...sqlParams) as { lead_id: number }[];
      targetIds = rows.map((r) => r.lead_id);

      if (targetIds.length === 0) {
        return NextResponse.json(
          { error: "No undialled (New) leads available to rebalance from selected agents." },
          { status: 400 }
        );
      }
    } else {
      const poolFilter: FilterParams = {
        ...filterObj,
        assigned_to: ["unassigned"],
      };

      targetIds = LeadsService.getTargetLeadIds(poolFilter, total_to_assign);
      if (targetIds.length === 0) {
        return NextResponse.json(
          { error: "No unassigned leads remain in this batch's filter pool." },
          { status: 400 }
        );
      }
    }

    const effectiveCampaignId = batch.campaign_id || filterObj.campaign_id?.[0] || null;

    if (targetIds.length > 500) {
      const job = JobsService.enqueueJob({
        jobType: "bulk_assign",
        title: `Add Agents to "${batch.name}" (${targetIds.length.toLocaleString()} leads)`,
        totalItems: targetIds.length,
        createdBy: session.user,
        run: async ({ updateProgress, yieldLoop }) => {
          const CHUNK_SIZE = 350;
          let affectedTotal = 0;
          let skippedTotal = 0;

          for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
            const chunkIds = targetIds.slice(i, i + CHUNK_SIZE);
            const res = LeadsService.bulkAssign(
              {
                mode,
                selected_user_ids,
                user_quotas,
                override_policy: source === "rebalance_undialled",
                assignment_batch_id: batch.id,
                assignment_name: batch.name,
                campaign_id: effectiveCampaignId,
                lead_ids: chunkIds,
                apply_to_all_filtered: false,
              },
              session.user
            );
            affectedTotal += res.affectedCount || 0;
            skippedTotal += res.skippedLockedCount || 0;
            updateProgress(Math.min(i + chunkIds.length, targetIds.length), affectedTotal, skippedTotal);
            await yieldLoop();
          }

          return {
            affectedCount: affectedTotal,
            skippedLockedCount: skippedTotal,
            batchName: batch.name,
          };
        },
      });

      return NextResponse.json(
        {
          success: true,
          async: true,
          job,
          message: `Queued "${batch.name}" (${targetIds.length.toLocaleString()} leads) in background.`,
        },
        { status: 202 }
      );
    }

    const result = LeadsService.bulkAssign(
      {
        mode,
        selected_user_ids,
        user_quotas,
        assignment_batch_id: batch.id,
        assignment_name: batch.name,
        campaign_id: effectiveCampaignId,
        lead_ids: targetIds,
        apply_to_all_filtered: false,
      },
      session.user
    );

    if (result.affectedCount > 0) {
      try {
        SyncService.publish("leads_bulk_updated", "batch_add_agents", {
          entityId: id,
          userId: session.user.id,
          data: { affectedCount: result.affectedCount, mode },
        });
      } catch {}
    }

    return NextResponse.json({
      success: true,
      affectedCount: result.affectedCount,
      message: result.message,
    });
  } catch (error: any) {
    console.error("Add agents to batch error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to add agents to assignment batch." },
      { status: 500 }
    );
  }
}
