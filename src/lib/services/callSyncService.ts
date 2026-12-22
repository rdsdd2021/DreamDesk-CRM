import crypto from "crypto";
import { getDatabase, getDefaultCountryCode } from "@/lib/db/database";
import { PushNotificationService } from "@/lib/services/pushNotificationService";
import { SyncService } from "@/lib/services/syncService";
import { ScoringService } from "@/lib/services/scoringService";
import { WebhookService } from "@/lib/services/webhookService";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import { classifyCallDirection, getIstDateString, IST_OFFSET_MS, maskKey, MIN_CONNECTED_SEC, SQL_CALL_DIRECTION_CASE } from "@/lib/utils/callAnalytics";
import { getRetryAndGuardrailPolicy, hasLeadConnectedHistory } from "@/lib/utils/retryPolicyHelper";
import { GoogleDriveService, GoogleDrivePublicConfig } from "@/lib/services/googleDriveService";
import { CallRecordingService } from "@/lib/services/callRecordingService";
import { CallSyncAutoDispositionRule, User } from "@/types/crm";

export interface NormalizedCallInput {
  clientCallId?: string;
  callerId: number;
  callerName: string;
  userId: string | null;
  userName: string | null;
  contactNumber: string;
  callType: string;
  callTimeIst?: string;
  callTimestampIso: string;
  durationSec: number;
  ringSec?: number | null;
  note?: string;
  attemptSummary?: string;
  recordingUrl?: string | null;
  remoteCallId?: number | null;
  contactName?: string | null;
  simLabel?: string | null;
  attemptsAfterMissed?: number | null;
  neverAttended?: number;
  callbackAfterSec?: number | null;
  deviceId?: string | null;
  expectingRecording?: boolean;
  metadataJson?: string | null;
  geocodedLocation?: string | null;
  countryIso?: string | null;
  isBackfill?: boolean;
}

export interface IngestCallResult {
  client_call_id?: string;
  call_hash: string;
  call_log_id: number | null;
  status: "inserted" | "duplicate" | "skipped";
  lead_id: number | null;
  lead_name: string | null;
  lead_code: string | null;
}

export interface MobileDeviceHeartbeatInput {
  device_id: string;
  device_model?: string | null;
  android_version?: string | null;
  app_version?: string | null;
  work_sim_slot?: number | null;
  work_sim_label?: string | null;
  recording_enabled?: boolean;
  recording_folder_configured?: boolean;
  battery_exempt?: boolean;
  pending_calls_count?: number;
  pending_recordings_count?: number;
  last_call_at?: string | null;
  last_error?: string | null;
  backfill_status?: string | null;
  backfill_total?: number | null;
  backfill_done?: number | null;
  backfill_oldest_at?: string | null;
  backfill_newest_at?: string | null;
  skipped_sim_count?: number | null;
  last_skipped_account_id?: string | null;
}

function formatUtcIsoToIstString(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return "";
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 19).replace("T", " ");
}

export interface CallSyncSettings extends Partial<GoogleDrivePublicConfig> {
  api_url: string;
  company_key: string;
  has_company_key: boolean;
  is_enabled: boolean;
  sync_interval_seconds: number;
  last_synced_at?: string | null;
  last_sync_status?: string | null;
  last_sync_count?: number;
}

export interface LinkmyCaller {
  caller_id: number;
  name: string;
  employee_id?: string | null;
  is_online?: boolean;
  last_sync_ist?: string | null;
  user_id?: string | null;
  user_name?: string | null;
}

interface LeadNumberIndexEntry {
  leadId: number;
  assignedTo: string | null;
  updatedAt: string;
  label: string;
}

const PHONE_ATTR_REGEX = /phone|mobile|contact|whatsapp|tel|father|mother|guardian|cell|number/i;

/**
 * Parses either ISO-8601 (with Z/offset) or SQLite UTC CURRENT_TIMESTAMP ("YYYY-MM-DD HH:MM:SS") into UTC ms.
 */
function parseUtcMs(raw?: string | null): number {
  const s = String(raw || "").trim();
  if (!s) return NaN;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) {
    return new Date(s.replace(" ", "T") + "Z").getTime();
  }
  return new Date(s).getTime();
}

/**
 * Parses Linkmy IST date strings like "2026-12-05 13:51:36" or "03 Dec 2026, 02:48 PM" into ISO-8601 UTC.
 */
function parseIstToIso(raw?: string | null): string {
  const str = String(raw || "").trim();
  if (!str) return new Date().toISOString();

  // Format 1 (actual API output): "YYYY-MM-DD HH:mm:ss" in IST
  const isoLike = str.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (isoLike) {
    const utcMs =
      Date.UTC(
        Number(isoLike[1]),
        Number(isoLike[2]) - 1,
        Number(isoLike[3]),
        Number(isoLike[4]),
        Number(isoLike[5]),
        Number(isoLike[6] || 0)
      ) -
      5.5 * 3600 * 1000;
    return new Date(utcMs).toISOString();
  }

  // Format 2: "03 Dec 2026, 02:48 PM" in IST
  const m = str.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),?\s+(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m) {
    const months: Record<string, number> = {
      jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
      jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
    };
    const day = Number(m[1]);
    const month = months[m[2].toLowerCase()];
    const year = Number(m[3]);
    let hour = Number(m[4]);
    const min = Number(m[5]);
    const ampm = m[6].toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    if (month !== undefined) {
      // IST is UTC+05:30
      const utcMs = Date.UTC(year, month, day, hour, min, 0) - 5.5 * 3600 * 1000;
      return new Date(utcMs).toISOString();
    }
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  return new Date().toISOString();
}

