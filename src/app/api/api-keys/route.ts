import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { getDatabase } from "@/lib/db/database";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const db = getDatabase();
  const keys = db
    .prepare(
      `SELECT k.id, k.name, k.key_prefix, k.user_id, k.is_active, k.last_used_at, k.created_at,
              u.name AS user_name, u.email AS user_email, u.role AS user_role
       FROM api_keys k
       LEFT JOIN users u ON k.user_id = u.id
       ORDER BY k.created_at DESC`
    )
    .all();

  return NextResponse.json({ keys });
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  const userId = String(body.user_id || session.user.id).trim();
  if (!name) {
    return NextResponse.json({ error: "API key name is required" }, { status: 400 });
  }

  const db = getDatabase();
  const targetUser = db.prepare("SELECT id, name, role FROM users WHERE id = ? AND status = 'active'").get(userId) as
    | { id: string; name: string; role: string }
    | undefined;
  if (!targetUser) {
    return NextResponse.json({ error: "Target user not found or inactive" }, { status: 404 });
  }

  const id = `key_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const rawSecret = crypto.randomBytes(24).toString("hex");
  const fullKey = `dd_live_${rawSecret}`;
  const keyPrefix = fullKey.slice(0, 16);
  const keyHash = crypto.createHash("sha256").update(fullKey).digest("hex");

  db.prepare(
    `INSERT INTO api_keys (id, name, key_prefix, key_hash, user_id, is_active)
     VALUES (?, ?, ?, ?, ?, 1)`
  ).run(id, name, keyPrefix, keyHash, targetUser.id);

  return NextResponse.json({
    key: {
      id,
      name,
      key_prefix: keyPrefix,
      user_id: targetUser.id,
      user_name: targetUser.name,
      user_role: targetUser.role,
      is_active: 1,
      raw_key: fullKey,
    },
  });
}

export async function DELETE(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Key id is required" }, { status: 400 });
  }

  const db = getDatabase();
  db.prepare("DELETE FROM api_keys WHERE id = ?").run(id);
  return NextResponse.json({ success: true });
}
