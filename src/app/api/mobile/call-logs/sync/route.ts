import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService, NormalizedCallInput } from "@/lib/services/callSyncService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BATCH_SIZE = 200;

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }

  try {
    const body = await request.json();
    const device = body?.device && typeof body.device === "object" ? body.device : null;
    const rawCalls = Array.isArray(body?.calls) ? body.calls : [];

    if (rawCalls.length > MAX_BATCH_SIZE) {
      return NextResponse.json(
        { error: `Batch exceeds maximum of ${MAX_BATCH_SIZE} calls per request.` },
        { status: 400 }
      );
    }

    if (device?.device_id) {
      CallSyncService.upsertMobileDeviceHeartbeat(session.user.id, device);
    }

    const isBackfillBatch = Boolean(body?.is_backfill);

    const normalized: NormalizedCallInput[] = rawCalls.map((c: any) => {
      const tsMs = Number(c?.call_timestamp_ms);
      const callTimestampIso =
        Number.isFinite(tsMs) && tsMs > 0
          ? new Date(tsMs).toISOString()
          : c?.call_timestamp
          ? new Date(String(c.call_timestamp)).toISOString()
          : new Date().toISOString();

      let metadataJson: string | null = null;
      let geocodedLocation: string | null = null;
      let countryIso: string | null = null;
      if (c?.metadata && typeof c.metadata === "object") {
        try {
          metadataJson = JSON.stringify(c.metadata);
          if (typeof c.metadata.geocoded_location === "string" && c.metadata.geocoded_location.trim()) {
            geocodedLocation = c.metadata.geocoded_location.trim();
          }
          if (typeof c.metadata.country_iso === "string" && c.metadata.country_iso.trim()) {
            countryIso = c.metadata.country_iso.trim().toUpperCase();
          }
        } catch {
          metadataJson = null;
        }
      } else if (typeof c?.metadata_json === "string" && c.metadata_json.trim()) {
        const rawMetaJson = c.metadata_json.trim();
        metadataJson = rawMetaJson;
        try {
          const parsed = JSON.parse(rawMetaJson);
          if (typeof parsed?.geocoded_location === "string" && parsed.geocoded_location.trim()) {
            geocodedLocation = parsed.geocoded_location.trim();
          }
          if (typeof parsed?.country_iso === "string" && parsed.country_iso.trim()) {
            countryIso = parsed.country_iso.trim().toUpperCase();
          }
        } catch {
          // ignore malformed metadata JSON
        }
      }

      const ageMs = Date.now() - new Date(callTimestampIso).getTime();
      const callIsBackfill = Boolean(c?.is_backfill || isBackfillBatch || ageMs > 24 * 3600 * 1000);

      return {
        clientCallId: c?.client_call_id ? String(c.client_call_id) : undefined,
        callerId: 0,
        callerName: session.user.name || "Mobile User",
        userId: session.user.id,
        userName: session.user.name || "Mobile User",
        contactNumber: String(c?.contact_number || "").trim(),
        callType: String(c?.call_type || "outgoing").toLowerCase(),
        callTimestampIso,
        durationSec: Math.max(0, Math.floor(Number(c?.duration_sec || 0))),
        ringSec:
          c?.ring_sec !== null && c?.ring_sec !== undefined && Number.isFinite(Number(c.ring_sec))
            ? Math.max(0, Math.floor(Number(c.ring_sec)))
            : null,
        note: c?.note ? String(c.note).trim() : "",
        contactName: c?.contact_name ? String(c.contact_name).trim() : null,
        simLabel: c?.sim_label ? String(c.sim_label).trim() : device?.work_sim_label || null,
        deviceId: device?.device_id ? String(device.device_id) : null,
        expectingRecording: Boolean(c?.expecting_recording),
        metadataJson,
        geocodedLocation,
        countryIso,
        isBackfill: callIsBackfill,
      };
    });

    const ingestResult = await CallSyncService.ingestCalls(normalized, {
      source: "mobile_app",
      updateSyncSettings: false,
      runAutoProcess: !isBackfillBatch,
    });

    CallSyncService.ensureAutoSyncStarted();

    const autoDummyLimit = isBackfillBatch
      ? 0
      : Math.max(0, Number(process.env.AUTO_CREATE_DUMMY_LEADS_LIMIT || 0));
    let autoCreatedLeads: any[] = [];
    if (autoDummyLimit > 0) {
      const createdRes = CallSyncService.autoCreateDummyLeadsFromRecentCalls(
        autoDummyLimit,
        session.user
      );
      autoCreatedLeads = createdRes.createdLeads;
    }

    return NextResponse.json({
      ok: true,
      synced: ingestResult.synced,
      matched: ingestResult.matched,
      unmatched: ingestResult.unmatched,
      results: ingestResult.results,
      ...(autoCreatedLeads.length > 0 ? { auto_created_leads: autoCreatedLeads } : {}),
      server_time_ms: Date.now(),
    });
  } catch (err: any) {
    console.error("POST /api/mobile/call-logs/sync error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Failed to sync mobile call logs." },
      { status: 500 }
    );
  }
}
