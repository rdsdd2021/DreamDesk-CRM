import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import type { ChannelSlot, VbCampaign, VbDidMode, VbSettings } from "@/lib/modules/voice-broadcast";

export function requireVoiceBroadcastAuth(
  request: NextRequest,
  allowedRoles: string[] = ["admin", "team_lead"]
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return {
      session: null,
      response: NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status }),
    };
  }

  if (!allowedRoles.includes(session.user.role)) {
    return {
      session: null,
      response: NextResponse.json(
        { error: "Forbidden: insufficient permissions for voice broadcast." },
        { status: 403 }
      ),
    };
  }

  return { session, response: null };
}

export function maskSecret(value?: string | null): string | null {
  const trimmed = (value || "").trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function isMaskedOrEmptySecret(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return trimmed.includes("••••") || trimmed.includes("****");
}

export function serializeSettings(settings: VbSettings) {
  return {
    is_enabled: Boolean(settings.is_enabled),
    has_token: Boolean(settings.smartflo_token?.trim()),
    has_api_key: Boolean(settings.smartflo_api_key?.trim()),
    smartflo_token_masked: maskSecret(settings.smartflo_token),
    smartflo_api_key_masked: maskSecret(settings.smartflo_api_key),
    active_dids: Array.isArray(settings.active_dids) ? settings.active_dids : [],
    single_did: settings.single_did || null,
    trunk_capacity: settings.trunk_capacity,
    customer_ring_timeout: settings.customer_ring_timeout,
    call_timeout: settings.call_timeout,
    updated_at: settings.updated_at,
  };
}

export function normalizeDidMode(mode?: unknown): VbDidMode | undefined {
  if (mode === "rotate" || mode === "round_robin") return "round_robin";
  if (mode === "single") return "single";
  return undefined;
}

export function serializeCampaign(campaign: VbCampaign) {
  return {
    ...campaign,
    status: campaign.status === "idle" ? "draft" : campaign.status,
    did_mode: campaign.did_mode === "round_robin" ? "rotate" : campaign.did_mode,
    answered_count: campaign.answered_leads,
    missed_count: campaign.missed_leads,
    failed_count: 0,
    dtmf_count: campaign.dtmf_leads,
    completed_count: campaign.completed_leads,
  };
}

export function serializeSlotsByCampaign(
  slotsByCampaign: Record<string, ChannelSlot[]>
): Record<string, Array<ChannelSlot & Record<string, unknown>>> {
  const result: Record<string, Array<ChannelSlot & Record<string, unknown>>> = {};
  for (const [campaignId, slots] of Object.entries(slotsByCampaign || {})) {
    result[campaignId] = (slots || []).map((slot) => ({
      ...slot,
      channel: slot.channel_id,
      slot: slot.channel_id,
      status: slot.state,
      phone: slot.phone_number ?? undefined,
      did_used: slot.did ?? undefined,
      duration_sec: slot.duration,
      campaign_id: campaignId,
    }));
  }
  return result;
}
