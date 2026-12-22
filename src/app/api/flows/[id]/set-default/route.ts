import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { FlowService } from "@/lib/services/flowService";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = AuthService.requireAuth(
    request,
    "canManageDispositions"
  );
  if (errorResponse) {
    return NextResponse.json(
      { error: errorResponse.error },
      { status: errorResponse.status }
    );
  }

  try {
    const { id } = await params;
    const updated = FlowService.setDefaultFlow(id);
    if (!updated) {
      return NextResponse.json({ error: "Flow not found" }, { status: 404 });
    }
    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("Failed to set default flow:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to set default flow" },
      { status: 500 }
    );
  }
}
