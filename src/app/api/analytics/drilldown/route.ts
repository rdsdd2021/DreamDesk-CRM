import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";
import { AnalyticsDrilldownType, AnalyticsReportParams, UserScope } from "@/types/crm";

export const dynamic = "force-dynamic";

const VALID_DRILLDOWN_TYPES = new Set<AnalyticsDrilldownType>([
  "all_calls",
  "connected_calls",
  "short_drop_calls",
  "missed_inbound",
  "unmatched_calls",
  "duration_leads",
  "won_leads",
  "unlogged_leads",
  "leads_dialled",
  "disp_without_log",
  "log_without_disp",
  "mismatch_dials",
  "disposition_dialled",
  "funnel_moves",
  "stage_won_moves",
]);

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }

  try {
    const sp = request.nextUrl.searchParams;
    const rawType = (sp.get("type") || "").trim() as AnalyticsDrilldownType;

    if (!VALID_DRILLDOWN_TYPES.has(rawType)) {
      return NextResponse.json(
        { error: `Invalid or missing drilldown type: '${rawType}'` },
        { status: 400 }
      );
    }

    const userScope: UserScope = {
      userId: session.user.id,
      role: session.user.role,
      canViewAllLeads: session.permissions.canViewAllLeads,
      name: session.user.name,
    };

    const minScoreRaw = sp.get("min_score");
    const pageRaw = sp.get("page");
    const pageSizeRaw = sp.get("page_size");

    const facets: Record<string, string[]> = {};
    for (const [key, value] of sp.entries()) {
      if (key.startsWith("facet_") && value) {
        const fieldName = key.slice("facet_".length).replace(/[^a-zA-Z0-9_]/g, "");
        const vals = value.split(",").map((v) => v.trim()).filter(Boolean);
        if (fieldName && vals.length > 0) {
          facets[fieldName] = facets[fieldName] ? [...facets[fieldName], ...vals] : vals;
        }
      }
    }

    const params: AnalyticsReportParams = {
      date_preset: sp.get("date_preset") || undefined,
      date_from: sp.get("date_from") || undefined,
      date_to: sp.get("date_to") || undefined,
      assigned_to: !userScope.canViewAllLeads ? userScope.userId : sp.get("assigned_to") || undefined,
      campaign_id: sp.get("campaign_id") || undefined,
      status: sp.get("status") || undefined,
      stream: sp.get("stream") || undefined,
      disposition_id: sp.get("disposition_id") || undefined,
      min_score: minScoreRaw ? parseInt(minScoreRaw, 10) : undefined,
      facets: Object.keys(facets).length > 0 ? facets : undefined,
    };

    const extra = {
      callerId: sp.get("caller_id") || undefined,
      dispositionId: sp.get("disposition_id") || undefined,
      search: sp.get("search") || undefined,
      page: pageRaw ? parseInt(pageRaw, 10) : undefined,
      pageSize: pageSizeRaw ? parseInt(pageSizeRaw, 10) : undefined,
    };

    const result = LeadsService.getAnalyticsDrilldown(params, rawType, extra, userScope);

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error: any) {
    console.error("Failed to fetch analytics drilldown:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch analytics drilldown" },
      { status: 500 }
    );
  }
}
