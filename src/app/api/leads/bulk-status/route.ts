import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { JobsService } from "@/lib/services/jobsService";

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }
    const currentUser = session.user;

    const body = await request.json();
    const { lead_ids, status, apply_to_all_filtered, filter_params } = body;

    if (!status) {
      return NextResponse.json({ error: "New status is required" }, { status: 400 });
    }

    const scopedLeadIds = lead_ids || [];
    const scopedFilterParams = !session.permissions.canViewAllLeads
      ? { ...(filter_params || {}), assigned_to: [currentUser.id] }
      : filter_params;

    if (
      !session.permissions.canViewAllLeads &&
      !apply_to_all_filtered &&
      Array.isArray(scopedLeadIds) &&
      scopedLeadIds.length > 0
    ) {
      const ownedIds = new Set(LeadsService.getTargetLeadIds({ assigned_to: [currentUser.id] }));
      const hasUnauthorized = scopedLeadIds.some((id: number) => !ownedIds.has(Number(id)));
      if (hasUnauthorized) {
        return NextResponse.json(
          { error: "Access denied. You can only update status for leads assigned to you." },
          { status: 403 }
        );
      }
    }

    const total = apply_to_all_filtered ? 0 : (scopedLeadIds.length || 0);
    const job = JobsService.enqueueJob({
      jobType: "bulk_status",
      title: `Update Stage to "${status}"`,
      totalItems: total,
      createdBy: currentUser,
      run: async ({ updateProgress }) => {
        const affected = LeadsService.bulkUpdateStatus(
          scopedLeadIds,
          status,
          apply_to_all_filtered,
          scopedFilterParams
        );
        updateProgress(affected, affected, 0, affected);
        return { affectedCount: affected, status };
      },
    });

    return NextResponse.json(
      {
        success: true,
        async: true,
        job,
        message: `Queued stage update to "${status}" in background.`,
      },
      { status: 202 }
    );
  } catch (error: any) {
    console.error("Bulk status error:", error);
    return NextResponse.json({ error: error?.message || "Failed to queue status update" }, { status: 500 });
  }
}
