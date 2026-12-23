import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";
import { AnalyticsDrilldownType, UserScope } from "@/types/crm";
import { parseAnalyticsSearchParams } from "@/lib/utils/callAnalytics";

export const dynamic = "force-dynamic";

const VALID_DRILLDOWN_TYPES = new Set<AnalyticsDrilldownType>([
  "all_calls",
  "dialled_calls",
  "duration_calls",
  "connected_calls",
  "short_drop_calls",
  "missed_inbound",
  "unmatched_calls",
  "unique_numbers",
  "unique_connected",
  "duration_leads",
  "won_leads",
  "unlogged_leads",
  "leads_dialled",
  "verified_leads",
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

    const pageRaw = sp.get("page");
    const pageSizeRaw = sp.get("page_size");
    const params = parseAnalyticsSearchParams(sp, userScope);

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
