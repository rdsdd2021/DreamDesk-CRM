import { getDatabase, getDefaultCountryCode } from "@/lib/db/database";
import { LeadsService } from "@/lib/services/leadsService";
import { SyncService } from "@/lib/services/syncService";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import type { FilterParams } from "@/types/crm";
import type {
  CallActivityEntry,
  CrmLeadFilter,
  ResolvedCrmLead,
  VoiceBroadcastAdapter,
} from "./types";

const SQLITE_IN_CHUNK_SIZE = 900;

function normalizeLeadRows(
  rows: Array<{ id: number; name: string | null; phone: string | null }>,
  defaultCc: string
): ResolvedCrmLead[] {
  const resolved: ResolvedCrmLead[] = [];
  for (const r of rows) {
    const norm = normalizeAndValidatePhone(r.phone, defaultCc);
    if (!norm.valid) continue;
    resolved.push({
      crmLeadId: Number(r.id),
      name: String(r.name || "").trim(),
      phone: norm.e164,
    });
  }
  return resolved;
}

export class CrmDirectAdapter implements VoiceBroadcastAdapter {
  resolveCrmLeads(filtersOrIds: CrmLeadFilter): ResolvedCrmLead[] {
    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();

    if (filtersOrIds.filterParams) {
      const targetIds = LeadsService.getTargetLeadIds(
        filtersOrIds.filterParams as FilterParams,
        filtersOrIds.limit ?? 10000
      );
      if (targetIds.length === 0) return [];

      const rows: Array<{ id: number; name: string | null; phone: string | null }> = [];
      for (let i = 0; i < targetIds.length; i += SQLITE_IN_CHUNK_SIZE) {
        const chunk = targetIds.slice(i, i + SQLITE_IN_CHUNK_SIZE);
        const chunkRows = db
          .prepare(
            `SELECT id, name, phone
             FROM leads
             WHERE id IN (${chunk.map(() => "?").join(",")})`
          )
          .all(...chunk) as Array<{ id: number; name: string | null; phone: string | null }>;
        rows.push(...chunkRows);
      }
      return normalizeLeadRows(rows, defaultCc);
    }

    const limit = Math.min(50000, Math.max(1, filtersOrIds.limit ?? 10000));

    const where: string[] = ["phone IS NOT NULL", "TRIM(phone) != ''"];
    const params: unknown[] = [];

    if (filtersOrIds.leadIds && filtersOrIds.leadIds.length > 0) {
      const ids = filtersOrIds.leadIds.filter((n) => Number.isFinite(n));
      if (ids.length === 0) return [];
      where.push(`id IN (${ids.map(() => "?").join(",")})`);
      params.push(...ids);
    }

    if (filtersOrIds.campaignId) {
      where.push("campaign_id = ?");
      params.push(filtersOrIds.campaignId);
    }

    if (filtersOrIds.status && filtersOrIds.status !== "all") {
      where.push("status = ?");
      params.push(filtersOrIds.status);
    }

    if (filtersOrIds.search && filtersOrIds.search.trim()) {
      const q = `%${filtersOrIds.search.trim()}%`;
      where.push("(name LIKE ? OR phone LIKE ? OR lead_code LIKE ?)");
      params.push(q, q, q);
    }

    const rows = db
      .prepare(
        `SELECT id, name, phone
         FROM leads
         WHERE ${where.join(" AND ")}
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(...params, limit) as Array<{ id: number; name: string | null; phone: string | null }>;

    return normalizeLeadRows(rows, defaultCc);
  }

  resolveLeadByPhone(phone: string): { crmLeadId: number; name: string } | null {
    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();
    const norm = normalizeAndValidatePhone(phone, defaultCc);
    if (!norm.valid) return null;

    // 1. Primary phone / phone_digits exact or trailing-10 match
    const primary = db
      .prepare(
        `SELECT id, name
         FROM leads
         WHERE phone = ?
            OR phone_digits = ?
            OR (? != '' AND phone_digits LIKE '%' || ?)
         ORDER BY id DESC
         LIMIT 1`
      )
      .get(norm.e164, norm.digits, norm.local10, norm.local10) as
      | { id: number; name: string | null }
      | undefined;

    if (primary) {
      return {
        crmLeadId: Number(primary.id),
        name: String(primary.name || "").trim(),
      };
    }

    // 2. Fallback: check alternate_contacts JSON array
    if (norm.local10.length === 10) {
      const altCandidates = db
        .prepare(
          `SELECT id, name, alternate_contacts
           FROM leads
           WHERE alternate_contacts LIKE ?
           LIMIT 25`
        )
        .all(`%${norm.local10}%`) as Array<{
        id: number;
        name: string | null;
        alternate_contacts: string | null;
      }>;

      for (const row of altCandidates) {
        if (!row.alternate_contacts) continue;
        try {
          const parsed = JSON.parse(row.alternate_contacts);
          if (!Array.isArray(parsed)) continue;
          for (const entry of parsed) {
            const cNorm = normalizeAndValidatePhone(entry?.phone, defaultCc);
            if (cNorm.valid && (cNorm.e164 === norm.e164 || cNorm.local10 === norm.local10)) {
              return {
                crmLeadId: Number(row.id),
                name: String(row.name || "").trim(),
              };
            }
          }
        } catch {
          // ignore malformed JSON
        }
      }
    }

    return null;
  }

  recordCallActivity(entry: CallActivityEntry): void {
    const db = getDatabase();
    const isAnswered = entry.status === "completed" || entry.status === "answered";
    const title = isAnswered
      ? `Voice Broadcast Answered (${entry.durationSec}s)`
      : `Voice Broadcast ${entry.status.replace(/_/g, " ")}`;
    const descParts = [`Campaign: ${entry.campaignName}`];
    if (entry.ivrName) descParts.push(`IVR: ${entry.ivrName}`);
    if (entry.dtmf) descParts.push(`DTMF: ${entry.dtmf}`);
    if (entry.hangupCause) descParts.push(`Cause: ${entry.hangupCause}`);

    const metadata = JSON.stringify({
      duration_sec: entry.durationSec,
      call_type: "outgoing",
      recording_url: entry.recordingUrl,
      source: "voice_broadcast",
      campaign_id: entry.campaignId,
      campaign_name: entry.campaignName,
      ivr_name: entry.ivrName,
      dtmf: entry.dtmf,
      did_used: entry.didUsed,
      call_id: entry.callId,
      ref_id: entry.refId,
      hangup_cause: entry.hangupCause,
    });

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO lead_activities (
          lead_id, activity_type, title, description, old_value, new_value,
          metadata, performed_by_id, performed_by_name, performed_by_role, created_at
        ) VALUES (?, 'call', ?, ?, NULL, ?, ?, NULL, 'Voice Broadcast', 'system', ?)`
      ).run(
        entry.crmLeadId,
        title,
        descParts.join(" · "),
        entry.status,
        metadata,
        entry.completedAt || new Date().toISOString()
      );

      db.prepare(
        `UPDATE leads
         SET attempt_count = COALESCE(attempt_count, 0) + 1,
             last_attempt_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      ).run(entry.crmLeadId);
    });
    tx();

    SyncService.publish("lead_updated", "voice_broadcast_call", {
      entityId: entry.crmLeadId,
      data: {
        campaign_id: entry.campaignId,
        status: entry.status,
        dtmf: entry.dtmf,
        duration_sec: entry.durationSec,
      },
    });
  }

  publishRealtimeEvent(action: string, data: Record<string, unknown>): void {
    SyncService.publish("voice_broadcast", action, {
      entityId: typeof data.campaign_id === "string" ? data.campaign_id : undefined,
      data,
    });
  }
}
