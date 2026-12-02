import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db/database";
import { AuthService } from "@/lib/services/authService";

export const dynamic = "force-dynamic";

export interface CrmSettingsRow {
  id: number;
  org_name: string;
  default_country_code: string;
  timezone: string;
  guide_dismissed: number;
  updated_at?: string;
}

const DEFAULT_SETTINGS: CrmSettingsRow = {
  id: 1,
  org_name: "DreamDesk CRM",
  default_country_code: "+91",
  timezone: "Asia/Kolkata",
  guide_dismissed: 0,
};

function getOrInitCrmSettings(): CrmSettingsRow {
  const db = getDatabase();
  let row = db.prepare("SELECT * FROM crm_settings WHERE id = 1").get() as CrmSettingsRow | undefined;
  if (!row) {
    db.prepare(
      "INSERT OR IGNORE INTO crm_settings (id, org_name, default_country_code, timezone, guide_dismissed) VALUES (1, ?, ?, ?, 0)"
    ).run(DEFAULT_SETTINGS.org_name, DEFAULT_SETTINGS.default_country_code, DEFAULT_SETTINGS.timezone);
    row = (db.prepare("SELECT * FROM crm_settings WHERE id = 1").get() as CrmSettingsRow | undefined) || DEFAULT_SETTINGS;
  }
  return row;
}

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  const settings = getOrInitCrmSettings();

  if (session.user.role !== "admin") {
    return NextResponse.json({ settings });
  }

  const db = getDatabase();
  const usersCount = (db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }).c;
  const counselorsCount = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'telecaller'").get() as { c: number }
  ).c;
  const schemaCount = (
    db.prepare("SELECT COUNT(*) as c FROM lead_schema_meta WHERE is_visible = 1").get() as { c: number }
  ).c;
  const campaignsCount = (db.prepare("SELECT COUNT(*) as c FROM campaigns").get() as { c: number }).c;
  const dispositionsCount = (db.prepare("SELECT COUNT(*) as c FROM dispositions").get() as { c: number }).c;
  const leadsCount = (db.prepare("SELECT COUNT(*) as c FROM leads").get() as { c: number }).c;

  const wa = db.prepare("SELECT * FROM whatsapp_settings WHERE id = 1").get() as Record<string, any> | undefined;
  const ai = db.prepare("SELECT * FROM ai_settings WHERE id = 1").get() as Record<string, any> | undefined;

  const waProvider = wa?.provider || process.env.WHATSAPP_PROVIDER || "evolution";
  const hasEvolutionUrl = Boolean(wa?.evolution_api_url || process.env.EVOLUTION_API_URL);
  const hasMetaToken = Boolean(wa?.meta_access_token && wa?.phone_number_id);
  const hasKapsoKey = Boolean(wa?.kapso_api_key && wa?.phone_number_id);

  const hasGeminiKey = Boolean(ai?.gemini_api_key || process.env.GEMINI_API_KEY);
  const hasKnowledgeBase = Boolean(ai?.knowledge_base && String(ai.knowledge_base).trim().length > 20);

  return NextResponse.json({
    settings,
    checklist: {
      usersCount,
      counselorsCount,
      schemaCount,
      campaignsCount,
      dispositionsCount,
      leadsCount,
      whatsapp: {
        provider: waProvider,
        isConnected: Boolean(wa?.is_connected),
        displayPhoneNumber: wa?.display_phone_number || null,
        hasEvolutionUrl,
        hasMetaToken,
        hasKapsoKey,
      },
      ai: {
        isEnabled: ai ? Boolean(ai.is_enabled) : true,
        hasGeminiKey,
        hasKnowledgeBase,
        model: ai?.model || "gemini-2.5-flash",
      },
    },
  });
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can update CRM setup settings." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const current = getOrInitCrmSettings();

    const orgName =
      typeof body?.org_name === "string" && body.org_name.trim()
        ? body.org_name.trim().slice(0, 80)
        : current.org_name;

    const countryCode =
      typeof body?.default_country_code === "string" && body.default_country_code.trim()
        ? body.default_country_code.trim().slice(0, 10)
        : current.default_country_code;

    const timezone =
      typeof body?.timezone === "string" && body.timezone.trim()
        ? body.timezone.trim().slice(0, 60)
        : current.timezone;

    const guideDismissed =
      typeof body?.guide_dismissed === "boolean"
        ? body.guide_dismissed
          ? 1
          : 0
        : typeof body?.guide_dismissed === "number"
        ? body.guide_dismissed
          ? 1
          : 0
        : current.guide_dismissed;

    const db = getDatabase();
    db.prepare(
      `UPDATE crm_settings
       SET org_name = ?, default_country_code = ?, timezone = ?, guide_dismissed = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = 1`
    ).run(orgName, countryCode, timezone, guideDismissed);

    const updated = getOrInitCrmSettings();
    return NextResponse.json({ success: true, settings: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to update setup settings" }, { status: 400 });
  }
}
