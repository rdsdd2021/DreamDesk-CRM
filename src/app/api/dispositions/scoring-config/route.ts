import { NextRequest, NextResponse } from "next/server";
import { ScoringService } from "@/lib/services/scoringService";
import { AuthService } from "@/lib/services/authService";

export async function GET(request: NextRequest) {
  try {
    const { errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const { searchParams } = new URL(request.url);
    const campaignId = searchParams.get("campaign_id") || null;
    const previewLeadIdRaw = searchParams.get("preview_lead_id");

    const config = ScoringService.getScoringConfig(campaignId);
    const isOverride = ScoringService.hasCampaignOverride(campaignId);
    const campaignOverrides = ScoringService.listCampaignOverrides();

    let preview = undefined;
    if (previewLeadIdRaw) {
      const previewLeadId = Number(previewLeadIdRaw);
      if (!isNaN(previewLeadId) && previewLeadId > 0) {
        preview = ScoringService.previewLeadScore(previewLeadId, undefined, campaignId);
      }
    }

    return NextResponse.json({
      config,
      campaign_id: campaignId,
      isOverride,
      campaignOverrides,
      ...(preview !== undefined ? { preview } : {}),
    });
  } catch (error: any) {
    console.error("Failed to fetch scoring config:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch scoring configuration" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    // Only Admin or Team Lead can modify scoring policy algorithm weights
    if (!session.permissions.canManageCampaigns && !session.permissions.canManageSchema) {
      return NextResponse.json(
        { error: "Access denied. Only Admins can modify lead ranking algorithm weights." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const {
      config: updates,
      recalculateAll,
      campaign_id: campaignIdRaw,
      resetToGlobal,
      previewLeadId,
    } = body;

    const campaignId = campaignIdRaw ? String(campaignIdRaw) : null;
    const actor = session.user.name || "Admin";

    // Dry-run preview with draft config (no DB writes)
    if (previewLeadId !== undefined && previewLeadId !== null) {
      const leadIdNum = Number(previewLeadId);
      if (isNaN(leadIdNum) || leadIdNum <= 0) {
        return NextResponse.json({ error: "Invalid previewLeadId" }, { status: 400 });
      }
      const preview = ScoringService.previewLeadScore(
        leadIdNum,
        updates && typeof updates === "object" ? updates : undefined,
        campaignId
      );
      if (!preview) {
        return NextResponse.json({ error: "Lead not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, preview });
    }

    let updatedConfig = ScoringService.getScoringConfig(campaignId);

    if (resetToGlobal && campaignId) {
      ScoringService.deleteCampaignOverride(campaignId, actor);
      updatedConfig = ScoringService.getScoringConfig(campaignId);
    } else if (updates && typeof updates === "object") {
      updatedConfig = ScoringService.updateScoringConfig(updates, actor, campaignId);
    }

    let batchResult = null;
    if (recalculateAll) {
      batchResult = ScoringService.recalculateAllLeads(
        campaignId ? updatedConfig : undefined,
        actor,
        campaignId
      );
    }

    return NextResponse.json({
      success: true,
      config: updatedConfig,
      campaign_id: campaignId,
      isOverride: ScoringService.hasCampaignOverride(campaignId),
      campaignOverrides: ScoringService.listCampaignOverrides(),
      batchResult,
    });
  } catch (error: any) {
    console.error("Failed to update scoring policy config:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update scoring policy config" },
      { status: 500 }
    );
  }
}
