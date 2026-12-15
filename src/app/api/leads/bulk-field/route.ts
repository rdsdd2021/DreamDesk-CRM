import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { JobsService } from "@/lib/services/jobsService";

export async function POST(request: NextRequest) {
  try {
    const sessionId = request.cookies.get("dreamdesk_session")?.value;
    const session = sessionId ? AuthService.getSession(sessionId) : null;
    const currentUser = session?.user || null;

    if (!currentUser || currentUser.role !== "admin") {
      return NextResponse.json(
        { error: "Only Admins can bulk edit lead fields." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { lead_ids, field_key, value, clear_value, apply_to_all_filtered, filter_params } = body;

    if (!field_key || typeof field_key !== "string") {
      return NextResponse.json({ error: "Field key is required" }, { status: 400 });
    }

    if (!clear_value && (value === undefined || value === null || String(value).trim() === "")) {
      return NextResponse.json(
        { error: "A new value is required (or enable Clear value)" },
        { status: 400 }
      );
    }

    const nextValue = clear_value ? null : value;
    const total = apply_to_all_filtered ? 0 : (lead_ids?.length || 0);
    const labelPreview = clear_value ? "(clear)" : String(nextValue);

    const job = JobsService.enqueueJob({
      jobType: "bulk_field",
      title: `Bulk Edit "${field_key}" -> "${labelPreview}"`,
      totalItems: total,
      createdBy: currentUser,
      run: async ({ updateProgress }) => {
        const affected = LeadsService.bulkUpdateField(
          lead_ids || [],
          field_key,
          nextValue,
          apply_to_all_filtered,
          filter_params,
          currentUser.name || "Admin"
        );
        updateProgress(affected, affected, 0, affected);
        return { affectedCount: affected, fieldKey: field_key, value: nextValue };
      },
    });

    return NextResponse.json(
      {
        success: true,
        async: true,
        job,
        message: `Queued bulk update for "${field_key}" in background.`,
      },
      { status: 202 }
    );
  } catch (error: any) {
    console.error("Bulk field edit error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to queue bulk field update" },
      { status: 500 }
    );
  }
}
