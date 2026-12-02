import fs from "fs";
import path from "path";
import { getDatabase, getDefaultCountryCode } from "@/lib/db/database";
import { PushNotificationService } from "@/lib/services/pushNotificationService";
import { SyncService } from "@/lib/services/syncService";
import { EvolutionWhatsappAdapter } from "@/lib/services/evolutionWhatsappAdapter";
import { maskPhoneNumber } from "@/lib/utils/phoneMasker";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import { WhatsappCheckerService } from "@/lib/services/whatsappCheckerService";
import {
  User,
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppSettings,
  WhatsAppTemplate,
  WhatsAppTemplateButton,
  WhatsAppTemplateHeaderType,
} from "@/types/crm";

function maskKey(val?: string | null): string {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••••••${val.slice(-4)}`;
}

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

export class WhatsappService {
  static getRawConfig(): {
    provider: "evolution";
    webhook_secret: string;
    display_phone_number: string;
    evolution_api_url: string;
    evolution_api_key: string;
    evolution_instance: string;
    is_connected: boolean;
    updated_at?: string;
  } {
    const db = getDatabase();
    const row = db.prepare(`SELECT * FROM whatsapp_settings WHERE id = 1`).get() as any;

    const secret = row?.webhook_secret || process.env.WHATSAPP_WEBHOOK_SECRET || "";
    const displayPhone = row?.display_phone_number || "";
    const evoUrl = row?.evolution_api_url || process.env.EVOLUTION_API_URL || "http://evolution-api:8080";
    const evoKey = row?.evolution_api_key || process.env.EVOLUTION_API_KEY || "";
    const evoInstance = row?.evolution_instance || process.env.EVOLUTION_INSTANCE || "dreamdesk";

    const isConnected = Boolean(row?.is_connected) && Boolean(evoUrl && evoKey && evoInstance);

    return {
      provider: "evolution",
      webhook_secret: secret,
      display_phone_number: displayPhone,
      evolution_api_url: evoUrl,
      evolution_api_key: evoKey,
      evolution_instance: evoInstance,
      is_connected: isConnected,
      updated_at: row?.updated_at,
    };
  }

  static getPublicConfig(): WhatsAppSettings {
    const raw = this.getRawConfig();
    return {
      provider: "evolution",
      webhook_secret: maskKey(raw.webhook_secret),
      display_phone_number: raw.display_phone_number,
      evolution_api_url: raw.evolution_api_url,
      evolution_api_key: maskKey(raw.evolution_api_key),
      has_evolution_key: Boolean(raw.evolution_api_key),
      evolution_instance: raw.evolution_instance,
      is_connected: raw.is_connected,
      updated_at: raw.updated_at,
    };
  }

  static saveConfig(input: Partial<WhatsAppSettings>): WhatsAppSettings {
    const db = getDatabase();
    const existing = this.getRawConfig();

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

    const now = new Date().toISOString();
    const isConnected = existing.is_connected ? 1 : 0;

    db.prepare(
      `
      INSERT INTO whatsapp_settings (
        id, provider, webhook_secret, display_phone_number,
        evolution_api_url, evolution_api_key, evolution_instance,
        is_connected, updated_at
      ) VALUES (1, 'evolution', ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        provider = 'evolution',
        webhook_secret = excluded.webhook_secret,
        display_phone_number = excluded.display_phone_number,
        evolution_api_url = excluded.evolution_api_url,
        evolution_api_key = excluded.evolution_api_key,
        evolution_instance = excluded.evolution_instance,
        is_connected = excluded.is_connected,
        updated_at = excluded.updated_at
    `
    ).run(secret, displayPhone, evoUrl, evoKey, evoInstance, isConnected, now);

    return this.getPublicConfig();
  }

  static async testConnection(): Promise<{ ok: boolean; message: string; details?: any }> {
    const cfg = this.getRawConfig();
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
    _mimeType: string
  ): Promise<{ id: string; url?: string }> {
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

    const db = getDatabase();
    const id = `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO whatsapp_templates (
        id, name, category, body_text, variables,
        language, status, header_type, header_text, header_handle,
        footer_text, buttons, parameter_format, last_synced_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      cleanName,
      input.category || "UTILITY",
      input.body_text.trim(),
      JSON.stringify(input.variables || []),
      input.language || "en_US",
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
    SyncService.publish("system", "wa_purged");
    return {
      deletedConversations: Number(convRes.changes || 0),
      deletedMessages: Number(msgRes.changes || 0),
    };
  }

  static getOrCreateConversationForLead(leadId: number, preferredPhone?: string): WhatsAppConversation {
    const db = getDatabase();
    const lead = db
      .prepare(`SELECT id, name, phone, whatsapp_phone, assigned_to FROM leads WHERE id = ?`)
      .get(leadId) as any;
    if (!lead) throw new Error("Lead not found");

    const rawTarget = preferredPhone || lead.whatsapp_phone || lead.phone;
    const phoneDigits = normalizePhoneDigits(rawTarget);
    if (!phoneDigits || phoneDigits.length < 7) {
      throw new Error("Lead does not have a valid phone number");
    }

    let conv = db
      .prepare(`SELECT * FROM whatsapp_conversations WHERE phone_digits = ? OR (lead_id = ? AND ? IS NULL) LIMIT 1`)
      .get(phoneDigits, lead.id, preferredPhone || null) as any;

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
    } else if (!conv.lead_id) {
      db.prepare(`UPDATE whatsapp_conversations SET lead_id = ?, contact_name = COALESCE(contact_name, ?) WHERE id = ?`).run(
        lead.id,
        lead.name,
        conv.id
      );
    }

    return conv as WhatsAppConversation;
  }

  static listConversations(
    userScope: { userId: string; role: string; canViewAllLeads: boolean },
    options?: { filter?: "all" | "unread" | "open" | "resolved"; search?: string; limit?: number }
  ): WhatsAppConversation[] {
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
    if (!userScope.canViewAllLeads && conv.lead_assigned_to !== userScope.userId) {
      return null;
    }

    const messages = (
      db
        .prepare(`SELECT * FROM whatsapp_messages WHERE conversation_id = ? ORDER BY datetime(created_at) ASC, id ASC`)
        .all(conversationId) as any[]
    ).map((m) => ({
      ...m,
      external_message_id: m.kapso_message_id,
    })) as WhatsAppMessage[];

    if (conv.unread_count > 0) {
      db.prepare(`UPDATE whatsapp_conversations SET unread_count = 0 WHERE id = ?`).run(conversationId);
    }

    const shouldMask = userScope.role !== "admin" && userScope.role !== "team_lead";
    return {
      conversation: {
        ...conv,
        external_conversation_id: conv.kapso_conversation_id,
        unread_count: 0,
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

    SyncService.publish("system", `wa_conv:${convId}`);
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
    mediaId?: string;
    mediaUrl?: string;
    user: User;
  }): Promise<{ message: WhatsAppMessage; conversationId: number }> {
    const db = getDatabase();
    const cfg = this.getRawConfig();
    if (!cfg.evolution_api_url || !cfg.evolution_api_key || !cfg.evolution_instance) {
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
      db.prepare(
        `
        INSERT INTO lead_activities (
          lead_id, activity_type, title, description, new_value, performed_by_id, performed_by_name
        ) VALUES (?, 'whatsapp', 'WhatsApp Sent', ?, ?, ?, ?)
      `
      ).run(
        conv.lead_id,
        storedBody.slice(0, 300),
        status === "sent" ? "Sent" : `Failed: ${errorMsg}`,
        params.user.id,
        params.user.name
      );
    }

    const created = db
      .prepare(`SELECT * FROM whatsapp_messages WHERE id = ?`)
      .get(Number(msgRes.lastInsertRowid)) as any;

    SyncService.publish("system", `wa_msg:${conv.id}`);

    if (status === "failed") {
      throw new Error(errorMsg || "Failed to send WhatsApp message");
    }

    return {
      message: { ...created, external_message_id: created.kapso_message_id } as WhatsAppMessage,
      conversationId: conv.id,
    };
  }

  static processWebhook(payload: any, _eventHeader?: string | null): { processed: number } {
    const db = getDatabase();
    let processed = 0;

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

      if (direction === "inbound") {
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
}
