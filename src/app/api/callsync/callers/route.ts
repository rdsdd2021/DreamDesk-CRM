import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can map Linkmy callers." }, { status: 403 });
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
