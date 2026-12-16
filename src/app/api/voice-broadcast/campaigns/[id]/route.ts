import { NextRequest, NextResponse } from "next/server";
import {
  deleteVoiceBroadcastCampaign,
  getVoiceBroadcastCampaign,
  updateVoiceBroadcastCampaign,
  type UpdateCampaignInput,
} from "@/lib/modules/voice-broadcast";
import {
  normalizeDidMode,
  requireVoiceBroadcastAuth,
  serializeCampaign,
} from "../../_utils";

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
    return NextResponse.json({ campaign: serializeCampaign(campaign) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load campaign";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const patch: UpdateCampaignInput = {};

    if (typeof body.name === "string" && body.name.trim()) {
      patch.name = body.name.trim();
    }
    if (typeof body.concurrency === "number") {
      patch.concurrency = body.concurrency;
    }
    if (typeof body.ivr_id === "string") {
      patch.ivr_id = body.ivr_id.trim();
    }
    if (typeof body.ivr_name === "string") {
      patch.ivr_name = body.ivr_name.trim();
    }
    if (typeof body.api_key === "string") {
      patch.api_key = body.api_key.trim();
    }
    const didMode = normalizeDidMode(body.did_mode);
    if (didMode) {
      patch.did_mode = didMode;
    }
    if (body.single_did !== undefined) {
      patch.single_did = body.single_did === null ? "" : String(body.single_did).trim();
    }
    if (typeof body.inter_call_delay === "number") {
      patch.inter_call_delay = body.inter_call_delay;
    }
    if (typeof body.dedup_intra_campaign === "boolean") {
      patch.dedup_intra_campaign = body.dedup_intra_campaign;
    }
    if (typeof body.dedup_cross_active === "boolean") {
      patch.dedup_cross_active = body.dedup_cross_active;
    }
    if (typeof body.enable_cooldown === "boolean") {
      patch.enable_cooldown = body.enable_cooldown;
    }
    if (typeof body.cooldown_answered_hours === "number") {
      patch.cooldown_answered_hours = body.cooldown_answered_hours;
    }
    if (typeof body.cooldown_missed_hours === "number") {
      patch.cooldown_missed_hours = body.cooldown_missed_hours;
    }

    const updated = updateVoiceBroadcastCampaign(id, patch);
    if (!updated) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }
    return NextResponse.json({ campaign: serializeCampaign(updated) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update campaign";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const existing = getVoiceBroadcastCampaign(id);
    if (!existing) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }
    if (existing.status === "running") {
      return NextResponse.json(
        { error: "Stop the running campaign before deleting it" },
        { status: 409 }
      );
    }

    const deleted = deleteVoiceBroadcastCampaign(id);
    if (!deleted) {
      return NextResponse.json({ error: "Failed to delete campaign" }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete campaign";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
