import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db/database";
import { WhatsappService } from "@/lib/services/whatsappService";

export const dynamic = "force-dynamic";

function recordWebhookPing(eventLabel: string) {
  try {
    const db = getDatabase();
    db.prepare(
      `UPDATE whatsapp_settings SET last_webhook_at = ?, last_webhook_event = ? WHERE id = 1`
    ).run(new Date().toISOString(), eventLabel);
  } catch {
    // non-blocking
  }
}

export async function GET(request: NextRequest) {
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  const verifyToken = request.nextUrl.searchParams.get("hub.verify_token");
  if (challenge) {
    const cfg = WhatsappService.getRawConfig();
    if (cfg.webhook_secret && verifyToken !== cfg.webhook_secret) {
      return NextResponse.json({ error: "Invalid verify token" }, { status: 403 });
    }
    recordWebhookPing("challenge_verified");
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ ok: true, service: "DreamDesk WhatsApp Webhook" });
}

export async function POST(request: NextRequest) {
  try {
    const cfg = WhatsappService.getRawConfig();
    if (cfg.webhook_secret && cfg.provider !== "meta_direct") {
      const providedSecret =
        request.headers.get("x-webhook-secret") ||
        request.nextUrl.searchParams.get("secret") ||
        "";
      if (providedSecret && providedSecret !== cfg.webhook_secret) {
        return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
      }
    }

    const payload = await request.json();
    const eventHeader = request.headers.get("x-webhook-event");
    const result = WhatsappService.processWebhook(payload, eventHeader);
    recordWebhookPing("inbound_event");

    return NextResponse.json({ ok: true, ...result });
  } catch (err: any) {
    console.error("WhatsApp webhook error:", err);
    return NextResponse.json({ error: err?.message || "Webhook processing failed" }, { status: 500 });
  }
}
