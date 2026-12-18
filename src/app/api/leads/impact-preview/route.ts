import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(req);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    if (!session.permissions.canManageCampaigns && !session.permissions.canAssignLeads) {
      return NextResponse.json(
        { error: "Access denied. Insufficient permissions to preview lead impact." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      action,
      lead_ids,
      apply_to_all_filtered,
      filter_params,
      target_campaign_id,
      target_user_id,
      skip_other_campaigns,
    } = body || {};

    if (action !== "campaign_change" && action !== "assign_change") {
      return NextResponse.json(
        { error: "Invalid action. Expected 'campaign_change' or 'assign_change'." },
        { status: 400 }
      );
    }

    const preview = LeadsService.previewImpact({
      action,
      lead_ids,
      apply_to_all_filtered: Boolean(apply_to_all_filtered),
      filter_params,
      target_campaign_id: target_campaign_id ?? null,
      target_user_id: target_user_id ?? null,
      skip_other_campaigns: Boolean(skip_other_campaigns),
    });

    return NextResponse.json(preview);
  } catch (error: any) {
    console.error("Failed to preview lead impact:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to preview lead impact" },
      { status: 500 }
    );
  }
}
