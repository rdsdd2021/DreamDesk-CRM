import { NextRequest, NextResponse } from "next/server";
import {
  createVoiceBroadcastCampaign,
  listVoiceBroadcastCampaigns,
} from "@/lib/modules/voice-broadcast";
import {
  normalizeDidMode,
  requireVoiceBroadcastAuth,
  serializeCampaign,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const campaigns = listVoiceBroadcastCampaigns().map(serializeCampaign);
    return NextResponse.json({ campaigns });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to list campaigns";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "Campaign name is required" }, { status: 400 });
    }

    const campaign = createVoiceBroadcastCampaign({
      name,
      ivr_id: typeof body.ivr_id === "string" ? body.ivr_id.trim() : undefined,
      ivr_name: typeof body.ivr_name === "string" ? body.ivr_name.trim() : undefined,
      api_key:
        typeof body.api_key === "string" && body.api_key.trim() ? body.api_key.trim() : undefined,
      did_mode: normalizeDidMode(body.did_mode),
      single_did: body.single_did ? String(body.single_did).trim() : "",
      concurrency: typeof body.concurrency === "number" ? body.concurrency : undefined,
      inter_call_delay: typeof body.inter_call_delay === "number" ? body.inter_call_delay : undefined,
      dedup_intra_campaign:
        typeof body.dedup_intra_campaign === "boolean" ? body.dedup_intra_campaign : undefined,
      dedup_cross_active:
        typeof body.dedup_cross_active === "boolean" ? body.dedup_cross_active : undefined,
      enable_cooldown: typeof body.enable_cooldown === "boolean" ? body.enable_cooldown : undefined,
      cooldown_answered_hours:
        typeof body.cooldown_answered_hours === "number" ? body.cooldown_answered_hours : undefined,
      cooldown_missed_hours:
        typeof body.cooldown_missed_hours === "number" ? body.cooldown_missed_hours : undefined,
      created_by: String(auth.session.user.id),
    });

    return NextResponse.json({ campaign: serializeCampaign(campaign) }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create campaign";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
