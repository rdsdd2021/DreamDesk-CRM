import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { JobsService } from "@/lib/services/jobsService";

export async function POST(request: NextRequest) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request, "canDeleteLeads");
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const body = await request.json();
    const { lead_ids, apply_to_all_filtered, filter_params } = body;

    const targetIds: number[] = apply_to_all_filtered
      ? LeadsService.getTargetLeadIds(filter_params || {})
      : Array.isArray(lead_ids)
      ? lead_ids.map(Number).filter((id) => Number.isFinite(id) && id > 0)
      : [];

    if (targetIds.length === 0) {
      return NextResponse.json({ error: "No matching leads selected to delete." }, { status: 400 });
    }

    const total = targetIds.length;
    const job = JobsService.enqueueJob({
      jobType: "bulk_delete",
      title: `Delete ${total.toLocaleString()} Leads`,
      totalItems: total,
      createdBy: session.user,
      run: async ({ updateProgress, appendLog, isCancelled, yieldLoop }) => {
        const CHUNK_SIZE = 350;
        let affectedTotal = 0;

        for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
          if (isCancelled()) {
            appendLog("warn", `Bulk delete cancelled after deleting ${affectedTotal.toLocaleString()} of ${total.toLocaleString()} leads.`);
            break;
          }

          const chunkIds = targetIds.slice(i, i + CHUNK_SIZE);
          const affected = LeadsService.bulkDelete(chunkIds, false);
          affectedTotal += affected;

          const processed = Math.min(i + chunkIds.length, total);
          updateProgress(processed, affectedTotal, 0, total);
          await yieldLoop();
        }

        appendLog("info", `Deleted ${affectedTotal.toLocaleString()} lead(s).`);
        return { affectedCount: affectedTotal };
      },
    });

    return NextResponse.json(
      {
        success: true,
        async: true,
        job,
        message: `Queued deletion of ${total.toLocaleString()} lead(s) in background.`,
      },
      { status: 202 }
    );
  } catch (error: any) {
    console.error("Bulk delete error:", error);
    return NextResponse.json({ error: error?.message || "Failed to queue bulk delete" }, { status: 500 });
  }
}
