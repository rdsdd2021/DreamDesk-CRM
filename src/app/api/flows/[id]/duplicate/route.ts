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
    const duplicated = FlowService.duplicateFlow(id);
    if (!duplicated) {
      return NextResponse.json({ error: "Flow not found" }, { status: 404 });
    }
    return NextResponse.json(duplicated, { status: 201 });
  } catch (error: unknown) {
    console.error("Failed to duplicate flow:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to duplicate flow" },
      { status: 500 }
    );
  }
}
