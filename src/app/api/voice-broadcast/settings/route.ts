import { NextRequest, NextResponse } from "next/server";
import {
  getVoiceBroadcastSettings,
  updateVoiceBroadcastSettings,
  type VbSettingsPatch,
} from "@/lib/modules/voice-broadcast";
import {
  isMaskedOrEmptySecret,
  requireVoiceBroadcastAuth,
  serializeSettings,
} from "../_utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const settings = getVoiceBroadcastSettings();
    return NextResponse.json({ settings: serializeSettings(settings) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load voice broadcast settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin"]);
  if (auth.response) return auth.response;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const patch: VbSettingsPatch = {};

    if (typeof body.is_enabled === "boolean") {
      patch.is_enabled = body.is_enabled;
    }

    if (!isMaskedOrEmptySecret(body.smartflo_token)) {
      patch.smartflo_token = String(body.smartflo_token).trim();
    }

    if (!isMaskedOrEmptySecret(body.smartflo_api_key)) {
      patch.smartflo_api_key = String(body.smartflo_api_key).trim();
    }

    if (Array.isArray(body.active_dids)) {
      patch.active_dids = body.active_dids.map((d) => String(d).trim()).filter(Boolean);
    } else if (typeof body.active_dids === "string") {
      patch.active_dids = body.active_dids
        .split(/[\n,]+/)
        .map((d) => d.trim())
        .filter(Boolean);
    }

    if (body.single_did !== undefined) {
      patch.single_did = body.single_did === null ? "" : String(body.single_did).trim();
    }

    if (body.trunk_capacity !== undefined) {
      const cap = Number(body.trunk_capacity);
      if (!Number.isFinite(cap) || cap < 1) {
        return NextResponse.json({ error: "trunk_capacity must be a positive number" }, { status: 400 });
      }
      patch.trunk_capacity = Math.floor(cap);
    }

    if (body.customer_ring_timeout !== undefined) {
      const ringTimeout = Number(body.customer_ring_timeout);
      if (!Number.isFinite(ringTimeout) || ringTimeout < 1) {
        return NextResponse.json(
          { error: "customer_ring_timeout must be a positive number" },
          { status: 400 }
        );
      }
      patch.customer_ring_timeout = Math.floor(ringTimeout);
    }

    if (body.call_timeout !== undefined) {
      const callTimeout = Number(body.call_timeout);
      if (!Number.isFinite(callTimeout) || callTimeout < 1) {
        return NextResponse.json({ error: "call_timeout must be a positive number" }, { status: 400 });
      }
      patch.call_timeout = Math.floor(callTimeout);
    }

    const updated = updateVoiceBroadcastSettings(patch);
    return NextResponse.json({ settings: serializeSettings(updated) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update voice broadcast settings";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
