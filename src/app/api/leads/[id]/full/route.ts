import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";

export const dynamic = "force-dynamic";

export async function GET(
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

    const unmask = request.nextUrl.searchParams.get("unmask") === "true";
    const userScope = {
      userId: session.user.id,
      role: session.user.role,
      canViewAllLeads: session.permissions.canViewAllLeads,
      name: session.user.name,
    };

    const bundle = LeadsService.getLeadFullBundle(leadId, userScope, unmask);
    if (!bundle) {
      return NextResponse.json({ error: "Lead not found or access denied" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      ...bundle,
    });
  } catch (err: any) {
    console.error("GET /api/leads/[id]/full error:", err);
    return NextResponse.json({ error: err?.message || "Failed to retrieve lead 360 bundle" }, { status: 500 });
  }
}
