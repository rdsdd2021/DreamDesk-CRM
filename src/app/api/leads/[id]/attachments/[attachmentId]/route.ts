import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { AuthService } from "@/lib/services/authService";
import { getDatabase } from "@/lib/db/database";
import { SyncService } from "@/lib/services/syncService";

export const dynamic = "force-dynamic";

interface AttachmentRow {
  id: string;
  lead_id: number;
  original_name: string;
  stored_name: string;
  mime_type: string | null;
  uploaded_by: string | null;
}

function getSafeFilePath(leadId: number, storedName: string): string | null {
  const dataDir = process.env.DATABASE_DIR || path.join(process.cwd(), "data");
  const baseDir = path.resolve(dataDir, "uploads", "leads", String(leadId));
  const target = path.resolve(baseDir, path.basename(storedName));
  if (!target.startsWith(baseDir + path.sep)) return null;
  return target;
}

function isInlinePreviewable(mimeType?: string | null): boolean {
  if (!mimeType) return false;
  return mimeType.startsWith("image/") || mimeType === "application/pdf";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; attachmentId: string }> }
) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id, attachmentId } = await context.params;
  const leadId = Number(id);
  const db = getDatabase();
  const row = db
    .prepare(
      `SELECT id, lead_id, original_name, stored_name, mime_type, uploaded_by
       FROM lead_attachments WHERE id = ? AND lead_id = ?`
    )
    .get(attachmentId, leadId) as AttachmentRow | undefined;

  if (!row) {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  const filePath = getSafeFilePath(leadId, row.stored_name);
  if (!filePath || !fs.existsSync(filePath)) {
    return NextResponse.json({ error: "File missing on server" }, { status: 404 });
  }

  const downloadMode = request.nextUrl.searchParams.get("download") === "1";
  const disposition = !downloadMode && isInlinePreviewable(row.mime_type) ? "inline" : "attachment";
  const buffer = fs.readFileSync(filePath);

  return new Response(buffer, {
    headers: {
      "Content-Type": row.mime_type || "application/octet-stream",
      "Content-Disposition": `${disposition}; filename="${row.original_name.replace(/"/g, "")}"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; attachmentId: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id, attachmentId } = await context.params;
  const leadId = Number(id);
  const db = getDatabase();
  const row = db
    .prepare(
      `SELECT id, lead_id, original_name, stored_name, mime_type, uploaded_by
       FROM lead_attachments WHERE id = ? AND lead_id = ?`
    )
    .get(attachmentId, leadId) as AttachmentRow | undefined;

  if (!row) {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  const canDelete =
    session.user.role === "admin" ||
    session.user.role === "team_lead" ||
    row.uploaded_by === session.user.id;
  if (!canDelete) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const filePath = getSafeFilePath(leadId, row.stored_name);
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore unlink error
    }
  }

  db.prepare(`DELETE FROM lead_attachments WHERE id = ? AND lead_id = ?`).run(attachmentId, leadId);

  SyncService.publish("lead_updated", "ATTACHMENT_DELETED", {
    entityId: leadId,
    userId: session.user.id,
    data: { attachmentId },
  });

  return NextResponse.json({ success: true });
}
