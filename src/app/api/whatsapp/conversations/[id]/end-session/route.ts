import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { WhatsappService } from "@/lib/services/whatsappService";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id } = await params;
  const convId = Number(id);
  if (!convId || Number.isNaN(convId)) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  try {
    const result = await WhatsappService.endAndSummarizeSession(convId, session.user, {
      isConversationId: true,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message || "No active WhatsApp session found" },
        { status: 404 }
      );
    }
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to end and summarize WhatsApp session" },
      { status: 500 }
    );
  }
}
