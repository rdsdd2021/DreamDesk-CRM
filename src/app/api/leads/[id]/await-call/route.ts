import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";
import { LeadsService } from "@/lib/services/leadsService";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id } = await context.params;
  const leadId = parseInt(id, 10);
  if (isNaN(leadId)) {
    return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
  }

  const watch = CallSyncService.getActiveWatchForLead(leadId, session.user.id);
  const lastResolvedWatch = !watch
    ? CallSyncService.getRecentResolvedWatchForLead(leadId, session.user.id)
    : null;
  return NextResponse.json({ watch, lastResolvedWatch });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id } = await context.params;
  const leadId = parseInt(id, 10);
  if (isNaN(leadId)) {
    return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
  }

  const lead = LeadsService.getLeadById(leadId);
  if (!lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  if (!session.permissions.canViewAllLeads && lead.assigned_to && lead.assigned_to !== session.user.id) {
    return NextResponse.json(
      { error: "Access denied. You can only await call logs for your assigned or unassigned leads." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const durationMinutes = Number(body?.durationMinutes) === 5 ? 5 : 10;
    const watch = CallSyncService.createCallWatch(leadId, session.user, durationMinutes);
    return NextResponse.json({ watch });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to start call log watch";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id } = await context.params;
  const leadId = parseInt(id, 10);
  if (isNaN(leadId)) {
    return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
  }

  const cancelled = CallSyncService.cancelCallWatch(leadId, session.user.id);
  return NextResponse.json({ cancelled });
}
