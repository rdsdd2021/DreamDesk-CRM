import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { INDUSTRY_TEMPLATES, WorkspaceConfigService } from "@/lib/services/workspaceConfigService";
import { SyncService } from "@/lib/services/syncService";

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
  const { session, errorResponse } = AuthService.requireAuth(request, "canManageSchema");
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    if (body?.applyTemplateId) {
      const config = WorkspaceConfigService.applyIndustryTemplate(
        String(body.applyTemplateId),
        session.user.name || "Admin"
      );
      try {
        SyncService.publish("settings_updated", "workspace_template_applied", {
          entityId: "workspace_settings",
          userId: session.user.id,
          data: { domain_preset: config.domain_preset, workspace_name: config.workspace_name },
        });
        SyncService.publish("disposition_updated", "workspace_template_applied", {
          userId: session.user.id,
        });
        SyncService.publish("schema_updated", "workspace_template_applied", {
          userId: session.user.id,
        });
      } catch {}
      return NextResponse.json({ success: true, config });
    }

    const config = WorkspaceConfigService.updateConfig(body || {}, session.user.name || "Admin");
    try {
      SyncService.publish("settings_updated", "workspace_config_updated", {
        entityId: "workspace_settings",
        userId: session.user.id,
        data: { domain_preset: config.domain_preset, workspace_name: config.workspace_name },
      });
    } catch {}
    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to update workspace settings" }, { status: 400 });
  }
}
