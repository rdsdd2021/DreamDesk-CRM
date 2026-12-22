import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { FlowService } from "@/lib/services/flowService";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json(
      { error: errorResponse.error },
      { status: errorResponse.status }
    );
  }

  try {
    const { id } = await params;
    const flow = FlowService.getFlowById(id);
    if (!flow) {
      return NextResponse.json({ error: "Flow not found" }, { status: 404 });
    }
    return NextResponse.json(flow);
  } catch (error: unknown) {
    console.error("Failed to fetch flow:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch flow" },
      { status: 500 }
    );
  }
}

async function handleSave(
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
    const body = await request.json();
    const updated = FlowService.updateFlow(id, body || {});
    if (!updated) {
      return NextResponse.json({ error: "Flow not found" }, { status: 404 });
    }
    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("Failed to update flow:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update flow" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleSave(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleSave(request, context);
}

export async function DELETE(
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
    const result = FlowService.deleteFlow(id);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Failed to delete flow" },
        { status: result.status || 400 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("Failed to delete flow:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete flow" },
      { status: 500 }
    );
  }
}
