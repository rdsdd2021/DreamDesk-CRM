import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";
import { LeadsService } from "@/lib/services/leadsService";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const { id } = await context.params;
    const leadId = Number(id);
    if (!Number.isFinite(leadId) || leadId <= 0) {
      return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
    }

    const lead = LeadsService.getLeadById(leadId);
    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    if (!session.permissions.canViewAllLeads && lead.assigned_to !== session.user.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const calls = CallSyncService.getRecentCallsForLead(leadId, 10);
    return NextResponse.json({ calls });
  } catch (err) {
    console.error("[Lead Calls API Error]:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
