import fs from "fs";
import path from "path";
import { getDatabase, getDefaultCountryCode } from "@/lib/db/database";
import { PushNotificationService } from "@/lib/services/pushNotificationService";
import { SyncService } from "@/lib/services/syncService";
import { WebhookService } from "@/lib/services/webhookService";
import { EvolutionWhatsappAdapter } from "@/lib/services/evolutionWhatsappAdapter";
import { isMaskedPhone, maskPhoneNumber } from "@/lib/utils/phoneMasker";
import { maskKey } from "@/lib/utils/callAnalytics";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import { WhatsappCheckerService } from "@/lib/services/whatsappCheckerService";
import { AiCopilotService } from "@/lib/services/aiCopilotService";
import { LeadsService } from "@/lib/services/leadsService";
import { ScoringService } from "@/lib/services/scoringService";
import {
  User,
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppSettings,
  WhatsAppTemplate,
  WhatsAppTemplateButton,
  WhatsAppTemplateHeaderType,
} from "@/types/crm";

function normalizePhoneDigits(raw: string): string {
  const defaultCc = getDefaultCountryCode();
  const res = normalizeAndValidatePhone(raw, defaultCc);
  if (res.valid) return res.digits;
  const digits = String(raw || "").replace(/[^0-9]/g, "");
  const ccDigits = defaultCc.replace(/[^0-9]/g, "") || "91";
  if (digits.length === 10) return `${ccDigits}${digits}`;
  return digits;
}

