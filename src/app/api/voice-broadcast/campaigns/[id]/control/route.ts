import { NextRequest, NextResponse } from "next/server";
import {
  getVoiceBroadcastCampaign,
  getVoiceBroadcastEngine,
} from "@/lib/modules/voice-broadcast";
import { requireVoiceBroadcastAuth, serializeCampaign } from "../../../_utils";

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

    const body = (await request.json()) as { action?: string };
    const action = body?.action;
    const engine = getVoiceBroadcastEngine();

    let result: unknown = null;
    switch (action) {
      case "start":
        result = await engine.startCampaign(id);
        break;
      case "pause":
        result = await engine.pauseCampaign(id);
        break;
      case "resume":
        result = await engine.resumeCampaign(id);
        break;
      case "stop":
        result = await engine.stopCampaign(id);
        break;
      case "retry-missed":
        result = await engine.retryMissed(id);
        break;
      default:
        return NextResponse.json(
          { error: "Invalid action. Expected start, pause, resume, stop, or retry-missed." },
          { status: 400 }
        );
    }

    const updated = getVoiceBroadcastCampaign(id);
    return NextResponse.json({
      success: true,
      result,
      campaign: updated ? serializeCampaign(updated) : null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to control campaign";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
