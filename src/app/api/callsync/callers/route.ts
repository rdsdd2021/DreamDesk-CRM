import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";
import { getDatabase } from "@/lib/db/database";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (!["admin", "team_lead"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const refresh = request.nextUrl.searchParams.get("refresh") === "1";
    const settings = CallSyncService.getRawSettings();

    if (settings.company_key && (refresh || settings.is_enabled)) {
      const live = await CallSyncService.testAndListCallers();
      if (live.ok && Array.isArray(live.callers) && live.callers.length > 0) {
        return NextResponse.json({ callers: live.callers, source: "live" });
      }
    }

    const db = getDatabase();
    const mapped = db
      .prepare(
        `SELECT caller_id, caller_name AS name, employee_id, user_id
         FROM callsync_caller_map
         ORDER BY caller_name ASC`
      )
      .all();
    return NextResponse.json({ callers: mapped, source: "cache" });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load callers" }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can map legacy CallSync callers." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const mappings = Array.isArray(body?.mappings) ? body.mappings : [];
    CallSyncService.saveCallerMappings(mappings);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to save caller mappings" }, { status: 400 });
  }
}
