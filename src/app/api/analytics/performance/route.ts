import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  try {
    const data = LeadsService.getPerformanceMetrics();
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("Failed to get performance metrics:", error);
    return NextResponse.json({ error: error.message || "Failed to load performance metrics" }, { status: 500 });
  }
}
