import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { WebhookService, WebhookPayloadMode } from "@/lib/services/webhookService";
import { getDatabase } from "@/lib/db/database";

const DEFAULT_SECTIONS = ["lead", "event", "disposition", "call", "assigned_user", "campaign"];

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const db = getDatabase();
  const rows = db
    .prepare(
      `SELECT id, name, url, events, payload_mode, payload_sections, is_active, last_status, last_triggered_at, created_at
       FROM outbound_webhooks ORDER BY created_at DESC`
    )
    .all() as any[];

  const deliveriesStmt = db.prepare(
    `SELECT id, event, status, attempt, payload_preview, response_preview, created_at
     FROM webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC LIMIT 20`
  );

  const webhooks = rows.map((w) => ({
    ...w,
    payload_mode: w.payload_mode || "rich",
    payload_sections: (() => {
      try {
        return JSON.parse(w.payload_sections || "[]");
      } catch {
        return DEFAULT_SECTIONS;
      }
    })(),
    events: (() => {
      try {
        return JSON.parse(w.events || "[]");
      } catch {
        return [];
      }
    })(),
    recent_deliveries: deliveriesStmt.all(w.id),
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
  const payloadMode: WebhookPayloadMode = ["rich", "full_360", "custom"].includes(body.payload_mode)
    ? body.payload_mode
    : "rich";
  const payloadSections =
    Array.isArray(body.payload_sections) && body.payload_sections.length > 0
      ? body.payload_sections
      : DEFAULT_SECTIONS;

  if (!name || !url) {
    return NextResponse.json({ error: "Fields 'name' and 'url' are required" }, { status: 400 });
  }

  const id = `wh_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  const db = getDatabase();
  db.prepare(
    `INSERT INTO outbound_webhooks (id, name, url, secret, events, payload_mode, payload_sections, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(id, name, url, secret, JSON.stringify(events), payloadMode, JSON.stringify(payloadSections));

  return NextResponse.json({
    success: true,
    webhook: {
      id,
      name,
      url,
      events,
      payload_mode: payloadMode,
      payload_sections: payloadSections,
      is_active: 1,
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
    return NextResponse.json({ error: "Query parameter 'id' is required" }, { status: 400 });
  }

  const db = getDatabase();
  db.prepare("DELETE FROM outbound_webhooks WHERE id = ?").run(id);
  return NextResponse.json({ success: true });
}

export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const id = String(body.id || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Field 'id' is required" }, { status: 400 });
  }

  if (body.action === "update") {
    const db = getDatabase();
    const payloadMode: WebhookPayloadMode = ["rich", "full_360", "custom"].includes(body.payload_mode)
      ? body.payload_mode
      : "rich";
    const payloadSections =
      Array.isArray(body.payload_sections) && body.payload_sections.length > 0
        ? body.payload_sections
        : DEFAULT_SECTIONS;
    db.prepare("UPDATE outbound_webhooks SET payload_mode = ?, payload_sections = ? WHERE id = ?").run(
      payloadMode,
      JSON.stringify(payloadSections),
      id
    );
    return NextResponse.json({ success: true });
  }

  const result = await WebhookService.sendTestPing(id, session.user.name);
  if (!result) {
    return NextResponse.json({ error: "Webhook not found" }, { status: 404 });
  }

  return NextResponse.json({
    success: result.status >= 200 && result.status < 300,
    status: result.status,
    payload: result.payload,
  });
}
