import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { AnalyticsReportParams, UserScope } from "@/types/crm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    const sessionId = request.cookies.get("dreamdesk_session")?.value;
    let userScope: UserScope | undefined = undefined;

    if (sessionId) {
      const session = AuthService.getSession(sessionId);
      if (session) {
        userScope = {
          userId: session.user.id,
          role: session.user.role,
          canViewAllLeads: session.permissions.canViewAllLeads,
          name: session.user.name,
        };
      }
    }

    const date_preset = searchParams.get("date_preset") || undefined;
    const date_from = searchParams.get("date_from") || undefined;
    const date_to = searchParams.get("date_to") || undefined;
    const assigned_to = searchParams.get("assigned_to") || undefined;
    const campaign_id = searchParams.get("campaign_id") || undefined;
    const status = searchParams.get("status") || undefined;
    const stream = searchParams.get("stream") || undefined;
    const disposition_id = searchParams.get("disposition_id") || undefined;
    const min_score = searchParams.get("min_score") ? parseInt(searchParams.get("min_score")!, 10) : undefined;

    const numbers_search = searchParams.get("numbers_search") || undefined;
    const numbers_page = searchParams.get("numbers_page") ? parseInt(searchParams.get("numbers_page")!, 10) : undefined;
    const numbers_page_size_raw = searchParams.get("numbers_page_size")
      ? parseInt(searchParams.get("numbers_page_size")!, 10)
      : undefined;
    const numbers_sort = searchParams.get("numbers_sort") || undefined;
    const numbers_direction = (searchParams.get("numbers_direction") || undefined) as AnalyticsReportParams["numbers_direction"];
    const numbers_connected = (searchParams.get("numbers_connected") || undefined) as AnalyticsReportParams["numbers_connected"];
    const exportMode = searchParams.get("export") || undefined;

    const params: AnalyticsReportParams = {
      date_preset,
      date_from,
      date_to,
      assigned_to,
      campaign_id,
      status,
      stream,
      disposition_id,
      min_score,
      numbers_search,
      numbers_page: exportMode === "numbers_csv" ? 1 : numbers_page,
      numbers_page_size: exportMode === "numbers_csv" ? 100000 : numbers_page_size_raw,
      numbers_sort,
      numbers_direction,
      numbers_connected,
    };

    const report = LeadsService.getFilteredAnalyticsReport(params, userScope);

    if (exportMode === "numbers_csv") {
      const escapeCsv = (val: string | number | null | undefined): string => {
        const str = val === null || val === undefined ? "" : String(val);
        if (/[",\r\n]/.test(str)) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const headers = [
        "Phone Digits",
        "Display Number",
        "Lead Code",
        "Lead Name",
        "Lead Status",
        "Campaign",
        "Callers",
        "Total Calls",
        "Dialled",
        "Inbound",
        "Missed",
        "Connected",
        "Short Drop",
        "Unanswered",
        "Total Duration (s)",
        "Avg Duration (s)",
        "Total Ring (s)",
        "Last Call At",
        "Last Call Type",
        "Last Duration (s)",
        "Last Disposition",
      ];

      const rows = report.numbersCalled?.rows || [];
      const csvLines = [
        headers.map(escapeCsv).join(","),
        ...rows.map((r) =>
          [
            r.phoneDigits,
            r.displayNumber,
            r.leadCode,
            r.leadName,
            r.leadStatus,
            r.campaignName,
            r.callerNames.join("; "),
            r.totalCalls,
            r.dialledCount,
            r.inboundCount,
            r.missedCount,
            r.connectedCount,
            r.shortDropCount,
            r.unansweredCount,
            r.totalDurationSec,
            r.avgDurationSec,
            r.totalRingSec,
            r.lastCallAt,
            r.lastCallType,
            r.lastDurationSec,
            r.lastDisposition,
          ]
            .map(escapeCsv)
            .join(",")
        ),
      ];

      const filename = `numbers-called-${new Date().toISOString().slice(0, 10)}.csv`;
      return new NextResponse(csvLines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store, max-age=0",
        },
      });
    }

    return NextResponse.json(report, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error: any) {
    console.error("Failed to generate analytics report:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to generate analytics report" },
      { status: 500 }
    );
  }
}
