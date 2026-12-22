import { NextRequest, NextResponse } from "next/server";
import { ScoringService } from "@/lib/services/scoringService";
import { AuthService } from "@/lib/services/authService";
import { JobsService } from "@/lib/services/jobsService";
import { SyncService } from "@/lib/services/syncService";
import { getDatabase } from "@/lib/db/database";

export async function GET(request: NextRequest) {
  try {
    const { errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const { searchParams } = new URL(request.url);
    const campaignId = searchParams.get("campaign_id") || null;
    const previewLeadIdRaw = searchParams.get("preview_lead_id");
    const includeOptions = searchParams.get("include_options") === "1";

    const config = ScoringService.getScoringConfig(campaignId);
    const isOverride = ScoringService.hasCampaignOverride(campaignId);
    const campaignOverrides = ScoringService.listCampaignOverrides();

    let ruleOptions: any = undefined;
    if (includeOptions) {
      const db = getDatabase();
      const metaRows = db
        .prepare("SELECT key_name, display_label FROM lead_schema_meta ORDER BY display_order ASC, id ASC")
        .all() as Array<{ key_name: string; display_label: string }>;
      const schemaFieldMap = new Map<string, string>(
        metaRows.map((m) => [m.key_name, m.display_label || m.key_name])
      );

      const valueSets = new Map<string, Set<string>>();
      const attrRows = db
        .prepare("SELECT raw_attributes FROM leads WHERE raw_attributes IS NOT NULL ORDER BY id DESC LIMIT 1000")
        .all() as Array<{ raw_attributes: string }>;
      for (const r of attrRows) {
        try {
          const parsed = JSON.parse(r.raw_attributes);
          if (!parsed || typeof parsed !== "object") continue;
          for (const [k, v] of Object.entries(parsed)) {
            if (!k || k === "score") continue;
            if (!schemaFieldMap.has(k)) schemaFieldMap.set(k, k.replace(/_/g, " "));
            if (v !== null && v !== undefined && String(v).trim() !== "") {
              if (!valueSets.has(k)) valueSets.set(k, new Set());
              const s = valueSets.get(k)!;
              if (s.size < 60) s.add(String(v).trim());
            }
          }
        } catch {}
      }

      const schemaValues: Record<string, string[]> = {};
      for (const [k, s] of valueSets.entries()) {
        schemaValues[k] = Array.from(s).sort((a, b) => a.localeCompare(b));
      }

      const dispositions = db
        .prepare("SELECT id, name, code, category FROM dispositions WHERE is_active = 1 ORDER BY name ASC")
        .all();
      const categories = db
        .prepare("SELECT id, label FROM disposition_categories ORDER BY display_order ASC")
        .all();
      const subDispositions = db
        .prepare("SELECT id, name FROM sub_dispositions ORDER BY name ASC")
        .all();
      const statusRows = db
        .prepare("SELECT DISTINCT status FROM leads WHERE status IS NOT NULL AND TRIM(status) != ''")
        .all() as Array<{ status: string }>;
      const statuses = Array.from(
        new Set([
          "New",
          "Contacted",
          "Interested",
          "Follow-up",
          "Admitted",
          "Converted",
          "Won",
          "Not Interested",
          "Unreachable",
          "Invalid",
          ...statusRows.map((s) => s.status),
        ])
      );

      ruleOptions = {
        schemaFields: Array.from(schemaFieldMap.entries()).map(([key, label]) => ({ key, label })),
        schemaValues,
        dispositions,
        categories,
        subDispositions,
        statuses,
      };
    }

    let preview = undefined;
    if (previewLeadIdRaw) {
      const previewLeadId = Number(previewLeadIdRaw);
      if (!isNaN(previewLeadId) && previewLeadId > 0) {
        preview = ScoringService.previewLeadScore(previewLeadId, undefined, campaignId);
      }
    }

    return NextResponse.json({
      config,
      campaign_id: campaignId,
      isOverride,
      campaignOverrides,
      ...(ruleOptions !== undefined ? { ruleOptions } : {}),
      ...(preview !== undefined ? { preview } : {}),
    });
  } catch (error: any) {
    console.error("Failed to fetch scoring config:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch scoring configuration" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    // Only Admin or Team Lead can modify scoring policy algorithm weights
    if (!session.permissions.canManageCampaigns && !session.permissions.canManageSchema) {
      return NextResponse.json(
        { error: "Access denied. Only Admins or Team Leads can modify lead ranking algorithm weights." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const {
      config: updates,
      recalculateAll,
      campaign_id: campaignIdRaw,
      resetToGlobal,
      previewLeadId,
    } = body;

    const campaignId = campaignIdRaw ? String(campaignIdRaw) : null;
    const actor = session.user.name || "Admin";

    // Dry-run preview with draft config (no DB writes)
    if (previewLeadId !== undefined && previewLeadId !== null) {
      const leadIdNum = Number(previewLeadId);
      if (isNaN(leadIdNum) || leadIdNum <= 0) {
        return NextResponse.json({ error: "Invalid previewLeadId" }, { status: 400 });
      }
      const preview = ScoringService.previewLeadScore(
        leadIdNum,
        updates && typeof updates === "object" ? updates : undefined,
        campaignId
      );
      if (!preview) {
        return NextResponse.json({ error: "Lead not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, preview });
    }

    let updatedConfig = ScoringService.getScoringConfig(campaignId);

    if (resetToGlobal && campaignId) {
      ScoringService.deleteCampaignOverride(campaignId, actor);
      updatedConfig = ScoringService.getScoringConfig(campaignId);
    } else if (updates && typeof updates === "object") {
      updatedConfig = ScoringService.updateScoringConfig(updates, actor, campaignId);
    }

    if ((resetToGlobal && campaignId) || (updates && typeof updates === "object")) {
      try {
        SyncService.publish("disposition_updated", "scoring_config_updated", {
          entityId: campaignId || "global",
          userId: session.user.id,
          data: { campaign_id: campaignId, resetToGlobal: Boolean(resetToGlobal) },
        });
        SyncService.publish("settings_updated", "scoring_config_updated", {
          entityId: campaignId || "global",
          userId: session.user.id,
        });
      } catch {}
    }

    let job = null;
    if (recalculateAll) {
      const db = getDatabase();
      const countRow = (
        campaignId
          ? db.prepare("SELECT COUNT(*) as cnt FROM leads WHERE campaign_id = ?").get(campaignId)
          : db.prepare("SELECT COUNT(*) as cnt FROM leads").get()
      ) as { cnt: number };
      const totalCount = Number(countRow?.cnt || 0);

      job = JobsService.enqueueJob({
        jobType: "recalculate_scores",
        title: campaignId ? "Recalculate Campaign Lead Scores" : "Recalculate All Lead Scores",
        totalItems: totalCount,
        createdBy: session.user,
        run: async (helpers) => {
          return ScoringService.recalculateAllLeadsBackground({
            config: campaignId ? updatedConfig : undefined,
            performedBy: actor,
            campaignId,
            helpers,
          });
        },
      });
    }

    return NextResponse.json({
      success: true,
      config: updatedConfig,
      campaign_id: campaignId,
      isOverride: ScoringService.hasCampaignOverride(campaignId),
      campaignOverrides: ScoringService.listCampaignOverrides(),
      ...(job ? { job } : {}),
      batchResult: null,
    });
  } catch (error: any) {
    console.error("Failed to update scoring policy config:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update scoring policy config" },
      { status: 500 }
    );
  }
}
