import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }

  if (
    !["admin", "team_lead"].includes(session.user.role) &&
    !session.permissions.canViewAllLeads
  ) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  try {
    const data = CallSyncService.listMobileSyncDevices();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to fetch mobile sync devices." },
      { status: 500 }
    );
  }
}