function formatDurationHuman(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

function buildCallTitle(callType: string, durationSec: number, ringSec?: number | null): string {
  const direction = classifyCallDirection(callType);
  const dir =
    direction === "inbound"
      ? "Incoming Call"
      : direction === "missed"
      ? "Missed Call"
      : direction === "rejected"
      ? "Rejected Call"
      : "Outgoing Call";

  if (durationSec > 0) {
    return `${dir} · Connected (${formatDurationHuman(durationSec)})`;
  }
  if (ringSec && ringSec > 0) {
    return `${dir} · Not Answered (Ring ${ringSec}s)`;
  }
  return `${dir} · Not Connected`;
}

export class CallSyncService {
  static readonly MIN_CONNECTED_SEC = MIN_CONNECTED_SEC;
  static readonly SYNC_GRACE_MS = 15 * 60 * 1000;
  static readonly MATCH_WINDOW_MS = 20 * 60 * 1000;
  private static isAutoProcessing = false;

  private static ensureDismissedTable(db: ReturnType<typeof getDatabase>) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS callsync_dismissed_calls (
        call_log_id INTEGER PRIMARY KEY,
        dismissed_by TEXT,
        dismissed_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }

  static getRawSettings() {
    const db = getDatabase();
    const row = db.prepare("SELECT * FROM callsync_settings WHERE id = 1").get() as any;
    return {
      api_url: row?.api_url || "https://linkmy.in/backend/company_report.php",
      company_key: row?.company_key || process.env.LINKMY_COMPANY_KEY || "",
      is_enabled: Boolean(row?.is_enabled),
      sync_interval_seconds: Math.max(15, Number(row?.sync_interval_seconds || 30)),
      last_synced_at: row?.last_synced_at || null,
      last_sync_status: row?.last_sync_status || null,
      last_sync_count: Number(row?.last_sync_count || 0),
    };
  }

  static getPublicSettings(): CallSyncSettings {
    const raw = this.getRawSettings();
    const drive = GoogleDriveService.getPublicConfig();
    return {
      api_url: raw.api_url,
      company_key: maskKey(raw.company_key),
      has_company_key: Boolean(raw.company_key),
      is_enabled: raw.is_enabled,
      sync_interval_seconds: raw.sync_interval_seconds,
      last_synced_at: raw.last_synced_at,
      last_sync_status: raw.last_sync_status,
      last_sync_count: raw.last_sync_count,
      ...drive,
    };
  }

  static saveSettings(input: Partial<CallSyncSettings>): CallSyncSettings {
    const db = getDatabase();
    const existing = this.getRawSettings();
    const apiUrl = input.api_url !== undefined ? String(input.api_url).trim() : existing.api_url;
    const companyKey =
      input.company_key && !input.company_key.includes("••••")
        ? input.company_key.trim()
        : existing.company_key;
    const isEnabled = input.is_enabled !== undefined ? (input.is_enabled ? 1 : 0) : existing.is_enabled ? 1 : 0;
    const intervalSec =
      input.sync_interval_seconds !== undefined
        ? Math.max(15, Math.min(3600, Number(input.sync_interval_seconds) || 30))
        : existing.sync_interval_seconds;

    db.prepare(
      `INSERT INTO callsync_settings (id, api_url, company_key, is_enabled, sync_interval_seconds, updated_at)
       VALUES (1, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(id) DO UPDATE SET
         api_url = excluded.api_url,
         company_key = excluded.company_key,
         is_enabled = excluded.is_enabled,
         sync_interval_seconds = excluded.sync_interval_seconds,
         updated_at = CURRENT_TIMESTAMP`
    ).run(apiUrl || "https://linkmy.in/backend/company_report.php", companyKey, isEnabled, intervalSec);

    if (isEnabled) {
      this.ensureAutoSyncStarted();
    }

    if (
      input.recording_storage_mode !== undefined ||
      input.recording_retention_days !== undefined ||
      input.gdrive_client_id !== undefined ||
      input.gdrive_root_folder_name !== undefined
    ) {
      GoogleDriveService.saveConfig({
        recording_storage_mode: input.recording_storage_mode,
        recording_retention_days: input.recording_retention_days,
        gdrive_client_id: input.gdrive_client_id,
        gdrive_root_folder_name: input.gdrive_root_folder_name,
      });
    }

    return this.getPublicSettings();
  }

  static async fetchReport(fromDate: string, toDate: string, callerId?: number): Promise<any> {
    const cfg = this.getRawSettings();
    if (!cfg.company_key) {
      throw new Error("Linkmy X-Company-Key is not configured.");
    }
    const url = new URL(cfg.api_url);
    url.searchParams.set("from", fromDate);
    url.searchParams.set("to", toDate);
    if (callerId !== undefined) {
      url.searchParams.set("caller", String(callerId));
    }
    const res = await fetch(url.toString(), {
      headers: { "X-Company-Key": cfg.company_key },
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.message || json?.error || `Linkmy API returned HTTP ${res.status}`);
    }
    return json;
  }

  static async testAndListCallers(): Promise<{
    ok: boolean;
    companyName?: string;
    callers: LinkmyCaller[];
    message: string;
  }> {
    const today = getIstDateString(0);
    const data = await this.fetchReport(today, today);
    const db = getDatabase();
    const users = db.prepare("SELECT id, name FROM users").all() as { id: string; name: string }[];
    const existingMaps = db.prepare("SELECT * FROM callsync_caller_map").all() as {
      caller_id: number;
      user_id: string | null;
    }[];
    const mapByCallerId = new Map(existingMaps.map((m) => [m.caller_id, m.user_id]));
    const userById = new Map(users.map((u) => [u.id, u.name]));

    const rawCallers: any[] = Array.isArray(data?.callers) ? data.callers : [];
    const callers: LinkmyCaller[] = rawCallers.map((c) => {
      const cid = Number(c.caller_id);
      let mappedUserId = mapByCallerId.get(cid) || null;
      if (!mappedUserId && c.name) {
        const cleanCaller = String(c.name).trim().toLowerCase();
        const exactUser = users.find((u) => u.name.trim().toLowerCase() === cleanCaller);
        if (exactUser) {
          mappedUserId = exactUser.id;
          db.prepare(
            `INSERT INTO callsync_caller_map (caller_id, caller_name, employee_id, user_id, updated_at)
             VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(caller_id) DO UPDATE SET
               caller_name = excluded.caller_name,
               employee_id = excluded.employee_id,
               user_id = COALESCE(callsync_caller_map.user_id, excluded.user_id),
               updated_at = CURRENT_TIMESTAMP`
          ).run(cid, c.name || null, c.employee_id || null, mappedUserId);
        }
      }
      return {
        caller_id: cid,
        name: String(c.name || `Caller #${cid}`),
        employee_id: c.employee_id || null,
        is_online: Boolean(c.is_online),
        last_sync_ist: c.last_sync_ist || null,
        user_id: mappedUserId,
        user_name: mappedUserId ? userById.get(mappedUserId) || null : null,
      };
    });

    return {
      ok: true,
      companyName: data?.company?.name || undefined,
      callers,
      message: `Connected to Linkmy (${data?.company?.name || "Company"}) — ${callers.length} caller(s) found.`,
    };
  }

  private static detectAndNotifyCallerChanges(
    db: ReturnType<typeof getDatabase>,
    rawCallers: any[]
  ): void {
    try {
      const currentCallers = rawCallers
        .map((c) => ({
          caller_id: Number(c.caller_id),
          name: String(c.name || `Caller #${c.caller_id}`).trim(),
          employee_id: c.employee_id ? String(c.employee_id) : null,
        }))
        .filter((c) => Number.isFinite(c.caller_id) && c.caller_id > 0);

      // Guard: never treat an empty API response as "all callers deleted"
      if (currentCallers.length === 0) return;

      const POLICY_ID = "callsync_known_callers";
      const existingRow = db
        .prepare("SELECT config FROM crm_policies WHERE id = ?")
        .get(POLICY_ID) as { config?: string | null } | undefined;

      const nextPayload = JSON.stringify({
        callers: currentCallers,
        updated_at: new Date().toISOString(),
      });

      if (!existingRow?.config) {
        // First baseline snapshot — seed silently without spamming notifications
        db.prepare(
          `INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config)
           VALUES (?, 'CallSync Known Callers Snapshot', 'Tracks active MySync/Linkmy callers to notify admins when users are added or deleted.', 'callsync_known_callers', 1, ?)
           ON CONFLICT(id) DO UPDATE SET config = excluded.config, updated_at = CURRENT_TIMESTAMP`
        ).run(POLICY_ID, nextPayload);
        return;
      }

      let prevCallers: Array<{ caller_id: number; name: string; employee_id?: string | null }> = [];
      try {
        const parsed = JSON.parse(existingRow.config);
        if (Array.isArray(parsed?.callers)) {
          prevCallers = parsed.callers;
        }
      } catch {
        prevCallers = [];
      }

      if (prevCallers.length === 0) {
        db.prepare("UPDATE crm_policies SET config = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
          nextPayload,
          POLICY_ID
        );
        return;
      }

      const prevById = new Map(prevCallers.map((c) => [Number(c.caller_id), c]));
      const currById = new Map(currentCallers.map((c) => [Number(c.caller_id), c]));

      const added = currentCallers.filter((c) => !prevById.has(c.caller_id));
      const removed = prevCallers.filter((c) => !currById.has(Number(c.caller_id)));

      if (added.length === 0 && removed.length === 0) return;

      // Persist updated snapshot immediately so each change notifies only once
      db.prepare("UPDATE crm_policies SET config = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
        nextPayload,
        POLICY_ID
      );

      const recipients = db
        .prepare("SELECT id FROM users WHERE is_active = 1 AND role IN ('admin', 'team_lead')")
        .all() as Array<{ id: string }>;

      if (recipients.length === 0) return;

      const insertNotif = db.prepare(
        `INSERT INTO user_notifications (user_id, type, title, message, link_url)
         VALUES (?, ?, ?, ?, ?)`
      );
      const linkUrl = "/?view=callsync";

      const events: Array<{ type: string; title: string; message: string }> = [];
      for (const c of added) {
        events.push({
          type: "callsync_caller_added",
          title: `Legacy CallSync Caller Added: ${c.name}`,
          message: `Caller "${c.name}" (ID #${c.caller_id}${c.employee_id ? `, Emp ${c.employee_id}` : ""}) was detected in the legacy CallSync API. Map them to a CRM user under Legacy Linkmy API settings.`,
        });
      }
      for (const c of removed) {
        events.push({
          type: "callsync_caller_removed",
          title: `Legacy CallSync Caller Removed: ${c.name}`,
          message: `Caller "${c.name}" (ID #${c.caller_id}${c.employee_id ? `, Emp ${c.employee_id}` : ""}) is no longer present in the legacy CallSync API.`,
        });
      }

      for (const ev of events) {
        for (const r of recipients) {
          try {
            insertNotif.run(r.id, ev.type, ev.title, ev.message, linkUrl);
            SyncService.publish("notification", ev.type, {
              userId: r.id,
              data: { title: ev.title },
            });
            PushNotificationService.sendToUser(r.id, {
              title: ev.title,
              body: ev.message,
              data: { url: linkUrl, type: ev.type },
            });
          } catch {
            // non-blocking per-recipient delivery
          }
        }
      }
    } catch {
      // non-blocking snapshot diff
    }
  }

  static saveCallerMappings(mappings: Array<{ caller_id: number; caller_name?: string; employee_id?: string | null; user_id: string | null }>) {
    const db = getDatabase();
    const stmt = db.prepare(
      `INSERT INTO callsync_caller_map (caller_id, caller_name, employee_id, user_id, updated_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(caller_id) DO UPDATE SET
         caller_name = COALESCE(excluded.caller_name, callsync_caller_map.caller_name),
         employee_id = COALESCE(excluded.employee_id, callsync_caller_map.employee_id),
         user_id = excluded.user_id,
         updated_at = CURRENT_TIMESTAMP`
    );
    const backfillLogsStmt = db.prepare(
      `UPDATE callsync_logs SET user_id = ? WHERE caller_id = ?`
    );
    db.transaction(() => {
      for (const m of mappings) {
        if (!m.caller_id) continue;
        const callerId = Number(m.caller_id);
        const targetUserId = m.user_id || null;
        stmt.run(callerId, m.caller_name || null, m.employee_id || null, targetUserId);
        backfillLogsStmt.run(targetUserId, callerId);
      }
    })();
  }

  private static buildLeadNumberIndex(leadIds?: number[]): Map<string, LeadNumberIndexEntry[]> {
    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();
    const cleanIds = Array.isArray(leadIds)
      ? leadIds.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const rows =
      cleanIds.length > 0
        ? (db
            .prepare(
              `SELECT id, phone, whatsapp_phone, alternate_contacts, raw_attributes, assigned_to, updated_at
               FROM leads
               WHERE id IN (${cleanIds.map(() => "?").join(",")})`
            )
            .all(...cleanIds) as any[])
        : (db
            .prepare(
              "SELECT id, phone, whatsapp_phone, alternate_contacts, raw_attributes, assigned_to, updated_at FROM leads"
            )
            .all() as any[]);

    const index = new Map<string, LeadNumberIndexEntry[]>();
    const addEntry = (rawPhone: string | null | undefined, label: string, row: any) => {
      if (!rawPhone) return;
      const norm = normalizeAndValidatePhone(String(rawPhone), defaultCc);
      const key = norm.valid ? norm.local10 : String(rawPhone).replace(/[^0-9]/g, "").slice(-10);
      if (key.length < 7) return;
      const list = index.get(key) || [];
      if (!list.some((x) => x.leadId === row.id && x.label === label)) {
        list.push({
          leadId: row.id,
          assignedTo: row.assigned_to || null,
          updatedAt: row.updated_at || "",
          label,
        });
        index.set(key, list);
      }
    };

    for (const r of rows) {
      addEntry(r.phone, "Primary", r);
      addEntry(r.whatsapp_phone, "WhatsApp", r);
      if (r.alternate_contacts) {
        try {
          const alts = JSON.parse(r.alternate_contacts);
          if (Array.isArray(alts)) {
            for (const c of alts) {
              addEntry(c?.phone, c?.label || "Alternate", r);
            }
          }
        } catch {}
      }
      if (r.raw_attributes) {
        try {
          const attrs = JSON.parse(r.raw_attributes);
          if (attrs && typeof attrs === "object") {
            for (const [k, v] of Object.entries(attrs)) {
              if (PHONE_ATTR_REGEX.test(k) && v) {
                const niceLabel = k.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
                addEntry(String(v), niceLabel, r);
              }
            }
          }
        } catch {}
      }
    }
    return index;
  }

  private static resolveMatchingLeads(
    index: Map<string, LeadNumberIndexEntry[]>,
    phoneKey: string,
    callerUserId: string | null
  ): LeadNumberIndexEntry[] {
    const candidates = index.get(phoneKey) || [];
    if (candidates.length === 0) return [];

    // Deduplicate by leadId (keep first/highest-priority label per lead)
    const byLead = new Map<number, LeadNumberIndexEntry>();
    for (const c of candidates) {
      if (!byLead.has(c.leadId)) byLead.set(c.leadId, c);
    }
    const unique = Array.from(byLead.values());

    if (callerUserId) {
      const assignedToCaller = unique.filter((u) => u.assignedTo === callerUserId);
      if (assignedToCaller.length > 0) {
        return assignedToCaller;
      }
    }

    // Fallback: single most recently updated lead
    unique.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    return [unique[0]];
  }

  private static insertCallTimelineActivity(params: {
    leadId: number;
    callLogId?: number | null;
    callType: string;
    durationSec: number;
    ringSec: number | null;
    contactNumber: string;
    matchedLabel: string;
    note: string;
    attemptSummary: string;
    recordingUrl: string | null;
    callerId: number;
    callerName: string;
    userId: string | null;
    userName: string | null;
    callTimestampIso: string;
    source?: string;
    simLabel?: string | null;
    isBackfill?: boolean;
  }) {
    const db = getDatabase();
    const title = buildCallTitle(params.callType, params.durationSec, params.ringSec);
    const descParts = [
      `Number: ${params.contactNumber} (${params.matchedLabel})`,
      params.attemptSummary ? `Attempt: ${params.attemptSummary}` : "",
      params.note ? `Note: ${params.note}` : "",
    ].filter(Boolean);

    const leadRow = db
      .prepare("SELECT id, name, lead_code, assigned_to FROM leads WHERE id = ?")
      .get(params.leadId) as
      | { id: number; name: string; lead_code: string; assigned_to: string | null }
      | undefined;

    let assignedOwnerName: string | null = null;
    if (leadRow?.assigned_to) {
      const ownerRow = db
        .prepare("SELECT name FROM users WHERE id = ?")
        .get(leadRow.assigned_to) as { name: string } | undefined;
      assignedOwnerName = ownerRow?.name || null;
    }

    const callerDisplayName = params.userName || params.callerName || "Caller";
    const isCrossCaller = Boolean(
      leadRow?.assigned_to && params.userId && leadRow.assigned_to !== params.userId
    );

    const metadata = JSON.stringify({
      source: params.source || "mobile_callsync",
      call_log_id: params.callLogId ?? null,
      call_type: params.callType,
      duration_sec: params.durationSec,
      ring_sec: params.ringSec,
      contact_number: params.contactNumber,
      matched_label: params.matchedLabel,
      attempt_summary: params.attemptSummary,
      recording_url: params.recordingUrl,
      caller_id: params.callerId,
      caller_name: params.callerName,
      sim_label: params.simLabel || null,
      note: params.note,
      cross_caller: isCrossCaller,
      assigned_to_id: leadRow?.assigned_to || null,
      assigned_to_name: assignedOwnerName,
    });

    db.prepare(
      `INSERT INTO lead_activities (
        lead_id, activity_type, title, description, new_value, metadata,
        performed_by_id, performed_by_name, performed_by_role, created_at
      ) VALUES (?, 'call', ?, ?, ?, ?, ?, ?, 'telecaller', ?)`
    ).run(
      params.leadId,
      title,
      descParts.join(" · "),
      params.durationSec > 0 ? "Connected" : "Attempted",
      metadata,
      params.userId || null,
      callerDisplayName,
      params.callTimestampIso
    );

    WebhookService.dispatch("call.synced", {
      lead_id: params.leadId,
      call_log_id: params.callLogId ?? null,
      call_type: params.callType,
      duration_sec: params.durationSec,
      contact_number: params.contactNumber,
      matched_label: params.matchedLabel,
      caller_name: callerDisplayName,
      cross_caller: isCrossCaller,
      call_timestamp: params.callTimestampIso,
      is_backfill: Boolean(params.isBackfill),
    });

    if (isCrossCaller && leadRow && !params.isBackfill) {
      this.notifyCrossCallerCall({
        leadId: leadRow.id,
        leadName: leadRow.name,
        leadCode: leadRow.lead_code,
        assignedToId: leadRow.assigned_to!,
        assignedToName: assignedOwnerName || "Assigned Caller",
        callerUserId: params.userId!,
        callerName: callerDisplayName,
        callType: params.callType,
        durationSec: params.durationSec,
      });
    }

    db.prepare(
      `UPDATE leads
       SET last_attempt_at = CASE
             WHEN last_attempt_at IS NULL OR last_attempt_at < ? THEN ?
             ELSE last_attempt_at
           END
       WHERE id = ?`
    ).run(params.callTimestampIso, params.callTimestampIso, params.leadId);
  }

  private static notifyCrossCallerCall(params: {
    leadId: number;
    leadName: string;
    leadCode: string;
    assignedToId: string;
    assignedToName: string;
    callerUserId: string;
    callerName: string;
    callType: string;
    durationSec: number;
  }) {
    const db = getDatabase();
    const directionLabel =
      params.callType.toLowerCase().includes("in") ? "received an incoming call from" : "called";
    const outcomeLabel =
      params.durationSec > 0 ? `connected (${params.durationSec}s)` : "attempted (not connected)";
    const linkUrl = `/leads?leadId=${params.leadId}`;

    const recipientMap = new Map<string, "owner" | "caller" | "supervisor">();
    recipientMap.set(params.assignedToId, "owner");
    if (!recipientMap.has(params.callerUserId)) {
      recipientMap.set(params.callerUserId, "caller");
    }

    const supervisors = db
      .prepare("SELECT id FROM users WHERE role IN ('admin', 'team_lead') AND is_active = 1")
      .all() as { id: string }[];
    for (const sup of supervisors) {
      if (!recipientMap.has(sup.id)) {
        recipientMap.set(sup.id, "supervisor");
      }
    }

    const insertNotif = db.prepare(
      `INSERT INTO user_notifications (user_id, type, title, message, link_url)
       VALUES (?, 'cross_caller_call', ?, ?, ?)`
    );

    for (const [userId, roleType] of recipientMap.entries()) {
      let title = "Cross-Caller Activity";
      let message = "";
      if (roleType === "owner") {
        title = `Colleague Call on Your Lead: ${params.leadName}`;
        message = `${params.callerName} ${directionLabel} your assigned lead ${params.leadName} (${params.leadCode}) — ${outcomeLabel}. Lead remains assigned to you.`;
      } else if (roleType === "caller") {
        title = `Cross-Caller Logged: ${params.leadName}`;
        message = `Your call with ${params.leadName} (${params.leadCode}) was logged under ${params.assignedToName}'s assigned lead — ${outcomeLabel}.`;
      } else {
        title = `Cross-Caller Activity: ${params.leadName}`;
        message = `${params.callerName} ${directionLabel} ${params.leadName} (${params.leadCode}), assigned to ${params.assignedToName} — ${outcomeLabel}.`;
      }

      try {
        insertNotif.run(userId, title, message, linkUrl);
        SyncService.publish("notification", "cross_caller_call", {
          userId,
          entityId: params.leadId,
        });
        PushNotificationService.sendToUser(userId, {
          title,
          body: message,
          data: {
            url: linkUrl,
            leadId: params.leadId,
            type: "cross_caller_call",
          },
        });
      } catch {
        // Non-blocking per-recipient notification delivery
      }
    }
  }

  static async syncNow(options?: {
    from?: string;
    to?: string;
    onlyUserId?: string;
  }): Promise<{ synced: number; matched: number; unmatched: number }> {
    const g = globalThis as unknown as {
      __dreamdeskCallSyncInFlight?: Promise<{ synced: number; matched: number; unmatched: number }> | null;
    };
    const isCustomRange = Boolean(options?.from || options?.to || options?.onlyUserId);
    if (!isCustomRange && g.__dreamdeskCallSyncInFlight) {
      return g.__dreamdeskCallSyncInFlight;
    }

    const runPromise = this._syncNowImpl(options);
    if (!isCustomRange) {
      g.__dreamdeskCallSyncInFlight = runPromise;
    }
    try {
      return await runPromise;
    } finally {
      if (!isCustomRange && g.__dreamdeskCallSyncInFlight === runPromise) {
        g.__dreamdeskCallSyncInFlight = null;
      }
    }
  }

  private static async _syncNowImpl(options?: {
    from?: string;
    to?: string;
    onlyUserId?: string;
  }): Promise<{ synced: number; matched: number; unmatched: number }> {
    const cfg = this.getRawSettings();
    if (!cfg.company_key) {
      throw new Error("Linkmy X-Company-Key is not configured.");
    }

    const fromDate = options?.from || getIstDateString(-1);
    const toDate = options?.to || getIstDateString(0);

    // Chunk ranges > 30 days into 30-day windows to avoid Linkmy timeouts
    const startMs = new Date(`${fromDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${toDate}T00:00:00Z`).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs - startMs > 30 * 86400 * 1000) {
      let totalSynced = 0;
      let totalMatched = 0;
      let totalUnmatched = 0;
      let curMs = startMs;
      while (curMs <= endMs) {
        const chunkEndMs = Math.min(endMs, curMs + 29 * 86400 * 1000);
        const cFrom = new Date(curMs).toISOString().slice(0, 10);
        const cTo = new Date(chunkEndMs).toISOString().slice(0, 10);
        const res = await this._syncNowImpl({ from: cFrom, to: cTo, onlyUserId: options?.onlyUserId });
        totalSynced += res.synced;
        totalMatched += res.matched;
        totalUnmatched += res.unmatched;
        curMs = chunkEndMs + 86400 * 1000;
      }
      return { synced: totalSynced, matched: totalMatched, unmatched: totalUnmatched };
    }

    const db = getDatabase();

    const summary = await this.fetchReport(fromDate, toDate);
    const callers: any[] = Array.isArray(summary?.callers) ? summary.callers : [];
    if (!options?.onlyUserId && callers.length > 0) {
      this.detectAndNotifyCallerChanges(db, callers);
    }
    const mapRows = db.prepare("SELECT * FROM callsync_caller_map").all() as any[];
    const users = db.prepare("SELECT id, name FROM users").all() as { id: string; name: string }[];
    const userById = new Map(users.map((u) => [u.id, u.name]));
    const mapByCaller = new Map<number, string | null>(mapRows.map((m) => [Number(m.caller_id), m.user_id || null]));

    const leadIndex = this.buildLeadNumberIndex();
    const defaultCc = getDefaultCountryCode();

    let synced = 0;
    let matched = 0;
    let unmatched = 0;
    const touchedLeadIds = new Set<number>();

    const normalizedBatch: NormalizedCallInput[] = [];

    for (const c of callers) {
      const callerId = Number(c.caller_id);
      if (!callerId) continue;
      let mappedUserId = mapByCaller.get(callerId) || null;
      if (!mappedUserId && c.name) {
        const found = users.find((u) => u.name.trim().toLowerCase() === String(c.name).trim().toLowerCase());
        if (found) mappedUserId = found.id;
      }

      if (options?.onlyUserId && mappedUserId !== options.onlyUserId) {
        continue;
      }

      const detail = await this.fetchReport(fromDate, toDate, callerId).catch(() => null);
      const calls: any[] = Array.isArray(detail?.calls) ? detail.calls : [];
      const mappedUserName = mappedUserId ? userById.get(mappedUserId) || c.name : c.name;

      for (const call of calls) {
        const rawNumber = String(call?.contact_number || "").trim();
        if (!rawNumber) continue;
        const callTimeIst = String(call?.call_time_ist || "");
        const callType = String(call?.call_type || "outgoing").toLowerCase();
        const durationSec = Number(call?.duration_sec || 0);
        const ringSec = call?.ring_sec !== null && call?.ring_sec !== undefined ? Number(call.ring_sec) : null;
        const note = String(call?.note || "").trim();
        const attemptSummary = String(call?.attempt_summary || "").trim();
        const recordingUrl = call?.recording_url ? String(call.recording_url).trim() : null;
        const remoteCallId =
          call?.id !== null && call?.id !== undefined && Number.isFinite(Number(call.id))
            ? Number(call.id)
            : null;
        const contactName = call?.contact_name ? String(call.contact_name).trim() : null;
        const simLabel = call?.sim ? String(call.sim).trim() : null;
        const attemptsAfterMissed =
          call?.attempts_after_missed !== null &&
          call?.attempts_after_missed !== undefined &&
          Number.isFinite(Number(call.attempts_after_missed))
            ? Number(call.attempts_after_missed)
            : null;
        const neverAttended = call?.never_attended ? 1 : 0;
        const callbackAfterSec =
          call?.callback_after_sec !== null &&
          call?.callback_after_sec !== undefined &&
          Number.isFinite(Number(call.callback_after_sec))
            ? Number(call.callback_after_sec)
            : null;
        const callTimestampIso = parseIstToIso(callTimeIst);

        normalizedBatch.push({
          callerId,
          callerName: String(c.name || `Caller #${callerId}`),
          userId: mappedUserId,
          userName: mappedUserName || null,
          contactNumber: rawNumber,
          callType,
          callTimeIst,
          callTimestampIso,
          durationSec,
          ringSec,
          note,
          attemptSummary,
          recordingUrl,
          remoteCallId,
          contactName,
          simLabel,
          attemptsAfterMissed,
          neverAttended,
          callbackAfterSec,
        });
      }
    }

    const ingestRes = await this.ingestCalls(normalizedBatch, {
      source: "linkmy",
      updateSyncSettings: true,
      runAutoProcess: !options?.onlyUserId,
    });

    return {
      synced: ingestRes.synced,
      matched: ingestRes.matched,
      unmatched: ingestRes.unmatched,
    };
  }

  static async ingestCalls(
    calls: NormalizedCallInput[],
    options: {
      source: "linkmy" | "mobile_app";
      updateSyncSettings?: boolean;
      runAutoProcess?: boolean;
    }
  ): Promise<{
    synced: number;
    matched: number;
    unmatched: number;
    results: IngestCallResult[];
  }> {
    const db = getDatabase();
    const leadIndex = this.buildLeadNumberIndex();
    const defaultCc = getDefaultCountryCode();
    const leadMetaStmt = db.prepare("SELECT id, name, lead_code FROM leads WHERE id = ?");

    let synced = 0;
    let matched = 0;
    let unmatched = 0;
    const touchedLeadIds = new Set<number>();
    const results: IngestCallResult[] = [];
    const activitySource = options.source === "mobile_app" ? "mobile_callsync" : "linkmy_callsync";

    for (const item of calls) {
      const rawNumber = String(item.contactNumber || "").trim();
      if (!rawNumber) {
        results.push({
          client_call_id: item.clientCallId,
          call_hash: "",
          call_log_id: null,
          status: "skipped",
          lead_id: null,
          lead_name: null,
          lead_code: null,
        });
        continue;
      }

      const norm = normalizeAndValidatePhone(rawNumber, defaultCc);
      const phoneKey = norm.valid ? norm.local10 : rawNumber.replace(/[^0-9]/g, "").slice(-10);
      const phoneDigits = norm.valid ? norm.digits : rawNumber.replace(/[^0-9]/g, "");
      if (phoneKey.length < 7) {
        results.push({
          client_call_id: item.clientCallId,
          call_hash: "",
          call_log_id: null,
          status: "skipped",
          lead_id: null,
          lead_name: null,
          lead_code: null,
        });
        continue;
      }

      const callTimestampIso = item.callTimestampIso || new Date().toISOString();
      const callTimeIst = item.callTimeIst || formatUtcIsoToIstString(callTimestampIso);
      const callType = String(item.callType || "outgoing").toLowerCase();
      const durationSec = Math.max(0, Math.floor(Number(item.durationSec || 0)));
      const ringSec =
        item.ringSec !== null && item.ringSec !== undefined && Number.isFinite(Number(item.ringSec))
          ? Math.max(0, Math.floor(Number(item.ringSec)))
          : null;
      const callerId = Number.isFinite(Number(item.callerId)) ? Number(item.callerId) : 0;
      const callerName = item.callerName ? String(item.callerName).trim() : "";
      const mappedUserId = item.userId || null;
      const mappedUserName = item.userName || callerName || null;
      const note = String(item.note || "").trim();
      const attemptSummary = String(item.attemptSummary || "").trim();
      const recordingUrl = item.recordingUrl ? String(item.recordingUrl).trim() : null;
      const recordingStatus = recordingUrl
        ? "uploaded"
        : item.expectingRecording
        ? "pending"
        : "none";
      const recordingStorage = recordingUrl ? "remote" : "remote";

      const hashInput =
        options.source === "mobile_app"
          ? `mobile|${mappedUserId || ""}|${phoneKey}|${callTimestampIso}|${callType}|${durationSec}`
          : `${callerId}|${phoneKey}|${callTimeIst}|${callType}|${durationSec}`;
      const hash = crypto.createHash("sha256").update(hashInput).digest("hex");

      const alreadyExists = db
        .prepare("SELECT id, lead_id FROM callsync_logs WHERE call_hash = ?")
        .get(hash) as { id: number; lead_id: number | null } | undefined;
      if (alreadyExists) {
        const lRow = alreadyExists.lead_id
          ? (leadMetaStmt.get(alreadyExists.lead_id) as any)
          : null;
        results.push({
          client_call_id: item.clientCallId,
          call_hash: hash,
          call_log_id: alreadyExists.id,
          status: "duplicate",
          lead_id: alreadyExists.lead_id || null,
          lead_name: lRow?.name || null,
          lead_code: lRow?.lead_code || null,
        });
        continue;
      }

      const identityClauses: string[] = [];
      const identityParams: any[] = [];
      if (mappedUserId) {
        identityClauses.push("(user_id IS NOT NULL AND user_id = ?)");
        identityParams.push(mappedUserId);
      }
      if (callerName) {
        identityClauses.push("(LOWER(TRIM(caller_name)) = LOWER(TRIM(?)))");
        identityParams.push(callerName);
      }
      if (identityClauses.length > 0) {
        const crossDeviceDup = db
          .prepare(
            `SELECT id, lead_id FROM callsync_logs
             WHERE phone_digits = ?
               AND call_timestamp = ?
               AND call_type = ?
               AND duration_sec = ?
               AND (${identityClauses.join(" OR ")})
             LIMIT 1`
          )
          .get(phoneDigits, callTimestampIso, callType, durationSec, ...identityParams) as
          | { id: number; lead_id: number | null }
          | undefined;
        if (crossDeviceDup) {
          const lRow = crossDeviceDup.lead_id
            ? (leadMetaStmt.get(crossDeviceDup.lead_id) as any)
            : null;
          results.push({
            client_call_id: item.clientCallId,
            call_hash: hash,
            call_log_id: crossDeviceDup.id,
            status: "duplicate",
            lead_id: crossDeviceDup.lead_id || null,
            lead_name: lRow?.name || null,
            lead_code: lRow?.lead_code || null,
          });
          continue;
        }
      }

      const targets = this.resolveMatchingLeads(leadIndex, phoneKey, mappedUserId);

      if (targets.length === 0) {
        const insRes = db
          .prepare(
            `INSERT OR IGNORE INTO callsync_logs (
              call_hash, caller_id, caller_name, user_id, lead_id, matched_label,
              contact_number, phone_digits, call_type, call_time_ist, call_timestamp,
              duration_sec, ring_sec, note, attempt_summary, recording_url,
              remote_call_id, contact_name, sim_label, attempts_after_missed, never_attended, callback_after_sec,
              source, recording_status, recording_storage, device_id,
              metadata_json, geocoded_location, country_iso
            ) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            hash,
            callerId,
            callerName || null,
            mappedUserId,
            rawNumber,
            phoneDigits,
            callType,
            callTimeIst,
            callTimestampIso,
            durationSec,
            ringSec,
            note || null,
            attemptSummary || null,
            recordingUrl,
            item.remoteCallId ?? null,
            item.contactName || null,
            item.simLabel || null,
            item.attemptsAfterMissed ?? null,
            item.neverAttended ? 1 : 0,
            item.callbackAfterSec ?? null,
            options.source,
            recordingStatus,
            recordingStorage,
            item.deviceId || null,
            item.metadataJson || null,
            item.geocodedLocation || null,
            item.countryIso || null
          );
        const callLogId = insRes.changes > 0 ? Number(insRes.lastInsertRowid) || null : null;
        synced++;
        unmatched++;
        results.push({
          client_call_id: item.clientCallId,
          call_hash: hash,
          call_log_id: callLogId,
          status: "inserted",
          lead_id: null,
          lead_name: null,
          lead_code: null,
        });
      } else {
        const primaryTarget = targets[0];
        const insRes = db
          .prepare(
            `INSERT OR IGNORE INTO callsync_logs (
              call_hash, caller_id, caller_name, user_id, lead_id, matched_label,
              contact_number, phone_digits, call_type, call_time_ist, call_timestamp,
              duration_sec, ring_sec, note, attempt_summary, recording_url,
              remote_call_id, contact_name, sim_label, attempts_after_missed, never_attended, callback_after_sec,
              source, recording_status, recording_storage, device_id,
              metadata_json, geocoded_location, country_iso
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            hash,
            callerId,
            callerName || null,
            mappedUserId,
            primaryTarget.leadId,
            primaryTarget.label,
            rawNumber,
            phoneDigits,
            callType,
            callTimeIst,
            callTimestampIso,
            durationSec,
            ringSec,
            note || null,
            attemptSummary || null,
            recordingUrl,
            item.remoteCallId ?? null,
            item.contactName || null,
            item.simLabel || null,
            item.attemptsAfterMissed ?? null,
            item.neverAttended ? 1 : 0,
            item.callbackAfterSec ?? null,
            options.source,
            recordingStatus,
            recordingStorage,
            item.deviceId || null,
            item.metadataJson || null,
            item.geocodedLocation || null,
            item.countryIso || null
          );
        const callLogId = insRes.changes > 0 ? Number(insRes.lastInsertRowid) || null : null;

        for (const t of targets) {
          touchedLeadIds.add(t.leadId);
          this.insertCallTimelineActivity({
            leadId: t.leadId,
            callLogId,
            callType,
            durationSec,
            ringSec,
            contactNumber: rawNumber,
            matchedLabel: t.label,
            note,
            attemptSummary,
            recordingUrl,
            callerId,
            callerName: callerName || (options.source === "mobile_app" ? "Mobile User" : `Caller #${callerId}`),
            userId: mappedUserId,
            userName: mappedUserName,
            callTimestampIso,
            source: activitySource,
            simLabel: item.simLabel || null,
            isBackfill: Boolean(item.isBackfill),
          });
        }
        const lRow = leadMetaStmt.get(primaryTarget.leadId) as any;
        synced++;
        matched++;
        results.push({
          client_call_id: item.clientCallId,
          call_hash: hash,
          call_log_id: callLogId,
          status: "inserted",
          lead_id: primaryTarget.leadId,
          lead_name: lRow?.name || null,
          lead_code: lRow?.lead_code || null,
        });
      }
    }

    const relinked = this.relinkUnmatchedCalls();
    matched += relinked;

    if (options.updateSyncSettings !== false) {
      db.prepare(
        `UPDATE callsync_settings
         SET last_synced_at = CURRENT_TIMESTAMP,
             last_sync_status = ?,
             last_sync_count = ?
         WHERE id = 1`
      ).run(`Synced ${synced} (${matched} matched, ${unmatched} unmatched)`, synced);
    }

    if (synced > 0 || relinked > 0) {
      SyncService.publish("system", "callsync_updated");
      for (const leadId of touchedLeadIds) {
        SyncService.publish("lead_updated", "call_synced", {
          entityId: leadId,
          data: { source: options.source },
        });
      }
    }

    this.reconcileAllPendingDispositions();
    await this.resolveActiveCallWatches();
    if (touchedLeadIds.size > 0) {
      try {
        ScoringService.recalculateLeads(Array.from(touchedLeadIds));
      } catch {
        // non-blocking
      }
    }
    if (options.runAutoProcess !== false) {
      this.autoProcessUnloggedCalls();
    }

    return { synced, matched, unmatched, results };
  }

  static attachRecordingToCall(params: {
    callLogId: number;
    recordingUrl: string;
    storage: "local" | "gdrive";
    localRelPath?: string | null;
    gdriveFileId?: string | null;
    mimeType?: string | null;
  }) {
    const db = getDatabase();
    db.prepare(
      `UPDATE callsync_logs
       SET recording_url = ?,
           recording_status = 'uploaded',
           recording_storage = ?,
           recording_local_path = ?,
           recording_gdrive_file_id = ?,
           recording_mime = ?
       WHERE id = ?`
    ).run(
      params.recordingUrl,
      params.storage,
      params.localRelPath || null,
      params.gdriveFileId || null,
      params.mimeType || null,
      params.callLogId
    );

    const callRow = db
      .prepare("SELECT lead_id FROM callsync_logs WHERE id = ?")
      .get(params.callLogId) as { lead_id: number | null } | undefined;

    if (callRow?.lead_id) {
      const acts = db
        .prepare(
          "SELECT id, metadata FROM lead_activities WHERE lead_id = ? AND activity_type = 'call'"
        )
        .all(callRow.lead_id) as { id: number; metadata: string | null }[];

      const updAct = db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?");
      for (const act of acts) {
        if (!act.metadata) continue;
        try {
          const meta = JSON.parse(act.metadata);
          if (Number(meta?.call_log_id) === Number(params.callLogId)) {
            meta.recording_url = params.recordingUrl;
            updAct.run(JSON.stringify(meta), act.id);
          }
        } catch {
          // ignore malformed metadata
        }
      }
    }

    SyncService.publish("system", "callsync_updated");
    if (callRow?.lead_id) {
      SyncService.publish("lead_updated", "call_recording_attached", {
        entityId: callRow.lead_id,
      });
    }
  }

  static upsertMobileDeviceHeartbeat(userId: string, device: MobileDeviceHeartbeatInput) {
    const deviceId = String(device?.device_id || "").trim();
    if (!deviceId) return;
    const db = getDatabase();

    db.prepare(
      `INSERT INTO mobile_sync_devices (
        user_id, device_id, device_model, android_version, app_version,
        work_sim_slot, work_sim_label, recording_enabled, recording_folder_configured,
        battery_exempt, pending_calls_count, pending_recordings_count,
        last_sync_at, last_call_at, last_error,
        backfill_status, backfill_total, backfill_done, backfill_oldest_at, backfill_newest_at,
        skipped_sim_count, last_skipped_account_id,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, device_id) DO UPDATE SET
        device_model = COALESCE(excluded.device_model, mobile_sync_devices.device_model),
        android_version = COALESCE(excluded.android_version, mobile_sync_devices.android_version),
        app_version = COALESCE(excluded.app_version, mobile_sync_devices.app_version),
        work_sim_slot = COALESCE(excluded.work_sim_slot, mobile_sync_devices.work_sim_slot),
        work_sim_label = COALESCE(excluded.work_sim_label, mobile_sync_devices.work_sim_label),
        recording_enabled = excluded.recording_enabled,
        recording_folder_configured = excluded.recording_folder_configured,
        battery_exempt = excluded.battery_exempt,
        pending_calls_count = excluded.pending_calls_count,
        pending_recordings_count = excluded.pending_recordings_count,
        last_sync_at = CURRENT_TIMESTAMP,
        last_call_at = COALESCE(excluded.last_call_at, mobile_sync_devices.last_call_at),
        last_error = excluded.last_error,
        backfill_status = COALESCE(excluded.backfill_status, mobile_sync_devices.backfill_status),
        backfill_total = CASE WHEN excluded.backfill_total > 0 THEN excluded.backfill_total ELSE mobile_sync_devices.backfill_total END,
        backfill_done = CASE WHEN excluded.backfill_done > 0 THEN excluded.backfill_done ELSE mobile_sync_devices.backfill_done END,
        backfill_oldest_at = COALESCE(excluded.backfill_oldest_at, mobile_sync_devices.backfill_oldest_at),
        backfill_newest_at = COALESCE(excluded.backfill_newest_at, mobile_sync_devices.backfill_newest_at),
        skipped_sim_count = excluded.skipped_sim_count,
        last_skipped_account_id = COALESCE(excluded.last_skipped_account_id, mobile_sync_devices.last_skipped_account_id),
        updated_at = CURRENT_TIMESTAMP`
    ).run(
      userId,
      deviceId,
      device.device_model || null,
      device.android_version || null,
      device.app_version || null,
      device.work_sim_slot !== undefined && device.work_sim_slot !== null
        ? Number(device.work_sim_slot)
        : null,
      device.work_sim_label || null,
      device.recording_enabled ? 1 : 0,
      device.recording_folder_configured ? 1 : 0,
      device.battery_exempt ? 1 : 0,
      Math.max(0, Number(device.pending_calls_count || 0)),
      Math.max(0, Number(device.pending_recordings_count || 0)),
      device.last_call_at || null,
      device.last_error || null,
      device.backfill_status || null,
      Math.max(0, Number(device.backfill_total || 0)),
      Math.max(0, Number(device.backfill_done || 0)),
      device.backfill_oldest_at || null,
      device.backfill_newest_at || null,
      Math.max(0, Number(device.skipped_sim_count || 0)),
      device.last_skipped_account_id || null
    );
  }

  static listMobileSyncDevices() {
    const db = getDatabase();
    const rows = db
      .prepare(
        `SELECT d.*, u.name AS user_name, u.email AS user_email, u.role AS user_role
         FROM mobile_sync_devices d
         LEFT JOIN users u ON d.user_id = u.id
         ORDER BY d.last_sync_at DESC`
      )
      .all() as any[];

    const pendingDriveRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM callsync_logs
         WHERE recording_storage = 'local' AND recording_local_path IS NOT NULL`
      )
      .get() as { cnt: number } | undefined;

    const now = Date.now();
    const devices = rows.map((r) => {
      const lastMs = parseUtcMs(r.last_sync_at);
      const isOnline = !Number.isNaN(lastMs) && now - lastMs < 20 * 60 * 1000;
      const recording_enabled = Boolean(r.recording_enabled);
      const recording_folder_configured = Boolean(r.recording_folder_configured);
      const battery_exempt = Boolean(r.battery_exempt);
      const needs_fix = Boolean(!battery_exempt || (recording_enabled && !recording_folder_configured) || r.last_error);
      return {
        ...r,
        recording_enabled,
        recording_folder_configured,
        battery_exempt,
        is_online: isOnline,
        needs_fix,
      };
    });

    const summary = {
      total_count: devices.length,
      online_count: devices.filter((d) => d.is_online).length,
      needs_fix_count: devices.filter((d) => d.needs_fix).length,
      total_pending_calls: devices.reduce((acc, d) => acc + Number(d.pending_calls_count || 0), 0),
      total_pending_recordings: devices.reduce((acc, d) => acc + Number(d.pending_recordings_count || 0), 0),
    };

    return {
      devices,
      summary,
      pending_drive_uploads: Number(pendingDriveRow?.cnt || 0),
    };
  }

  static getActiveWatchForLead(leadId: number, userId?: string): any | null {
    const db = getDatabase();
    const nowIso = new Date().toISOString();
    // Expire stale waiting watches for this lead first
    db.prepare(
      `UPDATE call_log_watches
       SET status = 'expired', resolved_at = CURRENT_TIMESTAMP
       WHERE lead_id = ? AND status = 'waiting' AND expires_at <= ?`
    ).run(leadId, nowIso);

    const row = userId
      ? db
          .prepare(
            `SELECT * FROM call_log_watches
             WHERE lead_id = ? AND user_id = ? AND status = 'waiting'
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(leadId, userId)
      : db
          .prepare(
            `SELECT * FROM call_log_watches
             WHERE lead_id = ? AND status = 'waiting'
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(leadId);
    if (row) {
      this.ensureActiveWatchPoller();
    }
    return row || null;
  }

  static getRecentResolvedWatchForLead(leadId: number, userId?: string): any {
    const db = getDatabase();
    const row = userId
      ? db
          .prepare(
            `SELECT * FROM call_log_watches
             WHERE lead_id = ? AND user_id = ? AND status IN ('matched_unreachable', 'matched_connected', 'expired')
             ORDER BY resolved_at DESC LIMIT 1`
          )
          .get(leadId, userId)
      : db
          .prepare(
            `SELECT * FROM call_log_watches
             WHERE lead_id = ? AND status IN ('matched_unreachable', 'matched_connected', 'expired')
             ORDER BY resolved_at DESC LIMIT 1`
          )
          .get(leadId);
    return row || null;
  }

  static getAutoDispositionRules(
    includeBroken = false,
    dbParam?: ReturnType<typeof getDatabase>
  ): CallSyncAutoDispositionRule[] {
    const db = dbParam || getDatabase();
    let row = db
      .prepare("SELECT config FROM crm_policies WHERE id = 'callsync_auto_disposition'")
      .get() as { config: string } | undefined;

    if (!row) {
      const existingRnr = db
        .prepare("SELECT id FROM dispositions WHERE code = 'RNR' OR id = 'disp_rnr' LIMIT 1")
        .get() as { id: string } | undefined;

      const seededRules: CallSyncAutoDispositionRule[] = existingRnr
        ? [
            {
              id: "rule_auto_rnr_default",
              name: "Auto-RNR on Unanswered Outbound (0s)",
              enabled: true,
              direction: "outbound",
              duration_op: "eq_zero",
              duration_min_sec: 0,
              duration_max_sec: 0,
              ring_min_sec: null,
              ring_max_sec: null,
              disposition_id: existingRnr.id,
              sub_disposition_id: null,
              mark_unreachable: true,
              priority: 1,
            },
          ]
        : [];

      const configStr = JSON.stringify({ rules: seededRules });
      db.prepare(
        `INSERT OR IGNORE INTO crm_policies (id, name, description, policy_type, is_enabled, config)
         VALUES ('callsync_auto_disposition', 'CallSync Auto-Disposition Rules', 'Rules mapping synced call logs to CRM dispositions', 'callsync_auto_disposition', 1, ?)`
      ).run(configStr);

      row = { config: configStr };
    }

    let rules: CallSyncAutoDispositionRule[] = [];
    try {
      const parsed = JSON.parse(row.config || "{}");
      if (Array.isArray(parsed?.rules)) {
        rules = parsed.rules;
      }
    } catch {
      rules = [];
    }

    rules.sort((a, b) => Number(a.priority || 0) - Number(b.priority || 0));

    if (!includeBroken) {
      const activeDisps = db
        .prepare("SELECT id FROM dispositions WHERE is_active = 1")
        .all() as { id: string }[];
      const validActiveDispositionIds = new Set(activeDisps.map((d) => d.id));
      rules = rules.filter(
        (rule) =>
          Boolean(rule.enabled) &&
          Boolean(rule.disposition_id) &&
          validActiveDispositionIds.has(rule.disposition_id)
      );
    }

    return rules;
  }

  private static getFallbackUnreachableDisposition(
    db: ReturnType<typeof getDatabase>
  ): { id: string; name: string; sub_disposition_id?: string | null } | null {
    const enabledRules = this.getAutoDispositionRules(false, db);
    const unreachRule = enabledRules.find((r) => r.mark_unreachable);
    if (unreachRule) {
      const disp = db
        .prepare("SELECT id, name FROM dispositions WHERE id = ? AND is_active = 1 LIMIT 1")
        .get(unreachRule.disposition_id) as { id: string; name: string } | undefined;
      if (disp) {
        return {
          id: disp.id,
          name: disp.name,
          sub_disposition_id: unreachRule.sub_disposition_id || null,
        };
      }
    }

    const rnrDisp = db
      .prepare("SELECT id, name FROM dispositions WHERE code = 'RNR' OR id = 'disp_rnr' LIMIT 1")
      .get() as { id: string; name: string } | undefined;
    return rnrDisp ? { id: rnrDisp.id, name: rnrDisp.name, sub_disposition_id: null } : null;
  }

  private static matchesAutoRule(
    rule: CallSyncAutoDispositionRule,
    cs: { call_type: string; duration_sec: number; ring_sec?: number | null }
  ): boolean {
    const dir = classifyCallDirection(cs.call_type);
    if (rule.direction !== "any" && dir !== rule.direction) {
      return false;
    }

    const dur = Number(cs.duration_sec || 0);
    if (rule.duration_op === "eq_zero") {
      if (dur !== 0) return false;
    } else if (rule.duration_op === "lt") {
      const bound =
        Number(rule.duration_max_sec || 0) > 0
          ? Number(rule.duration_max_sec)
          : Number(rule.duration_min_sec || 0);
      if (!(dur < bound)) return false;
    } else if (rule.duration_op === "gte") {
      if (!(dur >= Number(rule.duration_min_sec || 0))) return false;
    } else if (rule.duration_op === "between") {
      const minSec = Number(rule.duration_min_sec || 0);
      const maxSec = Number(rule.duration_max_sec || 0);
      if (!(dur >= minSec && dur <= maxSec)) return false;
    }

    if (rule.ring_min_sec !== null && rule.ring_min_sec !== undefined) {
      if (cs.ring_sec === null || cs.ring_sec === undefined || Number(cs.ring_sec) < Number(rule.ring_min_sec)) {
        return false;
      }
    }
    if (rule.ring_max_sec !== null && rule.ring_max_sec !== undefined) {
      if (cs.ring_sec === null || cs.ring_sec === undefined || Number(cs.ring_sec) > Number(rule.ring_max_sec)) {
        return false;
      }
    }

    return true;
  }

  static createCallWatch(leadId: number, user: User, durationMinutes = 10): any {
    const db = getDatabase();
    const mins = durationMinutes === 5 ? 5 : 10;
    const existing = this.getActiveWatchForLead(leadId, user.id);
    if (existing) {
      this.ensureActiveWatchPoller();
      return existing;
    }

    const lead = db
      .prepare("SELECT id, phone, alternate_contacts FROM leads WHERE id = ?")
      .get(leadId) as { id: number; phone?: string | null; alternate_contacts?: string | null } | undefined;
    if (!lead) {
      throw new Error(`Lead #${leadId} not found.`);
    }

    const cc = getDefaultCountryCode();
    const phoneSet = new Set<string>();
    const addPhone = (raw?: string | null) => {
      if (!raw) return;
      const norm = normalizeAndValidatePhone(raw, cc);
      if (norm.local10) phoneSet.add(norm.local10);
      else if (norm.digits) phoneSet.add(norm.digits.slice(-10));
    };

    addPhone(lead.phone);
    if (lead.alternate_contacts) {
      try {
        const parsed = JSON.parse(lead.alternate_contacts);
        if (Array.isArray(parsed)) {
          for (const c of parsed) {
            addPhone(typeof c === "string" ? c : c?.phone);
          }
        }
      } catch {}
    }

    const id = `cw_${crypto.randomBytes(6).toString("hex")}`;
    const createdAtIso = new Date().toISOString();
    const expiresAtIso = new Date(Date.now() + mins * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO call_log_watches (id, lead_id, user_id, watched_phones, status, expires_at, created_at)
       VALUES (?, ?, ?, ?, 'waiting', ?, ?)`
    ).run(id, leadId, user.id, JSON.stringify(Array.from(phoneSet)), expiresAtIso, createdAtIso);

    this.ensureActiveWatchPoller();
    SyncService.publish("lead_updated", "call_watch_started", { entityId: leadId, userId: user.id });
    return db.prepare("SELECT * FROM call_log_watches WHERE id = ?").get(id);
  }

  static cancelCallWatch(leadId: number, userId: string): boolean {
    const db = getDatabase();
    const res = db
      .prepare(
        `UPDATE call_log_watches
         SET status = 'cancelled', resolved_at = CURRENT_TIMESTAMP
         WHERE lead_id = ? AND user_id = ? AND status = 'waiting'`
      )
      .run(leadId, userId);
    if (res.changes > 0) {
      SyncService.publish("lead_updated", "call_watch_cancelled", { entityId: leadId, userId });
    }
    return res.changes > 0;
  }

  static ensureActiveWatchPoller(): void {
    const g = globalThis as unknown as { __dreamdeskCallWatchTimer?: NodeJS.Timeout | null };
    if (g.__dreamdeskCallWatchTimer) return;

    g.__dreamdeskCallWatchTimer = setInterval(async () => {
      try {
        const db = getDatabase();
        const nowIso = new Date().toISOString();
        const activeCount = db
          .prepare("SELECT COUNT(*) as c FROM call_log_watches WHERE status = 'waiting' AND expires_at > ?")
          .get(nowIso) as { c: number };

        if (!activeCount || activeCount.c === 0) {
          await this.resolveActiveCallWatches();
          if (g.__dreamdeskCallWatchTimer) {
            clearInterval(g.__dreamdeskCallWatchTimer);
            g.__dreamdeskCallWatchTimer = null;
          }
          return;
        }

        const cfg = this.getRawSettings();
        if (cfg.company_key) {
          await this.syncNow();
        } else {
          await this.resolveActiveCallWatches();
        }
      } catch (err) {
        console.warn("[CallWatchPoller] tick error:", err);
      }
    }, 30_000);
    g.__dreamdeskCallWatchTimer.unref?.();
  }

  static async resolveActiveCallWatches(): Promise<number> {
    const db = getDatabase();
    const nowIso = new Date().toISOString();

    // 1. Expire timed-out watches cleanly (0 fake attempts, 0 cooldown)
    const expiredRows = db
      .prepare("SELECT id, lead_id, user_id FROM call_log_watches WHERE status = 'waiting' AND expires_at <= ?")
      .all(nowIso) as { id: string; lead_id: number; user_id: string }[];

    if (expiredRows.length > 0) {
      const expireStmt = db.prepare(
        "UPDATE call_log_watches SET status = 'expired', resolved_at = CURRENT_TIMESTAMP WHERE id = ?"
      );
      for (const ex of expiredRows) {
        expireStmt.run(ex.id);
        SyncService.publish("lead_updated", "call_watch_expired", { entityId: ex.lead_id, userId: ex.user_id });
      }
    }

    // 2. Check remaining active waiting watches against callsync_logs
    const activeWatches = db
      .prepare("SELECT * FROM call_log_watches WHERE status = 'waiting' AND expires_at > ? ORDER BY created_at ASC")
      .all(nowIso) as {
      id: string;
      lead_id: number;
      user_id: string;
      watched_phones: string;
      created_at: string;
    }[];

    if (activeWatches.length === 0) return 0;

    let resolvedCount = 0;
    const { LeadsService } = await import("@/lib/services/leadsService");
    const rnrDisp = this.getFallbackUnreachableDisposition(db);

    for (const w of activeWatches) {
      let phones: string[] = [];
      try {
        phones = JSON.parse(w.watched_phones || "[]");
      } catch {}

      const windowStartMs = parseUtcMs(w.created_at) - 5 * 60_000;
      const windowStartIso = Number.isNaN(windowStartMs)
        ? new Date(Date.now() - 11 * 60 * 1000).toISOString()
        : new Date(windowStartMs).toISOString();

      // Match by lead_id OR any watched 10-digit phone number
      const candidates = db
        .prepare(
          `SELECT id, lead_id, phone_digits, call_type, duration_sec, call_timestamp
           FROM callsync_logs
           WHERE call_timestamp >= ?
             AND (lead_id = ? OR substr(phone_digits, -10) IN (${phones.length > 0 ? phones.map(() => "?").join(",") : "''"}))
           ORDER BY call_timestamp DESC LIMIT 10`
        )
        .all(windowStartIso, w.lead_id, ...phones) as {
        id: number;
        lead_id: number | null;
        phone_digits: string;
        call_type: string;
        duration_sec: number;
        call_timestamp: string;
      }[];

      // Skip calls already claimed by a lead_activity
      const unclaimed = candidates.filter((c) => {
        const claimed = db
          .prepare(
            `SELECT 1 FROM lead_activities
             WHERE lead_id = ? AND activity_type IN ('disposition', 'call_attempt')
               AND metadata LIKE ? LIMIT 1`
          )
          .get(w.lead_id, `%"call_log_id":${c.id}%`);
        return !claimed;
      });

      // Prefer any connected call (>= MIN_CONNECTED_SEC) over unanswered/short-drop calls
      const matchedCall =
        unclaimed.find((c) => Number(c.duration_sec || 0) >= this.MIN_CONNECTED_SEC) ||
        unclaimed[0];

      if (!matchedCall) continue;

      const watchUser = db
        .prepare("SELECT id, name, email, role, status, avatar_color FROM users WHERE id = ?")
        .get(w.user_id) as User | undefined;

      const dur = Number(matchedCall.duration_sec || 0);
      if (dur < this.MIN_CONNECTED_SEC) {
        if (rnrDisp) {
          // Unanswered / 0..4s call -> auto-log Unreachable (RNR)
          LeadsService.updateLeadDisposition(
            w.lead_id,
            rnrDisp.id,
            `Auto-logged from CallSync (${matchedCall.call_type}, ${dur}s)`,
            null,
            undefined,
            rnrDisp.sub_disposition_id || null,
            watchUser || null,
            "unreachable"
          );

          const latestDisp = db
            .prepare(
              `SELECT id, metadata FROM lead_activities
               WHERE lead_id = ? AND activity_type IN ('disposition', 'call_attempt')
               ORDER BY id DESC LIMIT 1`
            )
            .get(w.lead_id) as { id: number; metadata?: string | null } | undefined;
          if (latestDisp) {
            let meta: Record<string, any> = {};
            try {
              meta = latestDisp.metadata ? JSON.parse(latestDisp.metadata) : {};
            } catch {}
            meta.call_verified = true;
            meta.call_log_id = matchedCall.id;
            meta.call_source = "callsync";
            meta.auto_logged_from_watch = true;
            db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(
              JSON.stringify(meta),
              latestDisp.id
            );
          }
        }

        db.prepare(
          "UPDATE call_log_watches SET status = 'matched_unreachable', matched_call_id = ?, resolved_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).run(matchedCall.id, w.id);
      } else {
        // Connected >= 5s call -> update status to Contacted (if New) & notify caller for final outcome
        const leadRow = db.prepare("SELECT status, name FROM leads WHERE id = ?").get(w.lead_id) as
          | { status: string; name?: string | null }
          | undefined;
        if (leadRow && leadRow.status === "New") {
          db.prepare(
            "UPDATE leads SET status = 'Contacted', call_outcome = 'answered', cooldown_until = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
          ).run(w.lead_id);
          db.prepare(
            `INSERT INTO lead_activities (lead_id, activity_type, title, description, old_value, new_value, metadata, performed_by_id, performed_by_name)
             VALUES (?, 'stage_change', 'Stage Changed: New → Contacted', ?, 'New', 'Contacted', ?, ?, ?)`
          ).run(
            w.lead_id,
            `Auto-updated after synced connected call (${dur}s). Please select final disposition.`,
            JSON.stringify({ call_log_id: matchedCall.id, call_verified: true, auto_logged_from_watch: true }),
            watchUser?.id || null,
            watchUser?.name || "CallSync Watch"
          );
        }

        try {
          PushNotificationService.sendToUser(w.user_id, {
            title: "Connected Call Synced",
            body: `${leadRow?.name || `Lead #${w.lead_id}`} connected (${dur}s). Pick final disposition.`,
            data: { leadId: w.lead_id, callLogId: matchedCall.id },
          });
        } catch {}

        db.prepare(
          "UPDATE call_log_watches SET status = 'matched_connected', matched_call_id = ?, resolved_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).run(matchedCall.id, w.id);
      }

      resolvedCount++;
      SyncService.publish("lead_updated", "call_watch_resolved", { entityId: w.lead_id, userId: w.user_id });
    }

    return resolvedCount;
  }

  /**
   * Matches any existing unmatched callsync_logs (lead_id IS NULL) against current leads.
   * Safe and fast to call after lead uploads/imports, manual lead creation, or CallSync sync.
   */
  static relinkUnmatchedCalls(leadIds?: number[]): number {
    const leadIndex = this.buildLeadNumberIndex(leadIds);
    if (leadIndex.size === 0) return 0;

    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();
    const unmatchedRows = db
      .prepare(
        `SELECT cs.id, cs.contact_number, cs.phone_digits, cs.user_id, ccm.user_id AS mapped_user_id
         FROM callsync_logs cs
         LEFT JOIN callsync_caller_map ccm ON ccm.caller_id = cs.caller_id
         WHERE cs.lead_id IS NULL`
      )
      .all() as Array<{
        id: number;
        contact_number: string;
        phone_digits: string;
        user_id: string | null;
        mapped_user_id: string | null;
      }>;

    if (unmatchedRows.length === 0) return 0;

    const updateStmt = db.prepare(
      `UPDATE callsync_logs
       SET lead_id = ?, matched_label = ?, user_id = COALESCE(user_id, ?)
       WHERE id = ?`
    );

    let relinked = 0;
    const relinkedLeadIds = new Set<number>();
    db.transaction(() => {
      for (const row of unmatchedRows) {
        const raw = row.contact_number || row.phone_digits || "";
        const norm = normalizeAndValidatePhone(raw, defaultCc);
        const phoneKey = norm.valid ? norm.local10 : String(row.phone_digits || raw).replace(/[^0-9]/g, "").slice(-10);
        if (phoneKey.length < 7) continue;

        const effectiveUserId = row.user_id || row.mapped_user_id || null;
        const targets = this.resolveMatchingLeads(leadIndex, phoneKey, effectiveUserId);
        if (targets.length === 0) continue;

        const primary = targets[0];
        updateStmt.run(primary.leadId, primary.label, effectiveUserId, row.id);
        relinkedLeadIds.add(primary.leadId);
        relinked++;
      }
    })();

    if (relinked > 0) {
      try {
        ScoringService.recalculateLeads(Array.from(relinkedLeadIds));
      } catch {
        // non-blocking
      }
      SyncService.publish("system", "callsync_updated");
      for (const leadId of relinkedLeadIds) {
        SyncService.publish("lead_updated", "call_relinked", { entityId: leadId });
      }
    }
    return relinked;
  }

  private static computeVerificationFlag(isUnreachable: boolean, durationSec: number):
    | null
    | "mismatch_unanswered"
    | "mismatch_short_call"
    | "mismatch_connected_rnr" {
    const dur = Number(durationSec || 0);
    if (!isUnreachable) {
      if (dur === 0) return "mismatch_unanswered";
      if (dur < this.MIN_CONNECTED_SEC) return "mismatch_short_call";
      return null;
    }
    if (dur >= this.MIN_CONNECTED_SEC) return "mismatch_connected_rnr";
    return null;
  }

  private static backfillCallActivityLink(db: ReturnType<typeof getDatabase>, leadId: number, callTimestamp: string, callId: number) {
    const callAct = db
      .prepare(
        `SELECT id, metadata FROM lead_activities
         WHERE lead_id = ? AND activity_type = 'call' AND created_at = ?
         ORDER BY id DESC LIMIT 1`
      )
      .get(leadId, callTimestamp) as { id: number; metadata?: string | null } | undefined;
    if (callAct) {
      let cMeta: Record<string, any> = {};
      try {
        cMeta = callAct.metadata ? JSON.parse(callAct.metadata) : {};
      } catch {}
      if (!cMeta.call_log_id) {
        cMeta.call_log_id = callId;
        db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(
          JSON.stringify(cMeta),
          callAct.id
        );
      }
    }
  }

  /**
   * Reconciles dispositions against callsync_logs using a ±20 minute match window
   * and a 15 minute sync grace period for mobile CallSync upload delay.
   */
  static reconcileDispositionsForLead(leadId: number) {
    const db = getDatabase();
    const disps = db
      .prepare(
        `SELECT id, activity_type, performed_by_id, metadata, created_at FROM lead_activities
         WHERE lead_id = ? AND activity_type IN ('disposition', 'call_attempt')
         ORDER BY id DESC LIMIT 30`
      )
      .all(leadId) as {
      id: number;
      activity_type: string;
      performed_by_id?: string | null;
      metadata?: string | null;
      created_at: string;
    }[];

    const calls = db
      .prepare(`SELECT id, user_id, duration_sec, call_timestamp FROM callsync_logs WHERE lead_id = ?`)
      .all(leadId) as {
      id: number;
      user_id?: string | null;
      duration_sec: number;
      call_timestamp: string;
    }[];

    const nowMs = Date.now();

    // Track already-claimed call_log_ids so two outcomes don't claim the same call
    const claimedCallIds = new Set<number>();
    for (const d of disps) {
      if (!d.metadata) continue;
      try {
        const m = JSON.parse(d.metadata);
        if (m.call_log_id) claimedCallIds.add(Number(m.call_log_id));
      } catch {}
    }

    for (const d of disps) {
      let meta: Record<string, any> = {};
      try {
        meta = d.metadata ? JSON.parse(d.metadata) : {};
      } catch {}
      if (meta.call_verified === "exempt") continue;

      const dispMs = parseUtcMs(d.created_at);
      if (Number.isNaN(dispMs)) continue;

      const isUnreachable = d.activity_type === "call_attempt" || meta.is_unreachable === true;

      // Allow upgrading provisional 0..4s links when an unlogged >=5s call arrives in [dispMs - 5m, dispMs + 2m]
      if (meta.call_verified === true && meta.call_log_id) {
        const isProvisionalMismatch =
          !isUnreachable &&
          (meta.verification_flag === "mismatch_unanswered" || meta.verification_flag === "mismatch_short_call");
        if (!isProvisionalMismatch) continue;

        let upgradeCall: (typeof calls)[number] | undefined;
        let upgradeScore = -Infinity;
        for (const c of calls) {
          if (claimedCallIds.has(Number(c.id))) continue;
          if (Number(c.duration_sec || 0) < this.MIN_CONNECTED_SEC) continue;
          const cMs = parseUtcMs(c.call_timestamp);
          if (Number.isNaN(cMs)) continue;
          if (cMs < dispMs - 5 * 60 * 1000 || cMs > dispMs + 2 * 60 * 1000) continue;

          let score = -(Math.abs(cMs - dispMs) / 60000);
          if (c.user_id && d.performed_by_id && c.user_id === d.performed_by_id) score += 50;
          if (score > upgradeScore) {
            upgradeScore = score;
            upgradeCall = c;
          }
        }

        if (upgradeCall) {
          claimedCallIds.delete(Number(meta.call_log_id));
          claimedCallIds.add(Number(upgradeCall.id));
          meta.call_log_id = upgradeCall.id;
          meta.call_verified = true;
          meta.verification_flag = null;
          db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(JSON.stringify(meta), d.id);
          this.backfillCallActivityLink(db, leadId, upgradeCall.call_timestamp, upgradeCall.id);
        }
        continue;
      }

      const explicitMatch = meta.call_log_id
        ? calls.find((c) => Number(c.id) === Number(meta.call_log_id))
        : undefined;
      let match = explicitMatch;
      if (!match) {
        let bestScore = -Infinity;
        for (const c of calls) {
          if (claimedCallIds.has(Number(c.id))) continue;
          const cMs = parseUtcMs(c.call_timestamp);
          if (Number.isNaN(cMs)) continue;
          const diffMs = Math.abs(cMs - dispMs);
          if (diffMs > this.MATCH_WINDOW_MS) continue;

          let score = -(diffMs / 60000); // -1 pt per minute
          if (c.user_id && d.performed_by_id && c.user_id === d.performed_by_id) {
            score += 50;
          }
          const dur = Number(c.duration_sec || 0);
          if (isUnreachable) {
            if (dur === 0) score += 35;
            else if (dur < this.MIN_CONNECTED_SEC) score += 20;
            else score -= 10;
          } else {
            if (dur >= this.MIN_CONNECTED_SEC) score += 40;
            else if (dur > 0) score += 10;
            else score -= 10;
          }
          if (cMs <= dispMs + 2 * 60 * 1000) {
            score += 15;
          }
          if (score > bestScore) {
            bestScore = score;
            match = c;
          }
        }
      }

      if (match) {
        claimedCallIds.add(Number(match.id));
        meta.call_verified = true;
        meta.call_log_id = match.id;
        meta.verification_flag = this.computeVerificationFlag(isUnreachable, match.duration_sec);
        db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(JSON.stringify(meta), d.id);
        this.backfillCallActivityLink(db, leadId, match.call_timestamp, match.id);
      } else if (nowMs - dispMs > this.SYNC_GRACE_MS && (meta.call_verified === "pending" || meta.call_verified === undefined)) {
        meta.call_verified = false;
        const policy = getRetryAndGuardrailPolicy(db);
        const autoRollback = policy.autoRollbackUnverified;

        if (autoRollback && d.activity_type === "call_attempt" && !meta.rolled_back) {
          meta.rolled_back = true;
          const prevStatus = typeof meta.previous_status === "string" && meta.previous_status ? meta.previous_status : "New";
          db.prepare(
            `UPDATE leads
             SET attempt_count = MAX(0, COALESCE(attempt_count, 0) - 1),
                 cooldown_until = NULL,
                 status = CASE WHEN status = ? THEN ? ELSE status END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`
          ).run(policy.exhausted_status, prevStatus, leadId);
          db.prepare(
            `INSERT INTO lead_activities (
               lead_id, activity_type, title, description, old_value, new_value, performed_by_name
             ) VALUES (?, 'stage_change', 'Unverified Attempt Rolled Back', ?, 'Unverified', ?, 'CallSync Guardrail')`
          ).run(
            leadId,
            `Attempt #${meta.attempt_count ?? "?"} had no matching CallSync log after ${Math.round(this.SYNC_GRACE_MS / 60000)}m and was automatically rolled back.`,
            prevStatus
          );
        }
        db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(JSON.stringify(meta), d.id);
      }
    }
  }

  static reconcileAllPendingDispositions() {
    const db = getDatabase();
    const rows = db
      .prepare(
        `SELECT lead_id FROM lead_activities
         WHERE activity_type IN ('disposition', 'call_attempt')
           AND (
             metadata IS NULL
             OR (
               metadata NOT LIKE '%"call_verified":"exempt"%'
               AND metadata NOT LIKE '%"call_verified":false%'
             )
           )
           AND (
             metadata IS NULL
             OR metadata NOT LIKE '%"call_log_id":%'
             OR metadata LIKE '%"call_verified":"pending"%'
             OR metadata LIKE '%"verification_flag":"mismatch_unanswered"%'
             OR metadata LIKE '%"verification_flag":"mismatch_short_call"%'
           )
         GROUP BY lead_id
         ORDER BY MAX(id) DESC
         LIMIT 200`
      )
      .all() as { lead_id: number }[];
    for (const r of rows) {
      this.reconcileDispositionsForLead(r.lead_id);
    }
  }

  static autoProcessUnloggedCalls() {
    if (this.isAutoProcessing) return { autoLoggedRnr: 0, clearedCooldowns: 0 };
    this.isAutoProcessing = true;
    try {
      const db = getDatabase();
      this.ensureDismissedTable(db);

      const cutoff24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const cutoff60sIso = new Date(Date.now() - 60_000).toISOString();
      let autoLoggedRnr = 0;
      let clearedCooldowns = 0;

      // 1. Clear cooldown_until on >=5s inbound answered calls
      db.transaction(() => {
        const inboundAnswered = db
          .prepare(
            `SELECT cs.lead_id, MAX(cs.call_timestamp) AS latest_call_ts
             FROM callsync_logs cs
             JOIN leads l ON l.id = cs.lead_id
             WHERE cs.lead_id IS NOT NULL
               AND l.cooldown_until IS NOT NULL
               AND cs.duration_sec >= ?
               AND (${SQL_CALL_DIRECTION_CASE}) = 'inbound'
               AND cs.call_timestamp >= ?
             GROUP BY cs.lead_id`
          )
          .all(this.MIN_CONNECTED_SEC, cutoff24hIso) as { lead_id: number; latest_call_ts: string }[];

        const clearCooldownStmt = db.prepare(
          `UPDATE leads SET cooldown_until = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND cooldown_until IS NOT NULL`
        );
        for (const row of inboundAnswered) {
          const res = clearCooldownStmt.run(row.lead_id);
          if (res.changes > 0) clearedCooldowns++;
        }
      })();

      // 2. Evaluate CallSync Auto-Disposition Rules against unlogged calls
      const rules = this.getAutoDispositionRules(false, db);
      if (rules.length > 0) {
        const unloggedCalls = db
          .prepare(
            `SELECT cs.id, cs.lead_id, cs.user_id, cs.caller_name, cs.call_type,
                    cs.duration_sec, cs.ring_sec, cs.call_timestamp,
                    u.name AS crm_user_name,
                    l.status AS lead_status, l.callback_at,
                    EXISTS (
                      SELECT 1 FROM callsync_logs cs2
                      WHERE cs2.lead_id = cs.lead_id
                        AND cs2.duration_sec > 0
                        AND ABS(strftime('%s', cs2.call_timestamp) - strftime('%s', cs.call_timestamp)) <= 1200
                    ) AS has_nearby_connected
             FROM callsync_logs cs
             JOIN leads l ON l.id = cs.lead_id
             LEFT JOIN users u ON cs.user_id = u.id
             LEFT JOIN callsync_dismissed_calls cdc ON cdc.call_log_id = cs.id
             WHERE cs.lead_id IS NOT NULL
               AND cdc.call_log_id IS NULL
               AND cs.call_timestamp >= ?
               AND cs.call_timestamp <= ?
               AND NOT EXISTS (
                 SELECT 1 FROM lead_activities la
                 WHERE la.lead_id = cs.lead_id
                   AND la.activity_type IN ('disposition', 'call_attempt')
                   AND (
                     ABS(strftime('%s', la.created_at) - strftime('%s', cs.call_timestamp)) <= 1200
                     OR la.metadata LIKE '%"call_log_id":' || cs.id || '%'
                   )
               )
             ORDER BY cs.lead_id ASC, cs.call_timestamp DESC, cs.id DESC`
          )
          .all(cutoff24hIso, cutoff60sIso) as any[];

        if (unloggedCalls.length > 0) {
          const { LeadsService } = require("@/lib/services/leadsService") as typeof import("@/lib/services/leadsService");
          const policy = getRetryAndGuardrailPolicy(db);
          const protectedStages = new Set([
            "admitted",
            "interested",
            "not interested",
            "lost",
            "unreachable",
            policy.exhausted_status.trim().toLowerCase(),
          ]);
          const nowMs = Date.now();

          const byLead = new Map<number, any[]>();
          for (const c of unloggedCalls) {
            const list = byLead.get(c.lead_id) || [];
            list.push(c);
            byLead.set(c.lead_id, list);
          }

          for (const [leadId, calls] of byLead.entries()) {
            const first = calls[0];
            let currentStatus = String(first.lead_status || "New");
            const hasFutureCallback = (() => {
              if (!first.callback_at) return false;
              const cbMs = parseUtcMs(first.callback_at);
              return !Number.isNaN(cbMs) && cbMs > nowMs;
            })();

            // Match each call to the highest-priority (first) enabled rule
            const matchedCalls: { call: any; rule: CallSyncAutoDispositionRule }[] = [];
            for (const c of calls) {
              const matchedRule = rules.find((r) => this.matchesAutoRule(r, c));
              if (!matchedRule) continue;
              if (matchedRule.mark_unreachable && Number(c.duration_sec || 0) === 0 && c.has_nearby_connected) {
                continue;
              }
              matchedCalls.push({ call: c, rule: matchedRule });
            }

            if (matchedCalls.length === 0) continue;

            // Coalesce bursts within 20 minutes (MATCH_WINDOW_MS) for the same rule
            const bursts: { items: { call: any; rule: CallSyncAutoDispositionRule }[] }[] = [];
            for (const entry of matchedCalls) {
              const cMs = parseUtcMs(entry.call.call_timestamp);
              if (Number.isNaN(cMs)) continue;
              const lastBurst = bursts[bursts.length - 1];
              if (!lastBurst) {
                bursts.push({ items: [entry] });
              } else {
                const prevEntry = lastBurst.items[lastBurst.items.length - 1];
                const prevMs = parseUtcMs(prevEntry.call.call_timestamp);
                if (
                  prevEntry.rule.id === entry.rule.id &&
                  Math.abs(prevMs - cMs) <= this.MATCH_WINDOW_MS
                ) {
                  lastBurst.items.push(entry);
                } else {
                  bursts.push({ items: [entry] });
                }
              }
            }

            // Process oldest burst first so attempt_count increments chronologically
            for (const burst of bursts.reverse()) {
              const latestItem = burst.items[0];
              const latestCall = latestItem.call;
              const rule = latestItem.rule;
              const burstIds = burst.items.map((b) => b.call.id);

              if (rule.mark_unreachable) {
                if (protectedStages.has(currentStatus.trim().toLowerCase())) continue;
                if (hasFutureCallback) continue;

                // Do not let Auto-RNR overwrite a lead that has a recent unlogged connected call
                const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
                const hasUnloggedConnectedCall = db
                  .prepare(
                    `SELECT 1
                     FROM callsync_logs cs
                     WHERE cs.lead_id = ?
                       AND cs.call_timestamp >= ?
                       AND cs.duration_sec >= ?
                       AND LOWER(COALESCE(cs.call_type, 'outgoing')) NOT LIKE '%miss%'
                       AND LOWER(COALESCE(cs.call_type, 'outgoing')) NOT LIKE '%reject%'
                       AND NOT EXISTS (
                         SELECT 1 FROM lead_activities la
                         WHERE la.lead_id = cs.lead_id
                           AND la.activity_type IN ('disposition', 'call_attempt')
                           AND json_extract(la.metadata, '$.call_log_id') = cs.id
                       )
                     LIMIT 1`
                  )
                  .get(leadId, cutoffIso, MIN_CONNECTED_SEC);
                if (hasUnloggedConnectedCall) continue;
              }

              const callerDisplayName = latestCall.crm_user_name || latestCall.caller_name || "CallSync";
              const actor = {
                id: latestCall.user_id || "system",
                name: callerDisplayName,
                role: "telecaller",
              } as User;

              const durSec = Number(latestCall.duration_sec || 0);
              const dirLabel = classifyCallDirection(latestCall.call_type);
              const note =
                burstIds.length > 1
                  ? `Auto-logged by "${rule.name}" (${burstIds.length} ${dirLabel} calls, ${durSec}s)`
                  : `Auto-logged by "${rule.name}" (${dirLabel}, ${durSec}s)`;

              const updatedLead = LeadsService.updateLeadDisposition(
                leadId,
                rule.disposition_id,
                note,
                null,
                undefined,
                rule.sub_disposition_id || null,
                actor,
                rule.mark_unreachable ? "unreachable" : "answered"
              );

              if (updatedLead?.status) {
                currentStatus = updatedLead.status;
              }

              const latestDisp = db
                .prepare(
                  `SELECT id, metadata FROM lead_activities
                   WHERE lead_id = ? AND activity_type IN ('disposition', 'call_attempt')
                   ORDER BY id DESC LIMIT 1`
                )
                .get(leadId) as { id: number; metadata?: string | null } | undefined;

              if (latestDisp) {
                let meta: Record<string, any> = {};
                try {
                  meta = latestDisp.metadata ? JSON.parse(latestDisp.metadata) : {};
                } catch {}
                meta.call_log_id = latestCall.id;
                meta.call_verified = true;
                meta.auto_rule_id = rule.id;
                meta.auto_rule_name = rule.name;
                meta.auto_logged = true;
                meta.coalesced_call_ids = burstIds;
                db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(
                  JSON.stringify(meta),
                  latestDisp.id
                );
              }

              autoLoggedRnr++;
            }
          }
        }
      }

      if (autoLoggedRnr > 0 || clearedCooldowns > 0) {
        SyncService.publish("system", "callsync_updated");
      }
      return { autoLoggedRnr, clearedCooldowns };
    } finally {
      this.isAutoProcessing = false;
    }
  }

  static getReconciliationSummary(userScope: { userId: string; role: string; canViewAllLeads: boolean }) {
    this.reconcileAllPendingDispositions();
    const db = getDatabase();
    this.ensureDismissedTable(db);
    const userFilterSql = userScope.canViewAllLeads ? "" : "AND la.performed_by_id = ?";
    const userFilterCallSql = userScope.canViewAllLeads ? "" : "AND cs.user_id = ?";
    const params = userScope.canViewAllLeads ? [] : [userScope.userId];
    const windowSec = Math.floor(this.MATCH_WINDOW_MS / 1000);

    // Scenario 1: Dispositions / call_attempts flagged unverified (older than 15m with no call in ±20m)
    const unverifiedDispositions = db
      .prepare(
        `SELECT la.id, la.lead_id, la.activity_type, la.title, la.new_value, la.performed_by_name, la.created_at,
                l.lead_code, l.name AS lead_name, l.phone
         FROM lead_activities la
         JOIN leads l ON la.lead_id = l.id
         WHERE la.activity_type IN ('disposition', 'call_attempt')
           AND la.metadata LIKE '%"call_verified":false%'
           ${userFilterSql}
         ORDER BY la.created_at DESC
         LIMIT 50`
      )
      .all(...params);

    // Scenario 1b: Mismatched Dispositions (connected outcome on 0..4s call, or RNR on >=5s call)
    const rawMismatched = db
      .prepare(
        `SELECT la.id, la.lead_id, la.activity_type, la.title, la.new_value, la.metadata,
                la.performed_by_name, la.created_at,
                l.lead_code, l.name AS lead_name, l.phone
         FROM lead_activities la
         JOIN leads l ON la.lead_id = l.id
         WHERE la.activity_type IN ('disposition', 'call_attempt')
           AND la.metadata LIKE '%"verification_flag":"mismatch_%'
           AND la.metadata NOT LIKE '%"call_verified":"exempt"%'
           AND la.metadata NOT LIKE '%"call_verified":false%'
           ${userFilterSql}
         ORDER BY la.created_at DESC
         LIMIT 50`
      )
      .all(...params) as any[];

    const mismatchedDispositions = rawMismatched.map((row) => {
      let meta: Record<string, any> = {};
      try {
        meta = row.metadata ? JSON.parse(row.metadata) : {};
      } catch {}
      const linkedCall = meta.call_log_id
        ? (db
            .prepare("SELECT duration_sec, call_type, call_timestamp FROM callsync_logs WHERE id = ?")
            .get(Number(meta.call_log_id)) as { duration_sec: number; call_type: string; call_timestamp: string } | undefined)
        : undefined;
      return {
        id: row.id,
        lead_id: row.lead_id,
        activity_type: row.activity_type,
        title: row.title,
        new_value: row.new_value,
        performed_by_name: row.performed_by_name,
        created_at: row.created_at,
        lead_code: row.lead_code,
        lead_name: row.lead_name,
        phone: row.phone,
        verification_flag: meta.verification_flag || null,
        call_log_id: meta.call_log_id || null,
        call_duration_sec: linkedCall?.duration_sec ?? null,
        call_type: linkedCall?.call_type ?? null,
      };
    });

    // Scenario 2: Synced calls with no disposition/call_attempt within ±20m (excluding 0s missed inbound calls)
    const unloggedCalls = db
      .prepare(
        `SELECT cs.id, cs.lead_id, cs.call_type, cs.duration_sec, cs.ring_sec, cs.contact_number,
                cs.matched_label, cs.call_time_ist, cs.call_timestamp, cs.caller_name,
                l.lead_code, l.name AS lead_name, u.name AS mapped_user_name
         FROM callsync_logs cs
         JOIN leads l ON cs.lead_id = l.id
         LEFT JOIN users u ON cs.user_id = u.id
         LEFT JOIN callsync_dismissed_calls cdc ON cdc.call_log_id = cs.id
         WHERE cs.lead_id IS NOT NULL
           AND cdc.call_log_id IS NULL
           AND NOT (cs.duration_sec = 0 AND (${SQL_CALL_DIRECTION_CASE}) IN ('inbound', 'missed'))
           ${userFilterCallSql}
           AND NOT EXISTS (
             SELECT 1 FROM lead_activities la
             WHERE la.lead_id = cs.lead_id
               AND la.activity_type IN ('disposition', 'call_attempt')
               AND (
                 ABS(strftime('%s', la.created_at) - strftime('%s', cs.call_timestamp)) <= ?
                 OR la.metadata LIKE '%"call_log_id":' || cs.id || '%'
               )
           )
         ORDER BY cs.call_timestamp DESC
         LIMIT 50`
      )
      .all(...(userScope.canViewAllLeads ? [windowSec] : [userScope.userId, windowSec]));

    // Scenario 2b: Missed Inbound Calls (0s inbound/missed calls with no disposition/call_attempt within ±20m)
    const missedInboundCalls = db
      .prepare(
        `SELECT cs.id, cs.lead_id, cs.call_type, cs.duration_sec, cs.ring_sec, cs.contact_number,
                cs.matched_label, cs.call_time_ist, cs.call_timestamp, cs.caller_name,
                l.lead_code, l.name AS lead_name, u.name AS mapped_user_name
         FROM callsync_logs cs
         JOIN leads l ON cs.lead_id = l.id
         LEFT JOIN users u ON cs.user_id = u.id
         LEFT JOIN callsync_dismissed_calls cdc ON cdc.call_log_id = cs.id
         WHERE cs.lead_id IS NOT NULL
           AND cdc.call_log_id IS NULL
           AND cs.duration_sec = 0
           AND (${SQL_CALL_DIRECTION_CASE}) IN ('inbound', 'missed')
           ${userFilterCallSql}
           AND NOT EXISTS (
             SELECT 1 FROM lead_activities la
             WHERE la.lead_id = cs.lead_id
               AND la.activity_type IN ('disposition', 'call_attempt')
               AND (
                 ABS(strftime('%s', la.created_at) - strftime('%s', cs.call_timestamp)) <= ?
                 OR la.metadata LIKE '%"call_log_id":' || cs.id || '%'
               )
           )
         ORDER BY cs.call_timestamp DESC
         LIMIT 50`
      )
      .all(...(userScope.canViewAllLeads ? [windowSec] : [userScope.userId, windowSec]));

    const unmatchedCalls = this.listUnmatchedCalls(userScope, 100);

    const todayRow = db
      .prepare(
        `SELECT
           COALESCE(SUM(COALESCE(cs.duration_sec, 0)), 0) AS total_duration_sec,
           COUNT(DISTINCT cs.contact_number) AS unique_numbers_dialed,
           COUNT(*) AS total_calls
         FROM callsync_logs cs
         WHERE date(cs.call_timestamp, 'localtime') = date('now', 'localtime')
           ${userFilterCallSql}`
      )
      .get(...params) as
      | { total_duration_sec: number; unique_numbers_dialed: number; total_calls: number }
      | undefined;

    return {
      unverifiedDispositions,
      mismatchedDispositions,
      unloggedCalls,
      missedInboundCalls,
      unmatchedCalls,
      todayStats: {
        totalDurationSec: Number(todayRow?.total_duration_sec || 0),
        uniqueNumbersDialed: Number(todayRow?.unique_numbers_dialed || 0),
        totalCalls: Number(todayRow?.total_calls || 0),
        unloggedCount: unloggedCalls.length,
        unmatchedCount: unmatchedCalls.length,
      },
    };
  }

  static resolveReconciliationItem(
    params: {
      action:
        | "confirm_other_phone"
        | "convert_to_rnr"
        | "relink_call"
        | "mark_unlogged_rnr"
        | "dismiss_unlogged_call";
      activityId?: number;
      callLogId?: number;
      otherPhoneChannel?: string;
      notes?: string;
    },
    currentUser: User
  ) {
    const db = getDatabase();
    this.ensureDismissedTable(db);

    if (params.action === "confirm_other_phone") {
      if (!params.activityId) throw new Error("activityId is required");
      const la = db.prepare("SELECT id, lead_id, metadata FROM lead_activities WHERE id = ?").get(params.activityId) as
        | { id: number; lead_id: number; metadata?: string | null }
        | undefined;
      if (!la) throw new Error("Activity not found");

      let meta: Record<string, any> = {};
      try {
        meta = la.metadata ? JSON.parse(la.metadata) : {};
      } catch {}
      meta.call_verified = "exempt";
      meta.verification_flag = null;
      meta.call_source = meta.call_source && meta.call_source !== "callsync" ? meta.call_source : "other_phone";
      if (params.otherPhoneChannel) {
        meta.other_phone_channel = params.otherPhoneChannel;
      }
      meta.resolved_by = currentUser.name;
      meta.resolved_at = new Date().toISOString();

      db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(JSON.stringify(meta), la.id);
      SyncService.publish("system", "callsync_updated");
      return { ok: true, action: params.action, activityId: la.id, leadId: la.lead_id };
    }

    if (params.action === "convert_to_rnr") {
      if (!params.activityId) throw new Error("activityId is required");
      const la = db
        .prepare("SELECT id, lead_id, new_value, metadata, created_at FROM lead_activities WHERE id = ?")
        .get(params.activityId) as
        | { id: number; lead_id: number; new_value?: string | null; metadata?: string | null; created_at: string }
        | undefined;
      if (!la) throw new Error("Activity not found");

      const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(la.lead_id) as any;
      if (!lead) throw new Error("Lead not found");

      const policy = getRetryAndGuardrailPolicy(db);
      const maxAttempts = policy.maxAttempts;
      const cooldownHours = policy.cooldownHours;

      const rnrDisp = db.prepare("SELECT id, name FROM dispositions WHERE code = 'RNR' LIMIT 1").get() as
        | { id: string; name: string }
        | undefined;

      // Find any stage_change created alongside this disposition so we can revert cleanly
      const stageChangeAct = db
        .prepare(
          `SELECT id, old_value, new_value FROM lead_activities
           WHERE lead_id = ? AND activity_type = 'stage_change'
             AND ABS(strftime('%s', created_at) - strftime('%s', ?)) <= 30
           ORDER BY id DESC LIMIT 1`
        )
        .get(la.lead_id, la.created_at) as { id: number; old_value?: string | null; new_value?: string | null } | undefined;

      const revertedStatus =
        stageChangeAct?.old_value || (lead.status === "Contacted" ? "New" : lead.status || "New");

      const hasPriorConnectedCall =
        policy.protectConnectedLeads && hasLeadConnectedHistory(db, lead.id, lead.call_outcome);
      const nextAttemptCount = Number(lead.attempt_count || 0) + 1;
      const isExhausted = nextAttemptCount >= maxAttempts && !hasPriorConnectedCall;
      const cooldownUntil = isExhausted
        ? null
        : new Date(Date.now() + cooldownHours * 3600 * 1000).toISOString();
      const finalStatus = isExhausted ? policy.exhausted_status : revertedStatus;

      let meta: Record<string, any> = {};
      try {
        meta = la.metadata ? JSON.parse(la.metadata) : {};
      } catch {}

      meta.is_unreachable = true;
      meta.converted_to_rnr = true;
      meta.verification_flag = null;
      meta.call_verified = meta.call_log_id ? true : false;
      meta.attempt_count = nextAttemptCount;
      meta.max_attempts = maxAttempts;
      meta.cooldown_until = cooldownUntil;
      meta.resolved_by = currentUser.name;
      meta.resolved_at = new Date().toISOString();
      delete meta.call_outcome;

      db.transaction(() => {
        db.prepare(
          `UPDATE leads
           SET disposition_id = ?,
               sub_disposition_id = NULL,
               status = ?,
               attempt_count = ?,
               cooldown_until = ?,
               call_outcome = 'unreachable',
               callback_at = NULL,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        ).run(rnrDisp?.id || null, finalStatus, nextAttemptCount, cooldownUntil, la.lead_id);

        if (stageChangeAct) {
          db.prepare("DELETE FROM lead_activities WHERE id = ?").run(stageChangeAct.id);
        }

        const rnrName = rnrDisp?.name || "RNR";
        const newTitle = `Attempt #${nextAttemptCount}: ${rnrName} (Converted from ${la.new_value || "Disposition"})`;
        const newDesc = params.notes?.trim()
          ? `Converted to RNR by ${currentUser.name}. ${params.notes.trim()}`
          : `Converted to RNR by ${currentUser.name}. Attempt #${nextAttemptCount}/${maxAttempts}.`;

        db.prepare(
          `UPDATE lead_activities
           SET activity_type = 'call_attempt',
               title = ?,
               description = ?,
               new_value = ?,
               metadata = ?
           WHERE id = ?`
        ).run(newTitle, newDesc, rnrName, JSON.stringify(meta), la.id);

        if (finalStatus !== revertedStatus) {
          db.prepare(
            `INSERT INTO lead_activities (
              lead_id, activity_type, title, description, old_value, new_value,
              performed_by_id, performed_by_name, performed_by_role
            ) VALUES (?, 'stage_change', ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            la.lead_id,
            `Stage Changed: ${revertedStatus} → ${finalStatus}`,
            `Max attempts exhausted (${nextAttemptCount}/${maxAttempts}). Lead marked as ${finalStatus}.`,
            revertedStatus,
            finalStatus,
            currentUser.id,
            currentUser.name,
            currentUser.role
          );
        }
      })();

      SyncService.publish("system", "callsync_updated");
      return { ok: true, action: params.action, activityId: la.id, leadId: la.lead_id, status: finalStatus };
    }

    if (params.action === "relink_call") {
      if (!params.activityId || !params.callLogId) {
        throw new Error("activityId and callLogId are required");
      }
      const la = db
        .prepare("SELECT id, lead_id, activity_type, metadata FROM lead_activities WHERE id = ?")
        .get(params.activityId) as
        | { id: number; lead_id: number; activity_type: string; metadata?: string | null }
        | undefined;
      if (!la) throw new Error("Activity not found");

      const call = db
        .prepare("SELECT id, duration_sec, call_timestamp FROM callsync_logs WHERE id = ? AND lead_id = ?")
        .get(params.callLogId, la.lead_id) as
        | { id: number; duration_sec: number; call_timestamp: string }
        | undefined;
      if (!call) throw new Error("Call log not found for this lead");

      let meta: Record<string, any> = {};
      try {
        meta = la.metadata ? JSON.parse(la.metadata) : {};
      } catch {}
      const isUnreachable = la.activity_type === "call_attempt" || meta.is_unreachable === true;
      meta.call_log_id = call.id;
      meta.call_verified = true;
      meta.verification_flag = this.computeVerificationFlag(isUnreachable, call.duration_sec);
      meta.resolved_by = currentUser.name;
      meta.resolved_at = new Date().toISOString();

      db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(JSON.stringify(meta), la.id);
      this.backfillCallActivityLink(db, la.lead_id, call.call_timestamp, call.id);
      SyncService.publish("system", "callsync_updated");
      return {
        ok: true,
        action: params.action,
        activityId: la.id,
        callLogId: call.id,
        verification_flag: meta.verification_flag,
      };
    }

    if (params.action === "mark_unlogged_rnr") {
      if (!params.callLogId) throw new Error("callLogId is required");
      const call = db.prepare("SELECT * FROM callsync_logs WHERE id = ?").get(params.callLogId) as any;
      if (!call || !call.lead_id) throw new Error("Call log not found or not linked to a lead");

      const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(call.lead_id) as any;
      if (!lead) throw new Error("Lead not found");

      const policy = getRetryAndGuardrailPolicy(db);
      const maxAttempts = policy.maxAttempts;
      const cooldownHours = policy.cooldownHours;

      const rnrDisp = this.getFallbackUnreachableDisposition(db);
      const rnrName = rnrDisp?.name || "RNR";
      const hasPriorConnectedCall =
        policy.protectConnectedLeads && hasLeadConnectedHistory(db, lead.id, lead.call_outcome);
      const nextAttemptCount = Number(lead.attempt_count || 0) + 1;
      const isExhausted = nextAttemptCount >= maxAttempts && !hasPriorConnectedCall;
      const cooldownUntil = isExhausted
        ? null
        : new Date(Date.now() + cooldownHours * 3600 * 1000).toISOString();
      const nextStatus = isExhausted ? policy.exhausted_status : lead.status;
      const verificationFlag = this.computeVerificationFlag(true, call.duration_sec);

      db.transaction(() => {
        db.prepare(
          `UPDATE leads
           SET disposition_id = COALESCE(?, disposition_id),
               attempt_count = ?,
               cooldown_until = ?,
               call_outcome = 'unreachable',
               status = ?,
               last_attempt_at = CASE
                 WHEN last_attempt_at IS NULL OR last_attempt_at < ? THEN ?
                 ELSE last_attempt_at
               END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        ).run(
          rnrDisp?.id || null,
          nextAttemptCount,
          cooldownUntil,
          nextStatus,
          call.call_timestamp,
          call.call_timestamp,
          lead.id
        );

        const metadata = JSON.stringify({
          is_unreachable: true,
          call_verified: true,
          call_log_id: call.id,
          verification_flag: verificationFlag,
          attempt_count: nextAttemptCount,
          max_attempts: maxAttempts,
          cooldown_until: cooldownUntil,
          resolved_by: currentUser.name,
          resolved_at: new Date().toISOString(),
        });

        db.prepare(
          `INSERT INTO lead_activities (
            lead_id, activity_type, title, description, new_value, metadata,
            performed_by_id, performed_by_name, performed_by_role, created_at
          ) VALUES (?, 'call_attempt', ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          lead.id,
          `Attempt #${nextAttemptCount}: ${rnrName}`,
          params.notes?.trim() || `Marked as RNR from CallSync reconciliation by ${currentUser.name}.`,
          rnrName,
          metadata,
          currentUser.id,
          currentUser.name,
          currentUser.role,
          call.call_timestamp
        );

        if (nextStatus !== lead.status) {
          db.prepare(
            `INSERT INTO lead_activities (
              lead_id, activity_type, title, description, old_value, new_value,
              performed_by_id, performed_by_name, performed_by_role
            ) VALUES (?, 'stage_change', ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            lead.id,
            `Stage Changed: ${lead.status} → ${nextStatus}`,
            `Max attempts exhausted (${nextAttemptCount}/${maxAttempts}). Lead marked as ${nextStatus}.`,
            lead.status,
            nextStatus,
            currentUser.id,
            currentUser.name,
            currentUser.role
          );
        }
      })();

      SyncService.publish("system", "callsync_updated");
      return { ok: true, action: params.action, callLogId: call.id, leadId: lead.id };
    }

    if (params.action === "dismiss_unlogged_call") {
      if (!params.callLogId) throw new Error("callLogId is required");
      db.prepare(
        `INSERT OR IGNORE INTO callsync_dismissed_calls (call_log_id, dismissed_by) VALUES (?, ?)`
      ).run(params.callLogId, currentUser.id);
      SyncService.publish("system", "callsync_updated");
      return { ok: true, action: params.action, callLogId: params.callLogId };
    }

    throw new Error(`Unsupported reconciliation action: ${params.action}`);
  }

  static hasRecentCallForLead(leadId: number, windowMinutes = 15): boolean {
    const db = getDatabase();
    const cutoff = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
    const row = db
      .prepare(
        `SELECT id FROM callsync_logs
         WHERE lead_id = ? AND call_timestamp >= ?
         LIMIT 1`
      )
      .get(leadId, cutoff);
    return Boolean(row);
  }

  static getPendingDispositionMap(leadIds: number[]) {
    const result = new Map<
      number,
      {
        call_id: number;
        call_type: string;
        duration_sec: number;
        ring_sec?: number | null;
        call_timestamp: string;
        matched_label?: string | null;
        contact_number?: string | null;
      }
    >();
    if (!leadIds || leadIds.length === 0) return result;

    const db = getDatabase();
    const placeholders = leadIds.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT cs.id AS call_id, cs.lead_id, cs.call_type, cs.duration_sec, cs.ring_sec,
                cs.call_timestamp, cs.matched_label, cs.contact_number
         FROM callsync_logs cs
         WHERE cs.lead_id IN (${placeholders})
           AND COALESCE(cs.duration_sec, 0) > 0
           AND cs.id = (
             SELECT id FROM callsync_logs c2
             WHERE c2.lead_id = cs.lead_id
             ORDER BY c2.call_timestamp DESC, c2.id DESC
             LIMIT 1
           )
           AND NOT EXISTS (
             SELECT 1 FROM lead_activities la
             WHERE la.lead_id = cs.lead_id
               AND la.activity_type IN ('disposition', 'call_attempt')
               AND (
                 datetime(la.created_at) >= datetime(cs.call_timestamp)
                 OR la.metadata LIKE '%"call_log_id":' || cs.id || '%'
               )
           )`
      )
      .all(...leadIds) as any[];

    for (const r of rows) {
      result.set(Number(r.lead_id), {
        call_id: r.call_id,
        call_type: r.call_type,
        duration_sec: r.duration_sec,
        ring_sec: r.ring_sec,
        call_timestamp: r.call_timestamp,
        matched_label: r.matched_label,
        contact_number: r.contact_number,
      });
    }
    return result;
  }

  static listUnmatchedCalls(userScope: { userId: string; role: string; canViewAllLeads: boolean }, limit = 100) {
    const db = getDatabase();
    const whereSql = userScope.canViewAllLeads ? `WHERE cs.lead_id IS NULL` : `WHERE cs.lead_id IS NULL AND cs.user_id = ?`;
    const params = userScope.canViewAllLeads ? [limit] : [userScope.userId, limit];
    return db
      .prepare(
        `SELECT cs.*, u.name AS mapped_user_name
         FROM callsync_logs cs
         LEFT JOIN users u ON cs.user_id = u.id
         ${whereSql}
         ORDER BY cs.call_timestamp DESC, cs.id DESC
         LIMIT ?`
      )
      .all(...params);
  }

  static listUserRecentUnmatchedCalls(userId: string, hours = 24, limit = 50) {
    const db = getDatabase();
    const cutoffIso = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
    const rows = db
      .prepare(
        `SELECT cs.id, cs.contact_number, cs.phone_digits, cs.contact_name, cs.call_type,
                cs.call_time_ist, cs.call_timestamp, cs.duration_sec, cs.caller_name, cs.user_id
         FROM callsync_logs cs
         WHERE cs.user_id = ?
           AND cs.lead_id IS NULL
           AND cs.call_timestamp >= ?
         ORDER BY cs.call_timestamp DESC, cs.id DESC
         LIMIT ?`
      )
      .all(userId, cutoffIso, limit) as Array<{
        id: number;
        contact_number: string;
        phone_digits: string;
        contact_name?: string | null;
        call_type: string;
        call_time_ist: string;
        call_timestamp: string;
        duration_sec: number;
        caller_name?: string | null;
        user_id?: string | null;
      }>;

    return rows.map((r) => {
      const dur = Number(r.duration_sec || 0);
      const duration_tier: "unanswered" | "short_drop" | "connected" =
        dur === 0 ? "unanswered" : dur < this.MIN_CONNECTED_SEC ? "short_drop" : "connected";
      return { ...r, duration_tier };
    });
  }

  static linkUnmatchedCallToLead(callId: number, leadId: number, label: string, currentUser: User) {
    const db = getDatabase();
    const call = db.prepare("SELECT * FROM callsync_logs WHERE id = ?").get(callId) as any;
    if (!call) throw new Error("Call log not found");
    const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as any;
    if (!lead) throw new Error("Lead not found");

    const defaultCc = getDefaultCountryCode();
    const norm = normalizeAndValidatePhone(call.contact_number, defaultCc);
    const e164 = norm.valid ? norm.e164 : call.contact_number;
    const cleanLabel = String(label || "Alternate").trim() || "Alternate";

    // Add to lead.alternate_contacts if not already present
    let alts: any[] = [];
    try {
      alts = lead.alternate_contacts ? JSON.parse(lead.alternate_contacts) : [];
      if (!Array.isArray(alts)) alts = [];
    } catch {
      alts = [];
    }
    const last10 = call.phone_digits.slice(-10);
    const existsInAlts = alts.some((c) => String(c?.phone || "").replace(/[^0-9]/g, "").slice(-10) === last10);
    const primaryLast10 = String(lead.phone_digits || lead.phone || "").replace(/[^0-9]/g, "").slice(-10);

    if (!existsInAlts && primaryLast10 !== last10) {
      alts.push({
        id: `alt_${Date.now().toString(36)}`,
        label: cleanLabel,
        phone: e164,
        added_by: currentUser.name,
        added_at: new Date().toISOString(),
      });
      db.prepare("UPDATE leads SET alternate_contacts = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
        JSON.stringify(alts),
        leadId
      );
    }

    // Retroactively link all unmatched calls for this number
    const matchingCalls = db
      .prepare("SELECT * FROM callsync_logs WHERE lead_id IS NULL AND phone_digits LIKE ?")
      .all(`%${last10}`) as any[];

    for (const mc of matchingCalls) {
      db.prepare("UPDATE callsync_logs SET lead_id = ?, matched_label = ? WHERE id = ?").run(
        leadId,
        cleanLabel,
        mc.id
      );
      this.insertCallTimelineActivity({
        leadId,
        callLogId: mc.id,
        callType: mc.call_type,
        durationSec: mc.duration_sec,
        ringSec: mc.ring_sec,
        contactNumber: mc.contact_number,
        matchedLabel: cleanLabel,
        note: mc.note || "",
        attemptSummary: mc.attempt_summary || "",
        recordingUrl: mc.recording_url || null,
        callerId: mc.caller_id,
        callerName: mc.caller_name || "Caller",
        userId: mc.user_id || currentUser.id,
        userName: mc.caller_name || currentUser.name,
        callTimestampIso: mc.call_timestamp,
      });
    }

    this.reconcileDispositionsForLead(leadId);
    try {
      ScoringService.recalculateLeads([leadId]);
    } catch {
      // non-blocking
    }
    SyncService.publish("system", `lead_callsync:${leadId}`);
    return { linkedCalls: matchingCalls.length, leadId };
  }

  static createLeadFromUnmatchedCall(callId: number, currentUser: User) {
    const db = getDatabase();
    const call = db.prepare("SELECT * FROM callsync_logs WHERE id = ?").get(callId) as any;
    if (!call) throw new Error("Call log not found");

    const defaultCc = getDefaultCountryCode();
    const norm = normalizeAndValidatePhone(call.contact_number, defaultCc);
    const e164 = norm.valid ? norm.e164 : call.contact_number;
    const digits = norm.valid ? norm.digits : call.phone_digits;
    const maxId = (db.prepare("SELECT MAX(id) as maxId FROM leads").get() as any)?.maxId || 0;
    const leadCode = `LD-${String(maxId + 1).padStart(6, "0")}`;
    const name = `Call Inquiry (${digits.slice(-4)})`;

    const res = db
      .prepare(
        `INSERT INTO leads (lead_code, name, phone, phone_digits, status, assigned_to, raw_attributes)
         VALUES (?, ?, ?, ?, 'New', ?, ?)`
      )
      .run(
        leadCode,
        name,
        e164,
        digits,
        call.user_id || currentUser.id,
        JSON.stringify({ source: "Phone CallSync" })
      );
    const leadId = Number(res.lastInsertRowid);

    const linked = this.linkUnmatchedCallToLead(callId, leadId, "Primary", currentUser);
    return { leadId, leadCode, linkedCalls: linked.linkedCalls };
  }

  static autoCreateDummyLeadsFromRecentCalls(limit: number, currentUser: User) {
    const db = getDatabase();
    const maxLeads = Math.max(0, Math.floor(limit || 0));
    if (maxLeads <= 0) return { createdLeads: [] as Array<{ leadId: number; leadCode: string; name: string; phone: string; linkedCalls: number }> };

    const existingCount = (db.prepare("SELECT COUNT(*) as cnt FROM leads WHERE raw_attributes LIKE '%\"Mobile CallSync Auto-Seed\"%'").get() as { cnt: number })?.cnt || 0;
    const remaining = maxLeads - existingCount;
    if (remaining <= 0) return { createdLeads: [] as Array<{ leadId: number; leadCode: string; name: string; phone: string; linkedCalls: number }> };

    const recentDistinct = db
      .prepare(
        `SELECT l.id, l.contact_number, l.contact_name, l.phone_digits, l.user_id, l.call_timestamp
         FROM callsync_logs l
         INNER JOIN (
           SELECT phone_digits, MAX(call_timestamp) AS max_ts
           FROM callsync_logs
           WHERE lead_id IS NULL
           GROUP BY phone_digits
           ORDER BY max_ts DESC
           LIMIT ?
         ) g ON l.phone_digits = g.phone_digits AND l.call_timestamp = g.max_ts
         WHERE l.lead_id IS NULL
         GROUP BY l.phone_digits
         ORDER BY l.call_timestamp DESC
         LIMIT ?`
      )
      .all(remaining, remaining) as any[];

    if (recentDistinct.length === 0) {
      return { createdLeads: [] as Array<{ leadId: number; leadCode: string; name: string; phone: string; linkedCalls: number }> };
    }

    const campaigns = db.prepare("SELECT id FROM campaigns LIMIT 5").all() as { id: string }[];
    const schemaFields = db
      .prepare("SELECT key_name, data_type FROM lead_schema_meta WHERE is_visible = 1")
      .all() as { key_name: string; data_type: string }[];

    const DUMMY_PROFILES = [
      { name: "Aarav Sharma", email: "aarav.sharma@example.com", stream: "Computer Science (B.Tech)", school: "Delhi Public School", board: "CBSE", city: "Kolkata", score: "91%", parent_phone: "+919800001101", preferred_branch: "Salt Lake Sector V" },
      { name: "Priya Verma", email: "priya.verma@example.com", stream: "MBA (Finance)", school: "St. Xavier's College", board: "ISC", city: "Delhi", score: "86%", parent_phone: "+919800001102", preferred_branch: "South Extension" },
      { name: "Rohan Das", email: "rohan.das@example.com", stream: "Data Science & AI", school: "Kendriya Vidyalaya", board: "CBSE", city: "Bengaluru", score: "88%", parent_phone: "+919800001103", preferred_branch: "Indiranagar" },
      { name: "Ananya Sen", email: "ananya.sen@example.com", stream: "Commerce (B.Com Hons)", school: "Loreto House", board: "WBCHSE", city: "Mumbai", score: "93%", parent_phone: "+919800001104", preferred_branch: "Andheri West" },
      { name: "Vikram Nair", email: "vikram.nair@example.com", stream: "BBA (Marketing)", school: "Modern High School", board: "ICSE", city: "Pune", score: "82%", parent_phone: "+919800001105", preferred_branch: "Koregaon Park" },
    ];

    const defaultCc = getDefaultCountryCode();
    const createdLeads: Array<{ leadId: number; leadCode: string; name: string; phone: string; linkedCalls: number }> = [];

    for (let i = 0; i < recentDistinct.length; i++) {
      const call = recentDistinct[i];
      const profile = DUMMY_PROFILES[(existingCount + i) % DUMMY_PROFILES.length];
      const norm = normalizeAndValidatePhone(call.contact_number, defaultCc);
      const e164 = norm.valid ? norm.e164 : call.contact_number;
      const digits = norm.valid ? norm.digits : call.phone_digits;
      const rawContactName = String(call.contact_name || "").trim();
      const hasRealName = rawContactName.length >= 2 && !/^[+\d\s\-()]+$/.test(rawContactName);
      const leadName = hasRealName ? rawContactName : profile.name;

      const maxId = (db.prepare("SELECT MAX(id) as maxId FROM leads").get() as any)?.maxId || 0;
      const leadCode = `LD-${String(maxId + 1).padStart(6, "0")}`;
      const campaignId = campaigns.length > 0 ? campaigns[(existingCount + i) % campaigns.length].id : null;

      const attrs: Record<string, any> = {
        source: "Mobile CallSync Auto-Seed",
        stream: profile.stream,
        school: profile.school,
        board: profile.board,
        city: profile.city,
        score: profile.score,
        parent_phone: profile.parent_phone,
        preferred_branch: profile.preferred_branch,
      };
      for (const f of schemaFields) {
        if (attrs[f.key_name] === undefined) {
          attrs[f.key_name] = f.data_type === "number" ? 100 + i * 25 : f.data_type === "boolean" ? true : `Demo ${f.key_name}`;
        }
      }

      const ins = db
        .prepare(
          `INSERT INTO leads (lead_code, name, phone, phone_digits, email, status, assigned_to, campaign_id, raw_attributes)
           VALUES (?, ?, ?, ?, ?, 'New', ?, ?, ?)`
        )
        .run(
          leadCode,
          leadName,
          e164,
          digits,
          profile.email,
          call.user_id || currentUser.id,
          campaignId,
          JSON.stringify(attrs)
        );
      const leadId = Number(ins.lastInsertRowid);
      const linked = this.linkUnmatchedCallToLead(Number(call.id), leadId, "Primary", currentUser);
      createdLeads.push({ leadId, leadCode, name: leadName, phone: e164, linkedCalls: linked.linkedCalls });
    }

    return { createdLeads };
  }

  static resolveRecordingUrl(rawUrl?: string | null, apiUrl?: string | null): string | null {
    const raw = String(rawUrl || "").trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith("/")) return raw;
    try {
      const base = apiUrl || this.getRawSettings().api_url || "";
      if (!base) return raw;
      return new URL(raw, base).toString();
    } catch {
      return raw;
    }
  }

  static getRecentCallsForLead(leadId: number, limit = 10) {
    const db = getDatabase();
    const apiUrl = this.getRawSettings().api_url;
    const logs = db
      .prepare(
        `SELECT l.id, l.call_type, l.duration_sec, l.ring_sec, l.contact_number, l.matched_label,
                l.caller_name, l.user_id, l.call_timestamp, l.call_time_ist, l.recording_url, l.note,
                l.sim_label, l.contact_name, l.attempts_after_missed, l.never_attended,
                l.callback_after_sec, l.attempt_summary,
                u.name AS crm_user_name
         FROM callsync_logs l
         LEFT JOIN users u ON l.user_id = u.id
         WHERE l.lead_id = ?
         ORDER BY l.call_timestamp DESC
         LIMIT ?`
      )
      .all(leadId, limit) as any[];

    const disps = db
      .prepare(
        "SELECT metadata FROM lead_activities WHERE lead_id = ? AND activity_type IN ('disposition', 'call_attempt')"
      )
      .all(leadId) as { metadata: string | null }[];

    const linkedCallIds = new Set<number>();
    for (const d of disps) {
      if (!d.metadata) continue;
      try {
        const m = JSON.parse(d.metadata);
        if (m.call_log_id) linkedCallIds.add(Number(m.call_log_id));
      } catch {
        // ignore malformed metadata
      }
    }

    return logs.map((l) => {
      const dur = Number(l.duration_sec || 0);
      const duration_tier: "unanswered" | "short_drop" | "connected" =
        dur === 0 ? "unanswered" : dur < this.MIN_CONNECTED_SEC ? "short_drop" : "connected";
      return {
        id: l.id,
        call_type: l.call_type,
        duration_sec: l.duration_sec,
        duration_tier,
        ring_sec: l.ring_sec,
        contact_number: l.contact_number,
        matched_label: l.matched_label,
        caller_name: l.crm_user_name || l.caller_name || "Caller",
        user_id: l.user_id,
        call_timestamp: l.call_timestamp,
        call_time_ist: l.call_time_ist,
        recording_url: this.resolveRecordingUrl(l.recording_url, apiUrl),
        note: l.note || null,
        sim_label: l.sim_label || null,
        contact_name: l.contact_name || null,
        attempts_after_missed: l.attempts_after_missed ?? null,
        never_attended: Boolean(l.never_attended),
        callback_after_sec: l.callback_after_sec ?? null,
        attempt_summary: l.attempt_summary || null,
        is_already_logged: linkedCallIds.has(Number(l.id)),
      };
    });
  }

  static ensureAutoSyncStarted() {
    const g = globalThis as any;
    if (g.__dreamdeskCallSyncTimer) return;
    g.__dreamdeskCallSyncTimer = setInterval(async () => {
      try {
        const now = Date.now();
        // Periodically retry deferred Google Drive uploads (every 10 min)
        if (!g.__dreamdeskLastDriveRetryMs || now - g.__dreamdeskLastDriveRetryMs > 10 * 60 * 1000) {
          g.__dreamdeskLastDriveRetryMs = now;
          CallRecordingService.retryPendingDriveUploads(20).catch(() => {});
        }
        // Periodically prune expired recordings (every 6 hours)
        if (!g.__dreamdeskLastRecordingPruneMs || now - g.__dreamdeskLastRecordingPruneMs > 6 * 3600 * 1000) {
          g.__dreamdeskLastRecordingPruneMs = now;
          CallRecordingService.pruneExpiredRecordings().catch(() => {});
        }

        // Always keep pending mobile-app dispositions reconciled on the background tick
        this.reconcileAllPendingDispositions();

        const cfg = this.getRawSettings();
        if (!cfg.is_enabled || !cfg.company_key) return;
        const lastMs = cfg.last_synced_at ? parseUtcMs(cfg.last_synced_at) : 0;
        if (now - lastMs < cfg.sync_interval_seconds * 1000) return;
        await this.syncNow({ from: getIstDateString(0), to: getIstDateString(0) });
      } catch {
        // non-blocking background poll
      }
    }, 30_000);
  }
}
