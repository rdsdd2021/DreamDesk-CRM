import crypto from "crypto";
import { getDatabase, getDefaultCountryCode } from "@/lib/db/database";
import { PushNotificationService } from "@/lib/services/pushNotificationService";
import { SyncService } from "@/lib/services/syncService";
import { WebhookService } from "@/lib/services/webhookService";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import { User } from "@/types/crm";

export interface CallSyncSettings {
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

function maskKey(val?: string | null): string {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••••••${val.slice(-4)}`;
}

function getIstDateString(offsetDays = 0): string {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return now.toISOString().slice(0, 10);
}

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
  const dir =
    callType.toLowerCase().includes("in")
      ? "Incoming Call"
      : callType.toLowerCase().includes("miss")
      ? "Missed Call"
      : callType.toLowerCase().includes("reject")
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
    return {
      api_url: raw.api_url,
      company_key: maskKey(raw.company_key),
      has_company_key: Boolean(raw.company_key),
      is_enabled: raw.is_enabled,
      sync_interval_seconds: raw.sync_interval_seconds,
      last_synced_at: raw.last_synced_at,
      last_sync_status: raw.last_sync_status,
      last_sync_count: raw.last_sync_count,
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
    db.transaction(() => {
      for (const m of mappings) {
        if (!m.caller_id) continue;
        stmt.run(Number(m.caller_id), m.caller_name || null, m.employee_id || null, m.user_id || null);
      }
    })();
  }

  private static buildLeadNumberIndex(): Map<string, LeadNumberIndexEntry[]> {
    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();
    const rows = db
      .prepare(
        "SELECT id, phone, whatsapp_phone, alternate_contacts, raw_attributes, assigned_to, updated_at FROM leads"
      )
      .all() as any[];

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
      source: "linkmy_callsync",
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
    });

    if (isCrossCaller && leadRow) {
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
       SET attempt_count = COALESCE(attempt_count, 0) + 1,
           last_attempt_at = CASE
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
      params.callType === "IN" ? "received an incoming call from" : "called";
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
        const res = await this.syncNow({ from: cFrom, to: cTo, onlyUserId: options?.onlyUserId });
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
    const mapRows = db.prepare("SELECT * FROM callsync_caller_map").all() as any[];
    const users = db.prepare("SELECT id, name FROM users").all() as { id: string; name: string }[];
    const userById = new Map(users.map((u) => [u.id, u.name]));
    const mapByCaller = new Map<number, string | null>(mapRows.map((m) => [Number(m.caller_id), m.user_id || null]));

    const leadIndex = this.buildLeadNumberIndex();
    const defaultCc = getDefaultCountryCode();

    let synced = 0;
    let matched = 0;
    let unmatched = 0;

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
        const norm = normalizeAndValidatePhone(rawNumber, defaultCc);
        const phoneKey = norm.valid ? norm.local10 : rawNumber.replace(/[^0-9]/g, "").slice(-10);
        const phoneDigits = norm.valid ? norm.digits : rawNumber.replace(/[^0-9]/g, "");
        if (phoneKey.length < 7) continue;

        const callTimeIst = String(call?.call_time_ist || "");
        const callType = String(call?.call_type || "outgoing").toLowerCase();
        const durationSec = Number(call?.duration_sec || 0);
        const ringSec = call?.ring_sec !== null && call?.ring_sec !== undefined ? Number(call.ring_sec) : null;
        const note = String(call?.note || "").trim();
        const attemptSummary = String(call?.attempt_summary || "").trim();
        const recordingUrl = call?.recording_url ? String(call.recording_url).trim() : null;
        const callTimestampIso = parseIstToIso(callTimeIst);

        const hash = crypto
          .createHash("sha256")
          .update(`${callerId}|${phoneKey}|${callTimeIst}|${callType}|${durationSec}`)
          .digest("hex");

        const alreadyExists = db.prepare("SELECT id FROM callsync_logs WHERE call_hash = ?").get(hash);
        if (alreadyExists) continue;

        const targets = this.resolveMatchingLeads(leadIndex, phoneKey, mappedUserId);

        if (targets.length === 0) {
          db.prepare(
            `INSERT OR IGNORE INTO callsync_logs (
              call_hash, caller_id, caller_name, user_id, lead_id, matched_label,
              contact_number, phone_digits, call_type, call_time_ist, call_timestamp,
              duration_sec, ring_sec, note, attempt_summary, recording_url
            ) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            hash,
            callerId,
            c.name || null,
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
            recordingUrl
          );
          synced++;
          unmatched++;
        } else {
          const primaryTarget = targets[0];
          const insRes = db.prepare(
            `INSERT OR IGNORE INTO callsync_logs (
              call_hash, caller_id, caller_name, user_id, lead_id, matched_label,
              contact_number, phone_digits, call_type, call_time_ist, call_timestamp,
              duration_sec, ring_sec, note, attempt_summary, recording_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            hash,
            callerId,
            c.name || null,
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
            recordingUrl
          );
          const callLogId = insRes.changes > 0 ? Number(insRes.lastInsertRowid) || null : null;

          for (const t of targets) {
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
              callerName: String(c.name || `Caller #${callerId}`),
              userId: mappedUserId,
              userName: mappedUserName,
              callTimestampIso,
            });
          }
          synced++;
          matched++;
        }
      }
    }

    db.prepare(
      `UPDATE callsync_settings
       SET last_synced_at = CURRENT_TIMESTAMP,
           last_sync_status = ?,
           last_sync_count = ?
       WHERE id = 1`
    ).run(`Synced ${synced} (${matched} matched, ${unmatched} unmatched)`, synced);

    if (synced > 0) {
      SyncService.publish("system", "callsync_updated");
    }

    this.reconcileAllPendingDispositions();

    return { synced, matched, unmatched };
  }

  /**
   * Reconciles dispositions against callsync_logs using a ±15 minute window
   * to account for Linkmy phone app's 5-minute sync delay:
   * - Matching call within ±15m -> call_verified = true
   * - No matching call & older than 15m -> call_verified = false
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
    const windowMs = 2 * 60 * 60 * 1000;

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
      if (meta.call_verified === true && meta.call_log_id) continue;

      const dispMs = parseUtcMs(d.created_at);
      if (Number.isNaN(dispMs)) continue;

      const explicitMatch = meta.call_log_id
        ? calls.find((c) => Number(c.id) === Number(meta.call_log_id))
        : undefined;
      let match = explicitMatch;
      if (!match) {
        const isUnreachable = d.activity_type === "call_attempt" || meta.is_unreachable === true;
        let bestScore = -Infinity;
        for (const c of calls) {
          if (claimedCallIds.has(Number(c.id))) continue;
          const cMs = parseUtcMs(c.call_timestamp);
          if (Number.isNaN(cMs)) continue;
          const diffMs = Math.abs(cMs - dispMs);
          if (diffMs > windowMs) continue;

          let score = -(diffMs / 60000); // -1 pt per minute
          if (c.user_id && d.performed_by_id && c.user_id === d.performed_by_id) {
            score += 50;
          }
          const callConnected = Number(c.duration_sec || 0) > 0;
          if ((isUnreachable && !callConnected) || (!isUnreachable && callConnected)) {
            score += 30;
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
        db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(JSON.stringify(meta), d.id);

        // Also backfill call_log_id onto matching call activity if missing
        const callAct = db
          .prepare(
            `SELECT id, metadata FROM lead_activities
             WHERE lead_id = ? AND activity_type = 'call' AND created_at = ?
             ORDER BY id DESC LIMIT 1`
          )
          .get(leadId, match.call_timestamp) as { id: number; metadata?: string | null } | undefined;
        if (callAct) {
          let cMeta: Record<string, any> = {};
          try {
            cMeta = callAct.metadata ? JSON.parse(callAct.metadata) : {};
          } catch {}
          if (!cMeta.call_log_id) {
            cMeta.call_log_id = match.id;
            db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(
              JSON.stringify(cMeta),
              callAct.id
            );
          }
        }
      } else if (nowMs - dispMs > windowMs && meta.call_verified === "pending") {
        meta.call_verified = false;
        db.prepare("UPDATE lead_activities SET metadata = ? WHERE id = ?").run(JSON.stringify(meta), d.id);
      }
    }
  }

  static reconcileAllPendingDispositions() {
    const db = getDatabase();
    const rows = db
      .prepare(
        `SELECT DISTINCT lead_id FROM lead_activities
         WHERE activity_type IN ('disposition', 'call_attempt')
           AND (
             metadata IS NULL
             OR metadata NOT LIKE '%"call_log_id":%'
             OR metadata LIKE '%"call_verified":"pending"%'
             OR metadata LIKE '%"call_verified":false%'
           )
         LIMIT 200`
      )
      .all() as { lead_id: number }[];
    for (const r of rows) {
      this.reconcileDispositionsForLead(r.lead_id);
    }
  }

  static getReconciliationSummary(userScope: { userId: string; role: string; canViewAllLeads: boolean }) {
    this.reconcileAllPendingDispositions();
    const db = getDatabase();
    const userFilterSql = userScope.canViewAllLeads ? "" : "AND la.performed_by_id = ?";
    const userFilterCallSql = userScope.canViewAllLeads ? "" : "AND cs.user_id = ?";
    const params = userScope.canViewAllLeads ? [] : [userScope.userId];

    // Scenario 1: Dispositions flagged unverified (older than 15m with no call in ±15m)
    const unverifiedDispositions = db
      .prepare(
        `SELECT la.id, la.lead_id, la.title, la.new_value, la.performed_by_name, la.created_at,
                l.lead_code, l.name AS lead_name, l.phone
         FROM lead_activities la
         JOIN leads l ON la.lead_id = l.id
         WHERE la.activity_type = 'disposition'
           AND la.metadata LIKE '%"call_verified":false%'
           ${userFilterSql}
         ORDER BY la.created_at DESC
         LIMIT 50`
      )
      .all(...params);

    // Scenario 2: Synced calls with no disposition within ±15m
    const unloggedCalls = db
      .prepare(
        `SELECT cs.id, cs.lead_id, cs.call_type, cs.duration_sec, cs.ring_sec, cs.contact_number,
                cs.matched_label, cs.call_time_ist, cs.call_timestamp, cs.caller_name,
                l.lead_code, l.name AS lead_name, u.name AS mapped_user_name
         FROM callsync_logs cs
         JOIN leads l ON cs.lead_id = l.id
         LEFT JOIN users u ON cs.user_id = u.id
         WHERE cs.lead_id IS NOT NULL
           ${userFilterCallSql}
           AND NOT EXISTS (
             SELECT 1 FROM lead_activities la
             WHERE la.lead_id = cs.lead_id
               AND la.activity_type = 'disposition'
               AND ABS(strftime('%s', la.created_at) - strftime('%s', cs.call_timestamp)) <= 900
           )
         ORDER BY cs.call_timestamp DESC
         LIMIT 50`
      )
      .all(...params);

    const unmatchedCalls = this.listUnmatchedCalls(userScope, 100);

    return {
      unverifiedDispositions,
      unloggedCalls,
      unmatchedCalls,
    };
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
           AND cs.id = (
             SELECT id FROM callsync_logs c2
             WHERE c2.lead_id = cs.lead_id
             ORDER BY c2.call_timestamp DESC, c2.id DESC
             LIMIT 1
           )
           AND NOT EXISTS (
             SELECT 1 FROM lead_activities la
             WHERE la.lead_id = cs.lead_id
               AND la.activity_type = 'disposition'
               AND datetime(la.created_at) >= datetime(cs.call_timestamp)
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

  static getRecentCallsForLead(leadId: number, limit = 10) {
    const db = getDatabase();
    const logs = db
      .prepare(
        `SELECT l.id, l.call_type, l.duration_sec, l.ring_sec, l.contact_number, l.matched_label,
                l.caller_name, l.user_id, l.call_timestamp, l.call_time_ist,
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

    return logs.map((l) => ({
      id: l.id,
      call_type: l.call_type,
      duration_sec: l.duration_sec,
      ring_sec: l.ring_sec,
      contact_number: l.contact_number,
      matched_label: l.matched_label,
      caller_name: l.crm_user_name || l.caller_name || "Caller",
      user_id: l.user_id,
      call_timestamp: l.call_timestamp,
      call_time_ist: l.call_time_ist,
      is_already_logged: linkedCallIds.has(Number(l.id)),
    }));
  }

  static ensureAutoSyncStarted() {
    const g = globalThis as any;
    if (g.__dreamdeskCallSyncTimer) return;
    g.__dreamdeskCallSyncTimer = setInterval(async () => {
      try {
        const cfg = this.getRawSettings();
        if (!cfg.is_enabled || !cfg.company_key) return;
        const lastMs = cfg.last_synced_at ? parseUtcMs(cfg.last_synced_at) : 0;
        if (Date.now() - lastMs < cfg.sync_interval_seconds * 1000) return;
        await this.syncNow({ from: getIstDateString(0), to: getIstDateString(0) });
      } catch {
        // non-blocking background poll
      }
    }, 30_000);
  }
}
