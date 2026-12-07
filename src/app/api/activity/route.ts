import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";

export async function GET(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  try {
    const logs = LeadsService.getActivityLogs();
    return NextResponse.json(logs);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Failed to fetch activity logs" }, { status: 500 });
  }
}
