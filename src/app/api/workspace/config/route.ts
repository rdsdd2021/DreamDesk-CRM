import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { INDUSTRY_TEMPLATES, WorkspaceConfigService } from "@/lib/services/workspaceConfigService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  return NextResponse.json({
    config: WorkspaceConfigService.getConfig(),
    templates: INDUSTRY_TEMPLATES.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      config: t.config,
    })),
  });
}

export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can update workspace settings." }, { status: 403 });
  }

  try {
    const body = await request.json();
    if (body?.applyTemplateId) {
      const config = WorkspaceConfigService.applyIndustryTemplate(
        String(body.applyTemplateId),
        session.user.name || "Admin"
      );
      return NextResponse.json({ success: true, config });
    }

    const config = WorkspaceConfigService.updateConfig(body || {}, session.user.name || "Admin");
    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to update workspace settings" }, { status: 400 });
  }
}
