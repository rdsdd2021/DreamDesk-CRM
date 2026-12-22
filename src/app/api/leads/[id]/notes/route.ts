import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";
import { ScoringService } from "@/lib/services/scoringService";
import { SyncService } from "@/lib/services/syncService";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const { id } = await params;
    const leadId = LeadsService.resolveLeadId(id);
    if (!leadId) {
      return NextResponse.json({ error: "Invalid lead ID or lead_code not found" }, { status: 400 });
    }

    const userScope = {
      userId: session.user.id,
      role: session.user.role,
      canViewAllLeads: session.permissions.canViewAllLeads,
      name: session.user.name,
    };
    const lead = LeadsService.getLeadById(leadId, userScope);
    if (!lead) {
      return NextResponse.json({ error: "Lead not found or access denied" }, { status: 404 });
    }

    const body = await request.json();
    const note = String(body?.note || body?.description || "").trim();
    if (!note) {
      return NextResponse.json({ error: "Field 'note' is required" }, { status: 400 });
    }

    LeadsService.logLeadActivity({
      lead_id: leadId,
      activity_type: "note",
      title: String(body?.title || "Note Added").trim(),
      description: note,
      performed_by_id: session.user.id,
      performed_by_name: session.user.name,
      performed_by_role: session.user.role,
    });
    try {
      ScoringService.recalculateLeads([leadId]);
    } catch {
      // non-blocking
    }

    try {
      SyncService.publish("lead_updated", "note_added", {
        entityId: leadId,
        userId: session.user.id,
      });
    } catch {}

    return NextResponse.json({ success: true, lead_id: leadId });
  } catch (err: any) {
    console.error("POST /api/leads/[id]/notes error:", err);
    return NextResponse.json({ error: err?.message || "Failed to add note" }, { status: 500 });
  }
}
