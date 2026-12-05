import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const summary = CallSyncService.getReconciliationSummary({
    userId: session.user.id,
    role: session.user.role,
    canViewAllLeads: session.permissions.canViewAllLeads,
  });
  return NextResponse.json(summary);
}
