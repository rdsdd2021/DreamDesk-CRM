import { NextRequest, NextResponse } from "next/server";
import {
  enrollVoiceBroadcastLeads,
  getVoiceBroadcastCampaign,
  type CrmLeadFilter,
  type EnrollOptions,
} from "@/lib/modules/voice-broadcast";
import { requireVoiceBroadcastAuth } from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const campaign = getVoiceBroadcastCampaign(id);
    if (!campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    const body = (await request.json()) as {
      mode?: string;
      rawText?: string;
      leadIds?: number[];
      crmFilter?: CrmLeadFilter;
      forceOverride?: boolean;
    };

    const mode = body?.mode;
    let options: EnrollOptions;

    if (mode === "text" || mode === "manual") {
      options = {
        source: "manual",
        rawText: typeof body.rawText === "string" ? body.rawText : "",
        forceOverride: Boolean(body.forceOverride),
      };
    } else if (mode === "crm") {
      const filtersOrIds: CrmLeadFilter = {
        ...(body.crmFilter || {}),
        ...(body.crmFilter?.filterParams !== undefined
          ? { filterParams: body.crmFilter.filterParams }
          : {}),
        ...(body.crmFilter?.limit !== undefined ? { limit: body.crmFilter.limit } : {}),
        ...(Array.isArray(body.leadIds) ? { leadIds: body.leadIds } : {}),
      };
      options = {
        source: "crm",
        filtersOrIds,
        forceOverride: Boolean(body.forceOverride),
      };
    } else {
      return NextResponse.json(
        { error: "Invalid enroll mode. Expected 'text' or 'crm'." },
        { status: 400 }
      );
    }

    const result = await enrollVoiceBroadcastLeads(id, options);

    return NextResponse.json({
      summary: {
        total_candidates: result.total_received,
        enqueued_count: result.enrolled,
        skipped_count: result.skipped,
        linked_crm_count: result.linked_crm_count,
        reasons: result.skipped_reasons,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to enroll leads";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
