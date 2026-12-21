import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { WaBroadcastService } from "@/lib/services/waBroadcastService";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Unauthorized" },
      { status: errorResponse?.status || 401 }
    );
  }
  if (!["admin", "team_lead"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const action = body?.action;
    if (!["start", "pause", "resume", "stop", "retry_failed"].includes(action)) {
      return NextResponse.json({ error: "Invalid control action" }, { status: 400 });
    }
    const campaign = WaBroadcastService.controlCampaign(id, action, session.user);
    return NextResponse.json({ campaign });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to control campaign" },
      { status: 400 }
    );
  }
}
