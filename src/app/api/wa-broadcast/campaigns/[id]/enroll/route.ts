import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { WaBroadcastService } from "@/lib/services/waBroadcastService";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Unauthorized" },
      { status: errorResponse?.status || 401 }
    );
  }
  if (!["admin", "team_lead"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const mode = body?.mode;

    let result;
    if (mode === "crm") {
      result = WaBroadcastService.enrollRecipients(
        id,
        {
          source: "crm",
          filterParams: body?.crmFilter?.filterParams || {},
          leadIds: Array.isArray(body?.leadIds) ? body.leadIds : undefined,
          limit: body?.crmFilter?.limit || 5000,
        },
        session.user
      );
    } else if (mode === "text" || mode === "manual") {
      result = WaBroadcastService.enrollRecipients(
        id,
        { source: "manual", rawText: String(body?.rawText || "") },
        session.user
      );
    } else {
      return NextResponse.json({ error: "Expected mode 'crm' or 'text'" }, { status: 400 });
    }

    return NextResponse.json({
      summary: {
        total_candidates: result.total_received,
        enqueued_count: result.enrolled,
        skipped_count: result.skipped,
        linked_crm_count: result.linked_crm_count,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to enroll recipients" },
      { status: 400 }
    );
  }
}
