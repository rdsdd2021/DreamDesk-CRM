import { NextRequest, NextResponse } from "next/server";
import {
  exportVoiceBroadcastCampaignLeads,
  getVoiceBroadcastCampaign,
} from "@/lib/modules/voice-broadcast";
import { requireVoiceBroadcastAuth } from "../../../_utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const campaign = getVoiceBroadcastCampaign(id);
    if (!campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    const status = request.nextUrl.searchParams.get("status") || undefined;
    const leads = exportVoiceBroadcastCampaignLeads(id, status);

    const headers = [
      "Name",
      "Phone",
      "CRM Lead ID",
      "Status",
      "DTMF",
      "Duration (sec)",
      "Hangup Cause",
      "DID Used",
      "Call ID",
      "Dialed At",
      "Completed At",
    ];

    const rows = leads.map((lead) =>
      [
        lead.name,
        lead.phone_number,
        lead.crm_lead_id ?? "",
        lead.status,
        lead.dtmf ?? "",
        lead.duration ?? 0,
        lead.hangup_cause ?? "",
        lead.did_used ?? "",
        lead.call_id ?? "",
        lead.dialed_at ?? "",
        lead.completed_at ?? "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );

    const csvContent = [headers.join(","), ...rows].join("\r\n");
    const safeName = campaign.name.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "campaign";

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="voice-broadcast-${safeName}-${id}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to export campaign leads";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
