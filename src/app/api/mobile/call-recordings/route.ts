import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { getDatabase } from "@/lib/db/database";
import { CallSyncService } from "@/lib/services/callSyncService";
import { CallRecordingService, MAX_RECORDING_BYTES } from "@/lib/services/callRecordingService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const callLogIdRaw = formData.get("call_log_id");
    const callHashRaw = formData.get("call_hash");
    const originalFilenameRaw = formData.get("original_filename");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Audio file field 'file' is required." }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "Uploaded audio file is empty." }, { status: 400 });
    }

    if (file.size > MAX_RECORDING_BYTES) {
      return NextResponse.json(
        { error: "Recording file exceeds the 50 MB limit." },
        { status: 413 }
      );
    }

    const db = getDatabase();
    let callRow: any = null;

    if (callLogIdRaw && Number.isFinite(Number(callLogIdRaw))) {
      callRow = db
        .prepare(
          `SELECT l.id, l.user_id, l.caller_name, l.call_timestamp, u.name AS user_name
           FROM callsync_logs l
           LEFT JOIN users u ON l.user_id = u.id
           WHERE l.id = ?`
        )
        .get(Number(callLogIdRaw));
    } else if (callHashRaw && String(callHashRaw).trim()) {
      callRow = db
        .prepare(
          `SELECT l.id, l.user_id, l.caller_name, l.call_timestamp, u.name AS user_name
           FROM callsync_logs l
           LEFT JOIN users u ON l.user_id = u.id
           WHERE l.call_hash = ?`
        )
        .get(String(callHashRaw).trim());
    } else {
      return NextResponse.json(
        { error: "Either 'call_log_id' or 'call_hash' is required." },
        { status: 400 }
      );
    }

    if (!callRow) {
      return NextResponse.json({ error: "Call log entry not found." }, { status: 404 });
    }

    const isPrivileged =
      session.permissions.canViewAllLeads ||
      ["admin", "team_lead"].includes(session.user.role);

    if (!isPrivileged && callRow.user_id && callRow.user_id !== session.user.id) {
      return NextResponse.json(
        { error: "You do not have permission to attach a recording to this call." },
        { status: 403 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const originalFilename =
      (originalFilenameRaw ? String(originalFilenameRaw).trim() : "") || file.name || "recording.m4a";

    const saved = await CallRecordingService.saveAndSyncRecording({
      callLogId: Number(callRow.id),
      counselorName: callRow.user_name || callRow.caller_name || session.user.name || "Counselor",
      callTimestampIso: callRow.call_timestamp,
      buffer,
      originalFilename,
      mimeType: file.type || null,
    });

    CallSyncService.attachRecordingToCall({
      callLogId: Number(callRow.id),
      recordingUrl: saved.recordingUrl,
      storage: saved.storage,
      localRelPath: saved.localRelPath,
      gdriveFileId: saved.gdriveFileId,
      mimeType: saved.mimeType,
    });

    return NextResponse.json({
      ok: true,
      call_log_id: Number(callRow.id),
      recording_url: saved.recordingUrl,
      storage: saved.storage,
      gdrive_file_id: saved.gdriveFileId,
      mime_type: saved.mimeType,
      ...(saved.warning ? { warning: saved.warning } : {}),
    });
  } catch (err: any) {
    console.error("POST /api/mobile/call-recordings error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Failed to upload call recording." },
      { status: 400 }
    );
  }
}
