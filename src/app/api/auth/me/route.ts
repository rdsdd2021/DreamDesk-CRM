import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { DailyOpsService } from "@/lib/services/dailyOpsService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = AuthService.getSessionFromRequest(request);

    if (!session) {
      const res = NextResponse.json({ authenticated: false }, { status: 401 });
      if (request.cookies.get("dreamdesk_session")?.value) {
        res.cookies.delete("dreamdesk_session");
      }
      return res;
    }

    const allUsers = AuthService.getAllActiveUsers();
    let dailyOps: any = null;
    try {
      dailyOps = DailyOpsService.getMyDailyOps(session.user.id);
    } catch (opsErr) {
      console.error("DailyOps lookup error in /api/auth/me:", opsErr);
    }

    const includeNativeSession =
      request.headers.get("x-dreamdesk-native-app") === "1";

    return NextResponse.json({
      authenticated: true,
      user: session.user,
      permissions: session.permissions,
      expiresAt: session.expiresAt,
      ...(includeNativeSession ? { sessionId: session.sessionId } : {}),
      allUsers,
      dailyOps,
    });
  } catch (error: any) {
    console.error("Auth check failure:", error);
    return NextResponse.json({ authenticated: false, error: error?.message }, { status: 500 });
  }
}
