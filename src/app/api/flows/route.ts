import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { FlowService } from "@/lib/services/flowService";
import { FLOW_STARTER_TEMPLATES } from "@/lib/flowTemplates";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json(
      { error: errorResponse.error },
      { status: errorResponse.status }
    );
  }

  try {
    const flows = FlowService.listFlows();
    return NextResponse.json({
      flows,
      templates: FLOW_STARTER_TEMPLATES.map((t) => ({
        id: t.id,
        name: t.name,
        industry: t.industry,
        description: t.description,
        accent: t.accent,
        stage_count: t.stages.length,
        outcome_count: t.outcomes.length,
      })),
    });
  } catch (error: unknown) {
    console.error("Failed to list flows:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to list flows" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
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
    const body = await request.json();
    const created = FlowService.createFlow({
      name: body?.name,
      description: body?.description,
      template_id: body?.template_id || null,
      is_default: Boolean(body?.is_default),
      campaign_ids: Array.isArray(body?.campaign_ids) ? body.campaign_ids : [],
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error: unknown) {
    console.error("Failed to create flow:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create flow" },
      { status: 500 }
    );
  }
}
