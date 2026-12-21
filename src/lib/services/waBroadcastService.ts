import { getDatabase } from "@/lib/db/database";
import { WhatsappService } from "@/lib/services/whatsappService";
import { EvolutionWhatsappAdapter } from "@/lib/services/evolutionWhatsappAdapter";
import { LeadsService } from "@/lib/services/leadsService";
import { SyncService } from "@/lib/services/syncService";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import type {
  FilterParams,
  User,
  WaBroadcastCampaign,
  WaBroadcastCapabilities,
  WaBroadcastRecipient,
  WhatsAppTemplateHeaderType,
} from "@/types/crm";

const activeRunners = new Map<string, NodeJS.Timeout>();

function parseJsonSafe<T>(raw?: string | null, fallback?: T): T {
  if (!raw) return fallback as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback as T;
  }
}

function resolveFieldValue(lead: any, sourceKey: string, fallback = " "): string {
  if (!sourceKey) return fallback;
  if (sourceKey.startsWith("static:")) {
    return sourceKey.slice("static:".length) || fallback;
  }
  if (!lead) return fallback;
  if (sourceKey === "lead.name") return String(lead.name || fallback);
  if (sourceKey === "lead.lead_code") return String(lead.lead_code || fallback);
  if (sourceKey === "lead.phone") return String(lead.phone || fallback);
  if (sourceKey === "lead.email") return String(lead.email || fallback);
  if (sourceKey === "lead.status") return String(lead.status || fallback);
  const rawKey = sourceKey.startsWith("raw.") ? sourceKey.slice(4) : sourceKey;
  const attrs =
    typeof lead.raw_attributes === "string"
      ? parseJsonSafe<Record<string, any>>(lead.raw_attributes, {})
      : lead.raw_attributes || {};
  const val = attrs?.[rawKey];
  if (val !== undefined && val !== null && String(val).trim() !== "") {
    return String(val).trim();
  }
  return fallback;
}

function interpolateText(
  templateText: string,
  lead: any,
  mapping: Record<string, string>
): string {
  return String(templateText || "").replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
    const mapped = mapping[key];
    if (mapped) return resolveFieldValue(lead, mapped, `[${key}]`);
    if (key === "name" || key === "1") return String(lead?.name || "Student");
    return resolveFieldValue(lead, key, `[${key}]`);
  });
}

export class WaBroadcastService {
  static getCapabilities(): WaBroadcastCapabilities {
    const cfg = WhatsappService.getRawConfig();
    const provider = cfg.provider === "evolution" ? "evolution" : "meta_direct";
    const hasMetaCreds = Boolean(cfg.meta_access_token && cfg.phone_number_id);
    const hasEvoCreds = Boolean(
      cfg.evolution_api_url && cfg.evolution_api_key && cfg.evolution_instance
    );
    const configured = provider === "evolution" ? hasEvoCreds : hasMetaCreds;
    const connected = Boolean(cfg.is_connected) && configured;

    return {
      configured,
      connected,
      provider,
      supportsTemplates: provider === "meta_direct",
      supportsForms: provider === "meta_direct",
      supportsButtons: provider === "meta_direct",
      supportsMedia: configured,
      supportsLocation: configured,
    };
  }

