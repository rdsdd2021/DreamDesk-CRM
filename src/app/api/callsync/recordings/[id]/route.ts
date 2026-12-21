import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { getDatabase } from "@/lib/db/database";
import { CallRecordingService } from "@/lib/services/callRecordingService";
import { GoogleDriveService } from "@/lib/services/googleDriveService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serveLocalFileWithRange(absPath: string, mimeType: string, rangeHeader: string | null) {
  const stat = fs.statSync(absPath);
  const totalLength = stat.size;

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(parseInt(match[2], 10), totalLength - 1) : totalLength - 1;
      if (start >= 0 && start <= end && end < totalLength) {
        const chunkLen = end - start + 1;
        const fd = fs.openSync(absPath, "r");
        try {
          const buf = Buffer.alloc(chunkLen);
          fs.readSync(fd, buf, 0, chunkLen, start);
          return new NextResponse(new Uint8Array(buf), {
            status: 206,
            headers: {
              "Content-Type": mimeType,
              "Content-Range": `bytes ${start}-${end}/${totalLength}`,
              "Accept-Ranges": "bytes",
              "Content-Length": String(chunkLen),
              "Cache-Control": "private, max-age=3600",
            },
          });
        } finally {
          fs.closeSync(fd);
        }
      }
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${totalLength}` },
      });
    }
  }

  const buf = fs.readFileSync(absPath);
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(totalLength),
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }

  const { id } = await params;
  const callLogId = Number(id);
  if (!Number.isFinite(callLogId) || callLogId <= 0) {
    return NextResponse.json({ error: "Invalid call recording ID." }, { status: 400 });
  }

  const db = getDatabase();
  const row = db
    .prepare(
      `SELECT l.id, l.user_id, l.lead_id, l.recording_url, l.recording_storage,
              l.recording_local_path, l.recording_gdrive_file_id, l.recording_mime,
              ld.assigned_to AS lead_assigned_to
       FROM callsync_logs l
       LEFT JOIN leads ld ON l.lead_id = ld.id
       WHERE l.id = ?`
    )
    .get(callLogId) as any;

  if (!row) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  const isPrivileged =
    session.permissions.canViewAllLeads || ["admin", "team_lead"].includes(session.user.role);
  const isOwner =
    row.user_id === session.user.id || row.lead_assigned_to === session.user.id;

  if (!isPrivileged && !isOwner) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const rangeHeader = request.headers.get("range");
  const mimeType = row.recording_mime || "audio/mp4";

  try {
    if (row.recording_storage === "local" && row.recording_local_path) {
      const absPath = CallRecordingService.resolveSafeLocalPath(row.recording_local_path);
      if (!fs.existsSync(absPath)) {
        return NextResponse.json({ error: "Recording file missing on server." }, { status: 404 });
      }
      const resolvedMime =
        row.recording_mime || CallRecordingService.mimeForExt(path.extname(absPath));
      return serveLocalFileWithRange(absPath, resolvedMime, rangeHeader);
    }

    if (row.recording_storage === "gdrive" && row.recording_gdrive_file_id) {
      const upstream = await GoogleDriveService.fetchFileRange(
        row.recording_gdrive_file_id,
        rangeHeader
      );
      if (!upstream.ok && upstream.status !== 206) {
        return NextResponse.json(
          { error: "Failed to stream recording from Google Drive." },
          { status: upstream.status === 404 ? 404 : 502 }
        );
      }

      const headers = new Headers();
      headers.set("Content-Type", upstream.headers.get("content-type") || mimeType);
      headers.set("Accept-Ranges", "bytes");
      headers.set("Cache-Control", "private, max-age=3600");
      const contentLength = upstream.headers.get("content-length");
      if (contentLength) headers.set("Content-Length", contentLength);
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) headers.set("Content-Range", contentRange);

      return new NextResponse(upstream.body, {
        status: upstream.status === 206 ? 206 : 200,
        headers,
      });
    }

    if (row.recording_url && /^https?:\/\//i.test(row.recording_url)) {
      return NextResponse.redirect(row.recording_url, 302);
    }

    return NextResponse.json({ error: "No recording available for this call." }, { status: 404 });
  } catch (err: any) {
    console.error(`GET /api/callsync/recordings/${callLogId} error:`, err);
    return NextResponse.json(
      { error: err?.message || "Failed to serve recording." },
      { status: 500 }
    );
  }
}
