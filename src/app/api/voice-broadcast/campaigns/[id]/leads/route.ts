import { NextRequest, NextResponse } from "next/server";
import {
  getVoiceBroadcastCampaign,
  listVoiceBroadcastCampaignLeads,
} from "@/lib/modules/voice-broadcast";
import { requireVoiceBroadcastAuth } from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const campaign = getVoiceBroadcastCampaign(id);
    if (!campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    const sp = request.nextUrl.searchParams;
    const status = sp.get("status") || undefined;
    const search = sp.get("search") || undefined;
    const dtmf = sp.get("dtmf") || undefined;
    const page = sp.get("page") ? Math.max(1, parseInt(sp.get("page")!, 10) || 1) : 1;
    const limit = sp.get("limit") ? Math.max(1, Math.min(200, parseInt(sp.get("limit")!, 10) || 50)) : 50;

    const result = listVoiceBroadcastCampaignLeads(id, {
      status,
      search,
      dtmf,
      page,
      limit,
    });

    const items = result.leads.map((lead) => ({
      ...lead,
      phone: lead.phone_number,
      lead_id: lead.crm_lead_id,
      dtmf_digit: lead.dtmf,
      duration_sec: lead.duration,
    }));

    return NextResponse.json({
      items,
      leads: items,
      total_count: result.total,
      total: result.total,
      page: result.page,
      limit: result.limit,
      total_pages: result.totalPages,
      totalPages: result.totalPages,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load campaign leads";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
