import crypto from "crypto";
import type {
  CreateCampaignInput,
  ListLeadsQuery,
  ListLeadsResult,
  UpdateCampaignInput,
  UpsertIvrInput,
  VbCachedIvr,
  VbCallStatus,
  VbCampaign,
  VbCampaignLead,
  VbCampaignStatus,
  VbSettings,
  VbSettingsPatch,
  VoiceBroadcastDb,
} from "./types";

function nowIso(): string {
  return new Date().toISOString();
}

export function initVoiceBroadcastSchema(db: VoiceBroadcastDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vb_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      is_enabled INTEGER NOT NULL DEFAULT 0,
      smartflo_token TEXT NOT NULL DEFAULT '',
      smartflo_api_key TEXT NOT NULL DEFAULT '',
      active_dids TEXT NOT NULL DEFAULT '[]',
      single_did TEXT NOT NULL DEFAULT '',
      trunk_capacity INTEGER NOT NULL DEFAULT 15,
      customer_ring_timeout INTEGER NOT NULL DEFAULT 30,
      call_timeout INTEGER NOT NULL DEFAULT 1800,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT OR IGNORE INTO vb_settings (id) VALUES (1);

    CREATE TABLE IF NOT EXISTS vb_cached_ivrs (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      recording TEXT NOT NULL DEFAULT '',
      timeout INTEGER NOT NULL DEFAULT 30,
      default_api_key TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vb_campaigns (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'idle',
      concurrency INTEGER NOT NULL DEFAULT 5,
      ivr_id TEXT NOT NULL DEFAULT '',
      ivr_name TEXT NOT NULL DEFAULT '',
      api_key TEXT NOT NULL DEFAULT '',
      did_mode TEXT NOT NULL DEFAULT 'round_robin',
      single_did TEXT NOT NULL DEFAULT '',
      inter_call_delay INTEGER NOT NULL DEFAULT 2,
      dedup_intra_campaign INTEGER NOT NULL DEFAULT 1,
      dedup_cross_active INTEGER NOT NULL DEFAULT 1,
      enable_cooldown INTEGER NOT NULL DEFAULT 1,
      cooldown_answered_hours INTEGER NOT NULL DEFAULT 24,
      cooldown_missed_hours INTEGER NOT NULL DEFAULT 2,
      total_leads INTEGER NOT NULL DEFAULT 0,
      completed_leads INTEGER NOT NULL DEFAULT 0,
      answered_leads INTEGER NOT NULL DEFAULT 0,
      missed_leads INTEGER NOT NULL DEFAULT 0,
      dtmf_leads INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vb_campaign_leads (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL REFERENCES vb_campaigns(id) ON DELETE CASCADE,
      crm_lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      phone_number TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      dtmf TEXT,
      duration INTEGER NOT NULL DEFAULT 0,
      call_id TEXT,
      ref_id TEXT,
      did_used TEXT,
      recording_url TEXT,
      hangup_cause TEXT,
      error_message TEXT,
      dialed_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vb_leads_camp_status ON vb_campaign_leads(campaign_id, status);
    CREATE INDEX IF NOT EXISTS idx_vb_leads_camp_phone ON vb_campaign_leads(campaign_id, phone_number);
    CREATE INDEX IF NOT EXISTS idx_vb_leads_camp_dtmf ON vb_campaign_leads(campaign_id, dtmf);
    CREATE INDEX IF NOT EXISTS idx_vb_leads_phone_completed ON vb_campaign_leads(phone_number, completed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_vb_leads_crm_id ON vb_campaign_leads(crm_lead_id);
  `);
}

function parseActiveDids(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((d) => String(d).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((d) => String(d).trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(/[\s,;]+/)
        .map((d) => d.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function mapSettingsRow(row: Record<string, unknown> | undefined): VbSettings {
  if (!row) {
    return {
      id: 1,
      is_enabled: false,
      smartflo_token: "",
      smartflo_api_key: "",
      active_dids: [],
      single_did: "",
      trunk_capacity: 15,
      customer_ring_timeout: 30,
      call_timeout: 1800,
      updated_at: nowIso(),
    };
  }
  return {
    id: 1,
    is_enabled: Number(row.is_enabled) === 1,
    smartflo_token: String(row.smartflo_token ?? ""),
    smartflo_api_key: String(row.smartflo_api_key ?? ""),
    active_dids: parseActiveDids(row.active_dids),
    single_did: String(row.single_did ?? ""),
    trunk_capacity: Math.max(1, Number(row.trunk_capacity ?? 15)),
    customer_ring_timeout: Math.max(5, Number(row.customer_ring_timeout ?? 30)),
    call_timeout: Math.max(30, Number(row.call_timeout ?? 1800)),
    updated_at: String(row.updated_at ?? nowIso()),
  };
}

export function getVbSettings(db: VoiceBroadcastDb): VbSettings {
  db.prepare("INSERT OR IGNORE INTO vb_settings (id) VALUES (1)").run();
  const row = db.prepare("SELECT * FROM vb_settings WHERE id = 1").get() as
    | Record<string, unknown>
    | undefined;
  return mapSettingsRow(row);
}

export function updateVbSettings(db: VoiceBroadcastDb, patch: VbSettingsPatch): VbSettings {
  const current = getVbSettings(db);
  const next: VbSettings = {
    ...current,
    is_enabled: patch.is_enabled !== undefined ? Boolean(patch.is_enabled) : current.is_enabled,
    smartflo_token:
      patch.smartflo_token !== undefined ? String(patch.smartflo_token).trim() : current.smartflo_token,
    smartflo_api_key:
      patch.smartflo_api_key !== undefined
        ? String(patch.smartflo_api_key).trim()
        : current.smartflo_api_key,
    active_dids:
      patch.active_dids !== undefined ? parseActiveDids(patch.active_dids) : current.active_dids,
    single_did: patch.single_did !== undefined ? String(patch.single_did).trim() : current.single_did,
    trunk_capacity:
      patch.trunk_capacity !== undefined
        ? Math.min(100, Math.max(1, Math.floor(Number(patch.trunk_capacity))))
        : current.trunk_capacity,
    customer_ring_timeout:
      patch.customer_ring_timeout !== undefined
        ? Math.min(120, Math.max(5, Math.floor(Number(patch.customer_ring_timeout))))
        : current.customer_ring_timeout,
    call_timeout:
      patch.call_timeout !== undefined
        ? Math.min(7200, Math.max(30, Math.floor(Number(patch.call_timeout))))
        : current.call_timeout,
    updated_at: nowIso(),
  };

  db.prepare(
    `UPDATE vb_settings
     SET is_enabled = ?,
         smartflo_token = ?,
         smartflo_api_key = ?,
         active_dids = ?,
         single_did = ?,
         trunk_capacity = ?,
         customer_ring_timeout = ?,
         call_timeout = ?,
         updated_at = ?
     WHERE id = 1`
  ).run(
    next.is_enabled ? 1 : 0,
    next.smartflo_token,
    next.smartflo_api_key,
    JSON.stringify(next.active_dids),
    next.single_did,
    next.trunk_capacity,
    next.customer_ring_timeout,
    next.call_timeout,
    next.updated_at
  );

  return next;
}

function mapCachedIvrRow(r: Record<string, unknown>): VbCachedIvr {
  return {
    id: Number(r.id),
    name: String(r.name ?? ""),
    description: String(r.description ?? ""),
    recording: String(r.recording ?? ""),
    timeout: Number(r.timeout ?? 30),
    default_api_key: String(r.default_api_key ?? ""),
    updated_at: String(r.updated_at ?? ""),
  };
}

function isMaskedOrEmptyApiKey(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return trimmed.includes("••••") || trimmed.includes("****");
}

export function getCachedIvrs(db: VoiceBroadcastDb): VbCachedIvr[] {
  const rows = db.prepare("SELECT * FROM vb_cached_ivrs ORDER BY id DESC").all() as Record<
    string,
    unknown
  >[];
  return rows.map(mapCachedIvrRow);
}

export function getVbCachedIvr(db: VoiceBroadcastDb, id: number): VbCachedIvr | null {
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) return null;
  const row = db.prepare("SELECT * FROM vb_cached_ivrs WHERE id = ?").get(numericId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapCachedIvrRow(row) : null;
}

export function upsertVbCachedIvr(db: VoiceBroadcastDb, input: UpsertIvrInput): VbCachedIvr {
  const numericId = Math.floor(Number(input.id));
  if (!Number.isFinite(numericId) || numericId <= 0) {
    throw new Error("Invalid IVR id");
  }

  const existing = getVbCachedIvr(db, numericId);
  const now = nowIso();
  const nextApiKey = !isMaskedOrEmptyApiKey(input.default_api_key)
    ? String(input.default_api_key).trim()
    : existing?.default_api_key ?? "";

  const nextName = String(input.name ?? existing?.name ?? "").trim();
  const nextDescription =
    input.description !== undefined
      ? String(input.description ?? "")
      : existing?.description ?? "";
  const nextRecording =
    input.recording !== undefined ? String(input.recording ?? "") : existing?.recording ?? "";
  const nextTimeout =
    input.timeout !== undefined &&
    input.timeout !== null &&
    Number.isFinite(Number(input.timeout))
      ? Math.max(1, Math.floor(Number(input.timeout)))
      : existing?.timeout ?? 30;

  db.prepare(
    `INSERT INTO vb_cached_ivrs (id, name, description, recording, timeout, default_api_key, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       description = excluded.description,
       recording = excluded.recording,
       timeout = excluded.timeout,
       default_api_key = excluded.default_api_key,
       updated_at = excluded.updated_at`
  ).run(
    numericId,
    nextName,
    nextDescription,
    nextRecording,
    nextTimeout,
    nextApiKey,
    now
  );

  return getVbCachedIvr(db, numericId)!;
}

export function deleteVbCachedIvr(db: VoiceBroadcastDb, id: number): boolean {
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) return false;
  const res = db.prepare("DELETE FROM vb_cached_ivrs WHERE id = ?").run(numericId);
  return res.changes > 0;
}

export function upsertCachedIvrs(
  db: VoiceBroadcastDb,
  ivrs: Array<{
    id: number | string;
    name?: string;
    description?: string;
    recording?: string;
    timeout?: number;
    default_api_key?: string;
  }>
): VbCachedIvr[] {
  const now = nowIso();
  const stmt = db.prepare(`
    INSERT INTO vb_cached_ivrs (id, name, description, recording, timeout, default_api_key, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      recording = excluded.recording,
      timeout = excluded.timeout,
      default_api_key = CASE
        WHEN excluded.default_api_key != '' THEN excluded.default_api_key
        ELSE vb_cached_ivrs.default_api_key
      END,
      updated_at = excluded.updated_at
  `);

  const run = db.transaction(() => {
    for (const ivr of ivrs) {
      const numericId = Number(ivr.id);
      if (!Number.isFinite(numericId)) continue;
      stmt.run(
        numericId,
        String(ivr.name ?? ""),
        String(ivr.description ?? ""),
        String(ivr.recording ?? ""),
        Number(ivr.timeout ?? 30),
        String(ivr.default_api_key ?? ""),
        now
      );
    }
  });
  run();

  return getCachedIvrs(db);
}

function mapCampaignRow(row: Record<string, unknown>): VbCampaign {
  return {
    id: String(row.id),
    name: String(row.name),
    status: String(row.status) as VbCampaignStatus,
    concurrency: Number(row.concurrency ?? 5),
    ivr_id: String(row.ivr_id ?? ""),
    ivr_name: String(row.ivr_name ?? ""),
    api_key: String(row.api_key ?? ""),
    did_mode: (String(row.did_mode ?? "round_robin") === "single" ? "single" : "round_robin"),
    single_did: String(row.single_did ?? ""),
    inter_call_delay: Number(row.inter_call_delay ?? 2),
    dedup_intra_campaign: Number(row.dedup_intra_campaign ?? 1) === 1,
    dedup_cross_active: Number(row.dedup_cross_active ?? 1) === 1,
    enable_cooldown: Number(row.enable_cooldown ?? 1) === 1,
    cooldown_answered_hours: Number(row.cooldown_answered_hours ?? 24),
    cooldown_missed_hours: Number(row.cooldown_missed_hours ?? 2),
    total_leads: Number(row.total_leads ?? 0),
    completed_leads: Number(row.completed_leads ?? 0),
    answered_leads: Number(row.answered_leads ?? 0),
    missed_leads: Number(row.missed_leads ?? 0),
    dtmf_leads: Number(row.dtmf_leads ?? 0),
    created_by: row.created_by ? String(row.created_by) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function createVbCampaign(
  db: VoiceBroadcastDb,
  input: CreateCampaignInput
): VbCampaign {
  const settings = getVbSettings(db);
  const id = `vb_${crypto.randomUUID().slice(0, 8)}`;
  const now = nowIso();
  const trunkCap = settings.trunk_capacity || 15;
  const concurrency = Math.min(trunkCap, Math.max(1, Math.floor(input.concurrency ?? 5)));

  const ivrIdStr = String(input.ivr_id ?? "").trim();
  const ivrIdNum = ivrIdStr ? Number(ivrIdStr) : NaN;
  const cachedIvr = Number.isFinite(ivrIdNum) ? getVbCachedIvr(db, ivrIdNum) : null;
  const resolvedIvrName = String(input.ivr_name || cachedIvr?.name || "");
  const resolvedApiKey = String(
    input.api_key || cachedIvr?.default_api_key || settings.smartflo_api_key || ""
  );

  db.prepare(
    `INSERT INTO vb_campaigns (
      id, name, status, concurrency, ivr_id, ivr_name, api_key,
      did_mode, single_did, inter_call_delay,
      dedup_intra_campaign, dedup_cross_active, enable_cooldown,
      cooldown_answered_hours, cooldown_missed_hours,
      created_by, created_at, updated_at
    ) VALUES (?, ?, 'idle', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.name.trim(),
    concurrency,
    ivrIdStr,
    resolvedIvrName,
    resolvedApiKey,
    input.did_mode === "single" ? "single" : "round_robin",
    String(input.single_did ?? settings.single_did ?? ""),
    Math.max(0, Math.floor(input.inter_call_delay ?? 2)),
    input.dedup_intra_campaign === false ? 0 : 1,
    input.dedup_cross_active === false ? 0 : 1,
    input.enable_cooldown === false ? 0 : 1,
    Math.max(0, Number(input.cooldown_answered_hours ?? 24)),
    Math.max(0, Number(input.cooldown_missed_hours ?? 2)),
    input.created_by ?? null,
    now,
    now
  );

  return getVbCampaign(db, id)!;
}

export function getVbCampaign(db: VoiceBroadcastDb, campaignId: string): VbCampaign | null {
  const row = db.prepare("SELECT * FROM vb_campaigns WHERE id = ?").get(campaignId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapCampaignRow(row) : null;
}

export function listVbCampaigns(db: VoiceBroadcastDb): VbCampaign[] {
  const rows = db
    .prepare("SELECT * FROM vb_campaigns ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];
  return rows.map(mapCampaignRow);
}

export function updateVbCampaignStatus(
  db: VoiceBroadcastDb,
  campaignId: string,
  status: VbCampaignStatus
): void {
  db.prepare("UPDATE vb_campaigns SET status = ?, updated_at = ? WHERE id = ?").run(
    status,
    nowIso(),
    campaignId
  );
}

export function updateVbCampaign(
  db: VoiceBroadcastDb,
  campaignId: string,
  patch: UpdateCampaignInput
): VbCampaign | null {
  const clauses: string[] = [];
  const params: unknown[] = [];

  const assign = (col: string, val: unknown) => {
    clauses.push(`${col} = ?`);
    params.push(val);
  };

  if (patch.name !== undefined) assign("name", patch.name.trim());
  if (patch.concurrency !== undefined) {
    const cap = getVbSettings(db).trunk_capacity || 15;
    assign("concurrency", Math.min(cap, Math.max(1, Math.floor(patch.concurrency))));
  }
  if (patch.ivr_id !== undefined) assign("ivr_id", String(patch.ivr_id));
  if (patch.ivr_name !== undefined) assign("ivr_name", String(patch.ivr_name));
  if (patch.api_key !== undefined) assign("api_key", String(patch.api_key));
  if (patch.did_mode !== undefined) assign("did_mode", patch.did_mode === "single" ? "single" : "round_robin");
  if (patch.single_did !== undefined) assign("single_did", String(patch.single_did));
  if (patch.inter_call_delay !== undefined)
    assign("inter_call_delay", Math.max(0, Math.floor(patch.inter_call_delay)));
  if (patch.dedup_intra_campaign !== undefined)
    assign("dedup_intra_campaign", patch.dedup_intra_campaign ? 1 : 0);
  if (patch.dedup_cross_active !== undefined)
    assign("dedup_cross_active", patch.dedup_cross_active ? 1 : 0);
  if (patch.enable_cooldown !== undefined)
    assign("enable_cooldown", patch.enable_cooldown ? 1 : 0);
  if (patch.cooldown_answered_hours !== undefined)
    assign("cooldown_answered_hours", Math.max(0, Number(patch.cooldown_answered_hours)));
  if (patch.cooldown_missed_hours !== undefined)
    assign("cooldown_missed_hours", Math.max(0, Number(patch.cooldown_missed_hours)));

  if (clauses.length === 0) return getVbCampaign(db, campaignId);

  assign("updated_at", nowIso());
  params.push(campaignId);

  db.prepare(`UPDATE vb_campaigns SET ${clauses.join(", ")} WHERE id = ?`).run(...params);
  return getVbCampaign(db, campaignId);
}

export function deleteVbCampaign(db: VoiceBroadcastDb, campaignId: string): boolean {
  const res = db.prepare("DELETE FROM vb_campaigns WHERE id = ?").run(campaignId);
  return res.changes > 0;
}

export function syncVbCampaignCounters(db: VoiceBroadcastDb, campaignId: string): VbCampaign | null {
  const row = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status NOT IN ('pending', 'dialing', 'ringing', 'connected') THEN 1 ELSE 0 END) as completed,
         SUM(CASE WHEN status IN ('completed', 'answered') THEN 1 ELSE 0 END) as answered,
         SUM(CASE WHEN status IN ('no_answer', 'rejected', 'busy', 'unreachable', 'invalid_number', 'quick_hangup', 'failed') THEN 1 ELSE 0 END) as missed,
         SUM(CASE WHEN dtmf IS NOT NULL AND TRIM(dtmf) != '' AND LOWER(dtmf) != 'none' THEN 1 ELSE 0 END) as dtmf_count
       FROM vb_campaign_leads
       WHERE campaign_id = ?`
    )
    .get(campaignId) as Record<string, number | null> | undefined;

  if (row) {
    db.prepare(
      `UPDATE vb_campaigns
       SET total_leads = ?,
           completed_leads = ?,
           answered_leads = ?,
           missed_leads = ?,
           dtmf_leads = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      Number(row.total ?? 0),
      Number(row.completed ?? 0),
      Number(row.answered ?? 0),
      Number(row.missed ?? 0),
      Number(row.dtmf_count ?? 0),
      nowIso(),
      campaignId
    );
  }
  return getVbCampaign(db, campaignId);
}

function mapLeadRow(row: Record<string, unknown>): VbCampaignLead {
  return {
    id: String(row.id),
    campaign_id: String(row.campaign_id),
    crm_lead_id: row.crm_lead_id !== null && row.crm_lead_id !== undefined ? Number(row.crm_lead_id) : null,
    phone_number: String(row.phone_number),
    name: String(row.name ?? ""),
    status: String(row.status) as VbCallStatus,
    dtmf: row.dtmf !== null && row.dtmf !== undefined ? String(row.dtmf) : null,
    duration: Number(row.duration ?? 0),
    call_id: row.call_id ? String(row.call_id) : null,
    ref_id: row.ref_id ? String(row.ref_id) : null,
    did_used: row.did_used ? String(row.did_used) : null,
    recording_url: row.recording_url ? String(row.recording_url) : null,
    hangup_cause: row.hangup_cause ? String(row.hangup_cause) : null,
    error_message: row.error_message ? String(row.error_message) : null,
    dialed_at: row.dialed_at ? String(row.dialed_at) : null,
    completed_at: row.completed_at ? String(row.completed_at) : null,
    created_at: String(row.created_at),
  };
}

/**
 * Atomically claims the next pending lead using SQLite WAL IMMEDIATE transaction.
 * Prevents duplicate dialing across concurrent channel workers.
 */
export function claimNextPendingLead(
  db: VoiceBroadcastDb,
  campaignId: string,
  didUsed: string
): VbCampaignLead | null {
  const claimTx = db.transaction((): VbCampaignLead | null => {
    const row = db
      .prepare(
        `SELECT * FROM vb_campaign_leads
         WHERE campaign_id = ? AND status = 'pending'
         ORDER BY created_at ASC, id ASC
         LIMIT 1`
      )
      .get(campaignId) as Record<string, unknown> | undefined;

    if (!row) return null;

    const dialedAt = nowIso();
    const res = db
      .prepare(
        `UPDATE vb_campaign_leads
         SET status = 'dialing', did_used = ?, dialed_at = ?, error_message = NULL
         WHERE id = ? AND status = 'pending'`
      )
      .run(didUsed, dialedAt, row.id);

    if (res.changes === 0) return null;

    return {
      ...mapLeadRow(row),
      status: "dialing",
      did_used: didUsed,
      dialed_at: dialedAt,
      error_message: null,
    };
  });

  return claimTx.immediate();
}

export function updateVbLead(
  db: VoiceBroadcastDb,
  leadId: string,
  patch: Partial<
    Pick<
      VbCampaignLead,
      | "crm_lead_id"
      | "status"
      | "dtmf"
      | "duration"
      | "call_id"
      | "ref_id"
      | "did_used"
      | "recording_url"
      | "hangup_cause"
      | "error_message"
      | "dialed_at"
      | "completed_at"
    >
  >
): void {
  const clauses: string[] = [];
  const params: unknown[] = [];

  for (const [key, val] of Object.entries(patch)) {
    if (val !== undefined) {
      clauses.push(`${key} = ?`);
      params.push(val);
    }
  }
  if (clauses.length === 0) return;
  params.push(leadId);
  db.prepare(`UPDATE vb_campaign_leads SET ${clauses.join(", ")} WHERE id = ?`).run(...params);
}

export function resetStuckVbLeads(db: VoiceBroadcastDb, campaignId?: string): number {
  if (campaignId) {
    const res = db
      .prepare(
        `UPDATE vb_campaign_leads
         SET status = 'pending', dialed_at = NULL
         WHERE campaign_id = ? AND status IN ('dialing', 'ringing', 'connected')`
      )
      .run(campaignId);
    return res.changes;
  }
  const res = db
    .prepare(
      `UPDATE vb_campaign_leads
       SET status = 'pending', dialed_at = NULL
       WHERE status IN ('dialing', 'ringing', 'connected')`
    )
    .run();
  return res.changes;
}

export function resetMissedVbLeads(db: VoiceBroadcastDb, campaignId: string): number {
  const res = db
    .prepare(
      `UPDATE vb_campaign_leads
       SET status = 'pending',
           dtmf = NULL,
           duration = 0,
           call_id = NULL,
           ref_id = NULL,
           recording_url = NULL,
           hangup_cause = NULL,
           error_message = NULL,
           dialed_at = NULL,
           completed_at = NULL
       WHERE campaign_id = ?
         AND status IN ('no_answer', 'rejected', 'busy', 'unreachable', 'invalid_number', 'quick_hangup', 'failed')`
    )
    .run(campaignId);
  syncVbCampaignCounters(db, campaignId);
  return res.changes;
}

export function listVbCampaignLeads(
  db: VoiceBroadcastDb,
  campaignId: string,
  query: ListLeadsQuery = {}
): ListLeadsResult {
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const limit = Math.min(200, Math.max(1, Math.floor(query.limit ?? 50)));
  const offset = (page - 1) * limit;

  const where: string[] = ["campaign_id = ?"];
  const params: unknown[] = [campaignId];

  if (query.status && query.status !== "all") {
    if (query.status === "missed") {
      where.push(
        "status IN ('no_answer', 'rejected', 'busy', 'unreachable', 'invalid_number', 'quick_hangup', 'failed')"
      );
    } else if (query.status === "answered") {
      where.push("status IN ('completed', 'answered')");
    } else {
      where.push("status = ?");
      params.push(query.status);
    }
  }

  if (query.dtmf && query.dtmf !== "all") {
    if (query.dtmf === "any") {
      where.push("dtmf IS NOT NULL AND TRIM(dtmf) != '' AND LOWER(dtmf) != 'none'");
    } else {
      where.push("dtmf = ?");
      params.push(query.dtmf);
    }
  }

  if (query.search && query.search.trim()) {
    const q = `%${query.search.trim()}%`;
    where.push("(phone_number LIKE ? OR name LIKE ?)");
    params.push(q, q);
  }

  const whereSql = where.join(" AND ");
  const countRow = db
    .prepare(`SELECT COUNT(*) as total FROM vb_campaign_leads WHERE ${whereSql}`)
    .get(...params) as { total: number };
  const total = Number(countRow?.total ?? 0);

  const rows = db
    .prepare(
      `SELECT * FROM vb_campaign_leads
       WHERE ${whereSql}
       ORDER BY COALESCE(completed_at, dialed_at, created_at) DESC, id ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Record<string, unknown>[];

  return {
    leads: rows.map(mapLeadRow),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export function getVbCampaignLeadsForExport(
  db: VoiceBroadcastDb,
  campaignId: string,
  status?: string
): VbCampaignLead[] {
  const where: string[] = ["campaign_id = ?"];
  const params: unknown[] = [campaignId];
  if (status && status !== "all") {
    if (status === "missed") {
      where.push(
        "status IN ('no_answer', 'rejected', 'busy', 'unreachable', 'invalid_number', 'quick_hangup', 'failed')"
      );
    } else if (status === "answered") {
      where.push("status IN ('completed', 'answered')");
    } else {
      where.push("status = ?");
      params.push(status);
    }
  }
  const rows = db
    .prepare(
      `SELECT * FROM vb_campaign_leads
       WHERE ${where.join(" AND ")}
       ORDER BY created_at ASC`
    )
    .all(...params) as Record<string, unknown>[];
  return rows.map(mapLeadRow);
}
