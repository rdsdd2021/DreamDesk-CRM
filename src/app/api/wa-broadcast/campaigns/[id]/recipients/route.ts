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
  const sp = request.nextUrl.searchParams;
  const page = Number(sp.get("page") || 1);
  const limit = Number(sp.get("limit") || 25);
  const status = sp.get("status") || "all";
  const search = sp.get("search") || "";

  const data = WaBroadcastService.getRecipients(id, { page, limit, status, search });
  return NextResponse.json(data);
}
