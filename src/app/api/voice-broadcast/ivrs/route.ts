import { NextRequest, NextResponse } from "next/server";
import {
  deleteVoiceBroadcastIvr,
  getCachedVoiceBroadcastIvrs,
  syncVoiceBroadcastIvrs,
  upsertVoiceBroadcastIvr,
  type VbCachedIvr,
} from "@/lib/modules/voice-broadcast";
import {
  isMaskedOrEmptySecret,
  maskSecret,
  requireVoiceBroadcastAuth,
} from "../_utils";

export const dynamic = "force-dynamic";

function serializeIvr(ivr: VbCachedIvr) {
  return {
    id: ivr.id,
    name: ivr.name,
    description: ivr.description,
    recording: ivr.recording,
    timeout: ivr.timeout,
    updated_at: ivr.updated_at,
    has_api_key: Boolean(ivr.default_api_key?.trim()),
    default_api_key_masked: maskSecret(ivr.default_api_key),
  };
}

export async function GET(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin", "team_lead"]);
  if (auth.response) return auth.response;

  try {
    const refreshParam = request.nextUrl.searchParams.get("refresh");
    const shouldRefresh = refreshParam === "1" || refreshParam === "true";

    if (shouldRefresh) {
      const res = await syncVoiceBroadcastIvrs(true);
      return NextResponse.json({
        ivrs: res.ivrs.map(serializeIvr),
        synced: res.synced,
        warning: res.error || null,
      });
    }

    const ivrs = getCachedVoiceBroadcastIvrs();
    return NextResponse.json({
      ivrs: ivrs.map(serializeIvr),
      synced: false,
      warning: null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to load IVRs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handleUpsertIvr(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin"]);
  if (auth.response) return auth.response;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const id = typeof body.id === "number" ? body.id : Number(body.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: "Valid IVR id (> 0) is required" }, { status: 400 });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "IVR name is required" }, { status: 400 });
    }

    const defaultApiKey = isMaskedOrEmptySecret(body.default_api_key)
      ? undefined
      : String(body.default_api_key).trim();

    const ivr = upsertVoiceBroadcastIvr({
      id,
      name,
      description: typeof body.description === "string" ? body.description : undefined,
      default_api_key: defaultApiKey,
      timeout:
        typeof body.timeout === "number" && Number.isFinite(body.timeout)
          ? body.timeout
          : undefined,
    });

    return NextResponse.json({ ivr: serializeIvr(ivr) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save IVR";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  return handleUpsertIvr(request);
}

export async function PATCH(request: NextRequest) {
  return handleUpsertIvr(request);
}

export async function DELETE(request: NextRequest) {
  const auth = requireVoiceBroadcastAuth(request, ["admin"]);
  if (auth.response) return auth.response;

  try {
    let rawId: unknown = request.nextUrl.searchParams.get("id");
    if (!rawId) {
      try {
        const body = (await request.json()) as Record<string, unknown>;
        rawId = body?.id;
      } catch {
        // Ignore empty or non-JSON body when query param is absent
      }
    }

    const id = Number(rawId);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: "Valid IVR id (> 0) is required" }, { status: 400 });
    }

    deleteVoiceBroadcastIvr(id);
    return NextResponse.json({ deleted: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete IVR";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
