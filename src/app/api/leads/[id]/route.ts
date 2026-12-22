import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { SyncService } from "@/lib/services/syncService";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const { id } = await params;
    const leadId = LeadsService.resolveLeadId(id);
    if (!leadId) {
      return NextResponse.json({ error: "Invalid lead ID or lead_code not found" }, { status: 400 });
    }

    const currentUser = session.user;
    const userScope = {
      userId: currentUser.id,
      role: currentUser.role,
      canViewAllLeads: session.permissions.canViewAllLeads,
      name: currentUser.name,
    };

    const lead = LeadsService.getLeadById(leadId, userScope);
    if (!lead) {
      return NextResponse.json({ error: "Lead not found or access denied" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      lead,
    });
  } catch (err: any) {
    console.error("GET /api/leads/[id] error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to retrieve lead details" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request, "canDeleteLeads");
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const { id } = await params;
    const leadId = LeadsService.resolveLeadId(id);
    if (!leadId) {
      return NextResponse.json({ error: "Invalid lead ID or lead_code not found" }, { status: 400 });
    }

    const deleted = LeadsService.deleteLeadById(leadId);
    if (!deleted) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    try {
      SyncService.publish("lead_updated", "deleted", {
        entityId: leadId,
        userId: session.user.id,
      });
    } catch {}

    return NextResponse.json({ success: true, deleted_id: leadId });
  } catch (err: any) {
    console.error("DELETE /api/leads/[id] error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to delete lead" },
      { status: 500 }
    );
  }
}
