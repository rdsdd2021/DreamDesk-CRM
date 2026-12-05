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
  const webhooks = db
    .prepare(
      `SELECT id, name, url, events, is_active, last_status, last_triggered_at, created_at
       FROM outbound_webhooks ORDER BY created_at DESC`
    )
    .all()
    .map((w: any) => ({
      ...w,
      events: (() => {
        try {
          return JSON.parse(w.events || "[]");
        } catch {
          return [];
        }
      })(),
    }));

  return NextResponse.json({ webhooks });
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
  const url = String(body.url || "").trim();
  const events = Array.isArray(body.events) && body.events.length > 0 ? body.events : ["*"];
  const secret = body.secret ? String(body.secret) : null;

  if (!name || !url) {
    return NextResponse.json({ error: "Fields 'name' and 'url' are required" }, { status: 400 });
  }

  const id = `wh_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const db = getDatabase();
  db.prepare(
    `INSERT INTO outbound_webhooks (id, name, url, secret, events, is_active)
     VALUES (?, ?, ?, ?, ?, 1)`
  ).run(id, name, url, secret, JSON.stringify(events));

  return NextResponse.json({
    success: true,
    webhook: { id, name, url, events, is_active: 1 },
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
    return NextResponse.json({ error: "Query parameter 'id' is required" }, { status: 400 });
  }

  const db = getDatabase();
  db.prepare("DELETE FROM outbound_webhooks WHERE id = ?").run(id);
  return NextResponse.json({ success: true });
}
