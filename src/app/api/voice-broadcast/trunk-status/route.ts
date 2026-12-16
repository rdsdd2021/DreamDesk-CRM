import { NextRequest, NextResponse } from "next/server";
import { getVoiceBroadcastEngine } from "@/lib/modules/voice-broadcast";
import { requireVoiceBroadcastAuth, serializeSlotsByCampaign } from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const status = getVoiceBroadcastEngine().getTrunkStatus();
    return NextResponse.json({
      ...status,
      slotsByCampaign: serializeSlotsByCampaign(status.slots_by_campaign),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load trunk status";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
