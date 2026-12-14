import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const scope = request.nextUrl.searchParams.get("scope");
  if (scope === "mine_24h") {
    const requestedUserId = request.nextUrl.searchParams.get("userId")?.trim();
    const canInspectOthers =
      session.user.role === "admin" ||
      session.user.role === "team_lead" ||
      session.permissions.canViewAllLeads;
    const targetUserId = requestedUserId && canInspectOthers ? requestedUserId : session.user.id;
    const calls = CallSyncService.listUserRecentUnmatchedCalls(targetUserId, 24);
    return NextResponse.json({ calls });
  }

  const calls = CallSyncService.listUnmatchedCalls({
    userId: session.user.id,
    role: session.user.role,
    canViewAllLeads: session.permissions.canViewAllLeads,
  });
  return NextResponse.json({ calls });
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    const callId = Number(body?.callId);
    if (!callId) {
      return NextResponse.json({ error: "callId is required" }, { status: 400 });
    }

    if (body?.action === "create_lead") {
      const res = CallSyncService.createLeadFromUnmatchedCall(callId, session.user);
      return NextResponse.json({ success: true, ...res });
    }

    const leadId = Number(body?.leadId);
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required" }, { status: 400 });
    }
    const label = String(body?.label || "Alternate").trim() || "Alternate";
    const res = CallSyncService.linkUnmatchedCallToLead(callId, leadId, label, session.user);
    return NextResponse.json({ success: true, ...res });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to process unmatched call" }, { status: 400 });
  }
}