  static getCampaignStats(campaignId: string) {
    const db = getDatabase();
    const row = db
      .prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN status = 'pending' OR status = 'sending' THEN 1 ELSE 0 END) as pending,
           SUM(CASE WHEN status IN ('sent', 'delivered', 'read', 'replied') THEN 1 ELSE 0 END) as sent,
           SUM(CASE WHEN status IN ('delivered', 'read', 'replied') THEN 1 ELSE 0 END) as delivered,
           SUM(CASE WHEN status IN ('read', 'replied') THEN 1 ELSE 0 END) as read,
           SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) as replied,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
         FROM wa_broadcast_recipients
         WHERE campaign_id = ?`
      )
      .get(campaignId) as any;

    return {
      total: Number(row?.total || 0),
      pending: Number(row?.pending || 0),
      sent: Number(row?.sent || 0),
      delivered: Number(row?.delivered || 0),
      read: Number(row?.read || 0),
      replied: Number(row?.replied || 0),
      failed: Number(row?.failed || 0),
    };
  }

  static listCampaigns(): WaBroadcastCampaign[] {
    const db = getDatabase();
    const rows = db
      .prepare(`SELECT * FROM wa_broadcast_campaigns ORDER BY created_at DESC`)
      .all() as WaBroadcastCampaign[];
    return rows.map((c) => ({
      ...c,
      stats: this.getCampaignStats(c.id),
    }));
  }

  static getCampaign(id: string): WaBroadcastCampaign | null {
    const db = getDatabase();
    const row = db
      .prepare(`SELECT * FROM wa_broadcast_campaigns WHERE id = ?`)
      .get(id) as WaBroadcastCampaign | undefined;
    if (!row) return null;
    return {
      ...row,
      stats: this.getCampaignStats(row.id),
    };
  }

  static createCampaign(
    input: {
      name: string;
      template_id?: string | null;
      template_name?: string | null;
      template_language?: string | null;
      header_type?: string | null;
      header_payload?: Record<string, any> | null;
      body_preview?: string | null;
      variable_mapping?: Record<string, string> | null;
      button_params?: Array<Record<string, any>> | null;
      custom_message?: string | null;
      media_type?: string | null;
      media_url?: string | null;
      rate_per_minute?: number;
    },
    user: User
  ): WaBroadcastCampaign {
    const caps = this.getCapabilities();
    if (!caps.configured) {
      throw new Error("WhatsApp is not configured. Please connect it in Settings → WhatsApp Setup.");
    }
    const name = String(input.name || "").trim();
    if (!name) throw new Error("Campaign name is required.");

    if (caps.provider === "meta_direct" && !input.template_name && !input.custom_message) {
      throw new Error("Please select an approved WhatsApp template.");
    }
    if (caps.provider === "evolution" && !input.custom_message?.trim() && !input.media_url?.trim() && input.header_type !== "LOCATION") {
      throw new Error("Please enter a broadcast message or attach media/location.");
    }

    const db = getDatabase();
    const id = `wab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const rate = Math.max(5, Math.min(120, Number(input.rate_per_minute || 30)));

    db.prepare(
      `INSERT INTO wa_broadcast_campaigns (
        id, name, status, provider, template_id, template_name, template_language,
        header_type, header_payload_json, body_preview, variable_mapping_json,
        button_params_json, custom_message, media_type, media_url, rate_per_minute,
        created_by_id, created_by_name
      ) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      caps.provider,
      input.template_id || null,
      input.template_name || null,
      input.template_language || "en_US",
      input.header_type || "NONE",
      input.header_payload ? JSON.stringify(input.header_payload) : null,
      input.body_preview || input.custom_message || null,
      input.variable_mapping ? JSON.stringify(input.variable_mapping) : null,
      input.button_params ? JSON.stringify(input.button_params) : null,
      input.custom_message || null,
      input.media_type || null,
      input.media_url || null,
      rate,
      user.id,
      user.name
    );

    return this.getCampaign(id)!;
  }

  static deleteCampaign(id: string): void {
    this.stopRunner(id);
    const db = getDatabase();
    db.prepare(`DELETE FROM wa_broadcast_campaigns WHERE id = ?`).run(id);
  }

  static enrollRecipients(
    campaignId: string,
    options:
      | { source: "manual"; rawText: string }
      | { source: "crm"; filterParams?: FilterParams; leadIds?: number[]; limit?: number },
    user: User
  ) {
    const db = getDatabase();
    const campaign = this.getCampaign(campaignId);
    if (!campaign) throw new Error("Campaign not found.");

    const existingPhones = new Set<string>(
      (
        db
          .prepare(`SELECT phone_normalized FROM wa_broadcast_recipients WHERE campaign_id = ?`)
          .all(campaignId) as Array<{ phone_normalized: string }>
      ).map((r) => r.phone_normalized)
    );

    const candidates: Array<{
      lead_id: number | null;
      phone: string;
      phone_normalized: string;
      lead_name: string | null;
    }> = [];

    let totalReceived = 0;
    let skipped = 0;

    if (options.source === "crm") {
      const limit = Math.min(10000, Math.max(1, Number(options.limit || 5000)));
      let leadsList: any[] = [];

      if (Array.isArray(options.leadIds) && options.leadIds.length > 0) {
        const placeholders = options.leadIds.map(() => "?").join(",");
        leadsList = db
          .prepare(`SELECT id, name, phone, phone_digits FROM leads WHERE id IN (${placeholders})`)
          .all(...options.leadIds) as any[];
      } else {
        const res = LeadsService.getLeads(
          { ...(options.filterParams || {}), page: 1, limit },
          {
            userId: user.id,
            role: user.role,
            canViewAllLeads: ["admin", "team_lead"].includes(user.role),
          },
          { includeFacets: false }
        );
        leadsList = res.leads || [];
      }

      totalReceived = leadsList.length;
      for (const l of leadsList) {
        const digits = normalizeAndValidatePhone(l.phone || l.phone_digits || "").digits;
        if (!digits || digits.length < 10) {
          skipped++;
          continue;
        }
        if (existingPhones.has(digits)) {
          skipped++;
          continue;
        }
        existingPhones.add(digits);
        candidates.push({
          lead_id: l.id,
          phone: String(l.phone || digits),
          phone_normalized: digits,
          lead_name: l.name || null,
        });
      }
    } else {
      const lines = String(options.rawText || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      totalReceived = lines.length;

      const findLeadStmt = db.prepare(
        `SELECT id, name FROM leads WHERE phone_digits = ? OR phone_digits LIKE ? LIMIT 1`
      );

      for (const line of lines) {
        const parts = line.split(",").map((p) => p.trim());
        const rawPhone = parts.length > 1 ? parts[parts.length - 1] : parts[0];
        const maybeName = parts.length > 1 ? parts[0] : null;
        const digits = normalizeAndValidatePhone(rawPhone).digits;
        if (!digits || digits.length < 10 || existingPhones.has(digits)) {
          skipped++;
          continue;
        }
        existingPhones.add(digits);
        const last10 = digits.slice(-10);
        const matched = findLeadStmt.get(digits, `%${last10}`) as any;
        candidates.push({
          lead_id: matched?.id || null,
          phone: rawPhone,
          phone_normalized: digits,
          lead_name: matched?.name || maybeName || null,
        });
      }
    }

    const insertStmt = db.prepare(
      `INSERT INTO wa_broadcast_recipients (campaign_id, lead_id, phone, phone_normalized, lead_name, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`
    );

    const tx = db.transaction(() => {
      for (const c of candidates) {
        insertStmt.run(campaignId, c.lead_id, c.phone, c.phone_normalized, c.lead_name);
      }
    });
    tx();

    const linkedCrmCount = candidates.filter((c) => c.lead_id !== null).length;
    SyncService.publish("whatsapp_updated", `wa_broadcast_enroll:${campaignId}`);

    return {
      total_received: totalReceived,
      enrolled: candidates.length,
      skipped,
      linked_crm_count: linkedCrmCount,
    };
  }

  static getRecipients(
    campaignId: string,
    opts: { page?: number; limit?: number; status?: string; search?: string } = {}
  ) {
    const db = getDatabase();
    const page = Math.max(1, Number(opts.page || 1));
    const limit = Math.min(100, Math.max(1, Number(opts.limit || 25)));
    const offset = (page - 1) * limit;

    const where: string[] = ["campaign_id = ?"];
    const params: any[] = [campaignId];

    if (opts.status && opts.status !== "all") {
      where.push("status = ?");
      params.push(opts.status);
    }
    if (opts.search && opts.search.trim()) {
      const q = `%${opts.search.trim()}%`;
      where.push("(lead_name LIKE ? OR phone LIKE ? OR reply_text LIKE ?)");
      params.push(q, q, q);
    }

    const whereSql = where.join(" AND ");
    const total = (
      db.prepare(`SELECT COUNT(*) as c FROM wa_broadcast_recipients WHERE ${whereSql}`).get(...params) as any
    )?.c || 0;
    const rows = db
      .prepare(
        `SELECT * FROM wa_broadcast_recipients
         WHERE ${whereSql}
         ORDER BY CASE WHEN status = 'replied' THEN 0 ELSE 1 END, id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as WaBroadcastRecipient[];

    return { rows, total, page, limit };
  }

  static controlCampaign(
    campaignId: string,
    action: "start" | "pause" | "resume" | "stop" | "retry_failed",
    user: User
  ): WaBroadcastCampaign {
    const db = getDatabase();
    const campaign = this.getCampaign(campaignId);
    if (!campaign) throw new Error("Campaign not found.");

    const now = new Date().toISOString();
    if (action === "start" || action === "resume") {
      const caps = this.getCapabilities();
      if (!caps.configured) {
        throw new Error("WhatsApp is not configured in Settings.");
      }
      db.prepare(
        `UPDATE wa_broadcast_campaigns
         SET status = 'running', started_at = COALESCE(started_at, ?), updated_at = ?
         WHERE id = ?`
      ).run(now, now, campaignId);
      this.startRunner(campaignId, user);
    } else if (action === "pause") {
      this.stopRunner(campaignId);
      db.prepare(`UPDATE wa_broadcast_campaigns SET status = 'paused', updated_at = ? WHERE id = ?`).run(
        now,
        campaignId
      );
    } else if (action === "stop") {
      this.stopRunner(campaignId);
      db.prepare(`UPDATE wa_broadcast_campaigns SET status = 'stopped', updated_at = ? WHERE id = ?`).run(
        now,
        campaignId
      );
    } else if (action === "retry_failed") {
      db.prepare(
        `UPDATE wa_broadcast_recipients
         SET status = 'pending', error_message = NULL, updated_at = ?
         WHERE campaign_id = ? AND status = 'failed'`
      ).run(now, campaignId);
      db.prepare(`UPDATE wa_broadcast_campaigns SET status = 'running', updated_at = ? WHERE id = ?`).run(
        now,
        campaignId
      );
      this.startRunner(campaignId, user);
    }

    SyncService.publish("whatsapp_updated", `wa_broadcast_ctrl:${campaignId}`);
    return this.getCampaign(campaignId)!;
  }

  private static stopRunner(campaignId: string) {
    const timer = activeRunners.get(campaignId);
    if (timer) {
      clearTimeout(timer);
      activeRunners.delete(campaignId);
    }
  }

  private static startRunner(campaignId: string, user: User) {
    if (activeRunners.has(campaignId)) return;

    const tick = async () => {
      activeRunners.delete(campaignId);
      const db = getDatabase();
      const campaign = this.getCampaign(campaignId);
      if (!campaign || campaign.status !== "running") return;

      const nextRecipient = db
        .prepare(
          `SELECT * FROM wa_broadcast_recipients
           WHERE campaign_id = ? AND status = 'pending'
           ORDER BY id ASC LIMIT 1`
        )
        .get(campaignId) as WaBroadcastRecipient | undefined;

      if (!nextRecipient) {
        db.prepare(
          `UPDATE wa_broadcast_campaigns SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?`
        ).run(new Date().toISOString(), new Date().toISOString(), campaignId);
        SyncService.publish("whatsapp_updated", `wa_broadcast_done:${campaignId}`);
        return;
      }

      db.prepare(`UPDATE wa_broadcast_recipients SET status = 'sending' WHERE id = ?`).run(
        nextRecipient.id
      );

      await this.dispatchRecipient(campaign, nextRecipient, user);

      const delayMs = Math.max(500, Math.round(60000 / Math.max(5, campaign.rate_per_minute || 30)));
      const latest = this.getCampaign(campaignId);
      if (latest && latest.status === "running") {
        activeRunners.set(campaignId, setTimeout(tick, delayMs));
      }
    };

    activeRunners.set(campaignId, setTimeout(tick, 50));
  }

  private static async dispatchRecipient(
    campaign: WaBroadcastCampaign,
    recipient: WaBroadcastRecipient,
    user: User
  ) {
    const db = getDatabase();
    const now = new Date().toISOString();
    const lead = recipient.lead_id
      ? (db.prepare(`SELECT * FROM leads WHERE id = ?`).get(recipient.lead_id) as any)
      : null;

    const varMapping = parseJsonSafe<Record<string, string>>(campaign.variable_mapping_json, {});
    const headerPayload = parseJsonSafe<Record<string, any>>(campaign.header_payload_json, {});
    const buttonParams = parseJsonSafe<Array<Record<string, any>>>(campaign.button_params_json, []);

    try {
      const cfg = WhatsappService.getRawConfig();
      let waMessageId: string | null = null;
      let summaryBody = campaign.body_preview || campaign.custom_message || campaign.template_name || "WhatsApp Broadcast";

      if (cfg.provider === "evolution") {
        const evoCfg = {
          apiUrl: cfg.evolution_api_url || "",
          apiKey: cfg.evolution_api_key || "",
          instance: cfg.evolution_instance || "",
        };
        const resolvedText = interpolateText(
          campaign.custom_message || campaign.body_preview || "",
          lead || { name: recipient.lead_name || "there" },
          varMapping
        );
        summaryBody = resolvedText || summaryBody;

        if (campaign.header_type === "LOCATION" && headerPayload?.latitude && headerPayload?.longitude) {
          const locRes = await EvolutionWhatsappAdapter.sendLocation(evoCfg, recipient.phone_normalized, {
            latitude: Number(headerPayload.latitude),
            longitude: Number(headerPayload.longitude),
            name: headerPayload.name || "Location",
            address: headerPayload.address || "",
          });
          waMessageId = locRes.id || null;
          if (resolvedText.trim()) {
            await EvolutionWhatsappAdapter.sendText(evoCfg, recipient.phone_normalized, resolvedText);
          }
        } else if (campaign.media_url && campaign.media_type) {
          const mt = campaign.media_type.toLowerCase();
          const mediatype = (["image", "video", "document", "audio"].includes(mt) ? mt : "document") as
            | "image"
            | "video"
            | "document"
            | "audio";
          const mediaRes = await EvolutionWhatsappAdapter.sendMedia(evoCfg, recipient.phone_normalized, {
            mediatype,
            mediaBase64OrUrl: campaign.media_url,
            caption: resolvedText,
          });
          waMessageId = mediaRes.id || null;
        } else {
          const txtRes = await EvolutionWhatsappAdapter.sendText(
            evoCfg,
            recipient.phone_normalized,
            resolvedText
          );
          waMessageId = txtRes.id || null;
        }
      } else {
        // Meta Cloud API Rich Template
        const tpl = campaign.template_id
          ? (db.prepare(`SELECT * FROM whatsapp_templates WHERE id = ?`).get(campaign.template_id) as any)
          : null;

        const templateVariables = Object.entries(varMapping).map(([varName, sourceKey]) => ({
          name: varName,
          value: resolveFieldValue(lead || { name: recipient.lead_name || "Student" }, sourceKey, " "),
        }));

        const builtButtons = buttonParams.map((bp) => {
          if (bp.sub_type === "flow") {
            return {
              index: Number(bp.index || 0),
              sub_type: "flow" as const,
              parameters: [
                {
                  type: "action",
                  action: {
                    flow_token: `wab:${campaign.id}:${recipient.lead_id || 0}:${recipient.id}`,
                    ...(bp.flow_data ? { flow_action_data: bp.flow_data } : {}),
                  },
                },
              ],
            };
          }
          if (bp.sub_type === "url") {
            const suffix = resolveFieldValue(lead, bp.value || "", bp.value || "");
            return {
              index: Number(bp.index || 0),
              sub_type: "url" as const,
              parameters: [{ type: "text", text: suffix }],
            };
          }
          if (bp.sub_type === "copy_code") {
            return {
              index: Number(bp.index || 0),
              sub_type: "copy_code" as const,
              parameters: [{ type: "coupon_code", coupon_code: String(bp.value || "") }],
            };
          }
          return {
            index: Number(bp.index || 0),
            sub_type: "quick_reply" as const,
            parameters: [{ type: "payload", payload: String(bp.value || bp.label || "reply") }],
          };
        });

        summaryBody = interpolateText(
          campaign.body_preview || tpl?.body_text || campaign.template_name || "",
          lead || { name: recipient.lead_name || "Student" },
          varMapping
        );

        const sentRes = await WhatsappService.sendMessage({
          leadId: recipient.lead_id || undefined,
          toPhone: recipient.phone_normalized,
          body: summaryBody,
          messageType: "template",
          templateName: campaign.template_name || tpl?.name,
          languageCode: campaign.template_language || tpl?.language || "en_US",
          parameterFormat: (tpl?.parameter_format as "NAMED" | "POSITIONAL") || "POSITIONAL",
          templateVariables,
          headerMediaType: (campaign.header_type as WhatsAppTemplateHeaderType) || "NONE",
          headerLocation:
            campaign.header_type === "LOCATION" && headerPayload?.latitude && headerPayload?.longitude
              ? {
                  latitude: Number(headerPayload.latitude),
                  longitude: Number(headerPayload.longitude),
                  name: headerPayload.name,
                  address: headerPayload.address,
                }
              : undefined,
          mediaId: headerPayload?.media_id || undefined,
          mediaUrl: campaign.media_url || headerPayload?.media_url || undefined,
          buttonComponents: builtButtons.length > 0 ? builtButtons : undefined,
          user,
        });

        waMessageId =
          (sentRes.message as any)?.kapso_message_id ||
          sentRes.message?.external_message_id ||
          null;
      }

      // Log into lead_activities so Lead Timeline displays the broadcast
      let activityId: number | null = null;
      if (recipient.lead_id) {
        const actRes = db
          .prepare(
            `INSERT INTO lead_activities (lead_id, activity_type, title, description, metadata, performed_by_id, performed_by_name, created_at)
             VALUES (?, 'whatsapp', ?, ?, ?, ?, ?, ?)`
          )
          .run(
            recipient.lead_id,
            `WA Broadcast: ${campaign.name}`,
            summaryBody.slice(0, 400),
            JSON.stringify({
              source: "wa_broadcast",
              campaign_id: campaign.id,
              campaign_name: campaign.name,
              template_name: campaign.template_name || null,
              header_type: campaign.header_type || "NONE",
              wa_message_id: waMessageId,
              wa_broadcast_status: "sent",
            }),
            user.id,
            user.name,
            now
          );
        activityId = Number(actRes.lastInsertRowid);
      }

      db.prepare(
        `UPDATE wa_broadcast_recipients
         SET status = 'sent', wa_message_id = ?, activity_id = ?, sent_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(waMessageId, activityId, now, now, recipient.id);
    } catch (err: any) {
      db.prepare(
        `UPDATE wa_broadcast_recipients
         SET status = 'failed', error_message = ?, updated_at = ?
         WHERE id = ?`
      ).run(err?.message || "Send failed", now, recipient.id);
    }

    SyncService.publish("whatsapp_updated", `wa_broadcast_tick:${campaign.id}`);
  }

  static exportRecipientsCsv(campaignId: string): string {
    const db = getDatabase();
    const rows = db
      .prepare(`SELECT * FROM wa_broadcast_recipients WHERE campaign_id = ? ORDER BY id ASC`)
      .all(campaignId) as WaBroadcastRecipient[];

    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? "" : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const header = [
      "ID",
      "Lead ID",
      "Lead Name",
      "Phone",
      "Status",
      "Sent At",
      "Delivered At",
      "Read At",
      "Replied At",
      "Client Reply",
      "Error",
    ].join(",");

    const lines = rows.map((r) =>
      [
        r.id,
        r.lead_id ?? "",
        esc(r.lead_name),
        esc(r.phone),
        esc(r.status),
        esc(r.sent_at),
        esc(r.delivered_at),
        esc(r.read_at),
        esc(r.replied_at),
        esc(r.reply_text),
        esc(r.error_message),
      ].join(",")
    );

    return [header, ...lines].join("\n");
  }
}
