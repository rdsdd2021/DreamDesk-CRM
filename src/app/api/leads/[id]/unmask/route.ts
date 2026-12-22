import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { SyncService } from "@/lib/services/syncService";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const leadId = Number(id);
    if (!leadId || isNaN(leadId)) {
      return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
    }

    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }
    const currentUser = session.user;

    if (!session.permissions.canViewAllLeads) {
      return NextResponse.json(
        { error: "Security Restriction: Insufficient permissions to unmask contact details." },
        { status: 403 }
      );
    }

    const contact = LeadsService.getRawLeadContact(leadId);
    if (!contact) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    // Record audit event for compliance tracking
    LeadsService.logLeadActivity({
      lead_id: leadId,
      activity_type: "security_audit",
      title: "Phone Number Unmasked",
      description: `Student phone number unmasked for compliance review by ${currentUser.name} (${currentUser.role})`,
      new_value: "Revealed on screen",
      performed_by_name: currentUser.name,
    });

    try {
      SyncService.publish("lead_updated", "phone_unmasked", {
        entityId: leadId,
        userId: currentUser.id,
      });
    } catch {}

    return NextResponse.json({
      success: true,
      phone: contact.phone || "Not Provided",
    });
  } catch (error: any) {
    console.error("Failed to unmask phone:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to unmask contact" },
      { status: 500 }
    );
  }
}
