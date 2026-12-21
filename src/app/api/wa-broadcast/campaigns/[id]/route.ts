import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { WaBroadcastService } from "@/lib/services/waBroadcastService";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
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

  const { id } = await context.params;
  const campaign = WaBroadcastService.getCampaign(id);
  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }
  return NextResponse.json({ campaign });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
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

  const { id } = await context.params;
  WaBroadcastService.deleteCampaign(id);
  return NextResponse.json({ ok: true });
}
