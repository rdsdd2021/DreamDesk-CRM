import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";
import { SyncService } from "@/lib/services/syncService";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Synthetic lead generation is disabled in production environments." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const count = Math.min(100000, Math.max(10, body.count || 2500));

    const generated = LeadsService.generateSampleLeads(count);

    try {
      SyncService.publish("leads_bulk_updated", "generated", {
        userId: session.user.id,
        data: { count: generated },
      });
    } catch {}

    return NextResponse.json({
      success: true,
      count: generated,
      message: `Generated and indexed ${generated} realistic student leads in database.`,
    });
  } catch (error: any) {
    console.error("Generator error:", error);
    return NextResponse.json({ error: error?.message || "Failed to generate leads" }, { status: 500 });
  }
}
