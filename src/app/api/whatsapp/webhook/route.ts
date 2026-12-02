import { NextRequest, NextResponse } from "next/server";
import { WhatsappService } from "@/lib/services/whatsappService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  const verifyToken = request.nextUrl.searchParams.get("hub.verify_token");
  if (challenge) {
    const cfg = WhatsappService.getRawConfig();
    if (cfg.webhook_secret && verifyToken && verifyToken !== cfg.webhook_secret) {
      return NextResponse.json({ error: "Invalid verify token" }, { status: 403 });
    }
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ ok: true, service: "DreamDesk Evolution WhatsApp Webhook" });
}

export async function POST(request: NextRequest) {
  try {
    const cfg = WhatsappService.getRawConfig();
    if (cfg.webhook_secret) {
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

    return NextResponse.json({ ok: true, ...result });
  } catch (err: any) {
    console.error("WhatsApp webhook error:", err);
    return NextResponse.json({ error: err?.message || "Webhook processing failed" }, { status: 500 });
  }
}
