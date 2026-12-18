import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { WhatsappService } from "@/lib/services/whatsappService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request, "canManageCampaigns");
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const result = await WhatsappService.syncTemplatesFromMeta();
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to sync templates from Meta" },
      { status: 400 }
    );
  }
}
