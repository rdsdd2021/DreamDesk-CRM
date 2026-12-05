import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const phone = request.nextUrl.searchParams.get("phone") || "";
    const unmask = request.nextUrl.searchParams.get("unmask") === "true";

    if (!phone.trim()) {
      return NextResponse.json({ error: "Query parameter 'phone' is required" }, { status: 400 });
    }

    const userScope = {
      userId: session.user.id,
      role: session.user.role,
      canViewAllLeads: session.permissions.canViewAllLeads,
      name: session.user.name,
    };

    const matches = LeadsService.resolveLeadsByPhone(phone, userScope);
    if (matches.length === 0) {
      return NextResponse.json({ error: "No lead found matching this phone number" }, { status: 404 });
    }

    const primary = matches[0];
    const bundle = LeadsService.getLeadFullBundle(primary.id, userScope, unmask);
    if (!bundle) {
      return NextResponse.json({ error: "Lead not found or access denied" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      matched_label: primary.matched_label,
      ...bundle,
      other_matches: matches.slice(1).map((m) => ({
        id: m.id,
        lead_code: m.lead_code,
        name: m.name,
        matched_label: m.matched_label,
      })),
    });
  } catch (err: any) {
    console.error("GET /api/leads/by-phone error:", err);
    return NextResponse.json({ error: err?.message || "Failed to look up lead by phone" }, { status: 500 });
  }
}