function normalizeWaTimestamp(raw?: string | number | null, fallbackIso?: string): string {
  if (raw !== undefined && raw !== null && String(raw).trim() !== "") {
    const str = String(raw).trim();
    if (/^\d{9,11}$/.test(str)) {
      return new Date(Number(str) * 1000).toISOString();
    }
    if (/^\d{12,14}$/.test(str)) {
      return new Date(Number(str)).toISOString();
    }
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return fallbackIso || new Date().toISOString();
}

const META_GRAPH_BASE = "https://graph.facebook.com/v24.0";

let isClosingExpiredSessions = false;
let lastAutoCloseSweepAt = 0;

export class WhatsappService {
  static getRawConfig(): {
    provider: "meta_direct" | "evolution";
    phone_number_id: string;
    business_account_id: string;
    meta_access_token: string;
    webhook_secret: string;
    display_phone_number: string;
    evolution_api_url: string;
    evolution_api_key: string;
    evolution_instance: string;
    is_connected: boolean;
    last_webhook_at?: string | null;
    last_webhook_event?: string | null;
    session_logging_enabled: boolean;
    session_timeout_minutes: number;
    ai_auto_summarize_on_end: boolean;
    ai_auto_apply_disposition: boolean;
    ai_recalculate_score: boolean;
    updated_at?: string;
  } {
    const db = getDatabase();
    const row = db.prepare(`SELECT * FROM whatsapp_settings WHERE id = 1`).get() as any;

    const rawProv = String(row?.provider || process.env.WHATSAPP_PROVIDER || "meta_direct");
    const provider: "meta_direct" | "evolution" = rawProv === "evolution" ? "evolution" : "meta_direct";

    const phoneId = row?.phone_number_id || process.env.META_PHONE_NUMBER_ID || "";
    const wabaId = row?.business_account_id || process.env.META_WABA_ID || "";
    const metaToken = row?.meta_access_token || process.env.META_WHATSAPP_TOKEN || "";
    const secret = row?.webhook_secret || process.env.WHATSAPP_WEBHOOK_SECRET || "";
    const displayPhone = row?.display_phone_number || "";
    const evoUrl = row?.evolution_api_url || process.env.EVOLUTION_API_URL || "http://evolution-api:8080";
    const evoKey = row?.evolution_api_key || process.env.EVOLUTION_API_KEY || "";
    const evoInstance = row?.evolution_instance || process.env.EVOLUTION_INSTANCE || "dreamdesk";

    const isConnected =
      provider === "meta_direct"
        ? Boolean(metaToken && phoneId)
        : Boolean(row?.is_connected) && Boolean(evoUrl && evoKey && evoInstance);

    return {
      provider,
      phone_number_id: phoneId,
      business_account_id: wabaId,
      meta_access_token: metaToken,
      webhook_secret: secret,
      display_phone_number: displayPhone,
      evolution_api_url: evoUrl,
      evolution_api_key: evoKey,
      evolution_instance: evoInstance,
      is_connected: isConnected,
      last_webhook_at: row?.last_webhook_at || null,
      last_webhook_event: row?.last_webhook_event || null,
      session_logging_enabled:
        row?.session_logging_enabled !== undefined && row?.session_logging_enabled !== null
          ? Boolean(row.session_logging_enabled)
          : true,
      session_timeout_minutes:
        row?.session_timeout_minutes !== undefined && row?.session_timeout_minutes !== null
          ? Math.max(1, Number(row.session_timeout_minutes) || 180)
          : 180,
      ai_auto_summarize_on_end:
        row?.ai_auto_summarize_on_end !== undefined && row?.ai_auto_summarize_on_end !== null
          ? Boolean(row.ai_auto_summarize_on_end)
          : true,
      ai_auto_apply_disposition:
        row?.ai_auto_apply_disposition !== undefined && row?.ai_auto_apply_disposition !== null
          ? Boolean(row.ai_auto_apply_disposition)
          : false,
      ai_recalculate_score:
        row?.ai_recalculate_score !== undefined && row?.ai_recalculate_score !== null
          ? Boolean(row.ai_recalculate_score)
          : true,
      updated_at: row?.updated_at,
    };
  }

  static getPublicConfig(): WhatsAppSettings {
    const raw = this.getRawConfig();
    return {
      provider: raw.provider,
      phone_number_id: raw.phone_number_id,
      business_account_id: raw.business_account_id,
      meta_access_token: maskKey(raw.meta_access_token),
      has_meta_token: Boolean(raw.meta_access_token),
      webhook_secret: maskKey(raw.webhook_secret),
      display_phone_number: raw.display_phone_number,
      evolution_api_url: raw.evolution_api_url,
      evolution_api_key: maskKey(raw.evolution_api_key),
      has_evolution_key: Boolean(raw.evolution_api_key),
      evolution_instance: raw.evolution_instance,
      is_connected: raw.is_connected,
      last_webhook_at: raw.last_webhook_at || null,
      last_webhook_event: raw.last_webhook_event || null,
      session_logging_enabled: raw.session_logging_enabled,
      session_timeout_minutes: raw.session_timeout_minutes,
      ai_auto_summarize_on_end: raw.ai_auto_summarize_on_end,
      ai_auto_apply_disposition: raw.ai_auto_apply_disposition,
      ai_recalculate_score: raw.ai_recalculate_score,
      updated_at: raw.updated_at,
    };
  }

  static saveConfig(input: Partial<WhatsAppSettings>): WhatsAppSettings {
    const db = getDatabase();
    const existing = this.getRawConfig();

    const provider: "meta_direct" | "evolution" =
      input.provider === "evolution" || input.provider === "meta_direct"
        ? input.provider
        : existing.provider;

    const phoneId =
      input.phone_number_id !== undefined ? String(input.phone_number_id).trim() : existing.phone_number_id;
    const wabaId =
      input.business_account_id !== undefined
        ? String(input.business_account_id).trim()
        : existing.business_account_id;
    const metaToken =
      input.meta_access_token && !input.meta_access_token.includes("••••")
        ? input.meta_access_token.trim()
        : existing.meta_access_token;
    const secret =
      input.webhook_secret && !input.webhook_secret.includes("••••")
        ? input.webhook_secret.trim()
        : existing.webhook_secret;
    const displayPhone =
      input.display_phone_number !== undefined
        ? String(input.display_phone_number).trim()
        : existing.display_phone_number;
    const evoUrl =
      input.evolution_api_url !== undefined
        ? String(input.evolution_api_url).trim()
        : existing.evolution_api_url;
    const evoKey =
      input.evolution_api_key && !input.evolution_api_key.includes("••••")
        ? input.evolution_api_key.trim()
        : existing.evolution_api_key;
    const evoInstance =
      input.evolution_instance !== undefined
        ? String(input.evolution_instance).trim()
        : existing.evolution_instance;

    const sessionLoggingEnabled =
      input.session_logging_enabled !== undefined
        ? Boolean(input.session_logging_enabled)
        : existing.session_logging_enabled;
    const sessionTimeoutMinutes =
      input.session_timeout_minutes !== undefined
        ? Math.max(5, Math.min(10080, Math.round(Number(input.session_timeout_minutes) || 180)))
        : existing.session_timeout_minutes;
    const aiAutoSummarizeOnEnd =
      input.ai_auto_summarize_on_end !== undefined
        ? Boolean(input.ai_auto_summarize_on_end)
        : existing.ai_auto_summarize_on_end;
    const aiAutoApplyDisposition =
      input.ai_auto_apply_disposition !== undefined
        ? Boolean(input.ai_auto_apply_disposition)
        : existing.ai_auto_apply_disposition;
    const aiRecalculateScore =
      input.ai_recalculate_score !== undefined
        ? Boolean(input.ai_recalculate_score)
        : existing.ai_recalculate_score;

    const now = new Date().toISOString();
    const isConnected =
      provider === "meta_direct"
        ? Boolean(metaToken && phoneId)
          ? 1
          : 0
        : existing.is_connected
        ? 1
        : 0;

    db.prepare(
      `
      INSERT INTO whatsapp_settings (
        id, provider, phone_number_id, business_account_id, meta_access_token,
        webhook_secret, display_phone_number, evolution_api_url, evolution_api_key,
        evolution_instance, is_connected,
        session_logging_enabled, session_timeout_minutes, ai_auto_summarize_on_end,
        ai_auto_apply_disposition, ai_recalculate_score, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        provider = excluded.provider,
        phone_number_id = excluded.phone_number_id,
        business_account_id = excluded.business_account_id,
        meta_access_token = excluded.meta_access_token,
        webhook_secret = excluded.webhook_secret,
        display_phone_number = excluded.display_phone_number,
        evolution_api_url = excluded.evolution_api_url,
        evolution_api_key = excluded.evolution_api_key,
        evolution_instance = excluded.evolution_instance,
        is_connected = excluded.is_connected,
        session_logging_enabled = excluded.session_logging_enabled,
        session_timeout_minutes = excluded.session_timeout_minutes,
        ai_auto_summarize_on_end = excluded.ai_auto_summarize_on_end,
        ai_auto_apply_disposition = excluded.ai_auto_apply_disposition,
        ai_recalculate_score = excluded.ai_recalculate_score,
        updated_at = excluded.updated_at
    `
    ).run(
      provider,
      phoneId,
      wabaId,
      metaToken,
      secret,
      displayPhone,
      evoUrl,
      evoKey,
      evoInstance,
      isConnected,
      sessionLoggingEnabled ? 1 : 0,
      sessionTimeoutMinutes,
      aiAutoSummarizeOnEnd ? 1 : 0,
      aiAutoApplyDisposition ? 1 : 0,
      aiRecalculateScore ? 1 : 0,
      now
    );

    return this.getPublicConfig();
  }

  static async testConnection(): Promise<{ ok: boolean; message: string; details?: any }> {
    const cfg = this.getRawConfig();
    if (cfg.provider === "meta_direct") {
      if (!cfg.meta_access_token || !cfg.phone_number_id) {
        return { ok: false, message: "Meta Permanent Access Token and Phone Number ID are required." };
      }
      try {
        const phoneRes = await fetch(
          `${META_GRAPH_BASE}/${cfg.phone_number_id}?fields=display_phone_number,verified_name,quality_rating`,
          { headers: { Authorization: `Bearer ${cfg.meta_access_token}` } }
        );
        const phoneJson = await phoneRes.json().catch(() => ({}));
        if (!phoneRes.ok) {
          return {
            ok: false,
            message: phoneJson?.error?.message || `Meta Graph API returned HTTP ${phoneRes.status}`,
          };
        }

        let wabaOk = false;
        let wabaError: string | null = null;
        if (cfg.business_account_id) {
          const wabaRes = await fetch(
            `${META_GRAPH_BASE}/${cfg.business_account_id}/message_templates?limit=1`,
            { headers: { Authorization: `Bearer ${cfg.meta_access_token}` } }
          );
          const wabaJson = await wabaRes.json().catch(() => ({}));
          if (wabaRes.ok) {
            wabaOk = true;
          } else {
            wabaError = wabaJson?.error?.message || `WABA HTTP ${wabaRes.status}`;
          }
        }

        const displayPhone = phoneJson?.display_phone_number || cfg.display_phone_number || "";
        const db = getDatabase();
        db.prepare(
          `UPDATE whatsapp_settings SET is_connected = 1, display_phone_number = COALESCE(NULLIF(?, ''), display_phone_number), updated_at = ? WHERE id = 1`
        ).run(displayPhone, new Date().toISOString());

        return {
          ok: true,
          message: `Connected to Meta WABA: ${phoneJson?.verified_name || "Verified"} (${displayPhone || cfg.phone_number_id})`,
          details: {
            verifiedName: phoneJson?.verified_name || null,
            displayPhoneNumber: displayPhone || null,
            qualityRating: phoneJson?.quality_rating || null,
            wabaOk,
            wabaError,
          },
        };
      } catch (err: any) {
        return { ok: false, message: err?.message || "Network error reaching Meta Graph API" };
      }
    }

    if (!cfg.evolution_api_url || !cfg.evolution_api_key || !cfg.evolution_instance) {
      return { ok: false, message: "Evolution API URL, API Key, and Instance Name are required." };
    }
    try {
      const st = await EvolutionWhatsappAdapter.getConnectionState({
        apiUrl: cfg.evolution_api_url,
        apiKey: cfg.evolution_api_key,
        instance: cfg.evolution_instance,
      });
      const ok = st.state === "open";
      const db = getDatabase();
      db.prepare(`UPDATE whatsapp_settings SET is_connected = ?, updated_at = ? WHERE id = 1`).run(
        ok ? 1 : 0,
        new Date().toISOString()
      );
      return {
        ok,
        message: ok
          ? `Connected to Evolution API (${cfg.evolution_instance})!`
          : `Evolution instance state: ${st.state}. Scan the QR code to connect.`,
        details: st,
      };
    } catch (err: any) {
      return { ok: false, message: err?.message || "Cannot reach Evolution API" };
    }
  }

  static async uploadMedia(
    fileBuffer: Buffer,
    fileName: string,
    mimeType: string
  ): Promise<{ id: string; url?: string }> {
    const cfg = this.getRawConfig();
    const ext = String(fileName || "").split(".").pop()?.toLowerCase() || "";
    const extMimeMap: Record<string, string> = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      mp4: "video/mp4",
      "3gp": "video/3gpp",
      pdf: "application/pdf",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls: "application/vnd.ms-excel",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      mp3: "audio/mpeg",
      ogg: "audio/ogg",
      aac: "audio/aac",
    };
    const resolvedMime =
      mimeType && mimeType !== "application/octet-stream"
        ? mimeType.split(";")[0].trim()
        : extMimeMap[ext] || "application/octet-stream";

    if (cfg.provider === "meta_direct") {
      if (!cfg.meta_access_token || !cfg.phone_number_id) {
        throw new Error("Meta Permanent Access Token and Phone Number ID are required to upload media.");
      }
      const safeName = (fileName || "upload").replace(/[^\w.\-]/g, "_");
      const formData = new FormData();
      formData.append("messaging_product", "whatsapp");
      formData.append("type", resolvedMime);
      const fileObj =
        typeof File !== "undefined"
          ? new File([new Uint8Array(fileBuffer)], safeName, { type: resolvedMime })
          : new Blob([new Uint8Array(fileBuffer)], { type: resolvedMime });
      formData.append("file", fileObj, safeName);

      const res = await fetch(`${META_GRAPH_BASE}/${cfg.phone_number_id}/media`, {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.meta_access_token}` },
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.id) {
        throw new Error(json?.error?.message || `Meta Media Upload HTTP ${res.status}`);
      }
      return {
        id: String(json.id),
        url: `/api/whatsapp/media?id=${encodeURIComponent(String(json.id))}`,
      };
    }

    const mediaDir = path.join(process.env.DATABASE_DIR || path.join(process.cwd(), "data"), "wa-media");
    if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true });
    const safeName = (fileName || "upload.bin").replace(/[^\w.\-]/g, "_");
    const storedName = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;
    fs.writeFileSync(path.join(mediaDir, storedName), fileBuffer);
    return {
      id: `local:${storedName}`,
      url: `/api/whatsapp/media?local=${encodeURIComponent(storedName)}`,
    };
  }

  static listTemplates(onlyApproved = false): WhatsAppTemplate[] {
    const db = getDatabase();
    const sql = onlyApproved
      ? `SELECT * FROM whatsapp_templates WHERE status = 'APPROVED' ORDER BY created_at DESC`
      : `SELECT * FROM whatsapp_templates ORDER BY created_at DESC`;
    const rows = db.prepare(sql).all() as any[];
    return rows.map((r) => ({
      ...r,
      variables: r.variables ? JSON.parse(r.variables) : [],
      buttons: r.buttons ? JSON.parse(r.buttons) : [],
    }));
  }

  static async createTemplate(input: {
    name: string;
    category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
    language: string;
    parameter_format?: "NAMED" | "POSITIONAL";
    header_type: WhatsAppTemplateHeaderType;
    header_text?: string;
    header_handle?: string;
    body_text: string;
    footer_text?: string;
    variables?: { name: string; example: string }[];
    buttons?: WhatsAppTemplateButton[];
  }): Promise<WhatsAppTemplate> {
    const cleanName = String(input.name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!cleanName) throw new Error("Template name is required (lowercase letters, numbers, underscores).");
    if (!input.body_text?.trim()) throw new Error("Template body text is required.");

    const cfg = this.getRawConfig();
    const db = getDatabase();
    const id = `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    let tplStatus: WhatsAppTemplate["status"] = "APPROVED";

    if (cfg.provider === "meta_direct") {
      if (!cfg.meta_access_token || !cfg.business_account_id) {
        throw new Error("Meta Permanent Access Token and Business Account ID (WABA) are required to submit templates.");
      }
      const components: any[] = [];
      if (input.header_type && input.header_type !== "NONE") {
        if (input.header_type === "TEXT") {
          if (!input.header_text?.trim()) throw new Error("Header text is required for TEXT header.");
          components.push({ type: "HEADER", format: "TEXT", text: input.header_text.trim() });
        } else {
          if (!input.header_handle?.trim()) {
            throw new Error(`Sample media handle is required for ${input.header_type} header.`);
          }
          components.push({
            type: "HEADER",
            format: input.header_type,
            example: { header_handle: [input.header_handle.trim()] },
          });
        }
      }
      const bodyComp: any = { type: "BODY", text: input.body_text.trim() };
      if (Array.isArray(input.variables) && input.variables.length > 0) {
        const isPositional = input.parameter_format === "POSITIONAL";
        bodyComp.example = isPositional
          ? { body_text: [input.variables.map((v) => v.example || "Sample")] }
          : { body_text_named_params: input.variables.map((v) => ({ param_name: v.name, example: v.example || "Sample" })) };
      }
      components.push(bodyComp);
      if (input.footer_text?.trim()) {
        components.push({ type: "FOOTER", text: input.footer_text.trim() });
      }
      if (Array.isArray(input.buttons) && input.buttons.length > 0) {
        components.push({
          type: "BUTTONS",
          buttons: input.buttons.map((b) => {
            if (b.type === "URL") return { type: "URL", text: b.text.trim(), url: b.url?.trim() || "" };
            if (b.type === "PHONE_NUMBER") return { type: "PHONE_NUMBER", text: b.text.trim(), phone_number: b.phone_number?.trim() || "" };
            return { type: "QUICK_REPLY", text: b.text.trim() };
          }),
        });
      }

      const res = await fetch(`${META_GRAPH_BASE}/${cfg.business_account_id}/message_templates`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.meta_access_token}`,
        },
        body: JSON.stringify({
          name: cleanName,
          category: input.category || "UTILITY",
          language: input.language || "en_US",
          parameter_format: input.parameter_format || "POSITIONAL",
          components,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error?.message || `Meta Template Submit HTTP ${res.status}`);
      }
      tplStatus = (json?.status || "PENDING") as WhatsAppTemplate["status"];
    }

    db.prepare(
      `INSERT INTO whatsapp_templates (
        id, name, category, body_text, variables,
        language, status, header_type, header_text, header_handle,
        footer_text, buttons, parameter_format, last_synced_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      cleanName,
      input.category || "UTILITY",
      input.body_text.trim(),
      JSON.stringify(input.variables || []),
      input.language || "en_US",
      tplStatus,
      input.header_type || "NONE",
      input.header_text?.trim() || null,
      input.header_handle?.trim() || null,
      input.footer_text?.trim() || null,
      JSON.stringify(input.buttons || []),
      input.parameter_format || "POSITIONAL",
      now,
      now
    );

    const row = db.prepare(`SELECT * FROM whatsapp_templates WHERE id = ?`).get(id) as any;
    return {
      ...row,
      variables: row.variables ? JSON.parse(row.variables) : [],
      buttons: row.buttons ? JSON.parse(row.buttons) : [],
    };
  }

  static async syncTemplatesFromMeta(): Promise<{ synced: number; templates: WhatsAppTemplate[] }> {
    const cfg = this.getRawConfig();
    if (cfg.provider !== "meta_direct") {
      const templates = this.listTemplates(false);
      return { synced: templates.length, templates };
    }
    if (!cfg.meta_access_token || !cfg.business_account_id) {
      throw new Error("Meta Permanent Access Token and Business Account ID (WABA) are required to sync templates.");
    }
    const res = await fetch(`${META_GRAPH_BASE}/${cfg.business_account_id}/message_templates?limit=100`, {
      headers: { Authorization: `Bearer ${cfg.meta_access_token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error?.message || `Meta Template Sync HTTP ${res.status}`);
    }
    const items = Array.isArray(json?.data) ? json.data : [];
    const db = getDatabase();
    const now = new Date().toISOString();

    for (const item of items) {
      const name = String(item.name || "");
      if (!name) continue;
      const comps = Array.isArray(item.components) ? item.components : [];
      const headerComp = comps.find((c: any) => c.type === "HEADER");
      const bodyComp = comps.find((c: any) => c.type === "BODY");
      const footerComp = comps.find((c: any) => c.type === "FOOTER");
      const buttonsComp = comps.find((c: any) => c.type === "BUTTONS");
      const existing = db
        .prepare(`SELECT id FROM whatsapp_templates WHERE name = ? AND language = ?`)
        .get(name, item.language || "en_US") as { id?: string } | undefined;
      const id = existing?.id || `meta_${String(item.id || name)}`;
      const vars =
        bodyComp?.example?.body_text_named_params?.map((p: any) => ({ name: p.param_name, example: p.example })) ||
        (bodyComp?.example?.body_text?.[0] || []).map((ex: string, idx: number) => ({
          name: String(idx + 1),
          example: ex,
        }));

      db.prepare(
        `INSERT INTO whatsapp_templates (
          id, name, category, body_text, variables, language, status,
          header_type, header_text, footer_text, buttons, parameter_format, last_synced_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          category = excluded.category,
          body_text = excluded.body_text,
          variables = excluded.variables,
          status = excluded.status,
          header_type = excluded.header_type,
          header_text = excluded.header_text,
          footer_text = excluded.footer_text,
          buttons = excluded.buttons,
          last_synced_at = excluded.last_synced_at`
      ).run(
        id,
        name,
        item.category || "UTILITY",
        bodyComp?.text || "",
        JSON.stringify(vars),
        item.language || "en_US",
        item.status || "APPROVED",
        headerComp?.format || "NONE",
        headerComp?.text || null,
        footerComp?.text || null,
        JSON.stringify(buttonsComp?.buttons || []),
        item.parameter_format || "POSITIONAL",
        now,
        now
      );
    }

    const templates = this.listTemplates(false);
    return { synced: items.length, templates };
  }

  static async deleteTemplate(templateId: string): Promise<void> {
    const db = getDatabase();
    db.prepare(`DELETE FROM whatsapp_templates WHERE id = ?`).run(templateId);
  }

  static async syncHistory(): Promise<{ conversationsSynced: number; messagesSynced: number }> {
    const cfg = this.getRawConfig();
    const db = getDatabase();
    if (!cfg.evolution_api_url || !cfg.evolution_api_key || !cfg.evolution_instance) {
      throw new Error("Evolution API URL, API Key, and Instance Name are required.");
    }
    const evoCfg = {
      apiUrl: cfg.evolution_api_url,
      apiKey: cfg.evolution_api_key,
      instance: cfg.evolution_instance,
    };
    const chats = await EvolutionWhatsappAdapter.fetchChatsAndMessages(evoCfg);
    let conversationsSynced = 0;
    let messagesSynced = 0;
    const now = new Date().toISOString();

    for (const chat of chats) {
      const jid = String(chat?.id || chat?.remoteJid || "");
      if (!jid || jid.endsWith("@g.us") || jid.includes("status@broadcast")) continue;
      const rawPhone = jid.split("@")[0];
      const phoneDigits = normalizePhoneDigits(rawPhone);
      if (!phoneDigits || phoneDigits.length < 7) continue;

      const last10 = phoneDigits.slice(-10);
      const matchedLead = db
        .prepare(
          `SELECT id, name, assigned_to FROM leads
           WHERE phone_digits = ? OR phone_digits LIKE ? OR alternate_contacts LIKE ?
           LIMIT 1`
        )
        .get(phoneDigits, `%${last10}`, `%${last10}%`) as any;

      let localConv = db
        .prepare(`SELECT * FROM whatsapp_conversations WHERE phone_digits = ?`)
        .get(phoneDigits) as any;

      const contactName = chat?.pushName || chat?.name || matchedLead?.name || null;
      if (!localConv) {
        const ins = db
          .prepare(
            `INSERT INTO whatsapp_conversations (
              kapso_conversation_id, lead_id, phone_number, phone_digits, contact_name,
              assigned_to, status, last_message_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`
          )
          .run(jid, matchedLead?.id || null, rawPhone, phoneDigits, contactName, matchedLead?.assigned_to || null, now, now);
        localConv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE id = ?`).get(Number(ins.lastInsertRowid));
        conversationsSynced++;
      }

      const msgs = await EvolutionWhatsappAdapter.fetchMessagesForJid(evoCfg, jid, 25);
      let latestIn: string | null = null;
      let latestAt: string | null = null;
      let latestPrev: string | null = null;
      let latestDir: string | null = null;

      for (const m of msgs) {
        const msgId = m?.key?.id ? String(m.key.id) : null;
        if (msgId) {
          const exists = db.prepare(`SELECT id FROM whatsapp_messages WHERE kapso_message_id = ?`).get(msgId);
          if (exists) continue;
        }
        const direction = m?.key?.fromMe ? "outbound" : "inbound";
        const content = m?.message || {};
        const textBody =
          content?.conversation ||
          content?.extendedTextMessage?.text ||
          content?.imageMessage?.caption ||
          content?.videoMessage?.caption ||
          content?.documentMessage?.caption ||
          content?.documentMessage?.fileName ||
          "";
        const msgType = content?.imageMessage
          ? "image"
          : content?.videoMessage
          ? "video"
          : content?.audioMessage
          ? "audio"
          : content?.documentMessage
          ? "document"
          : "text";
        const ts = normalizeWaTimestamp(m?.messageTimestamp, now);
        const mediaUrl =
          msgType !== "text" && msgId
            ? `/api/whatsapp/media?evo_id=${encodeURIComponent(msgId)}&jid=${encodeURIComponent(jid)}`
            : null;

        db.prepare(
          `INSERT INTO whatsapp_messages (
            conversation_id, kapso_message_id, lead_id, direction, message_type,
            body, media_url, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          localConv.id,
          msgId,
          localConv.lead_id || matchedLead?.id || null,
          direction,
          msgType,
          textBody || `[${msgType}]`,
          mediaUrl,
          direction === "inbound" ? "delivered" : "sent",
          ts
        );
        messagesSynced++;
        if (!latestAt || ts > latestAt) {
          latestAt = ts;
          latestPrev = String(textBody || `[${msgType}]`).slice(0, 120);
          latestDir = direction;
        }
        if (direction === "inbound" && (!latestIn || ts > latestIn)) latestIn = ts;
      }

      if (latestAt) {
        db.prepare(
          `UPDATE whatsapp_conversations
           SET last_message_preview = COALESCE(?, last_message_preview),
               last_message_direction = COALESCE(?, last_message_direction),
               last_message_at = ?,
               last_inbound_at = COALESCE(?, last_inbound_at),
               updated_at = ?
           WHERE id = ?`
        ).run(latestPrev, latestDir, latestAt, latestIn, now, localConv.id);
      }
    }
    if (conversationsSynced > 0 || messagesSynced > 0) {
      SyncService.publish("whatsapp_updated", "evolution_history_sync");
    }
    return { conversationsSynced, messagesSynced };
  }

  static getExistingConversationForLead(leadId: number): WhatsAppConversation | null {
    const db = getDatabase();
    const lead = db
      .prepare(`SELECT id, phone, whatsapp_phone FROM leads WHERE id = ?`)
      .get(leadId) as any;
    if (!lead) return null;
    const rawTarget = lead.whatsapp_phone || lead.phone;
    const phoneDigits = rawTarget ? normalizePhoneDigits(rawTarget) : "";
    const conv = db
      .prepare(
        `SELECT * FROM whatsapp_conversations
         WHERE (lead_id = ? OR (? != '' AND phone_digits = ?))
         ORDER BY last_message_at DESC, id DESC LIMIT 1`
      )
      .get(lead.id, phoneDigits, phoneDigits) as any;
    return conv ? (conv as WhatsAppConversation) : null;
  }

  static purgeStaleConversations(): { deletedConversations: number; deletedMessages: number } {
    const db = getDatabase();
    const msgRes = db.prepare(`DELETE FROM whatsapp_messages`).run();
    const convRes = db.prepare(`DELETE FROM whatsapp_conversations`).run();
    const res = {
      deletedConversations: Number(convRes.changes || 0),
      deletedMessages: Number(msgRes.changes || 0),
    };
    SyncService.publish("whatsapp_updated", "conversations_purged", { data: res });
    return res;
  }

  private static resolveTargetPhoneForLead(
    leadId: number,
    lead: { phone?: string | null; whatsapp_phone?: string | null },
    preferredPhone?: string
  ): string | null {
    const trimmed = preferredPhone?.trim();
    if (!trimmed) {
      return lead.whatsapp_phone || lead.phone || null;
    }

    if (!isMaskedPhone(trimmed)) {
      return trimmed;
    }

    // Client passed a masked display number (e.g. "+91 ••••• ••421").
    // Resolve it back to the unmasked DB phone from the lead or alternate contacts.
    const db = getDatabase();
    const altContacts = db
      .prepare(`SELECT phone FROM lead_contacts WHERE lead_id = ?`)
      .all(leadId) as Array<{ phone: string }>;

    const candidates = [
      lead.whatsapp_phone,
      lead.phone,
      ...altContacts.map((c) => c.phone),
    ].filter((p): p is string => Boolean(p && p.trim() && !isMaskedPhone(p)));

    const exactMaskMatch = candidates.find((c) => maskPhoneNumber(c) === trimmed);
    if (exactMaskMatch) return exactMaskMatch;

    const tailDigits = trimmed.replace(/[^0-9]/g, "").slice(-3);
    if (tailDigits.length >= 3) {
      const tailMatch = candidates.find((c) => c.replace(/[^0-9]/g, "").endsWith(tailDigits));
      if (tailMatch) return tailMatch;
    }

    return lead.whatsapp_phone || lead.phone || null;
  }

  static getOrCreateConversationForLead(leadId: number, preferredPhone?: string): WhatsAppConversation {
    const db = getDatabase();
    const lead = db
      .prepare(`SELECT id, name, phone, whatsapp_phone, assigned_to FROM leads WHERE id = ?`)
      .get(leadId) as any;
    if (!lead) throw new Error("Lead not found");

    const rawTarget = this.resolveTargetPhoneForLead(leadId, lead, preferredPhone);
    const phoneDigits = rawTarget ? normalizePhoneDigits(rawTarget) : "";
    if (!phoneDigits || phoneDigits.length < 7) {
      throw new Error("Lead does not have a valid phone number");
    }

    const useDefaultLeadConv = !preferredPhone || isMaskedPhone(preferredPhone);
    let conv = db
      .prepare(`SELECT * FROM whatsapp_conversations WHERE phone_digits = ? OR (lead_id = ? AND ? = 1) LIMIT 1`)
      .get(phoneDigits, lead.id, useDefaultLeadConv ? 1 : 0) as any;

    if (!conv) {
      const now = new Date().toISOString();
      const res = db
        .prepare(
          `
          INSERT INTO whatsapp_conversations (
            lead_id, phone_number, phone_digits, contact_name, assigned_to,
            status, unread_count, last_message_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'open', 0, ?, ?)
        `
        )
        .run(lead.id, rawTarget, phoneDigits, lead.name, lead.assigned_to || null, now, now);
      conv = db
        .prepare(`SELECT * FROM whatsapp_conversations WHERE id = ?`)
        .get(Number(res.lastInsertRowid));
    } else {
      const convDigits = normalizePhoneDigits(conv.phone_digits || conv.phone_number || "");
      if (isMaskedPhone(conv.phone_number) || convDigits.length < 7) {
        db.prepare(`UPDATE whatsapp_conversations SET phone_number = ?, phone_digits = ? WHERE id = ?`).run(
          rawTarget,
          phoneDigits,
          conv.id
        );
        conv.phone_number = rawTarget;
        conv.phone_digits = phoneDigits;
      }
      if (!conv.lead_id) {
        db.prepare(`UPDATE whatsapp_conversations SET lead_id = ?, contact_name = COALESCE(contact_name, ?) WHERE id = ?`).run(
          lead.id,
          lead.name,
          conv.id
        );
      }
    }

    return conv as WhatsAppConversation;
  }

  static listConversations(
    userScope: { userId: string; role: string; canViewAllLeads: boolean },
    options?: { filter?: "all" | "unread" | "open" | "resolved"; search?: string; limit?: number }
  ): WhatsAppConversation[] {
    this.ensureSessionAutoCloser();
    if (Date.now() - lastAutoCloseSweepAt > 30_000) {
      lastAutoCloseSweepAt = Date.now();
      void this.closeExpiredWhatsAppSessions().catch(() => {});
    }
    const db = getDatabase();
    const conditions: string[] = [
      `EXISTS (SELECT 1 FROM whatsapp_messages wm WHERE wm.conversation_id = wc.id)`,
    ];
    const params: any[] = [];

    if (!userScope.canViewAllLeads) {
      conditions.push(`l.assigned_to = ?`);
      params.push(userScope.userId);
    }

    const filter = options?.filter || "all";
    if (filter === "unread") conditions.push(`wc.unread_count > 0`);
    if (filter === "open") conditions.push(`wc.status = 'open'`);
    if (filter === "resolved") conditions.push(`wc.status = 'resolved'`);

    if (options?.search && options.search.trim()) {
      const q = `%${options.search.trim()}%`;
      conditions.push(
        `(wc.contact_name LIKE ? OR wc.phone_digits LIKE ? OR l.name LIKE ? OR l.lead_code LIKE ?)`
      );
      params.push(q, q, q, q);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = Math.min(200, Math.max(10, options?.limit || 80));
    params.push(limit);

    const rows = db
      .prepare(
        `
        SELECT
          wc.*,
          l.lead_code,
          l.name AS lead_name,
          l.status AS lead_status,
          u.name AS assigned_user_name
        FROM whatsapp_conversations wc
        LEFT JOIN leads l ON wc.lead_id = l.id
        LEFT JOIN users u ON COALESCE(l.assigned_to, wc.assigned_to) = u.id
        ${whereSql}
        ORDER BY wc.last_message_at DESC, wc.id DESC
        LIMIT ?
      `
      )
      .all(...params) as any[];

    const shouldMask = userScope.role !== "admin" && userScope.role !== "team_lead";
    return rows.map((r) => ({
      ...r,
      external_conversation_id: r.kapso_conversation_id,
      phone_number: shouldMask ? maskPhoneNumber(r.phone_number) : r.phone_number,
      phone_digits: shouldMask ? maskPhoneNumber(r.phone_digits) : r.phone_digits,
    }));
  }

  static getConversationMessages(
    conversationId: number,
    userScope: { userId: string; role: string; canViewAllLeads: boolean }
  ): { conversation: WhatsAppConversation; messages: WhatsAppMessage[] } | null {
    const db = getDatabase();
    const conv = db
      .prepare(
        `
        SELECT
          wc.*,
          l.lead_code,
          l.name AS lead_name,
          l.status AS lead_status,
          l.assigned_to AS lead_assigned_to,
          u.name AS assigned_user_name
        FROM whatsapp_conversations wc
        LEFT JOIN leads l ON wc.lead_id = l.id
        LEFT JOIN users u ON COALESCE(l.assigned_to, wc.assigned_to) = u.id
        WHERE wc.id = ?
      `
      )
      .get(conversationId) as any;

    if (!conv) return null;
    const isOwnerOrAll = userScope.canViewAllLeads || conv.lead_assigned_to === userScope.userId;

    const messages = (
      db
        .prepare(`SELECT * FROM whatsapp_messages WHERE conversation_id = ? ORDER BY datetime(created_at) ASC, id ASC`)
        .all(conversationId) as any[]
    ).map((m) => ({
      ...m,
      external_message_id: m.kapso_message_id,
    })) as WhatsAppMessage[];

    if (isOwnerOrAll && conv.unread_count > 0) {
      db.prepare(`UPDATE whatsapp_conversations SET unread_count = 0 WHERE id = ?`).run(conversationId);
    }

    const shouldMask = userScope.role !== "admin" && userScope.role !== "team_lead";
    return {
      conversation: {
        ...conv,
        external_conversation_id: conv.kapso_conversation_id,
        unread_count: isOwnerOrAll ? 0 : conv.unread_count,
        phone_number: shouldMask ? maskPhoneNumber(conv.phone_number) : conv.phone_number,
        phone_digits: shouldMask ? maskPhoneNumber(conv.phone_digits) : conv.phone_digits,
      },
      messages,
    };
  }

  static createLeadFromConversation(convId: number, currentUser: User): { leadId: number; leadCode: string } {
    const db = getDatabase();
    const conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE id = ?`).get(convId) as any;
    if (!conv) throw new Error("Conversation not found");
    if (conv.lead_id) {
      const existing = db.prepare(`SELECT id, lead_code FROM leads WHERE id = ?`).get(conv.lead_id) as any;
      if (existing) return { leadId: existing.id, leadCode: existing.lead_code };
    }

    const norm = normalizeAndValidatePhone(conv.phone_number || conv.phone_digits, getDefaultCountryCode());
    const e164 = norm.valid ? norm.e164 : conv.phone_number;
    const digits = norm.valid ? norm.digits : conv.phone_digits;
    const maxId = (db.prepare(`SELECT MAX(id) as maxId FROM leads`).get() as any)?.maxId || 0;
    const leadCode = `LD-${String(maxId + 1).padStart(6, "0")}`;
    const name = conv.contact_name || `WhatsApp Inquiry (${digits.slice(-4)})`;

    const res = db
      .prepare(
        `INSERT INTO leads (lead_code, name, phone, phone_digits, status, assigned_to, raw_attributes)
         VALUES (?, ?, ?, ?, 'New', ?, ?)`
      )
      .run(leadCode, name, e164, digits, conv.assigned_to || currentUser.id, JSON.stringify({ source: "WhatsApp Inbound" }));
    const leadId = Number(res.lastInsertRowid);

    db.prepare(`UPDATE whatsapp_conversations SET lead_id = ?, assigned_to = COALESCE(assigned_to, ?) WHERE id = ?`).run(
      leadId,
      conv.assigned_to || currentUser.id,
      convId
    );
    db.prepare(`UPDATE whatsapp_messages SET lead_id = ? WHERE conversation_id = ? AND lead_id IS NULL`).run(
      leadId,
      convId
    );
    db.prepare(
      `INSERT INTO lead_activities (lead_id, activity_type, title, description, new_value, performed_by_id, performed_by_name)
       VALUES (?, 'created', 'Lead Created from WhatsApp Inquiry', ?, 'New', ?, ?)`
    ).run(leadId, `Saved inbound WhatsApp contact (${e164}) as CRM Lead.`, currentUser.id, currentUser.name);

    SyncService.publish("whatsapp_updated", "lead_created_from_conv", {
      entityId: convId,
      userId: currentUser.id,
      data: { leadId, leadCode },
    });
    SyncService.publish("lead_updated", "created_from_whatsapp", {
      entityId: leadId,
      userId: currentUser.id,
    });
    return { leadId, leadCode };
  }

  static updateConversation(
    conversationId: number,
    updates: { status?: "open" | "resolved"; assigned_to?: string | null; unread_count?: number }
  ): void {
    const db = getDatabase();
    const sets: string[] = [];
    const params: any[] = [];
    if (updates.status && ["open", "resolved"].includes(updates.status)) {
      sets.push("status = ?");
      params.push(updates.status);
    }
    if (updates.assigned_to !== undefined) {
      sets.push("assigned_to = ?");
      params.push(updates.assigned_to || null);
    }
    if (updates.unread_count !== undefined) {
      sets.push("unread_count = ?");
      params.push(Math.max(0, updates.unread_count));
    }
    if (sets.length === 0) return;
    sets.push("updated_at = ?");
    params.push(new Date().toISOString());
    params.push(conversationId);
    db.prepare(`UPDATE whatsapp_conversations SET ${sets.join(", ")} WHERE id = ?`).run(...params);
    SyncService.publish("whatsapp_updated", "conversation_updated", {
      entityId: conversationId,
      data: updates,
    });
  }

  static async sendMessage(params: {
    conversationId?: number;
    leadId?: number;
    toPhone?: string;
    body?: string;
    messageType?: "text" | "template" | "image" | "video" | "document" | "audio";
    templateName?: string;
    languageCode?: string;
    parameterFormat?: "NAMED" | "POSITIONAL";
    templateVariables?: { name: string; value: string }[];
    headerMediaType?: WhatsAppTemplateHeaderType;
    headerLocation?: { latitude: number; longitude: number; name?: string; address?: string };
    buttonComponents?: Array<{
      index: number;
      sub_type: "url" | "quick_reply" | "copy_code" | "flow";
      parameters: any[];
    }>;
    mediaId?: string;
    mediaUrl?: string;
    user: User;
  }): Promise<{ message: WhatsAppMessage; conversationId: number }> {
    const db = getDatabase();
    const cfg = this.getRawConfig();
    if (cfg.provider === "meta_direct") {
      if (!cfg.meta_access_token || !cfg.phone_number_id) {
        throw new Error(
          "Meta Cloud API is not configured yet. Ask an Admin to add your Permanent Token & Phone Number ID in WhatsApp → Setup."
        );
      }
    } else if (!cfg.evolution_api_url || !cfg.evolution_api_key || !cfg.evolution_instance) {
      throw new Error(
        "Evolution API is not configured yet. Ask an Admin to set Evolution API URL, Key & Instance in WhatsApp → Setup."
      );
    }

    let conv: any = null;
    if (params.conversationId) {
      conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE id = ?`).get(params.conversationId);
    } else if (params.leadId) {
      conv = this.getOrCreateConversationForLead(params.leadId, params.toPhone);
    } else if (params.toPhone) {
      if (isMaskedPhone(params.toPhone)) {
        throw new Error("Cannot send to a masked phone number without a lead or conversation ID");
      }
      const digits = normalizePhoneDigits(params.toPhone);
      if (digits.length < 7) throw new Error("Invalid recipient phone number");
      conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE phone_digits = ?`).get(digits);
      if (!conv) {
        const now = new Date().toISOString();
        const res = db
          .prepare(
            `INSERT INTO whatsapp_conversations (phone_number, phone_digits, assigned_to, status, last_message_at, updated_at)
             VALUES (?, ?, ?, 'open', ?, ?)`
          )
          .run(params.toPhone, digits, params.user.id, now, now);
        conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE id = ?`).get(Number(res.lastInsertRowid));
      }
    }

    if (!conv) throw new Error("Conversation or Lead not found");

    const toDigits = normalizePhoneDigits(conv.phone_digits || conv.phone_number);
    const msgType = params.messageType || "text";
    const textBody = String(params.body || "").trim();

    let extMsgId: string | null = null;
    let status: "sent" | "failed" = "sent";
    let errorMsg: string | null = null;
    const now = new Date().toISOString();

    if (cfg.provider === "meta_direct") {
      let metaPayload: any;
      if (msgType === "template" && params.templateName) {
        const components: any[] = [];
        if (params.headerMediaType === "LOCATION" && params.headerLocation) {
          components.push({
            type: "header",
            parameters: [
              {
                type: "location",
                location: {
                  latitude: String(params.headerLocation.latitude),
                  longitude: String(params.headerLocation.longitude),
                  name: params.headerLocation.name || "Location",
                  address: params.headerLocation.address || "",
                },
              },
            ],
          });
        } else if (params.headerMediaType && ["IMAGE", "VIDEO", "DOCUMENT"].includes(params.headerMediaType)) {
          const mediaObj = params.mediaId
            ? { id: params.mediaId }
            : params.mediaUrl
            ? { link: params.mediaUrl }
            : null;
          if (mediaObj) {
            components.push({
              type: "header",
              parameters: [
                {
                  type: params.headerMediaType.toLowerCase(),
                  [params.headerMediaType.toLowerCase()]: mediaObj,
                },
              ],
            });
          }
        }
        if (Array.isArray(params.templateVariables) && params.templateVariables.length > 0) {
          const isPositional =
            params.parameterFormat === "POSITIONAL" ||
            params.templateVariables.every((v) => /^\d+$/.test(String(v.name || "")));
          components.push({
            type: "body",
            parameters: params.templateVariables.map((v) =>
              isPositional
                ? { type: "text", text: v.value || " " }
                : { type: "text", parameter_name: v.name, text: v.value || " " }
            ),
          });
        }
        if (Array.isArray(params.buttonComponents) && params.buttonComponents.length > 0) {
          for (const btn of params.buttonComponents) {
            components.push({
              type: "button",
              sub_type: btn.sub_type,
              index: String(btn.index),
              parameters: btn.parameters,
            });
          }
        }
        metaPayload = {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toDigits,
          type: "template",
          template: {
            name: params.templateName,
            language: { code: params.languageCode || "en_US" },
            ...(components.length > 0 ? { components } : {}),
          },
        };
      } else if (["image", "document", "video", "audio"].includes(msgType) && (params.mediaId || params.mediaUrl)) {
        const mediaObj: any = params.mediaId ? { id: params.mediaId } : { link: params.mediaUrl };
        if (textBody && msgType !== "audio") mediaObj.caption = textBody;
        metaPayload = {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toDigits,
          type: msgType,
          [msgType]: mediaObj,
        };
      } else {
        if (!textBody) throw new Error("Message body is required");
        metaPayload = {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toDigits,
          type: "text",
          text: { body: textBody },
        };
      }

      try {
        const apiRes = await fetch(`${META_GRAPH_BASE}/${cfg.phone_number_id}/messages`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.meta_access_token}`,
          },
          body: JSON.stringify(metaPayload),
        });
        const apiJson = await apiRes.json().catch(() => ({}));
        extMsgId = apiJson?.messages?.[0]?.id || apiJson?.id || null;
        status = apiRes.ok ? "sent" : "failed";
        const errorCode = apiJson?.error?.code ? String(apiJson.error.code) : "";
        errorMsg = apiRes.ok ? null : apiJson?.error?.message || `Meta Graph HTTP ${apiRes.status}`;
        if (!apiRes.ok && (errorCode === "131026" || /131026|not on whatsapp|undeliverable/i.test(String(errorMsg)))) {
          WhatsappCheckerService.markStatus(toDigits, "invalid", "131026", "webhook");
        }
      } catch (err: any) {
        status = "failed";
        errorMsg = err?.message || "Meta Graph API send failed";
      }
    } else {
      const evoCfg = {
        apiUrl: cfg.evolution_api_url,
        apiKey: cfg.evolution_api_key,
        instance: cfg.evolution_instance,
      };

      try {
        if (["image", "document", "video", "audio"].includes(msgType) && (params.mediaId || params.mediaUrl)) {
          let mediaPayload = params.mediaUrl || "";
          let mime = "application/octet-stream";
          let fileName = "attachment";
          if (params.mediaId && params.mediaId.startsWith("local:")) {
            const localName = params.mediaId.slice(6).replace(/[^\w.\-]/g, "_");
            const filePath = path.join(
              process.env.DATABASE_DIR || path.join(process.cwd(), "data"),
              "wa-media",
              localName
            );
            if (fs.existsSync(filePath)) {
              const buf = fs.readFileSync(filePath);
              mediaPayload = buf.toString("base64");
              fileName = localName;
              const ext = localName.split(".").pop()?.toLowerCase() || "";
              if (ext === "mp4") mime = "video/mp4";
              else if (ext === "mp3") mime = "audio/mpeg";
              else if (ext === "ogg") mime = "audio/ogg";
              else if (ext === "pdf") mime = "application/pdf";
              else if (ext === "png") mime = "image/png";
              else if (ext === "jpg" || ext === "jpeg") mime = "image/jpeg";
            }
          }
          const evoRes = await EvolutionWhatsappAdapter.sendMedia(evoCfg, toDigits, {
            mediatype: msgType as "image" | "video" | "document" | "audio",
            mediaBase64OrUrl: mediaPayload,
            mimetype: mime,
            caption: textBody,
            fileName,
          });
          extMsgId = evoRes.id ? String(evoRes.id) : null;
        } else {
          const finalBody = textBody || (params.templateName ? `[Template: ${params.templateName}]` : "");
          if (!finalBody) throw new Error("Message body is required");
          const evoRes = await EvolutionWhatsappAdapter.sendText(evoCfg, toDigits, finalBody);
          extMsgId = evoRes.id ? String(evoRes.id) : null;
        }
      } catch (err: any) {
        status = "failed";
        errorMsg = err?.message || "Evolution API send failed";
      }
    }

    const storedBody =
      textBody ||
      (params.templateName ? `[Template: ${params.templateName}]` : `[${msgType.toUpperCase()} attachment]`);

    const msgRes = db
      .prepare(
        `
        INSERT INTO whatsapp_messages (
          conversation_id, kapso_message_id, lead_id, direction, message_type,
          body, template_name, media_url, status, error_message, sent_by, sent_by_name, created_at
        ) VALUES (?, ?, ?, 'outbound', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        conv.id,
        extMsgId,
        conv.lead_id || params.leadId || null,
        msgType,
        storedBody,
        params.templateName || null,
        params.mediaUrl || null,
        status,
        errorMsg,
        params.user.id,
        params.user.name,
        now
      );

    db.prepare(
      `
      UPDATE whatsapp_conversations
      SET last_message_preview = ?, last_message_direction = 'outbound',
          last_message_at = ?, updated_at = ?, unread_count = 0
      WHERE id = ?
    `
    ).run(storedBody.slice(0, 120), now, now, conv.id);

    if (conv.lead_id) {
      if (status === "sent") {
        this.upsertWhatsAppSessionActivity({
          conversationId: conv.id,
          leadId: conv.lead_id,
          direction: "outbound",
          body: storedBody,
          user: params.user,
          nowIso: now,
        });
      } else {
        db.prepare(
          `
          INSERT INTO lead_activities (
            lead_id, activity_type, title, description, new_value, performed_by_id, performed_by_name
          ) VALUES (?, 'whatsapp', 'WhatsApp Failed', ?, ?, ?, ?)
        `
        ).run(
          conv.lead_id,
          storedBody.slice(0, 300),
          `Failed: ${errorMsg}`,
          params.user.id,
          params.user.name
        );
      }
    }

    const created = db
      .prepare(`SELECT * FROM whatsapp_messages WHERE id = ?`)
      .get(Number(msgRes.lastInsertRowid)) as any;

    SyncService.publish("whatsapp_updated", "message_sent", {
      entityId: conv.id,
      userId: params.user.id,
      data: { messageId: created.id, status },
    });

    if (status === "failed") {
      throw new Error(errorMsg || "Failed to send WhatsApp message");
    }

    return {
      message: { ...created, external_message_id: created.kapso_message_id } as WhatsAppMessage,
      conversationId: conv.id,
    };
  }

  static recordBroadcastReceipt(
    msgId: string,
    mappedStatus: "sent" | "delivered" | "read" | "failed",
    errorText?: string | null
  ) {
    try {
      const db = getDatabase();
      const rec = db
        .prepare(`SELECT id, status, activity_id FROM wa_broadcast_recipients WHERE wa_message_id = ? LIMIT 1`)
        .get(msgId) as any;
      if (!rec) return;
      // Don't downgrade a 'replied' status
      if (rec.status === "replied" && mappedStatus !== "failed") return;
      const now = new Date().toISOString();
      const col =
        mappedStatus === "delivered"
          ? ", delivered_at = COALESCE(delivered_at, ?)"
          : mappedStatus === "read"
          ? ", read_at = COALESCE(read_at, ?)"
          : "";
      const args: any[] = [mappedStatus, errorText || null, now];
      if (col) args.push(now);
      args.push(rec.id);
      db.prepare(
        `UPDATE wa_broadcast_recipients
         SET status = ?, error_message = COALESCE(?, error_message), updated_at = ?${col}
         WHERE id = ?`
      ).run(...args);

      if (rec.activity_id) {
        try {
          const act = db.prepare(`SELECT metadata FROM lead_activities WHERE id = ?`).get(rec.activity_id) as any;
          if (act) {
            const meta = act.metadata ? JSON.parse(act.metadata) : {};
            meta.wa_broadcast_status = mappedStatus;
            db.prepare(`UPDATE lead_activities SET metadata = ? WHERE id = ?`).run(JSON.stringify(meta), rec.activity_id);
          }
        } catch {}
      }
    } catch {}
  }

  static recordBroadcastReply(params: {
    phoneDigits: string;
    replyText: string;
    replyPayload?: Record<string, any> | null;
    leadId?: number | null;
    nowIso: string;
  }) {
    try {
      const db = getDatabase();
      const last10 = params.phoneDigits.slice(-10);
      if (!last10) return;
      const rec = db
        .prepare(
          `SELECT id, campaign_id, lead_id, activity_id FROM wa_broadcast_recipients
           WHERE (phone_normalized = ? OR phone_normalized LIKE ?)
             AND status IN ('sent', 'delivered', 'read', 'replied')
             AND created_at >= datetime('now', '-14 days')
           ORDER BY id DESC LIMIT 1`
        )
        .get(params.phoneDigits, `%${last10}`) as any;
      if (!rec) return;

      db.prepare(
        `UPDATE wa_broadcast_recipients
         SET status = 'replied',
             reply_text = ?,
             reply_payload_json = COALESCE(?, reply_payload_json),
             replied_at = COALESCE(replied_at, ?),
             updated_at = ?
         WHERE id = ?`
      ).run(
        params.replyText.slice(0, 1000),
        params.replyPayload ? JSON.stringify(params.replyPayload) : null,
        params.nowIso,
        params.nowIso,
        rec.id
      );

      const targetLeadId = params.leadId || rec.lead_id;
      if (targetLeadId) {
        const camp = db
          .prepare(`SELECT name, template_name FROM wa_broadcast_campaigns WHERE id = ?`)
          .get(rec.campaign_id) as any;
        db.prepare(
          `INSERT INTO lead_activities (lead_id, activity_type, title, description, metadata, performed_by_name, created_at)
           VALUES (?, 'whatsapp', ?, ?, ?, 'WhatsApp Client', ?)`
        ).run(
          targetLeadId,
          `WA Broadcast Reply${camp?.name ? `: ${camp.name}` : ""}`,
          params.replyText.slice(0, 500),
          JSON.stringify({
            source: "wa_broadcast_reply",
            campaign_id: rec.campaign_id,
            campaign_name: camp?.name || null,
            template_name: camp?.template_name || null,
            reply_payload: params.replyPayload || null,
          }),
          params.nowIso
        );
      }
      SyncService.publish("whatsapp_updated", `wa_broadcast_reply:${rec.campaign_id}`);
    } catch {}
  }

  static processWebhook(payload: any, _eventHeader?: string | null): { processed: number } {
    const db = getDatabase();
    let processed = 0;

    // 0. Official Meta Cloud API Webhook Envelope (entry[].changes[].value)
    if (Array.isArray(payload?.entry)) {
      for (const entry of payload.entry) {
        for (const change of entry?.changes || []) {
          const val = change?.value || {};
          const contacts = Array.isArray(val?.contacts) ? val.contacts : [];

          for (const st of val?.statuses || []) {
            const msgId = st?.id ? String(st.id) : null;
            const mappedStatus = ["sent", "delivered", "read", "failed"].includes(st?.status) ? st.status : null;
            if (msgId && mappedStatus) {
              const updated = db
                .prepare(`UPDATE whatsapp_messages SET status = ? WHERE kapso_message_id = ?`)
                .run(mappedStatus, msgId);
              this.recordBroadcastReceipt(msgId, mappedStatus as any, st?.errors?.[0]?.message || null);
              if (updated.changes > 0) {
                const msgRow = db
                  .prepare(`SELECT conversation_id FROM whatsapp_messages WHERE kapso_message_id = ? LIMIT 1`)
                  .get(msgId) as { conversation_id?: number } | undefined;
                SyncService.publish("whatsapp_updated", "message_status_updated", {
                  ...(msgRow?.conversation_id ? { entityId: msgRow.conversation_id } : {}),
                  data: { msgId, mappedStatus },
                });
              }
              const targetDigits = normalizePhoneDigits(st?.recipient_id || "");
              if (targetDigits) {
                if (mappedStatus === "delivered" || mappedStatus === "read") {
                  WhatsappCheckerService.markStatus(targetDigits, "valid", null, "webhook");
                } else if (mappedStatus === "failed") {
                  const errStr = JSON.stringify(st?.errors || "");
                  if (/131026|not on whatsapp|undeliverable/i.test(errStr)) {
                    WhatsappCheckerService.markStatus(targetDigits, "invalid", "131026", "webhook");
                  }
                }
              }
              processed++;
            }
          }

          for (const m of val?.messages || []) {
            const rawPhone = m?.from || contacts[0]?.wa_id || "";
            const phoneDigits = normalizePhoneDigits(rawPhone);
            if (!phoneDigits) continue;
            const msgId = m?.id ? String(m.id) : null;
            if (msgId && db.prepare(`SELECT id FROM whatsapp_messages WHERE kapso_message_id = ?`).get(msgId)) {
              continue;
            }
            const cMatch = contacts.find((c: any) => c.wa_id === m.from) || contacts[0];
            const contactName = cMatch?.profile?.name || null;
            const msgType = ["image", "video", "audio", "document"].includes(m?.type) ? m.type : "text";
            const mediaId = msgType !== "text" ? m?.[msgType]?.id : null;
            const mediaUrl = mediaId ? `/api/whatsapp/media?id=${encodeURIComponent(mediaId)}` : null;
            const nfmRaw = m?.interactive?.nfm_reply?.response_json;
            let nfmParsed: Record<string, any> | null = null;
            let nfmSummary: string | null = null;
            if (nfmRaw) {
              try {
                nfmParsed = typeof nfmRaw === "string" ? JSON.parse(nfmRaw) : nfmRaw;
                if (nfmParsed && typeof nfmParsed === "object") {
                  nfmSummary =
                    "Form Submitted: " +
                    Object.entries(nfmParsed)
                      .filter(([k]) => k !== "flow_token")
                      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
                      .join(" · ");
                }
              } catch {
                nfmSummary = `Form Submitted: ${String(nfmRaw)}`;
              }
            }
            const bodyText =
              nfmSummary ||
              m?.text?.body ||
              m?.button?.text ||
              m?.interactive?.button_reply?.title ||
              m?.interactive?.list_reply?.title ||
              m?.[msgType]?.caption ||
              m?.[msgType]?.filename ||
              (mediaId ? `[${msgType.toUpperCase()} attachment]` : "[WhatsApp Message]");
            const now = normalizeWaTimestamp(m?.timestamp);

            if (/^\d{7,}$/.test(phoneDigits)) {
              WhatsappCheckerService.markStatus(phoneDigits, "valid", null, "webhook");
            }
            const last10 = phoneDigits.slice(-10);
            const matchedLead = db
              .prepare(
                `SELECT id, name, assigned_to FROM leads
                 WHERE phone_digits = ? OR phone_digits LIKE ? OR alternate_contacts LIKE ?
                 LIMIT 1`
              )
              .get(phoneDigits, `%${last10}`, `%${last10}%`) as any;

            let conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE phone_digits = ?`).get(phoneDigits) as any;
            if (!conv) {
              const ins = db
                .prepare(
                  `INSERT INTO whatsapp_conversations (
                    kapso_conversation_id, lead_id, phone_number, phone_digits, contact_name,
                    assigned_to, status, unread_count, last_message_preview, last_message_direction,
                    last_message_at, last_inbound_at, updated_at
                  ) VALUES (?, ?, ?, ?, ?, ?, 'open', 1, ?, 'inbound', ?, ?, ?)`
                )
                .run(
                  phoneDigits,
                  matchedLead?.id || null,
                  rawPhone,
                  phoneDigits,
                  contactName || matchedLead?.name || null,
                  matchedLead?.assigned_to || null,
                  String(bodyText).slice(0, 120),
                  now,
                  now,
                  now
                );
              conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE id = ?`).get(Number(ins.lastInsertRowid));
            } else {
              db.prepare(
                `UPDATE whatsapp_conversations
                 SET lead_id = COALESCE(lead_id, ?),
                     contact_name = COALESCE(contact_name, ?),
                     unread_count = unread_count + 1,
                     last_message_preview = ?,
                     last_message_direction = 'inbound',
                     last_message_at = ?,
                     last_inbound_at = ?,
                     updated_at = ?,
                     status = 'open'
                 WHERE id = ?`
              ).run(matchedLead?.id || null, contactName, String(bodyText).slice(0, 120), now, now, now, conv.id);
            }

            db.prepare(
              `INSERT INTO whatsapp_messages (
                conversation_id, kapso_message_id, lead_id, direction, message_type,
                body, media_url, status, created_at
              ) VALUES (?, ?, ?, 'inbound', ?, ?, ?, 'delivered', ?)`
            ).run(conv.id, msgId, matchedLead?.id || conv.lead_id || null, msgType, bodyText, mediaUrl, now);

            const metaLeadId = matchedLead?.id || conv.lead_id || null;
            this.recordBroadcastReply({
              phoneDigits,
              replyText: String(bodyText || ""),
              replyPayload: nfmParsed || (m?.button?.payload ? { button_payload: m.button.payload } : null),
              leadId: metaLeadId,
              nowIso: now,
            });
            if (metaLeadId) {
              this.upsertWhatsAppSessionActivity({
                conversationId: conv.id,
                leadId: metaLeadId,
                direction: "inbound",
                body: String(bodyText || ""),
                user: null,
                nowIso: now,
              });
            }

            WebhookService.dispatch("whatsapp.received", {
              lead_id: matchedLead?.id || conv.lead_id || null,
              conversation_id: conv.id,
              phone: rawPhone,
              contact_name: contactName || null,
              message_type: msgType,
              body: bodyText,
              media_url: mediaUrl || null,
            });

            const targetUser = matchedLead?.assigned_to || conv.assigned_to;
            if (targetUser) {
              const senderLabel = contactName || matchedLead?.name || rawPhone;
              db.prepare(
                `INSERT INTO user_notifications (user_id, title, message, type, priority, metadata)
                 VALUES (?, ?, ?, 'system', 'high', ?)`
              ).run(
                targetUser,
                `New WhatsApp from ${senderLabel}`,
                String(bodyText).slice(0, 180),
                JSON.stringify({ lead_id: matchedLead?.id || conv.lead_id, conversation_id: conv.id })
              );
              SyncService.publish("notification", "whatsapp_inbound", { userId: targetUser, entityId: conv.id });
              try {
                PushNotificationService.sendToUser(targetUser, {
                  title: `New WhatsApp from ${senderLabel}`,
                  body: String(bodyText).slice(0, 140),
                  data: { conversationId: conv.id, leadId: matchedLead?.id || conv.lead_id },
                });
              } catch {}
            }
            SyncService.publish("whatsapp_updated", "meta_inbound", { entityId: conv.id });
            processed++;
          }
        }
      }
      return { processed };
    }

    const evoEvent = String(payload?.event || "").toLowerCase();
    if (evoEvent === "connection.update" || evoEvent === "connection_update") {
      const state = String(payload?.data?.state || "").toLowerCase();
      if (state === "open" || state === "close") {
        db.prepare(`UPDATE whatsapp_settings SET is_connected = ?, updated_at = ? WHERE id = 1`).run(
          state === "open" ? 1 : 0,
          new Date().toISOString()
        );
      }
      return { processed: 1 };
    }

    if (evoEvent === "messages.update" || evoEvent === "messages_update") {
      const updates = Array.isArray(payload?.data) ? payload.data : [payload?.data].filter(Boolean);
      for (const u of updates) {
        const msgId = u?.key?.id || u?.keyId;
        const stRaw = u?.update?.status ?? u?.status;
        const mapped =
          stRaw === 4 || stRaw === "READ" || stRaw === "read"
            ? "read"
            : stRaw === 3 || stRaw === "DELIVERY_ACK" || stRaw === "delivered"
            ? "delivered"
            : stRaw === 2 || stRaw === "SERVER_ACK" || stRaw === "sent"
            ? "sent"
            : null;
        if (msgId && mapped) {
          db.prepare(`UPDATE whatsapp_messages SET status = ? WHERE kapso_message_id = ?`).run(mapped, String(msgId));
          this.recordBroadcastReceipt(String(msgId), mapped as any);
          processed++;
        }
      }
      if (processed > 0) SyncService.publish("whatsapp_updated", "evolution_status");
      return { processed };
    }

    if (evoEvent === "messages.upsert" || evoEvent === "messages_upsert") {
      const m = payload?.data;
      const jid = String(m?.key?.remoteJid || "");
      if (!jid || jid.endsWith("@g.us") || jid.includes("status@broadcast")) return { processed: 0 };
      const rawPhone = jid.split("@")[0];
      const phoneDigits = normalizePhoneDigits(rawPhone);
      if (!phoneDigits) return { processed: 0 };

      const msgId = m?.key?.id ? String(m.key.id) : null;
      if (msgId && db.prepare(`SELECT id FROM whatsapp_messages WHERE kapso_message_id = ?`).get(msgId)) {
        return { processed: 0 };
      }

      const direction = m?.key?.fromMe ? "outbound" : "inbound";
      const content = m?.message || {};
      const msgType = content?.imageMessage
        ? "image"
        : content?.videoMessage
        ? "video"
        : content?.audioMessage
        ? "audio"
        : content?.documentMessage
        ? "document"
        : "text";
      const bodyText =
        content?.conversation ||
        content?.extendedTextMessage?.text ||
        content?.imageMessage?.caption ||
        content?.videoMessage?.caption ||
        content?.documentMessage?.caption ||
        content?.documentMessage?.fileName ||
        "";
      const mediaUrl =
        msgType !== "text" && msgId
          ? `/api/whatsapp/media?evo_id=${encodeURIComponent(msgId)}&jid=${encodeURIComponent(jid)}`
          : null;
      const now = normalizeWaTimestamp(m?.messageTimestamp);
      const contactName = !m?.key?.fromMe ? m?.pushName || null : null;

      if (direction === "inbound" && /^\d{7,}$/.test(phoneDigits)) {
        WhatsappCheckerService.markStatus(phoneDigits, "valid", null, "webhook");
      }

      const last10 = phoneDigits.slice(-10);
      const matchedLead = db
        .prepare(
          `SELECT id, name, assigned_to FROM leads
           WHERE phone_digits = ? OR phone_digits LIKE ? OR alternate_contacts LIKE ?
           LIMIT 1`
        )
        .get(phoneDigits, `%${last10}`, `%${last10}%`) as any;

      let conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE phone_digits = ?`).get(phoneDigits) as any;
      if (!conv) {
        const ins = db
          .prepare(
            `INSERT INTO whatsapp_conversations (
              kapso_conversation_id, lead_id, phone_number, phone_digits, contact_name,
              assigned_to, status, unread_count, last_message_preview, last_message_direction,
              last_message_at, last_inbound_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?)`
          )
          .run(
            jid,
            matchedLead?.id || null,
            rawPhone,
            phoneDigits,
            contactName || matchedLead?.name || null,
            matchedLead?.assigned_to || null,
            direction === "inbound" ? 1 : 0,
            String(bodyText || `[${msgType}]`).slice(0, 120),
            direction,
            now,
            direction === "inbound" ? now : null,
            now
          );
        conv = db.prepare(`SELECT * FROM whatsapp_conversations WHERE id = ?`).get(Number(ins.lastInsertRowid));
      } else {
        db.prepare(
          `UPDATE whatsapp_conversations
           SET lead_id = COALESCE(lead_id, ?),
               contact_name = COALESCE(contact_name, ?),
               unread_count = unread_count + ?,
               last_message_preview = ?,
               last_message_direction = ?,
               last_message_at = ?,
               last_inbound_at = COALESCE(?, last_inbound_at),
               updated_at = ?,
               status = 'open'
           WHERE id = ?`
        ).run(
          matchedLead?.id || null,
          contactName,
          direction === "inbound" ? 1 : 0,
          String(bodyText || `[${msgType}]`).slice(0, 120),
          direction,
          now,
          direction === "inbound" ? now : null,
          now,
          conv.id
        );
      }

      db.prepare(
        `INSERT INTO whatsapp_messages (
          conversation_id, kapso_message_id, lead_id, direction, message_type,
          body, media_url, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        conv.id,
        msgId,
        matchedLead?.id || conv.lead_id || null,
        direction,
        msgType,
        bodyText || (msgType === "text" ? "[WhatsApp Message]" : ""),
        mediaUrl,
        direction === "inbound" ? "delivered" : "sent",
        now
      );

      const evoLeadId = matchedLead?.id || conv.lead_id || null;
      if (evoLeadId) {
        this.upsertWhatsAppSessionActivity({
          conversationId: conv.id,
          leadId: evoLeadId,
          direction,
          body: String(bodyText || (msgType === "text" ? "[WhatsApp Message]" : `[${msgType}]`)),
          user: null,
          nowIso: now,
        });
      }

      if (direction === "inbound") {
        this.recordBroadcastReply({
          phoneDigits,
          replyText: String(bodyText || `[${msgType}]`),
          leadId: matchedLead?.id || conv.lead_id || null,
          nowIso: now,
        });
        WebhookService.dispatch("whatsapp.received", {
          lead_id: matchedLead?.id || conv.lead_id || null,
          conversation_id: conv.id,
          phone: rawPhone,
          contact_name: contactName || null,
          message_type: msgType,
          body: bodyText || (msgType === "text" ? "[WhatsApp Message]" : ""),
          media_url: mediaUrl || null,
        });
        const targetUser = matchedLead?.assigned_to || conv.assigned_to;
        if (targetUser) {
          const senderLabel = contactName || matchedLead?.name || rawPhone;
          db.prepare(
            `INSERT INTO user_notifications (user_id, title, message, type, priority, metadata)
             VALUES (?, ?, ?, 'system', 'high', ?)`
          ).run(
            targetUser,
            `New WhatsApp from ${senderLabel}`,
            String(bodyText || `[${msgType}]`).slice(0, 180),
            JSON.stringify({ lead_id: matchedLead?.id || conv.lead_id, conversation_id: conv.id })
          );
          SyncService.publish("notification", "whatsapp_inbound", { userId: targetUser, entityId: conv.id });
          try {
            PushNotificationService.sendToUser(targetUser, {
              title: `New WhatsApp from ${senderLabel}`,
              body: String(bodyText || `[${msgType}]`).slice(0, 140),
              data: { conversationId: conv.id, leadId: matchedLead?.id || conv.lead_id },
            });
          } catch {}
        }
      }
      SyncService.publish("whatsapp_updated", "evolution_upsert", { entityId: conv.id });
      return { processed: 1 };
    }

    return { processed };
  }

  static upsertWhatsAppSessionActivity(params: {
    conversationId: number;
    leadId: number;
    direction: "outbound" | "inbound";
    body: string;
    user?: User | null;
    nowIso?: string;
  }): number | null {
    const db = getDatabase();
    const cfg = this.getRawConfig();
    const ts = params.nowIso || new Date().toISOString();
    const preview = String(params.body || "").trim().slice(0, 140);

    if (!cfg.session_logging_enabled) {
      db.prepare(
        `
        INSERT INTO lead_activities (
          lead_id, activity_type, title, description, new_value, performed_by_id, performed_by_name, performed_by_role
        ) VALUES (?, 'whatsapp', ?, ?, ?, ?, ?, ?)
      `
      ).run(
        params.leadId,
        params.direction === "outbound" ? "WhatsApp Sent" : "WhatsApp Received",
        String(params.body || "").slice(0, 300),
        params.direction === "outbound" ? "Sent" : "Received",
        params.user?.id || null,
        params.user?.name || (params.direction === "inbound" ? "WhatsApp Inbound" : "System"),
        params.user?.role || null
      );
      return null;
    }

    const timeoutMs = Math.max(1, cfg.session_timeout_minutes || 180) * 60 * 1000;
    const cutoffIso = new Date(new Date(ts).getTime() - timeoutMs).toISOString();

    const active = db
      .prepare(
        `
        SELECT * FROM whatsapp_sessions
        WHERE conversation_id = ? AND lead_id = ? AND status = 'active' AND last_message_at >= ?
        ORDER BY id DESC LIMIT 1
      `
      )
      .get(params.conversationId, params.leadId, cutoffIso) as any;

    if (active) {
      const nextOut = Number(active.message_count_out || 0) + (params.direction === "outbound" ? 1 : 0);
      const nextIn = Number(active.message_count_in || 0) + (params.direction === "inbound" ? 1 : 0);
      const nextLastAt = ts > String(active.last_message_at || "") ? ts : String(active.last_message_at || ts);

      db.prepare(
        `
        UPDATE whatsapp_sessions
        SET message_count_out = ?, message_count_in = ?, last_message_at = ?, updated_at = ?
        WHERE id = ?
      `
      ).run(nextOut, nextIn, nextLastAt, ts, active.id);

      const meta = {
        session_id: active.id,
        conversation_id: params.conversationId,
        status: "active",
        started_at: active.started_at,
        last_message_at: nextLastAt,
        message_count_out: nextOut,
        message_count_in: nextIn,
      };
      const description = `${nextOut} sent, ${nextIn} received · Latest: ${preview}`;

      if (active.activity_id) {
        db.prepare(
          `
          UPDATE lead_activities
          SET title = 'WhatsApp Conversation · Resumed', description = ?, metadata = ?
          WHERE id = ?
        `
        ).run(description, JSON.stringify(meta), active.activity_id);
      } else {
        const actRes = db
          .prepare(
            `
            INSERT INTO lead_activities (
              lead_id, activity_type, title, description, metadata, performed_by_id, performed_by_name, performed_by_role
            ) VALUES (?, 'whatsapp', 'WhatsApp Conversation · Resumed', ?, ?, ?, ?, ?)
          `
          )
          .run(
            params.leadId,
            description,
            JSON.stringify(meta),
            params.user?.id || null,
            params.user?.name || (params.direction === "inbound" ? "WhatsApp Inbound" : "System"),
            params.user?.role || null
          );
        db.prepare(`UPDATE whatsapp_sessions SET activity_id = ? WHERE id = ?`).run(
          Number(actRes.lastInsertRowid),
          active.id
        );
      }

      return Number(active.id);
    }

    const outCount = params.direction === "outbound" ? 1 : 0;
    const inCount = params.direction === "inbound" ? 1 : 0;
    const sessRes = db
      .prepare(
        `
        INSERT INTO whatsapp_sessions (
          conversation_id, lead_id, status, started_at, last_message_at,
          message_count_out, message_count_in, created_at, updated_at
        ) VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?)
      `
      )
      .run(params.conversationId, params.leadId, ts, ts, outCount, inCount, ts, ts);

    const sessionId = Number(sessRes.lastInsertRowid);
    const meta = {
      session_id: sessionId,
      conversation_id: params.conversationId,
      status: "active",
      started_at: ts,
      last_message_at: ts,
      message_count_out: outCount,
      message_count_in: inCount,
    };
    const description = `${outCount} sent, ${inCount} received · Latest: ${preview}`;

    const actRes = db
      .prepare(
        `
        INSERT INTO lead_activities (
          lead_id, activity_type, title, description, metadata, performed_by_id, performed_by_name, performed_by_role
        ) VALUES (?, 'whatsapp', 'WhatsApp Conversation Started', ?, ?, ?, ?, ?)
      `
      )
      .run(
        params.leadId,
        description,
        JSON.stringify(meta),
        params.user?.id || null,
        params.user?.name || (params.direction === "inbound" ? "WhatsApp Inbound" : "System"),
        params.user?.role || null
      );

    db.prepare(`UPDATE whatsapp_sessions SET activity_id = ? WHERE id = ?`).run(
      Number(actRes.lastInsertRowid),
      sessionId
    );

    return sessionId;
  }

  static async endAndSummarizeSession(
    sessionIdOrConvId: number,
    user?: User | null,
    options?: { isConversationId?: boolean }
  ): Promise<{
    ok: boolean;
    message?: string;
    session?: any;
    aiSummary?: string;
    suggestedDispositionId?: string | null;
    appliedDispositionId?: string | null;
    scoreDelta?: number;
  }> {
    const db = getDatabase();
    let session: any = null;

    if (options?.isConversationId) {
      session = db
        .prepare(
          `SELECT * FROM whatsapp_sessions WHERE conversation_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`
        )
        .get(sessionIdOrConvId);
    } else {
      session = db.prepare(`SELECT * FROM whatsapp_sessions WHERE id = ?`).get(sessionIdOrConvId);
      if (!session) {
        session = db
          .prepare(
            `SELECT * FROM whatsapp_sessions WHERE conversation_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`
          )
          .get(sessionIdOrConvId);
      }
    }

    if (!session) {
      return { ok: false, message: "No active WhatsApp session found." };
    }
    if (session.status !== "active") {
      return { ok: true, session, aiSummary: session.ai_summary || "" };
    }

    const cfg = this.getRawConfig();
    let messages = db
      .prepare(
        `
        SELECT direction, body, created_at
        FROM whatsapp_messages
        WHERE conversation_id = ? AND created_at >= ? AND created_at <= ?
        ORDER BY created_at ASC, id ASC
      `
      )
      .all(session.conversation_id, session.started_at, session.last_message_at) as Array<{
      direction: string;
      body: string;
      created_at: string;
    }>;

    if (messages.length === 0) {
      messages = (
        db
          .prepare(
            `
            SELECT direction, body, created_at
            FROM whatsapp_messages
            WHERE conversation_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT 30
          `
          )
          .all(session.conversation_id) as Array<{ direction: string; body: string; created_at: string }>
      ).reverse();
    }

    const lead = db
      .prepare(`SELECT id, name, raw_attributes FROM leads WHERE id = ?`)
      .get(session.lead_id) as { id: number; name?: string; raw_attributes?: string } | undefined;

    const dispositions = db
      .prepare(`SELECT id, name, code, category FROM dispositions WHERE is_active = 1 ORDER BY display_order ASC`)
      .all() as Array<{ id: string; name: string; code: string; category: string }>;

    let aiSummary = `WhatsApp conversation (${session.message_count_out} sent, ${session.message_count_in} received).`;
    let suggestedDispositionId: string | null = null;

    if (cfg.ai_auto_summarize_on_end) {
      const res = await AiCopilotService.summarizeWhatsAppSession({
        messages,
        leadName: lead?.name || null,
        dispositions,
      });
      aiSummary = res.summary;
      suggestedDispositionId = res.suggestedDispositionId;
    }

    const endedAt = new Date().toISOString();

    db.prepare(
      `
      UPDATE whatsapp_sessions
      SET status = 'summarized', ended_at = ?, ai_summary = ?, suggested_disposition_id = ?, updated_at = ?
      WHERE id = ?
    `
    ).run(endedAt, aiSummary, suggestedDispositionId, endedAt, session.id);

    const buildSessionMeta = (extra?: Record<string, any>) => ({
      session_id: session.id,
      conversation_id: session.conversation_id,
      status: "summarized",
      started_at: session.started_at,
      last_message_at: session.last_message_at,
      ended_at: endedAt,
      message_count_out: Number(session.message_count_out || 0),
      message_count_in: Number(session.message_count_in || 0),
      ai_summary: aiSummary,
      suggested_disposition_id: suggestedDispositionId,
      ...(extra || {}),
    });

    if (session.activity_id) {
      db.prepare(
        `
        UPDATE lead_activities
        SET title = 'WhatsApp Conversation · Completed', description = ?, metadata = ?
        WHERE id = ?
      `
      ).run(aiSummary, JSON.stringify(buildSessionMeta()), session.activity_id);
    }

    let appliedDispositionId: string | null = null;
    if (cfg.ai_auto_apply_disposition && suggestedDispositionId && session.lead_id) {
      try {
        LeadsService.updateLeadDisposition(
          session.lead_id,
          suggestedDispositionId,
          aiSummary,
          null,
          undefined,
          null,
          user || null
        );
        appliedDispositionId = suggestedDispositionId;
        db.prepare(`UPDATE whatsapp_sessions SET applied_disposition_id = ? WHERE id = ?`).run(
          appliedDispositionId,
          session.id
        );

        const dispAct = db
          .prepare(
            `
            SELECT id, metadata FROM lead_activities
            WHERE lead_id = ? AND activity_type IN ('disposition', 'call_attempt')
            ORDER BY id DESC LIMIT 1
          `
          )
          .get(session.lead_id) as { id: number; metadata?: string } | undefined;

        if (dispAct) {
          let parsedMeta: Record<string, any> = {};
          try {
            parsedMeta = dispAct.metadata ? JSON.parse(dispAct.metadata) : {};
          } catch {}
          parsedMeta.linked_activity_id = session.activity_id || null;
          parsedMeta.call_source = "activity";
          db.prepare(`UPDATE lead_activities SET metadata = ? WHERE id = ?`).run(
            JSON.stringify(parsedMeta),
            dispAct.id
          );
        }
      } catch (err) {
        console.error("Failed to auto-apply disposition for WhatsApp session:", err);
      }
    }

    let scoreDelta = 0;
    if (cfg.ai_recalculate_score && session.lead_id) {
      try {
        let prevScore = 50;
        if (lead?.raw_attributes) {
          try {
            const raw = JSON.parse(lead.raw_attributes);
            if (raw?.score !== undefined && raw?.score !== null) {
              prevScore = Number(raw.score);
            }
          } catch {}
        }
        const newScore = ScoringService.recalculateLead(session.lead_id);
        scoreDelta = Number((newScore - prevScore).toFixed(1));
        db.prepare(`UPDATE whatsapp_sessions SET score_delta = ? WHERE id = ?`).run(scoreDelta, session.id);

        if (session.activity_id) {
          db.prepare(`UPDATE lead_activities SET metadata = ? WHERE id = ?`).run(
            JSON.stringify(
              buildSessionMeta({
                applied_disposition_id: appliedDispositionId,
                score_delta: scoreDelta,
              })
            ),
            session.activity_id
          );
        }
      } catch (err) {
        console.error("Failed to recalculate score for WhatsApp session:", err);
      }
    }

    const updatedSession = db.prepare(`SELECT * FROM whatsapp_sessions WHERE id = ?`).get(session.id);
    SyncService.publish("whatsapp_updated", "session_ended", {
      entityId: session.conversation_id,
      userId: user?.id,
      data: { sessionId: session.id, leadId: session.lead_id },
    });
    if (session.lead_id && (appliedDispositionId || scoreDelta !== 0)) {
      SyncService.publish("lead_updated", "whatsapp_session_ended", {
        entityId: session.lead_id,
        userId: user?.id,
        data: { appliedDispositionId, scoreDelta },
      });
    }

    return {
      ok: true,
      session: updatedSession,
      aiSummary,
      suggestedDispositionId,
      appliedDispositionId,
      scoreDelta,
    };
  }

  static async closeExpiredWhatsAppSessions(): Promise<number> {
    if (isClosingExpiredSessions) return 0;
    isClosingExpiredSessions = true;
    try {
      const cfg = this.getRawConfig();
      if (!cfg.session_logging_enabled) return 0;

      const db = getDatabase();
      const timeoutMs = Math.max(1, cfg.session_timeout_minutes || 180) * 60 * 1000;
      const cutoffIso = new Date(Date.now() - timeoutMs).toISOString();

      const expired = db
        .prepare(
          `
          SELECT id FROM whatsapp_sessions
          WHERE status = 'active' AND last_message_at < ?
          ORDER BY last_message_at ASC
          LIMIT 20
        `
        )
        .all(cutoffIso) as Array<{ id: number }>;

      let closed = 0;
      for (const row of expired) {
        try {
          const res = await this.endAndSummarizeSession(row.id, null);
          if (res.ok) closed++;
        } catch (err) {
          console.error(`Failed to close expired WhatsApp session ${row.id}:`, err);
        }
      }
      return closed;
    } finally {
      isClosingExpiredSessions = false;
    }
  }

  static ensureSessionAutoCloser(): void {
    const g = globalThis as any;
    if (g.__waSessionAutoCloserStarted) return;
    g.__waSessionAutoCloserStarted = true;
    const timer = setInterval(() => {
      void WhatsappService.closeExpiredWhatsAppSessions().catch(() => {});
    }, 60_000);
    if (typeof timer === "object" && timer !== null && "unref" in timer && typeof timer.unref === "function") {
      timer.unref();
    }
  }
}
