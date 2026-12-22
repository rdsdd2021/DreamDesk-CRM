import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { LeadsService } from "@/lib/services/leadsService";
import { SyncService } from "@/lib/services/syncService";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    if (!body?.phone) {
      return NextResponse.json({ error: "Field 'phone' is required" }, { status: 400 });
    }

    const result = LeadsService.upsertLeadByPhone(
      {
        name: body.name,
        phone: body.phone,
        email: body.email,
        whatsapp_phone: body.whatsapp_phone,
        campaign_id: body.campaign_id,
        assigned_to: body.assigned_to,
        status: body.status,
        tags: body.tags,
        attributes: body.attributes,
        force_overwrite_status: Boolean(body.force_overwrite_status),
        force_reassign: Boolean(body.force_reassign),
      },
      session.user
    );

    try {
      SyncService.publish("lead_updated", result.action, {
        entityId: result.lead?.id,
        userId: session.user.id,
      });
    } catch {}

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    console.error("POST /api/leads/upsert error:", err);
    return NextResponse.json({ error: err?.message || "Failed to upsert lead" }, { status: 400 });
  }
}
