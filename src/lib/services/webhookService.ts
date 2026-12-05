import crypto from "crypto";
import { getDatabase } from "@/lib/db/database";

export type OutboundWebhookEvent =
  | "lead.created"
  | "lead.updated"
  | "lead.deleted"
  | "lead.assigned"
  | "disposition.logged"
  | "stage.changed"
  | "callback.scheduled"
  | "call.synced"
  | "whatsapp.received"
  | "webhook.test";

export type WebhookPayloadMode = "rich" | "full_360" | "custom";

const DEFAULT_SECTIONS = ["lead", "event", "disposition", "call", "assigned_user", "campaign"];

function safeJsonParse<T>(raw: any, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw !== "string") return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class WebhookService {
  static buildEnrichedPayload(
    event: OutboundWebhookEvent,
    rawData: Record<string, any>,
    payloadMode: WebhookPayloadMode = "rich",
    payloadSections: string[] = DEFAULT_SECTIONS
  ): Record<string, any> {
    const db = getDatabase();
    const sections =
      payloadMode === "full_360"
        ? ["lead", "event", "disposition", "call", "assigned_user", "campaign", "activities", "calls", "tasks", "whatsapp"]
        : payloadMode === "rich"
        ? DEFAULT_SECTIONS
        : payloadSections;

    const want = (s: string) => sections.includes(s);
    const out: Record<string, any> = {
      event,
      timestamp: new Date().toISOString(),
    };

    if (want("event")) {
      out.data = rawData;
    }

    const leadId = Number(rawData?.lead_id || rawData?.lead?.id || 0);
    if (!leadId || Number.isNaN(leadId)) {
      return out;
    }

    const leadRow = db
      .prepare(
        `SELECT l.*,
                u.name AS assigned_user_name, u.email AS assigned_user_email, u.role AS assigned_user_role,
                c.name AS campaign_name, c.channel AS campaign_channel,
                d.name AS disposition_name, d.category AS disposition_category, d.code AS disposition_code,
                sd.name AS sub_disposition_name
         FROM leads l
         LEFT JOIN users u ON l.assigned_to = u.id
         LEFT JOIN campaigns c ON l.campaign_id = c.id
         LEFT JOIN dispositions d ON l.disposition_id = d.id
         LEFT JOIN sub_dispositions sd ON l.sub_disposition_id = sd.id
         WHERE l.id = ?`
      )
      .get(leadId) as any;

    if (!leadRow) {
      return out;
    }

    if (want("lead")) {
      out.lead = {
        id: leadRow.id,
        lead_code: leadRow.lead_code,
        name: leadRow.name,
        phone: leadRow.phone,
        email: leadRow.email,
        whatsapp_phone: leadRow.whatsapp_phone,
        status: leadRow.status,
        lead_score: leadRow.lead_score,
        attempt_count: leadRow.attempt_count,
        tags: safeJsonParse<string[]>(leadRow.tags, []),
        attributes: safeJsonParse<Record<string, any>>(leadRow.raw_attributes, {}),
        alternate_contacts: safeJsonParse<any[]>(leadRow.alternate_contacts, []),
        created_at: leadRow.created_at,
        updated_at: leadRow.updated_at,
      };
    }

    if (want("assigned_user")) {
      out.assigned_user = leadRow.assigned_to
        ? {
            id: leadRow.assigned_to,
            name: leadRow.assigned_user_name,
            email: leadRow.assigned_user_email,
            role: leadRow.assigned_user_role,
          }
        : null;
    }

    if (want("campaign")) {
      out.campaign = leadRow.campaign_id
        ? {
            id: leadRow.campaign_id,
            name: leadRow.campaign_name,
            channel: leadRow.campaign_channel,
          }
        : null;
    }

    if (want("disposition")) {
      const dispId = rawData.disposition_id || leadRow.disposition_id;
      let dispName = leadRow.disposition_name;
      let dispCategory = leadRow.disposition_category;
      let dispCode = leadRow.disposition_code;
      if (dispId && dispId !== leadRow.disposition_id) {
        const dRow = db
          .prepare("SELECT name, category, code FROM dispositions WHERE id = ?")
          .get(dispId) as any;
        if (dRow) {
          dispName = dRow.name;
          dispCategory = dRow.category;
          dispCode = dRow.code;
        }
      }
      const subId = rawData.sub_disposition_id || leadRow.sub_disposition_id;
      let subName = leadRow.sub_disposition_name;
      if (subId && subId !== leadRow.sub_disposition_id) {
        const sRow = db.prepare("SELECT name FROM sub_dispositions WHERE id = ?").get(subId) as any;
        if (sRow) subName = sRow.name;
      }

      out.disposition = dispId
        ? {
            id: dispId,
            name: dispName || null,
            code: dispCode || null,
            category: dispCategory || null,
            sub_disposition_id: subId || null,
            sub_disposition_name: subName || null,
            call_outcome: rawData.call_outcome || null,
            notes: rawData.notes || null,
            callback_at: rawData.callback_at || leadRow.next_callback_at || null,
          }
        : null;
    }

    if (want("call")) {
      const callLogId = rawData.call_log_id ? Number(rawData.call_log_id) : null;
      const callRow = callLogId
        ? (db.prepare("SELECT * FROM callsync_logs WHERE id = ?").get(callLogId) as any)
        : (db
            .prepare("SELECT * FROM callsync_logs WHERE lead_id = ? ORDER BY call_timestamp DESC LIMIT 1")
            .get(leadId) as any);

      out.call = callRow
        ? {
            id: callRow.id,
            call_type: callRow.call_type,
            duration_sec: callRow.duration_sec,
            ring_sec: callRow.ring_sec,
            contact_number: callRow.contact_number,
            matched_label: callRow.matched_label,
            caller_name: callRow.caller_name,
            user_id: callRow.user_id,
            recording_url: callRow.recording_url,
            note: callRow.note,
            call_timestamp: callRow.call_timestamp,
            call_time_ist: callRow.call_time_ist,
          }
        : null;
    }

    if (want("activities")) {
      out.activities = db
        .prepare("SELECT * FROM lead_activities WHERE lead_id = ? ORDER BY datetime(created_at) DESC, id DESC LIMIT 25")
        .all(leadId);
    }

    if (want("calls")) {
      out.calls = db
        .prepare("SELECT * FROM callsync_logs WHERE lead_id = ? ORDER BY call_timestamp DESC LIMIT 25")
        .all(leadId);
    }

    if (want("tasks")) {
      try {
        out.tasks = db
          .prepare("SELECT * FROM lead_tasks WHERE lead_id = ? ORDER BY created_at DESC LIMIT 25")
          .all(leadId);
      } catch {
        try {
          out.tasks = db
            .prepare("SELECT * FROM tasks WHERE lead_id = ? ORDER BY created_at DESC LIMIT 25")
            .all(leadId);
        } catch {
          out.tasks = [];
        }
      }
    }

    if (want("whatsapp")) {
      try {
        const conversations = db
          .prepare("SELECT * FROM whatsapp_conversations WHERE lead_id = ? ORDER BY last_message_at DESC")
          .all(leadId) as any[];
        let recentMessages: any[] = [];
        if (conversations.length > 0) {
          const ids = conversations.map((c) => c.id);
          const ph = ids.map(() => "?").join(",");
          recentMessages = db
            .prepare(`SELECT * FROM whatsapp_messages WHERE conversation_id IN (${ph}) ORDER BY created_at DESC LIMIT 25`)
            .all(...ids);
        }
        out.whatsapp = { conversations, recent_messages: recentMessages };
      } catch {
        out.whatsapp = { conversations: [], recent_messages: [] };
      }
    }

    return out;
  }

  private static recordDelivery(
    webhookId: string,
    event: string,
    status: number,
    attempt: number,
    payloadStr: string,
    responseText: string
  ) {
    try {
      const db = getDatabase();
      db.prepare("UPDATE outbound_webhooks SET last_status = ?, last_triggered_at = CURRENT_TIMESTAMP WHERE id = ?").run(
        status,
        webhookId
      );
      db.prepare(
        `INSERT INTO webhook_deliveries (webhook_id, event, status, attempt, payload_preview, response_preview)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        webhookId,
        event,
        status,
        attempt,
        payloadStr.slice(0, 1500),
        responseText.slice(0, 500)
      );
      // Prune beyond latest 20 deliveries per webhook
      db.prepare(
        `DELETE FROM webhook_deliveries
         WHERE webhook_id = ? AND id NOT IN (
           SELECT id FROM webhook_deliveries WHERE webhook_id = ? ORDER BY id DESC LIMIT 20
         )`
      ).run(webhookId, webhookId);
    } catch {}
  }

  private static async sendOnce(
    hook: { id: string; url: string; secret?: string | null },
    event: OutboundWebhookEvent,
    payloadStr: string,
    attempt = 1
  ): Promise<number> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-DreamDesk-Event": event,
    };
    if (hook.secret) {
      const sig = crypto.createHmac("sha256", hook.secret).update(payloadStr).digest("hex");
      headers["X-DreamDesk-Signature"] = `sha256=${sig}`;
    }

    let status = 0;
    let respText = "";
    try {
      const res = await fetch(hook.url, {
        method: "POST",
        headers,
        body: payloadStr,
        signal: AbortSignal.timeout(8000),
      });
      status = res.status;
      respText = await res.text().catch(() => "");
    } catch (err: any) {
      status = 0;
      respText = String(err?.message || "Network error");
    }

    this.recordDelivery(hook.id, event, status, attempt, payloadStr, respText);

    if ((status === 0 || status >= 500) && attempt === 1) {
      await new Promise((r) => setTimeout(r, 2000));
      return this.sendOnce(hook, event, payloadStr, 2);
    }

    return status;
  }

  static dispatch(event: OutboundWebhookEvent, rawData: Record<string, any>) {
    try {
      const db = getDatabase();
      const hooks = db
        .prepare(
          "SELECT id, url, secret, events, payload_mode, payload_sections FROM outbound_webhooks WHERE is_active = 1"
        )
        .all() as Array<{
        id: string;
        url: string;
        secret?: string | null;
        events: string;
        payload_mode?: string | null;
        payload_sections?: string | null;
      }>;

      if (!hooks.length) return;

      for (const hook of hooks) {
        const subscribed = safeJsonParse<string[]>(hook.events, []);
        if (subscribed.length > 0 && !subscribed.includes("*") && !subscribed.includes(event)) {
          continue;
        }

        const mode = (hook.payload_mode as WebhookPayloadMode) || "rich";
        const sections = safeJsonParse<string[]>(hook.payload_sections, DEFAULT_SECTIONS);
        const payload = this.buildEnrichedPayload(event, rawData, mode, sections);
        const payloadStr = JSON.stringify(payload);

        void this.sendOnce(hook, event, payloadStr, 1);
      }
    } catch {
      // Non-blocking outbound webhook dispatch
    }
  }

  static async sendTestPing(hookId: string, triggeredBy: string) {
    const db = getDatabase();
    const hook = db
      .prepare("SELECT id, name, url, secret, payload_mode, payload_sections FROM outbound_webhooks WHERE id = ?")
      .get(hookId) as any;
    if (!hook) return null;

    const sampleLead = db.prepare("SELECT id FROM leads ORDER BY id DESC LIMIT 1").get() as { id: number } | undefined;
    const mode = (hook.payload_mode as WebhookPayloadMode) || "rich";
    const sections = safeJsonParse<string[]>(hook.payload_sections, DEFAULT_SECTIONS);
    const payload = this.buildEnrichedPayload(
      "webhook.test",
      {
        lead_id: sampleLead?.id || null,
        webhook_id: hook.id,
        webhook_name: hook.name,
        triggered_by: triggeredBy,
        message: "Test ping with enriched payload from DreamDesk CRM",
      },
      mode,
      sections
    );

    const status = await this.sendOnce(hook, "webhook.test", JSON.stringify(payload), 1);
    return { status, payload };
  }
}
