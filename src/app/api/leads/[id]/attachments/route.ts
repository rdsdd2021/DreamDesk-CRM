import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { AuthService } from "@/lib/services/authService";
import { getDatabase } from "@/lib/db/database";
import { SyncService } from "@/lib/services/syncService";

export const dynamic = "force-dynamic";

const MAX_DEFAULT_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".csv",
  ".xlsx",
  ".xls",
  ".doc",
  ".docx",
  ".txt",
]);

function getLeadUploadDir(leadId: number): string {
  const dataDir = process.env.DATABASE_DIR || path.join(process.cwd(), "data");
  return path.join(dataDir, "uploads", "leads", String(leadId));
}

function sanitizeFileName(name: string): string {
  const base = path.basename(name || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 120) || "file";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id } = await context.params;
  const leadId = Number(id);
  if (!Number.isFinite(leadId) || leadId <= 0) {
    return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
  }

  const db = getDatabase();
  const rows = db
    .prepare(
      `SELECT id, lead_id, activity_id, field_key, label, original_name, mime_type, size_bytes, uploaded_by, uploaded_by_name, created_at
       FROM lead_attachments
       WHERE lead_id = ?
       ORDER BY created_at DESC`
    )
    .all(leadId);

  return NextResponse.json({ attachments: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const { id } = await context.params;
  const leadId = Number(id);
  if (!Number.isFinite(leadId) || leadId <= 0) {
    return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    if (file.size <= 0) {
      return NextResponse.json({ error: "File is empty" }, { status: 400 });
    }
    const maxMb = Number(formData.get("max_size_mb") || 15);
    const maxBytes = Number.isFinite(maxMb) && maxMb > 0 ? Math.min(maxMb, 25) * 1024 * 1024 : MAX_DEFAULT_BYTES;
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit` },
        { status: 400 }
      );
    }

    const safeOriginal = sanitizeFileName(file.name);
    const ext = path.extname(safeOriginal).toLowerCase();
    if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        { error: `File type ${ext} is not allowed` },
        { status: 400 }
      );
    }

    const uploadDir = getLeadUploadDir(leadId);
    fs.mkdirSync(uploadDir, { recursive: true });

    const attachmentId = `att_${crypto.randomBytes(8).toString("hex")}`;
    const storedName = `${attachmentId}-${safeOriginal}`;
    const destPath = path.join(uploadDir, storedName);

    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(destPath, buffer);

    const label = String(formData.get("label") || "").trim() || safeOriginal;
    const fieldKey = String(formData.get("field_key") || "").trim() || null;
    const activityIdRaw = formData.get("activity_id");
    const activityId = activityIdRaw ? Number(activityIdRaw) : null;

    const db = getDatabase();
    db.prepare(
      `INSERT INTO lead_attachments
        (id, lead_id, activity_id, field_key, label, original_name, stored_name, mime_type, size_bytes, uploaded_by, uploaded_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      attachmentId,
      leadId,
      Number.isFinite(activityId) ? activityId : null,
      fieldKey,
      label,
      safeOriginal,
      storedName,
      file.type || "application/octet-stream",
      file.size,
      session.user.id,
      session.user.name
    );

    try {
      db.prepare(
        `INSERT INTO lead_activities
          (lead_id, activity_type, title, description, performed_by, performed_by_name)
         VALUES (?, 'file_upload', ?, ?, ?, ?)`
      ).run(
        leadId,
        `Uploaded: ${label}`,
        `${safeOriginal} (${Math.max(1, Math.round(file.size / 1024))} KB)`,
        session.user.id,
        session.user.name
      );
    } catch {
      // Activity log is non-fatal
    }

    SyncService.publish("lead_updated", "ATTACHMENT_UPLOADED", {
      entityId: leadId,
      userId: session.user.id,
      data: { attachmentId, label, originalName: safeOriginal },
    });

    const created = db
      .prepare(
        `SELECT id, lead_id, activity_id, field_key, label, original_name, mime_type, size_bytes, uploaded_by, uploaded_by_name, created_at
         FROM lead_attachments WHERE id = ?`
      )
      .get(attachmentId);

    return NextResponse.json({ success: true, attachment: created }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upload file" },
      { status: 500 }
    );
  }
}
