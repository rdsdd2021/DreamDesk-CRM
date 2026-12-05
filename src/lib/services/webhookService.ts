import crypto from "crypto";
import { getDatabase } from "@/lib/db/database";

export type OutboundWebhookEvent =
  | "lead.created"
  | "lead.updated"
  | "lead.deleted"
  | "disposition.logged"
  | "call.synced";

export class WebhookService {
  static dispatch(event: OutboundWebhookEvent, payload: Record<string, any>) {
    try {
      const db = getDatabase();
      const hooks = db
        .prepare("SELECT id, url, secret, events FROM outbound_webhooks WHERE is_active = 1")
        .all() as { id: string; url: string; secret?: string | null; events: string }[];

      if (!hooks.length) return;

      const bodyStr = JSON.stringify({
        event,
        timestamp: new Date().toISOString(),
        data: payload,
      });

      for (const hook of hooks) {
        let subscribed: string[] = [];
        try {
          subscribed = JSON.parse(hook.events || "[]");
        } catch {
          subscribed = [];
        }
        if (subscribed.length > 0 && !subscribed.includes("*") && !subscribed.includes(event)) {
          continue;
        }

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "X-DreamDesk-Event": event,
        };
        if (hook.secret) {
          const sig = crypto.createHmac("sha256", hook.secret).update(bodyStr).digest("hex");
          headers["X-DreamDesk-Signature"] = `sha256=${sig}`;
        }

        fetch(hook.url, {
          method: "POST",
          headers,
          body: bodyStr,
          signal: AbortSignal.timeout(8000),
        })
          .then((res) => {
            try {
              getDatabase()
                .prepare("UPDATE outbound_webhooks SET last_status = ?, last_triggered_at = CURRENT_TIMESTAMP WHERE id = ?")
                .run(res.status, hook.id);
            } catch {}
          })
          .catch(() => {
            try {
              getDatabase()
                .prepare("UPDATE outbound_webhooks SET last_status = 0, last_triggered_at = CURRENT_TIMESTAMP WHERE id = ?")
                .run(hook.id);
            } catch {}
          });
      }
    } catch {
      // Non-blocking outbound webhook dispatch
    }
  }
}
