import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { KapsoWhatsappService } from "@/lib/services/kapsoWhatsappService";
import { EvolutionWhatsappAdapter } from "@/lib/services/evolutionWhatsappAdapter";
import { getDatabase } from "@/lib/db/database";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (!["admin", "team_lead"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const cfg = KapsoWhatsappService.getRawConfig();
    if (!cfg.evolution_api_url || !cfg.evolution_api_key || !cfg.evolution_instance) {
      return NextResponse.json({
        state: "unconfigured",
        message: "Enter Evolution API URL, API Key, and Instance Name first.",
      });
    }
    const status = await EvolutionWhatsappAdapter.getConnectionState({
      apiUrl: cfg.evolution_api_url,
      apiKey: cfg.evolution_api_key,
      instance: cfg.evolution_instance,
    });
    if (status.state === "open") {
      const db = getDatabase();
      db.prepare(`UPDATE whatsapp_settings SET is_connected = 1, updated_at = ? WHERE id = 1`).run(
        new Date().toISOString()
      );
    }
    return NextResponse.json(status);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to check Evolution status" }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can manage Evolution WhatsApp connection." }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const cfg = KapsoWhatsappService.getRawConfig();
    const evoCfg = {
      apiUrl: body?.evolution_api_url || cfg.evolution_api_url,
      apiKey:
        body?.evolution_api_key && !String(body.evolution_api_key).includes("••••")
          ? body.evolution_api_key
          : cfg.evolution_api_key,
      instance: body?.evolution_instance || cfg.evolution_instance,
    };

    if (body?.action === "logout") {
      const res = await EvolutionWhatsappAdapter.logoutInstance(evoCfg);
      const db = getDatabase();
      db.prepare(`UPDATE whatsapp_settings SET is_connected = 0, updated_at = ? WHERE id = 1`).run(
        new Date().toISOString()
      );
      return NextResponse.json(res);
    }

    if (body?.action === "register_webhook") {
      const res = await EvolutionWhatsappAdapter.setWebhook(evoCfg, String(body.webhook_url || ""));
      return NextResponse.json(res);
    }

    // Default: create/connect & return QR
    const res = await EvolutionWhatsappAdapter.createOrGetQr(evoCfg);
    if (res.state === "open") {
      const db = getDatabase();
      db.prepare(`UPDATE whatsapp_settings SET is_connected = 1, updated_at = ? WHERE id = 1`).run(
        new Date().toISOString()
      );
    }
    return NextResponse.json(res);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Evolution action failed" }, { status: 400 });
  }
}
