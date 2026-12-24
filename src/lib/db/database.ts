import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import { initVoiceBroadcastSchema } from "@/lib/modules/voice-broadcast/schema";

let dbInstance: Database.Database | null = null;

export function getDatabase(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const dataDir = process.env.DATABASE_DIR || path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "crm.db");
  const db = new Database(dbPath, { timeout: 15000 });

  // High performance SQLite tuning for 500k+ records
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("cache_size = -64000"); // 64MB memory cache
  db.pragma("mmap_size = 268435456"); // 256MB memory-mapped I/O for fast reads
  db.pragma("temp_store = MEMORY");
  db.pragma("wal_autocheckpoint = 10000");
  db.pragma("foreign_keys = ON");

  initializeSchema(db);

  dbInstance = db;
  return dbInstance;
}

function hasMigration(db: Database.Database, key: string): boolean {
  const row = db.prepare("SELECT 1 FROM schema_migrations WHERE key = ?").get(key);
  return Boolean(row);
}

function markMigrationDone(db: Database.Database, key: string): void {
  db.prepare("INSERT OR IGNORE INTO schema_migrations (key) VALUES (?)").run(key);
}

function initializeSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      key TEXT PRIMARY KEY,
      applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS db_maintenance_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_version TEXT NOT NULL,
      trigger TEXT NOT NULL DEFAULT 'deploy',
      status TEXT NOT NULL DEFAULT 'ok',
      started_at DATETIME NOT NULL,
      finished_at DATETIME,
      duration_ms INTEGER,
      indexes_checked INTEGER DEFAULT 0,
      rows_normalized INTEGER DEFAULT 0,
      fts_status TEXT,
      summary_json TEXT,
      error_message TEXT
    );
  `);

  // 1. Counselors / Users
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL DEFAULT 'counselor',
      status TEXT NOT NULL DEFAULT 'active',
      avatar_color TEXT DEFAULT '#3b82f6',
      password_hash TEXT,
      salt TEXT,
      team_lead_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS system_errors (
      id TEXT PRIMARY KEY,
      error_code TEXT NOT NULL,
      message TEXT NOT NULL,
      details TEXT,
      stack TEXT,
      endpoint TEXT,
      http_status INTEGER DEFAULT 500,
      user_id TEXT,
      user_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_system_errors_created ON system_errors(created_at);
    CREATE INDEX IF NOT EXISTS idx_system_errors_code ON system_errors(error_code);
  `);

  // Migrations for existing DBs
  try {
    db.exec(`ALTER TABLE users ADD COLUMN password_hash TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE users ADD COLUMN salt TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE users ADD COLUMN last_login_at DATETIME;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE users ADD COLUMN last_login_ip TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE users ADD COLUMN last_login_location TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE users ADD COLUMN deactivated_at DATETIME;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE users ADD COLUMN deactivated_by TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE sessions ADD COLUMN ip_address TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE sessions ADD COLUMN location TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE sessions ADD COLUMN user_agent TEXT;`);
  } catch {}

  // 2. Dynamic Schema Metadata (Headers Registry)
  db.exec(`
    CREATE TABLE IF NOT EXISTS lead_schema_meta (
      id TEXT PRIMARY KEY,
      key_name TEXT UNIQUE NOT NULL,
      display_label TEXT NOT NULL,
      data_type TEXT NOT NULL DEFAULT 'string',
      is_filterable INTEGER NOT NULL DEFAULT 1,
      filter_type TEXT NOT NULL DEFAULT 'faceted',
      is_visible INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      icon TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const schemaMetaCols = db.prepare("PRAGMA table_info(lead_schema_meta)").all() as { name: string }[];
  if (!schemaMetaCols.some((c) => c.name === "icon")) {
    db.exec("ALTER TABLE lead_schema_meta ADD COLUMN icon TEXT;");
  }

  // 3. Campaigns Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      channel TEXT NOT NULL DEFAULT 'General',
      target_audience TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 4. Customizable Dispositions Table
  db.exec(`
    -- 4a. Disposition Categories / Customizable Sales Funnel Stages
    CREATE TABLE IF NOT EXISTS disposition_categories (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      behavior TEXT NOT NULL DEFAULT 'neutral', -- 'positive' | 'neutral' | 'unreachable' | 'negative'
      color TEXT NOT NULL DEFAULT 'emerald',
      icon TEXT NOT NULL DEFAULT 'flame',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_funnel_stage INTEGER NOT NULL DEFAULT 1,
      is_won INTEGER NOT NULL DEFAULT 0,
      target_status TEXT,
      department TEXT NOT NULL DEFAULT 'general',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 4. Customizable Dispositions Table
    CREATE TABLE IF NOT EXISTS dispositions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL DEFAULT 'neutral', -- 'positive', 'neutral', 'negative', 'unreachable'
      color TEXT DEFAULT '#3b82f6',
      score INTEGER DEFAULT 0,
      requires_callback INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      display_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 4b. Two-Level Sub-Dispositions Table
    CREATE TABLE IF NOT EXISTS sub_dispositions (
      id TEXT PRIMARY KEY,
      disposition_id TEXT NOT NULL REFERENCES dispositions(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      score INTEGER DEFAULT 0,
      display_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_sub_disp_parent ON sub_dispositions(disposition_id);

    -- 4c. Saved Views Table (Filters, Columns, Sorting Presets)
    CREATE TABLE IF NOT EXISTS saved_views (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      filters TEXT NOT NULL DEFAULT '{}',
      search TEXT DEFAULT '',
      visible_columns TEXT,
      sort_by TEXT DEFAULT 'created_at',
      sort_order TEXT DEFAULT 'desc',
      is_default INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 4d. WhatsApp Message Templates Table
    CREATE TABLE IF NOT EXISTS whatsapp_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      template_body TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- 4e. Automated Lead Assignment Rules Table
    CREATE TABLE IF NOT EXISTS assignment_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      criteria_field TEXT NOT NULL,
      criteria_value TEXT NOT NULL,
      assigned_to TEXT REFERENCES users(id) ON DELETE CASCADE,
      is_active INTEGER DEFAULT 1,
      priority INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 5. Campaign <-> Disposition Link Table (Many-to-Many)
  db.exec(`
    CREATE TABLE IF NOT EXISTS campaign_dispositions (
      campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
      disposition_id TEXT REFERENCES dispositions(id) ON DELETE CASCADE,
      PRIMARY KEY (campaign_id, disposition_id)
    );
  `);

  // 6. Leads (Core indexed columns + dynamic raw_attributes JSON)
  db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_code TEXT UNIQUE NOT NULL,
      name TEXT,
      phone TEXT,
      email TEXT,
      status TEXT NOT NULL DEFAULT 'New',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      assigned_at DATETIME,
      campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
      disposition_id TEXT REFERENCES dispositions(id) ON DELETE SET NULL,
      sub_disposition_id TEXT REFERENCES sub_dispositions(id) ON DELETE SET NULL,
      callback_at DATETIME,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_attempt_at DATETIME,
      cooldown_until DATETIME,
      call_outcome TEXT,
      tags TEXT DEFAULT '[]',
      raw_attributes TEXT NOT NULL DEFAULT '{}',
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(phone);
    CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
    CREATE INDEX IF NOT EXISTS idx_leads_assigned ON leads(assigned_to);
    CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_leads_name ON leads(name);
  `);

  // Migration check: Add campaign_id, disposition_id, sub_disposition_id, callback_at, tags, attempt_count, cooldown_until, call_outcome
  const leadCols = db.pragma("table_info(leads)") as { name: string }[];
  const existingColNames = new Set(leadCols.map((c) => c.name));

  if (!existingColNames.has("campaign_id")) {
    db.exec("ALTER TABLE leads ADD COLUMN campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL;");
  }
  if (!existingColNames.has("disposition_id")) {
    db.exec("ALTER TABLE leads ADD COLUMN disposition_id TEXT REFERENCES dispositions(id) ON DELETE SET NULL;");
  }
  if (!existingColNames.has("sub_disposition_id")) {
    db.exec("ALTER TABLE leads ADD COLUMN sub_disposition_id TEXT REFERENCES sub_dispositions(id) ON DELETE SET NULL;");
  }
  if (!existingColNames.has("callback_at")) {
    db.exec("ALTER TABLE leads ADD COLUMN callback_at DATETIME;");
  }
  if (!existingColNames.has("attempt_count")) {
    db.exec("ALTER TABLE leads ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;");
  }
  if (!existingColNames.has("last_attempt_at")) {
    db.exec("ALTER TABLE leads ADD COLUMN last_attempt_at DATETIME;");
  }
  if (!existingColNames.has("cooldown_until")) {
    db.exec("ALTER TABLE leads ADD COLUMN cooldown_until DATETIME;");
  }
  if (!existingColNames.has("call_outcome")) {
    db.exec("ALTER TABLE leads ADD COLUMN call_outcome TEXT;");
  }
  if (!existingColNames.has("tags")) {
    db.exec("ALTER TABLE leads ADD COLUMN tags TEXT DEFAULT '[]';");
  }
  if (!existingColNames.has("phone_label")) {
    db.exec("ALTER TABLE leads ADD COLUMN phone_label TEXT DEFAULT 'Primary';");
  }
  if (!existingColNames.has("alternate_contacts")) {
    db.exec("ALTER TABLE leads ADD COLUMN alternate_contacts TEXT DEFAULT '[]';");
  }
  if (!existingColNames.has("assignment_batch_id")) {
    db.exec("ALTER TABLE leads ADD COLUMN assignment_batch_id TEXT;");
  }
  if (!existingColNames.has("is_reassigned")) {
    db.exec("ALTER TABLE leads ADD COLUMN is_reassigned INTEGER NOT NULL DEFAULT 0;");
  }
  if (!existingColNames.has("previous_counselor_name")) {
    db.exec("ALTER TABLE leads ADD COLUMN previous_counselor_name TEXT;");
  }
  if (!existingColNames.has("previous_disposition_name")) {
    db.exec("ALTER TABLE leads ADD COLUMN previous_disposition_name TEXT;");
  }
  if (!existingColNames.has("previous_notes")) {
    db.exec("ALTER TABLE leads ADD COLUMN previous_notes TEXT;");
  }
  if (!existingColNames.has("reassigned_at")) {
    db.exec("ALTER TABLE leads ADD COLUMN reassigned_at DATETIME;");
  }
  if (!existingColNames.has("priority_score")) {
    db.exec("ALTER TABLE leads ADD COLUMN priority_score INTEGER DEFAULT 50;");
    db.exec(`
      UPDATE leads
      SET priority_score = COALESCE(CAST(json_extract(raw_attributes, '$.score') AS INTEGER), 50)
      WHERE priority_score IS NULL OR json_extract(raw_attributes, '$.score') IS NOT NULL;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS assignment_batches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      filter_params TEXT NOT NULL DEFAULT '{}',
      filter_summary TEXT,
      mode TEXT NOT NULL DEFAULT 'auto',
      campaign_id TEXT,
      created_by TEXT,
      created_by_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS assignment_batch_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id TEXT NOT NULL REFERENCES assignment_batches(id) ON DELETE CASCADE,
      lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      assigned_to TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'initial',
      assigned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      handed_off_at DATETIME,
      handoff_status TEXT,
      handoff_disposition_id TEXT,
      handoff_attempt_count INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_leads_assignment_batch ON leads(assignment_batch_id);
    CREATE INDEX IF NOT EXISTS idx_abm_batch ON assignment_batch_members(batch_id);
    CREATE INDEX IF NOT EXISTS idx_abm_user ON assignment_batch_members(assigned_to, assigned_at DESC);
    CREATE INDEX IF NOT EXISTS idx_abm_lead ON assignment_batch_members(lead_id);

    CREATE TABLE IF NOT EXISTS campaign_funnel_stages (
      campaign_id TEXT NOT NULL,
      stage_id TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (campaign_id, stage_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cfs_campaign ON campaign_funnel_stages(campaign_id, display_order);

    CREATE TABLE IF NOT EXISTS flows (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      template_id TEXT,
      is_default INTEGER NOT NULL DEFAULT 0,
      temperature_thresholds_json TEXT NOT NULL DEFAULT '{"hot":70,"warm":40,"cool":15}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS flow_stages (
      id TEXT PRIMARY KEY,
      flow_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'blue',
      icon TEXT NOT NULL DEFAULT 'sparkles',
      is_won INTEGER NOT NULL DEFAULT 0,
      is_terminal INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      legacy_category_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_flow_stages_flow ON flow_stages(flow_id, display_order);

    CREATE TABLE IF NOT EXISTS flow_outcomes (
      id TEXT PRIMARY KEY,
      flow_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      stage_id TEXT,
      name TEXT NOT NULL,
      behavior TEXT NOT NULL DEFAULT 'follow_up',
      color TEXT NOT NULL DEFAULT '#3b82f6',
      next_stage_id TEXT,
      score_delta INTEGER NOT NULL DEFAULT 0,
      follow_up_preset TEXT NOT NULL DEFAULT 'none',
      require_note INTEGER NOT NULL DEFAULT 0,
      suppress_acquisition INTEGER NOT NULL DEFAULT 0,
      whatsapp_intent INTEGER NOT NULL DEFAULT 0,
      sub_dispositions_json TEXT NOT NULL DEFAULT '[]',
      display_order INTEGER NOT NULL DEFAULT 0,
      legacy_disposition_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_flow_outcomes_flow ON flow_outcomes(flow_id, stage_id, display_order);

    CREATE TABLE IF NOT EXISTS flow_campaign_links (
      flow_id TEXT NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
      campaign_id TEXT NOT NULL,
      PRIMARY KEY (flow_id, campaign_id)
    );
    CREATE INDEX IF NOT EXISTS idx_fcl_campaign ON flow_campaign_links(campaign_id);

    CREATE TABLE IF NOT EXISTS lead_attachments (
      id TEXT PRIMARY KEY,
      lead_id INTEGER NOT NULL,
      activity_id INTEGER,
      field_key TEXT,
      label TEXT,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT,
      size_bytes INTEGER NOT NULL,
      uploaded_by TEXT,
      uploaded_by_name TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_lead_attachments_lead ON lead_attachments(lead_id);
  `);

  const foCols = db.prepare("PRAGMA table_info(flow_outcomes)").all() as { name: string }[];
  const foColNames = new Set(foCols.map((c) => c.name));
  if (!foColNames.has("inputs_json")) {
    db.exec("ALTER TABLE flow_outcomes ADD COLUMN inputs_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!foColNames.has("sub_configs_json")) {
    db.exec("ALTER TABLE flow_outcomes ADD COLUMN sub_configs_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!foColNames.has("actions_json")) {
    db.exec("ALTER TABLE flow_outcomes ADD COLUMN actions_json TEXT NOT NULL DEFAULT '{}';");
  }
  if (!foColNames.has("call_log_rule_json")) {
    db.exec("ALTER TABLE flow_outcomes ADD COLUMN call_log_rule_json TEXT DEFAULT NULL;");
  }

  const abCols = db.prepare("PRAGMA table_info(assignment_batches)").all() as { name: string }[];
  const abColNames = new Set(abCols.map((c) => c.name));
  if (!abColNames.has("campaign_id")) {
    db.exec("ALTER TABLE assignment_batches ADD COLUMN campaign_id TEXT;");
  }

  const abmCols = db.prepare("PRAGMA table_info(assignment_batch_members)").all() as { name: string }[];
  const abmColNames = new Set(abmCols.map((c) => c.name));
  if (!abmColNames.has("handed_off_at")) {
    db.exec("ALTER TABLE assignment_batch_members ADD COLUMN handed_off_at DATETIME;");
  }
  if (!abmColNames.has("handoff_status")) {
    db.exec("ALTER TABLE assignment_batch_members ADD COLUMN handoff_status TEXT;");
  }
  if (!abmColNames.has("handoff_disposition_id")) {
    db.exec("ALTER TABLE assignment_batch_members ADD COLUMN handoff_disposition_id TEXT;");
  }
  if (!abmColNames.has("handoff_attempt_count")) {
    db.exec("ALTER TABLE assignment_batch_members ADD COLUMN handoff_attempt_count INTEGER;");
  }

  db.exec(`

    CREATE TABLE IF NOT EXISTS background_jobs (
      id TEXT PRIMARY KEY,
      job_type TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      total_items INTEGER NOT NULL DEFAULT 0,
      processed_items INTEGER NOT NULL DEFAULT 0,
      success_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      result_summary TEXT,
      logs TEXT DEFAULT '[]',
      created_by TEXT,
      created_by_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME
    );
    CREATE INDEX IF NOT EXISTS idx_bg_jobs_created ON background_jobs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bg_jobs_status ON background_jobs(status);
  `);


  // Optimize indices for high-volume 500k lead queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_leads_campaign ON leads(campaign_id);
    CREATE INDEX IF NOT EXISTS idx_leads_disposition ON leads(disposition_id);
    CREATE INDEX IF NOT EXISTS idx_leads_sub_disposition ON leads(sub_disposition_id);
    CREATE INDEX IF NOT EXISTS idx_leads_callback ON leads(callback_at);
    CREATE INDEX IF NOT EXISTS idx_leads_cooldown ON leads(cooldown_until);
    CREATE INDEX IF NOT EXISTS idx_leads_attempts ON leads(attempt_count);
  `);

  // 7. Activity Logs for Bulk Operations
  db.exec(`
    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action_type TEXT NOT NULL,
      description TEXT NOT NULL,
      affected_count INTEGER NOT NULL DEFAULT 0,
      metadata TEXT,
      performed_by TEXT DEFAULT 'Admin',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC);
  `);

  // 8. Dedicated Individual Lead Audit Trail & Activity Logs
  db.exec(`
    CREATE TABLE IF NOT EXISTS lead_activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL,
      activity_type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      old_value TEXT,
      new_value TEXT,
      metadata TEXT,
      performed_by_id TEXT,
      performed_by_name TEXT DEFAULT 'System',
      performed_by_role TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_lead_activities_lead ON lead_activities(lead_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_lead_activities_type ON lead_activities(activity_type);
  `);

  // 9. Governance & Policy System Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS crm_policies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      policy_type TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      config TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 10. Institutional CRM Tasks Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS crm_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      assigned_to TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      priority TEXT NOT NULL DEFAULT 'normal',
      due_date DATETIME NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_by TEXT DEFAULT 'Admin',
      source_action TEXT DEFAULT 'bulk_action',
      completed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_crm_tasks_assigned_status ON crm_tasks(assigned_to, status);
    CREATE INDEX IF NOT EXISTS idx_crm_tasks_priority ON crm_tasks(priority);
    CREATE INDEX IF NOT EXISTS idx_crm_tasks_due ON crm_tasks(due_date);
    CREATE INDEX IF NOT EXISTS idx_crm_tasks_lead ON crm_tasks(lead_id);
  `);

  // 11. Caller & User Notifications Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'task',
      priority TEXT NOT NULL DEFAULT 'normal',
      metadata TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_user_notif_unread ON user_notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_user_notif_user_time ON user_notifications(user_id, created_at DESC);
  `);

  // 11b. Mobile Push Notification Tokens (Expo / Android)
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'android',
      device_name TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, token)
    );
    CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens(user_id);
  `);

  // 11b-2. External API Keys (Bearer / X-API-Key)
  db.exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_used_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
  `);

  // 11b-3. Outbound Webhooks & Delivery Logs
  db.exec(`
    CREATE TABLE IF NOT EXISTS outbound_webhooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      secret TEXT,
      events TEXT NOT NULL DEFAULT '[]',
      payload_mode TEXT NOT NULL DEFAULT 'rich',
      payload_sections TEXT NOT NULL DEFAULT '["lead","event","disposition","call","assigned_user","campaign"]',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_status INTEGER,
      last_triggered_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      webhook_id TEXT NOT NULL REFERENCES outbound_webhooks(id) ON DELETE CASCADE,
      event TEXT NOT NULL,
      status INTEGER NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 1,
      payload_preview TEXT,
      response_preview TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_wh ON webhook_deliveries(webhook_id, id DESC);
  `);
  try {
    db.exec("ALTER TABLE outbound_webhooks ADD COLUMN payload_mode TEXT NOT NULL DEFAULT 'rich'");
  } catch {}
  try {
    db.exec(
      "ALTER TABLE outbound_webhooks ADD COLUMN payload_sections TEXT NOT NULL DEFAULT '[\"lead\",\"event\",\"disposition\",\"call\",\"assigned_user\",\"campaign\"]'"
    );
  } catch {}

  // 11c. Broadcast Notifications & Recipient Audit Log
  db.exec(`
    CREATE TABLE IF NOT EXISTS broadcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'normal',
      target_type TEXT NOT NULL DEFAULT 'all', -- 'all' | 'roles' | 'users'
      target_values TEXT NOT NULL DEFAULT '[]',
      action_buttons TEXT NOT NULL DEFAULT '[]',
      require_ack INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      total_recipients INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_broadcasts_creator ON broadcasts(created_by, created_at DESC);

    CREATE TABLE IF NOT EXISTS broadcast_recipients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      broadcast_id INTEGER NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      notification_id INTEGER,
      delivered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      read_at DATETIME,
      response_action_id TEXT,
      response_action_label TEXT,
      response_note TEXT,
      responded_at DATETIME,
      UNIQUE(broadcast_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_bid ON broadcast_recipients(broadcast_id);
    CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_uid ON broadcast_recipients(user_id);
  `);

  // 11d. Kapso Integrated WhatsApp Business Settings, Conversations & Messages
  db.exec(`
    CREATE TABLE IF NOT EXISTS whatsapp_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      kapso_api_key TEXT,
      phone_number_id TEXT,
      business_account_id TEXT,
      webhook_secret TEXT,
      display_phone_number TEXT,
      is_connected INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS whatsapp_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kapso_conversation_id TEXT,
      lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      phone_number TEXT NOT NULL,
      phone_digits TEXT NOT NULL,
      contact_name TEXT,
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'resolved'
      unread_count INTEGER NOT NULL DEFAULT 0,
      last_message_preview TEXT,
      last_message_direction TEXT DEFAULT 'outbound',
      last_message_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_inbound_at DATETIME,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(phone_digits)
    );
    CREATE INDEX IF NOT EXISTS idx_wa_conv_lead ON whatsapp_conversations(lead_id);
    CREATE INDEX IF NOT EXISTS idx_wa_conv_assigned ON whatsapp_conversations(assigned_to, status);
    CREATE INDEX IF NOT EXISTS idx_wa_conv_last_msg ON whatsapp_conversations(last_message_at DESC);

    CREATE TABLE IF NOT EXISTS whatsapp_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES whatsapp_conversations(id) ON DELETE CASCADE,
      kapso_message_id TEXT,
      lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      direction TEXT NOT NULL, -- 'inbound' | 'outbound'
      message_type TEXT NOT NULL DEFAULT 'text',
      body TEXT NOT NULL,
      template_name TEXT,
      media_url TEXT,
      status TEXT NOT NULL DEFAULT 'sent', -- 'queued' | 'sent' | 'delivered' | 'read' | 'failed'
      error_message TEXT,
      sent_by TEXT,
      sent_by_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_wa_msg_conv ON whatsapp_messages(conversation_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_wa_msg_kapso_id ON whatsapp_messages(kapso_message_id);

    CREATE TABLE IF NOT EXISTS whatsapp_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      lead_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      started_at TEXT NOT NULL,
      last_message_at TEXT NOT NULL,
      ended_at TEXT,
      message_count_out INTEGER NOT NULL DEFAULT 0,
      message_count_in INTEGER NOT NULL DEFAULT 0,
      activity_id INTEGER,
      ai_summary TEXT,
      suggested_disposition_id TEXT,
      applied_disposition_id TEXT,
      score_delta REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_wa_sessions_conv_status ON whatsapp_sessions(conversation_id, status);
    CREATE INDEX IF NOT EXISTS idx_wa_sessions_lead_status ON whatsapp_sessions(lead_id, status);

    CREATE TABLE IF NOT EXISTS ai_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      provider TEXT NOT NULL DEFAULT 'gemini',
      gemini_api_key TEXT,
      model TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
      tone TEXT NOT NULL DEFAULT 'Warm, helpful, concise admissions counselor',
      knowledge_base TEXT,
      guardrails TEXT,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS crm_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      org_name TEXT NOT NULL DEFAULT 'DreamDesk CRM',
      default_country_code TEXT NOT NULL DEFAULT '+91',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      guide_dismissed INTEGER NOT NULL DEFAULT 0,
      seed_completed INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS callsync_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      api_url TEXT NOT NULL DEFAULT '',
      company_key TEXT,
      is_enabled INTEGER NOT NULL DEFAULT 0,
      sync_interval_seconds INTEGER NOT NULL DEFAULT 30,
      last_synced_at DATETIME,
      last_sync_status TEXT,
      last_sync_count INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS callsync_caller_map (
      caller_id INTEGER PRIMARY KEY,
      caller_name TEXT,
      employee_id TEXT,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS callsync_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      call_hash TEXT NOT NULL UNIQUE,
      caller_id INTEGER NOT NULL,
      caller_name TEXT,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      matched_label TEXT,
      contact_number TEXT NOT NULL,
      phone_digits TEXT NOT NULL,
      call_type TEXT NOT NULL,
      call_time_ist TEXT NOT NULL,
      call_timestamp DATETIME NOT NULL,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      ring_sec INTEGER,
      note TEXT,
      attempt_summary TEXT,
      recording_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_callsync_logs_lead ON callsync_logs(lead_id, call_timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_callsync_logs_digits ON callsync_logs(phone_digits);
    CREATE INDEX IF NOT EXISTS idx_callsync_logs_user ON callsync_logs(user_id, call_timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_callsync_logs_ts ON callsync_logs(call_timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_callsync_logs_type_ts ON callsync_logs(call_type, call_timestamp);
    CREATE INDEX IF NOT EXISTS idx_callsync_logs_digits_ts ON callsync_logs(phone_digits, call_timestamp);

    CREATE TABLE IF NOT EXISTS callsync_dismissed_calls (
      call_log_id INTEGER PRIMARY KEY,
      dismissed_by TEXT,
      dismissed_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const callSyncCols = db.prepare("PRAGMA table_info(callsync_logs)").all() as { name: string }[];
  const callSyncColNames = new Set(callSyncCols.map((c) => c.name));
  const callSyncMigrations: [string, string][] = [
    ["remote_call_id", "INTEGER"],
    ["contact_name", "TEXT"],
    ["sim_label", "TEXT"],
    ["attempts_after_missed", "INTEGER"],
    ["never_attended", "INTEGER DEFAULT 0"],
    ["callback_after_sec", "INTEGER"],
    ["source", "TEXT NOT NULL DEFAULT 'mobile_app'"],
    ["recording_status", "TEXT NOT NULL DEFAULT 'none'"],
    ["recording_storage", "TEXT NOT NULL DEFAULT 'remote'"],
    ["recording_gdrive_file_id", "TEXT"],
    ["recording_local_path", "TEXT"],
    ["recording_mime", "TEXT"],
    ["device_id", "TEXT"],
    ["metadata_json", "TEXT"],
    ["geocoded_location", "TEXT"],
    ["country_iso", "TEXT"],
  ];
  for (const [col, def] of callSyncMigrations) {
    if (!callSyncColNames.has(col)) {
      db.exec(`ALTER TABLE callsync_logs ADD COLUMN ${col} ${def};`);
    }
  }

  const callSyncSettingsCols = db.prepare("PRAGMA table_info(callsync_settings)").all() as { name: string }[];
  const callSyncSettingsColNames = new Set(callSyncSettingsCols.map((c) => c.name));
  const callSyncSettingsMigrations: [string, string][] = [
    ["recording_storage_mode", "TEXT NOT NULL DEFAULT 'local'"],
    ["recording_retention_days", "INTEGER NOT NULL DEFAULT 0"],
    ["gdrive_client_id", "TEXT"],
    ["gdrive_client_secret", "TEXT"],
    ["gdrive_refresh_token", "TEXT"],
    ["gdrive_account_email", "TEXT"],
    ["gdrive_root_folder_id", "TEXT"],
    ["gdrive_root_folder_name", "TEXT DEFAULT 'DreamDesk Call Recordings'"],
    ["gdrive_connected_at", "DATETIME"],
  ];
  for (const [col, def] of callSyncSettingsMigrations) {
    if (!callSyncSettingsColNames.has(col)) {
      db.exec(`ALTER TABLE callsync_settings ADD COLUMN ${col} ${def};`);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS mobile_sync_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL,
      device_model TEXT,
      android_version TEXT,
      app_version TEXT,
      work_sim_slot INTEGER,
      work_sim_label TEXT,
      recording_enabled INTEGER NOT NULL DEFAULT 0,
      recording_folder_configured INTEGER NOT NULL DEFAULT 0,
      battery_exempt INTEGER NOT NULL DEFAULT 0,
      pending_calls_count INTEGER NOT NULL DEFAULT 0,
      pending_recordings_count INTEGER NOT NULL DEFAULT 0,
      last_sync_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_call_at DATETIME,
      last_error TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, device_id)
    );
    CREATE INDEX IF NOT EXISTS idx_mobile_sync_devices_user ON mobile_sync_devices(user_id, last_sync_at DESC);
  `);

  const mobileDevCols = db.prepare("PRAGMA table_info(mobile_sync_devices)").all() as { name: string }[];
  const mobileDevColNames = new Set(mobileDevCols.map((c) => c.name));
  const mobileDevMigrations: [string, string][] = [
    ["backfill_status", "TEXT DEFAULT 'idle'"],
    ["backfill_total", "INTEGER NOT NULL DEFAULT 0"],
    ["backfill_done", "INTEGER NOT NULL DEFAULT 0"],
    ["backfill_oldest_at", "DATETIME"],
    ["backfill_newest_at", "DATETIME"],
    ["skipped_sim_count", "INTEGER NOT NULL DEFAULT 0"],
    ["last_skipped_account_id", "TEXT"],
  ];
  for (const [col, def] of mobileDevMigrations) {
    if (!mobileDevColNames.has(col)) {
      db.exec(`ALTER TABLE mobile_sync_devices ADD COLUMN ${col} ${def};`);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS call_log_watches (
      id TEXT PRIMARY KEY,
      lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      watched_phones TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'waiting', -- 'waiting' | 'matched_unreachable' | 'matched_connected' | 'expired' | 'cancelled'
      matched_call_id INTEGER,
      expires_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME
    );
    CREATE INDEX IF NOT EXISTS idx_call_watches_status ON call_log_watches(status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_call_watches_lead ON call_log_watches(lead_id, status);
  `);

  // 12. Operational & Team Work Tasks (One-time, Recurring, Timed, Linked)
  db.exec(`
    CREATE TABLE IF NOT EXISTS work_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      task_type TEXT NOT NULL DEFAULT 'one_time', -- 'one_time' | 'recurring' | 'timed'
      recurrence_rule TEXT,                       -- 'daily' | 'weekdays' | 'weekly' | 'monthly' | NULL
      time_limit_minutes INTEGER,                 -- Duration limit in minutes
      started_at DATETIME,                        -- When timer / doing started
      due_at DATETIME,                            -- Hard deadline
      status TEXT NOT NULL DEFAULT 'todo',        -- 'todo' | 'in_progress' | 'done'
      progress_pct INTEGER NOT NULL DEFAULT 0,    -- 0..100
      priority TEXT NOT NULL DEFAULT 'normal',    -- 'urgent' | 'high' | 'normal' | 'low'
      assigned_to TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL,
      depends_on_task_id INTEGER REFERENCES work_tasks(id) ON DELETE SET NULL,
      last_completed_at DATETIME,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_work_tasks_assigned ON work_tasks(assigned_to, is_archived, status);
    CREATE INDEX IF NOT EXISTS idx_work_tasks_dep ON work_tasks(depends_on_task_id);
    CREATE INDEX IF NOT EXISTS idx_work_tasks_due ON work_tasks(due_at);

    CREATE TABLE IF NOT EXISTS work_task_checklist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES work_tasks(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      is_done INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_work_checklist_task ON work_task_checklist(task_id);

    CREATE TABLE IF NOT EXISTS work_task_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES work_tasks(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      action TEXT NOT NULL,           -- 'created' | 'started' | 'progress' | 'completed' | 'note' | 'unblocked' | 'reminded'
      cycle_date TEXT,                -- 'YYYY-MM-DD'
      progress_pct INTEGER,
      duration_seconds INTEGER,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_work_logs_task ON work_task_logs(task_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_work_logs_date ON work_task_logs(cycle_date, user_id);

    CREATE TABLE IF NOT EXISTS daily_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      checkin_date TEXT NOT NULL,
      presence_status TEXT NOT NULL DEFAULT 'available', -- 'available' | 'busy' | 'break' | 'wrap_up' | 'offline'
      morning_focus TEXT,
      checked_in_at DATETIME,
      eod_submitted_at DATETIME,
      eod_notes TEXT,
      eod_blockers TEXT,
      eod_auto_stats TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, checkin_date)
    );
    CREATE INDEX IF NOT EXISTS idx_daily_checkins_date ON daily_checkins(checkin_date, user_id);
    UPDATE daily_checkins SET presence_status = 'available' WHERE presence_status = 'on_calls';

    CREATE TABLE IF NOT EXISTS daily_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT, -- NULL = team-wide default, non-null = per-caller override
      calls_target INTEGER NOT NULL DEFAULT 50,
      connected_target INTEGER NOT NULL DEFAULT 15,
      whatsapp_target INTEGER NOT NULL DEFAULT 15,
      tasks_target INTEGER NOT NULL DEFAULT 5,
      conversions_target INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_targets_user ON daily_targets(COALESCE(user_id, '__default__'));

    CREATE TABLE IF NOT EXISTS work_task_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      task_type TEXT NOT NULL DEFAULT 'one_time',
      recurrence_rule TEXT,
      time_limit_minutes INTEGER,
      priority TEXT NOT NULL DEFAULT 'normal',
      requires_proof INTEGER NOT NULL DEFAULT 0,
      requires_approval INTEGER NOT NULL DEFAULT 0,
      playbook_slot TEXT NOT NULL DEFAULT 'morning', -- 'morning' | 'midday' | 'evening' | 'custom'
      checklist_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS disposition_sop_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      disposition_id TEXT REFERENCES dispositions(id) ON DELETE CASCADE,
      sub_disposition_id TEXT REFERENCES sub_dispositions(id) ON DELETE CASCADE,
      target_role TEXT NOT NULL DEFAULT 'lead_owner', -- 'lead_owner' | 'team_lead' | 'senior_counselor' | 'counselor' | 'telecaller' | 'admin'
      specific_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      task_mode TEXT NOT NULL DEFAULT 'call_task',    -- 'call_task' | 'daily_task' | 'both'
      template_id INTEGER REFERENCES work_task_templates(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT,
      priority TEXT NOT NULL DEFAULT 'high',
      sla_hours INTEGER NOT NULL DEFAULT 4,
      requires_proof INTEGER NOT NULL DEFAULT 0,
      requires_approval INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_disp_sop_disp ON disposition_sop_rules(disposition_id, is_active);
    CREATE INDEX IF NOT EXISTS idx_disp_sop_sub ON disposition_sop_rules(sub_disposition_id, is_active);
  `);

  // Safe migrations for existing users & work_tasks tables
  const userCols = db.prepare("PRAGMA table_info(users)").all() as { name: string }[];
  const userColNames = new Set(userCols.map((c) => c.name));
  if (!userColNames.has("team_lead_id")) {
    db.exec("ALTER TABLE users ADD COLUMN team_lead_id TEXT;");
  }
  if (!userColNames.has("permissions_override")) {
    db.exec("ALTER TABLE users ADD COLUMN permissions_override TEXT;");
  }
  if (!userColNames.has("max_leads_cap")) {
    db.exec("ALTER TABLE users ADD COLUMN max_leads_cap INTEGER NOT NULL DEFAULT 500;");
  }

  const wtCols = db.prepare("PRAGMA table_info(work_tasks)").all() as { name: string }[];
  const wtColNames = new Set(wtCols.map((c) => c.name));

  const jobCols = db.prepare("PRAGMA table_info(background_jobs)").all() as { name: string }[];
  const jobColNames = new Set(jobCols.map((c) => c.name));
  if (!jobColNames.has("logs")) {
    db.exec("ALTER TABLE background_jobs ADD COLUMN logs TEXT DEFAULT '[]';");
  }
  const wtMigrations: [string, string][] = [
    ["requires_proof", "INTEGER NOT NULL DEFAULT 0"],
    ["requires_approval", "INTEGER NOT NULL DEFAULT 0"],
    ["proof_notes", "TEXT"],
    ["approval_status", "TEXT NOT NULL DEFAULT 'none'"],
    ["reviewed_by", "TEXT"],
    ["reviewed_at", "DATETIME"],
    ["review_feedback", "TEXT"],
    ["last_nudged_at", "DATETIME"],
    ["nudge_count", "INTEGER NOT NULL DEFAULT 0"],
    ["template_id", "INTEGER"],
  ];
  for (const [col, def] of wtMigrations) {
    if (!wtColNames.has(col)) {
      db.exec(`ALTER TABLE work_tasks ADD COLUMN ${col} ${def};`);
    }
  }

  // Safe migrations for Meta/Kapso WhatsApp Templates
  const waTplCols = db.prepare("PRAGMA table_info(whatsapp_templates)").all() as { name: string }[];
  const waTplColNames = new Set(waTplCols.map((c) => c.name));
  const waTplMigrations: [string, string][] = [
    ["kapso_template_id", "TEXT"],
    ["language", "TEXT NOT NULL DEFAULT 'en_US'"],
    ["parameter_format", "TEXT NOT NULL DEFAULT 'NAMED'"],
    ["status", "TEXT NOT NULL DEFAULT 'APPROVED'"],
    ["header_type", "TEXT NOT NULL DEFAULT 'NONE'"],
    ["header_content", "TEXT"],
    ["footer_text", "TEXT"],
    ["buttons_json", "TEXT NOT NULL DEFAULT '[]'"],
    ["components_json", "TEXT NOT NULL DEFAULT '[]'"],
    ["variables_json", "TEXT NOT NULL DEFAULT '[]'"],
    ["rejected_reason", "TEXT"],
    ["synced_at", "DATETIME"],
  ];
  for (const [col, def] of waTplMigrations) {
    if (!waTplColNames.has(col)) {
      db.exec(`ALTER TABLE whatsapp_templates ADD COLUMN ${col} ${def};`);
    }
  }

  // Performance migrations: phone_digits, composite indexes, expression indexes, and FTS5
  if (!existingColNames.has("phone_digits")) {
    db.exec("ALTER TABLE leads ADD COLUMN phone_digits TEXT;");
    db.exec(`
      UPDATE leads
      SET phone_digits = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', '')
      WHERE phone_digits IS NULL;
    `);
  }

  if (!existingColNames.has("whatsapp_phone")) {
    db.exec("ALTER TABLE leads ADD COLUMN whatsapp_phone TEXT;");
  }

  // Idempotent E.164 normalization for legacy non-E.164 phone numbers (e.g. "918695911105" or "+91 7002015274")
  if (!hasMigration(db, "e164_phone_backfill_v1")) {
    try {
      const legacyPhoneRows = db
        .prepare(
          `SELECT id, phone, whatsapp_phone, alternate_contacts FROM leads
           WHERE (phone IS NOT NULL AND phone != '' AND (phone NOT LIKE '+%' OR phone LIKE '% %' OR phone LIKE '%-%'))
           LIMIT 5000`
        )
        .all() as { id: number; phone: string | null; whatsapp_phone: string | null; alternate_contacts: string | null }[];

      if (legacyPhoneRows.length > 0) {
        const updateNorm = db.prepare(
          `UPDATE leads SET phone = ?, phone_digits = ?, whatsapp_phone = ?, alternate_contacts = ? WHERE id = ?`
        );
        const runNorm = db.transaction(() => {
          for (const row of legacyPhoneRows) {
            const pRes = normalizeAndValidatePhone(row.phone);
            const nextPhone = pRes.valid ? pRes.e164 : row.phone;
            const nextDigits = pRes.valid
              ? pRes.digits
              : String(row.phone || "").replace(/[^0-9]/g, "");

            let nextWa = row.whatsapp_phone;
            if (nextWa) {
              const wRes = normalizeAndValidatePhone(nextWa);
              if (wRes.valid) nextWa = wRes.e164;
            }

            let nextAlts = row.alternate_contacts;
            if (nextAlts) {
              try {
                const parsed = JSON.parse(nextAlts);
                if (Array.isArray(parsed)) {
                  const updatedAlts = parsed.map((c: any) => {
                    const cRes = normalizeAndValidatePhone(c?.phone);
                    return cRes.valid ? { ...c, phone: cRes.e164 } : c;
                  });
                  nextAlts = JSON.stringify(updatedAlts);
                }
              } catch {
                // ignore malformed JSON
              }
            }

            updateNorm.run(nextPhone, nextDigits, nextWa, nextAlts, row.id);
          }
        });
        runNorm();
      }
      markMigrationDone(db, "e164_phone_backfill_v1");
    } catch (e: any) {
      if (e?.code === "SQLITE_CORRUPT_VTAB") {
        try {
          db.exec("INSERT INTO leads_fts(leads_fts) VALUES('rebuild');");
        } catch {}
      } else {
        console.warn("E.164 phone normalization pass skipped:", e);
      }
    }
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_leads_phone_digits ON leads(phone_digits);
    CREATE INDEX IF NOT EXISTS idx_leads_lead_code ON leads(lead_code);
    CREATE INDEX IF NOT EXISTS idx_leads_last_attempt ON leads(last_attempt_at);
    CREATE INDEX IF NOT EXISTS idx_leads_updated_at ON leads(updated_at);
    CREATE INDEX IF NOT EXISTS idx_lead_activities_perf_created ON lead_activities(performed_by_id, created_at);

    CREATE INDEX IF NOT EXISTS idx_leads_priority_score ON leads(priority_score);

    CREATE INDEX IF NOT EXISTS idx_leads_assigned_status ON leads(assigned_to, status);
    CREATE INDEX IF NOT EXISTS idx_leads_assigned_id ON leads(assigned_to, id DESC);
    CREATE INDEX IF NOT EXISTS idx_lead_activities_type_created ON lead_activities(activity_type, created_at);
    CREATE INDEX IF NOT EXISTS idx_lead_activities_lead_type_created ON lead_activities(lead_id, activity_type, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_lead_activities_call_log_id ON lead_activities(json_extract(metadata, '$.call_log_id')) WHERE json_extract(metadata, '$.call_log_id') IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_callsync_logs_caller_ts ON callsync_logs(caller_id, call_timestamp DESC);
  `);

  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS phone_whatsapp_status (
        phone_digits TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'unknown',
        error_code TEXT,
        source TEXT DEFAULT 'webhook',
        checked_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    const waConvCols = db.prepare("PRAGMA table_info(whatsapp_conversations)").all() as { name: string }[];
    if (!waConvCols.some((c) => c.name === "last_inbound_at")) {
      db.exec("ALTER TABLE whatsapp_conversations ADD COLUMN last_inbound_at DATETIME;");
    }
    const waSettingsCols = db.prepare("PRAGMA table_info(whatsapp_settings)").all() as { name: string }[];
    if (!waSettingsCols.some((c) => c.name === "wa_checker_url")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN wa_checker_url TEXT;");
    }
    if (!waSettingsCols.some((c) => c.name === "wa_checker_token")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN wa_checker_token TEXT;");
    }
    if (!waSettingsCols.some((c) => c.name === "provider")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN provider TEXT DEFAULT 'meta_direct';");
    }
    db.exec("UPDATE whatsapp_settings SET provider = 'meta_direct' WHERE provider IS NULL OR provider = 'kapso' OR provider NOT IN ('meta_direct', 'evolution');");
    if (!waSettingsCols.some((c) => c.name === "evolution_api_url")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN evolution_api_url TEXT;");
    }
    if (!waSettingsCols.some((c) => c.name === "evolution_api_key")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN evolution_api_key TEXT;");
    }
    if (!waSettingsCols.some((c) => c.name === "evolution_instance")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN evolution_instance TEXT;");
    }
    if (!waSettingsCols.some((c) => c.name === "meta_access_token")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN meta_access_token TEXT;");
    }
    if (!waSettingsCols.some((c) => c.name === "last_webhook_at")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN last_webhook_at DATETIME;");
    }
    if (!waSettingsCols.some((c) => c.name === "last_webhook_event")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN last_webhook_event TEXT;");
    }
    if (!waSettingsCols.some((c) => c.name === "session_logging_enabled")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN session_logging_enabled INTEGER DEFAULT 1;");
    }
    if (!waSettingsCols.some((c) => c.name === "session_timeout_minutes")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN session_timeout_minutes INTEGER DEFAULT 180;");
    }
    if (!waSettingsCols.some((c) => c.name === "ai_auto_summarize_on_end")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN ai_auto_summarize_on_end INTEGER DEFAULT 1;");
    }
    if (!waSettingsCols.some((c) => c.name === "ai_auto_apply_disposition")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN ai_auto_apply_disposition INTEGER DEFAULT 0;");
    }
    if (!waSettingsCols.some((c) => c.name === "ai_recalculate_score")) {
      db.exec("ALTER TABLE whatsapp_settings ADD COLUMN ai_recalculate_score INTEGER DEFAULT 1;");
    }

    // One-time fix for Unix-second timestamps stored as strings (e.g. "1795846696") -> ISO-8601
    const badMsgs = db
      .prepare(`SELECT id, created_at FROM whatsapp_messages WHERE created_at GLOB '[0-9]*' AND LENGTH(created_at) BETWEEN 9 AND 11`)
      .all() as { id: number; created_at: string }[];
    if (badMsgs.length > 0) {
      const updMsg = db.prepare(`UPDATE whatsapp_messages SET created_at = ? WHERE id = ?`);
      db.transaction(() => {
        for (const r of badMsgs) {
          updMsg.run(new Date(Number(r.created_at) * 1000).toISOString(), r.id);
        }
      })();
    }
    const badConvs = db
      .prepare(
        `SELECT id, last_inbound_at, last_message_at FROM whatsapp_conversations
         WHERE (last_inbound_at GLOB '[0-9]*' AND LENGTH(last_inbound_at) BETWEEN 9 AND 11)
            OR (last_message_at GLOB '[0-9]*' AND LENGTH(last_message_at) BETWEEN 9 AND 11)`
      )
      .all() as { id: number; last_inbound_at: string | null; last_message_at: string | null }[];
    if (badConvs.length > 0) {
      const updConv = db.prepare(`UPDATE whatsapp_conversations SET last_inbound_at = ?, last_message_at = ? WHERE id = ?`);
      db.transaction(() => {
        for (const c of badConvs) {
          const nextIn =
            c.last_inbound_at && /^\d{9,11}$/.test(c.last_inbound_at)
              ? new Date(Number(c.last_inbound_at) * 1000).toISOString()
              : c.last_inbound_at;
          const nextMsg =
            c.last_message_at && /^\d{9,11}$/.test(c.last_message_at)
              ? new Date(Number(c.last_message_at) * 1000).toISOString()
              : c.last_message_at;
          updConv.run(nextIn, nextMsg, c.id);
        }
      })();
    }
  } catch {}

  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS wa_broadcast_campaigns (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        provider TEXT NOT NULL DEFAULT 'meta_direct',
        template_id TEXT,
        template_name TEXT,
        template_language TEXT,
        header_type TEXT DEFAULT 'NONE',
        header_payload_json TEXT,
        body_preview TEXT,
        variable_mapping_json TEXT,
        button_params_json TEXT,
        custom_message TEXT,
        media_type TEXT,
        media_url TEXT,
        rate_per_minute INTEGER NOT NULL DEFAULT 30,
        created_by_id TEXT,
        created_by_name TEXT,
        started_at DATETIME,
        completed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS wa_broadcast_recipients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        campaign_id TEXT NOT NULL,
        lead_id INTEGER,
        phone TEXT NOT NULL,
        phone_normalized TEXT NOT NULL,
        lead_name TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        wa_message_id TEXT,
        error_message TEXT,
        reply_text TEXT,
        reply_payload_json TEXT,
        activity_id INTEGER,
        sent_at DATETIME,
        delivered_at DATETIME,
        read_at DATETIME,
        replied_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (campaign_id) REFERENCES wa_broadcast_campaigns(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_wa_bcast_rec_campaign_status ON wa_broadcast_recipients(campaign_id, status);
      CREATE INDEX IF NOT EXISTS idx_wa_bcast_rec_lead_id ON wa_broadcast_recipients(lead_id);
      CREATE INDEX IF NOT EXISTS idx_wa_bcast_rec_phone ON wa_broadcast_recipients(phone_normalized);
      CREATE INDEX IF NOT EXISTS idx_wa_bcast_rec_wamid ON wa_broadcast_recipients(wa_message_id);
    `);
  } catch {}

  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS leads_fts USING fts5(
        name, phone, phone_digits, email, lead_code, tags, raw_attributes,
        content='leads', content_rowid='id'
      );

      CREATE TRIGGER IF NOT EXISTS leads_fts_ai AFTER INSERT ON leads BEGIN
        INSERT INTO leads_fts(rowid, name, phone, phone_digits, email, lead_code, tags, raw_attributes)
        VALUES (new.id, new.name, new.phone, new.phone_digits, new.email, new.lead_code, new.tags, new.raw_attributes);
      END;

      CREATE TRIGGER IF NOT EXISTS leads_fts_ad AFTER DELETE ON leads BEGIN
        INSERT INTO leads_fts(leads_fts, rowid, name, phone, phone_digits, email, lead_code, tags, raw_attributes)
        VALUES ('delete', old.id, old.name, old.phone, old.phone_digits, old.email, old.lead_code, old.tags, old.raw_attributes);
      END;

      DROP TRIGGER IF EXISTS leads_fts_au;
      CREATE TRIGGER leads_fts_au AFTER UPDATE OF name, phone, phone_digits, email, lead_code, tags, raw_attributes ON leads BEGIN
        INSERT INTO leads_fts(leads_fts, rowid, name, phone, phone_digits, email, lead_code, tags, raw_attributes)
        VALUES ('delete', old.id, old.name, old.phone, old.phone_digits, old.email, old.lead_code, old.tags, old.raw_attributes);
        INSERT INTO leads_fts(rowid, name, phone, phone_digits, email, lead_code, tags, raw_attributes)
        VALUES (new.id, new.name, new.phone, new.phone_digits, new.email, new.lead_code, new.tags, new.raw_attributes);
      END;
    `);

    // One-time backfill if FTS table is empty while leads exist, or self-heal if FTS5 shadow tables drifted
    if (!hasMigration(db, "leads_fts_integrity_v1")) {
      const ftsHasRow = db.prepare("SELECT rowid FROM leads_fts LIMIT 1").get();
      if (!ftsHasRow) {
        const leadsHasRow = db.prepare("SELECT id FROM leads LIMIT 1").get();
        if (leadsHasRow) {
          db.exec("INSERT INTO leads_fts(leads_fts) VALUES('rebuild');");
        }
      } else {
        try {
          db.exec("INSERT INTO leads_fts(leads_fts) VALUES('integrity-check');");
        } catch {
          db.exec("INSERT INTO leads_fts(leads_fts) VALUES('rebuild');");
        }
      }
      markMigrationDone(db, "leads_fts_integrity_v1");
    }
  } catch (ftsErr) {
    console.warn("FTS5 initialization skipped/failed:", ftsErr);
  }

  seedInitialData(db);

  try {
    const filterableAttrs = db
      .prepare("SELECT key_name FROM lead_schema_meta WHERE is_filterable = 1")
      .all() as { key_name: string }[];
    for (const row of filterableAttrs) {
      ensureSchemaAttributeIndex(db, row.key_name);
    }
  } catch (err) {
    console.warn("Failed to ensure filterable attribute indexes:", err);
  }

  initPolicies(db);
  initVoiceBroadcastSchema(db);
}

function seedInitialData(db: Database.Database) {
  // Seed Counselors if empty
  const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number };
  if (userCount.count === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (id, name, email, role, status, avatar_color)
      VALUES (@id, @name, @email, @role, @status, @avatar_color)
    `);

    const defaultUsers = [
      { id: "usr_admin", name: "Super Admin", email: "admin@dreamdesk.in", role: "admin", status: "active", avatar_color: "#4f46e5" },
    ];

    const insertManyUsers = db.transaction((users) => {
      for (const u of users) insertUser.run(u);
    });
    insertManyUsers(defaultUsers);
  } else {
    // Ensure admin user exists even if other users already exist
    const adminExists = db.prepare("SELECT id FROM users WHERE id = 'usr_admin' OR email = 'admin@dreamdesk.in'").get();
    if (!adminExists) {
      db.prepare(`
        INSERT INTO users (id, name, email, role, status, avatar_color)
        VALUES ('usr_admin', 'Super Admin', 'admin@dreamdesk.in', 'admin', 'active', '#4f46e5')
      `).run();
    }
  }

  // Ensure all users have a password hash (default: password123)
  if (!hasMigration(db, "users_default_password_backfill_v1")) {
    const usersWithoutPassword = db.prepare("SELECT id FROM users WHERE password_hash IS NULL").all() as { id: string }[];
    if (usersWithoutPassword.length > 0) {
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync("password123", salt, 64).toString("hex");
      const updateStmt = db.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?");
      for (const u of usersWithoutPassword) {
        updateStmt.run(hash, salt, u.id);
      }
    }
    markMigrationDone(db, "users_default_password_backfill_v1");
  }

  // Ensure crm_settings has seed_completed column (safe idempotent migration)
  try {
    const crmCols = db.prepare("PRAGMA table_info(crm_settings)").all() as { name: string }[];
    if (!crmCols.some((c) => c.name === "seed_completed")) {
      db.exec("ALTER TABLE crm_settings ADD COLUMN seed_completed INTEGER NOT NULL DEFAULT 0;");
    }
  } catch {}
  db.prepare("INSERT OR IGNORE INTO crm_settings (id) VALUES (1)").run();

  const existingLeadCount = (db.prepare("SELECT COUNT(*) as count FROM leads").get() as { count: number }).count;
  const seedFlagRow = db.prepare("SELECT seed_completed FROM crm_settings WHERE id = 1").get() as
    | { seed_completed?: number }
    | undefined;
  const alreadyInitialized = seedFlagRow?.seed_completed === 1 || userCount.count > 0 || existingLeadCount > 0;
  if (alreadyInitialized) {
    if (seedFlagRow?.seed_completed !== 1) {
      db.prepare("UPDATE crm_settings SET seed_completed = 1 WHERE id = 1").run();
    }
    return;
  }

  // Seed default metadata headers if empty
  const metaCount = db.prepare("SELECT COUNT(*) as count FROM lead_schema_meta").get() as { count: number };
  if (metaCount.count === 0) {
    const insertMeta = db.prepare(`
      INSERT INTO lead_schema_meta (id, key_name, display_label, data_type, is_filterable, filter_type, is_visible, display_order)
      VALUES (@id, @key_name, @display_label, @data_type, @is_filterable, @filter_type, @is_visible, @display_order)
    `);

    const defaultHeaders = [
      { id: "meta_stream", key_name: "stream", display_label: "Stream / Course", data_type: "string", is_filterable: 1, filter_type: "faceted", is_visible: 1, display_order: 1 },
      { id: "meta_school", key_name: "school", display_label: "School / College", data_type: "string", is_filterable: 1, filter_type: "faceted", is_visible: 1, display_order: 2 },
      { id: "meta_board", key_name: "board", display_label: "Education Board", data_type: "string", is_filterable: 1, filter_type: "faceted", is_visible: 1, display_order: 3 },
      { id: "meta_city", key_name: "city", display_label: "City / Location", data_type: "string", is_filterable: 1, filter_type: "faceted", is_visible: 1, display_order: 4 },
      { id: "meta_score", key_name: "score", display_label: "Percentage / Score", data_type: "string", is_filterable: 1, filter_type: "faceted", is_visible: 1, display_order: 5 },
      { id: "meta_parent_phone", key_name: "parent_phone", display_label: "Parent Contact", data_type: "string", is_filterable: 0, filter_type: "search", is_visible: 1, display_order: 6 },
      { id: "meta_preferred_branch", key_name: "preferred_branch", display_label: "Preferred Branch", data_type: "string", is_filterable: 1, filter_type: "faceted", is_visible: 1, display_order: 7 },
    ];

    const insertManyMeta = db.transaction((headers) => {
      for (const h of headers) insertMeta.run(h);
    });
    insertManyMeta(defaultHeaders);
  }

  // Seed default Campaigns if empty
  const campCount = db.prepare("SELECT COUNT(*) as count FROM campaigns").get() as { count: number };
  if (campCount.count === 0) {
    const insertCamp = db.prepare(`
      INSERT INTO campaigns (id, name, description, channel, target_audience, status)
      VALUES (@id, @name, @description, @channel, @target_audience, @status)
    `);

    const defaultCampaigns = [
      {
        id: "camp_delhi_fair",
        name: "Delhi Mega Education Fair 2026",
        description: "On-ground student counseling expo at Pragati Maidan",
        channel: "In-Person Expo",
        target_audience: "Class 12 Passing Out & JEE/NEET Aspirants",
        status: "active",
      },
      {
        id: "camp_kota_drive",
        name: "Kota Coaching & STEM Drive",
        description: "Direct outreach across prominent Kota coaching institutes",
        channel: "Outreach Drive",
        target_audience: "JEE Advanced & NEET Repeaters",
        status: "active",
      },
      {
        id: "camp_cbse_outreach",
        name: "CBSE & ICSE School Direct Connect",
        description: "Institutional partnerships and high school career workshops",
        channel: "School Partnerships",
        target_audience: "Top tier CBSE/ICSE High Schools in Metro Cities",
        status: "active",
      },
      {
        id: "camp_digital_portal",
        name: "Online Admissions 2026 Portal",
        description: "Google Search, Meta Ads, and Organic Website Inquiries",
        channel: "Digital & Social",
        target_audience: "All-India Engineering & Commerce Applicants",
        status: "active",
      },
    ];

    for (const c of defaultCampaigns) insertCamp.run(c);
  }

  // Seed customizable Disposition Categories / Funnel Stages if empty
  try {
    const dcCols = db.prepare("PRAGMA table_info(disposition_categories)").all() as { name: string }[];
    if (!dcCols.some((c) => c.name === "target_status")) {
      db.exec("ALTER TABLE disposition_categories ADD COLUMN target_status TEXT;");
    }
    if (!dcCols.some((c) => c.name === "department")) {
      db.exec("ALTER TABLE disposition_categories ADD COLUMN department TEXT NOT NULL DEFAULT 'general';");
    }
    if (!dcCols.some((c) => c.name === "is_won")) {
      db.exec("ALTER TABLE disposition_categories ADD COLUMN is_won INTEGER NOT NULL DEFAULT 0;");
    }
  } catch {}
  const catCount = db.prepare("SELECT COUNT(*) as count FROM disposition_categories").get() as { count: number };
  if (catCount.count === 0) {
    const insertCat = db.prepare(`
      INSERT OR IGNORE INTO disposition_categories (id, label, subtitle, behavior, color, icon, display_order, is_funnel_stage)
      VALUES (@id, @label, @subtitle, @behavior, @color, @icon, @display_order, @is_funnel_stage)
    `);
    const defaultCategories = [
      { id: "positive", label: "Progressing", subtitle: "High intent & applied", behavior: "positive", color: "emerald", icon: "flame", display_order: 1, is_funnel_stage: 1 },
      { id: "neutral", label: "Follow-up", subtitle: "Needs another call", behavior: "neutral", color: "amber", icon: "clock", display_order: 2, is_funnel_stage: 1 },
      { id: "unreachable", label: "Unreachable", subtitle: "No answer / busy", behavior: "unreachable", color: "blue", icon: "phone", display_order: 3, is_funnel_stage: 1 },
      { id: "negative", label: "Closed", subtitle: "Not interested / lost", behavior: "negative", color: "rose", icon: "x-circle", display_order: 4, is_funnel_stage: 0 },
    ];
    for (const c of defaultCategories) insertCat.run(c);
  }

  // Seed customizable Dispositions if empty
  const dispCount = db.prepare("SELECT COUNT(*) as count FROM dispositions").get() as { count: number };
  if (dispCount.count === 0) {
    const insertDisp = db.prepare(`
      INSERT INTO dispositions (id, name, code, category, color, score, requires_callback, display_order)
      VALUES (@id, @name, @code, @category, @color, @score, @requires_callback, @display_order)
    `);

    const defaultDispositions = [
      // Positive
      { id: "disp_adm_filled", name: "Admission Form Submitted", code: "ADM_SUBMITTED", category: "positive", color: "#10b981", score: 100, requires_callback: 0, display_order: 1 },
      { id: "disp_couns_booked", name: "Counseling Session Booked", code: "COUNS_BOOKED", category: "positive", color: "#059669", score: 85, requires_callback: 1, display_order: 2 },
      { id: "disp_high_intent", name: "Interested - High Intent", code: "INT_HIGH", category: "positive", color: "#3b82f6", score: 70, requires_callback: 1, display_order: 3 },
      { id: "disp_stall_visited", name: "Stall Visited / Brochure Given", code: "VISITED_STALL", category: "positive", color: "#06b6d4", score: 60, requires_callback: 0, display_order: 4 },
      // Neutral
      { id: "disp_cb_requested", name: "Callback Requested", code: "CB_REQ", category: "neutral", color: "#f59e0b", score: 40, requires_callback: 1, display_order: 5 },
      { id: "disp_followup_needed", name: "Follow-up Needed", code: "FOLLOW_UP", category: "neutral", color: "#8b5cf6", score: 30, requires_callback: 1, display_order: 6 },
      { id: "disp_parent_pending", name: "Parent Discussion Pending", code: "PARENT_PENDING", category: "neutral", color: "#d97706", score: 25, requires_callback: 1, display_order: 7 },
      // Unreachable
      { id: "disp_rnr", name: "Ringing - No Response", code: "RNR", category: "unreachable", color: "#f97316", score: 10, requires_callback: 1, display_order: 8 },
      { id: "disp_busy", name: "Busy / Call Cut", code: "BUSY", category: "unreachable", color: "#ea580c", score: 5, requires_callback: 1, display_order: 9 },
      { id: "disp_switched_off", name: "Switched Off / Network Issue", code: "SWITCH_OFF", category: "unreachable", color: "#fb923c", score: 5, requires_callback: 1, display_order: 10 },
      // Negative
      { id: "disp_not_interested", name: "Not Interested", code: "NOT_INT", category: "negative", color: "#ef4444", score: -20, requires_callback: 0, display_order: 11 },
      { id: "disp_joined_other", name: "Joined Another College", code: "JOINED_OTHER", category: "negative", color: "#dc2626", score: -50, requires_callback: 0, display_order: 12 },
      { id: "disp_invalid_num", name: "Invalid / Wrong Number", code: "INVALID_NUM", category: "negative", color: "#94a3b8", score: -100, requires_callback: 0, display_order: 13 },
      { id: "disp_dnd", name: "Do Not Call (DND)", code: "DND", category: "negative", color: "#64748b", score: -100, requires_callback: 0, display_order: 14 },
    ];

    for (const d of defaultDispositions) insertDisp.run(d);

    // Link Dispositions to Campaigns
    const linkStmt = db.prepare(`
      INSERT OR IGNORE INTO campaign_dispositions (campaign_id, disposition_id)
      VALUES (?, ?)
    `);

    const allCampIds = ["camp_delhi_fair", "camp_kota_drive", "camp_cbse_outreach", "camp_digital_portal"];
    for (const campId of allCampIds) {
      for (const d of defaultDispositions) {
        // Link all standard dispositions to campaigns
        linkStmt.run(campId, d.id);
      }
    }
  }

  // Seed default Sub-Dispositions if empty
  const subDispCount = db.prepare("SELECT COUNT(*) as count FROM sub_dispositions").get() as { count: number };
  if (subDispCount.count === 0) {
    const insertSubDisp = db.prepare(`
      INSERT INTO sub_dispositions (id, disposition_id, name, code, score, display_order)
      VALUES (@id, @disposition_id, @name, @code, @score, @display_order)
    `);

    const defaultSubDispositions = [
      // For ADM_SUBMITTED (disp_adm_filled)
      { id: "sub_fee_paid", disposition_id: "disp_adm_filled", name: "Registration Fee Paid", code: "ADM_FEE_PAID", score: 100, display_order: 1 },
      { id: "sub_docs_pending", disposition_id: "disp_adm_filled", name: "Documents Verification In-Progress", code: "ADM_DOCS_VERIF", score: 90, display_order: 2 },
      { id: "sub_provisional", disposition_id: "disp_adm_filled", name: "Provisional Letter Issued", code: "ADM_PROVISIONAL", score: 95, display_order: 3 },

      // For INT_HIGH (disp_high_intent)
      { id: "sub_campus_visit", disposition_id: "disp_high_intent", name: "Campus Visit Scheduled", code: "INT_CAMPUS_VISIT", score: 85, display_order: 1 },
      { id: "sub_fee_inquiry", disposition_id: "disp_high_intent", name: "Fee Structure & Installments Shared", code: "INT_FEE_STRUCT", score: 75, display_order: 2 },
      { id: "sub_scholarship", disposition_id: "disp_high_intent", name: "Scholarship Test Registered", code: "INT_SCHOLARSHIP", score: 80, display_order: 3 },
      { id: "sub_parent_call", disposition_id: "disp_high_intent", name: "Parent Discussion Arranged", code: "INT_PARENT_TALK", score: 70, display_order: 4 },

      // For COUNS_BOOKED (disp_couns_booked)
      { id: "sub_couns_online", disposition_id: "disp_couns_booked", name: "Google Meet / Video Session", code: "COUNS_ONLINE", score: 85, display_order: 1 },
      { id: "sub_couns_campus", disposition_id: "disp_couns_booked", name: "In-Person Center Counseling", code: "COUNS_CAMPUS", score: 90, display_order: 2 },

      // For CB_REQ (disp_cb_requested)
      { id: "sub_cb_class", disposition_id: "disp_cb_requested", name: "Student Attending School / Coaching", code: "CB_IN_CLASS", score: 40, display_order: 1 },
      { id: "sub_cb_evening", disposition_id: "disp_cb_requested", name: "Call After 6:00 PM (Evening)", code: "CB_EVENING", score: 45, display_order: 2 },
      { id: "sub_cb_weekend", disposition_id: "disp_cb_requested", name: "Call on Saturday / Sunday", code: "CB_WEEKEND", score: 35, display_order: 3 },

      // For FOLLOW_UP (disp_followup_needed)
      { id: "sub_fu_brochure", disposition_id: "disp_followup_needed", name: "Reviewing Syllabus / Brochure", code: "FU_BROCHURE", score: 35, display_order: 1 },
      { id: "sub_fu_comparing", disposition_id: "disp_followup_needed", name: "Comparing Multiple Institutes", code: "FU_COMPARING", score: 30, display_order: 2 },
      { id: "sub_fu_board_results", disposition_id: "disp_followup_needed", name: "Awaiting Board / Exam Results", code: "FU_RESULTS", score: 30, display_order: 3 },

      // For NOT_INT (disp_not_interested)
      { id: "sub_ni_other_coll", disposition_id: "disp_not_interested", name: "Enrolled in Another Institute", code: "NOT_INT_OTHER_COLL", score: -20, display_order: 1 },
      { id: "sub_ni_budget", disposition_id: "disp_not_interested", name: "Budget Constraint / Fee High", code: "NOT_INT_BUDGET", score: -20, display_order: 2 },
      { id: "sub_ni_diff_course", disposition_id: "disp_not_interested", name: "Opted for Different Stream", code: "NOT_INT_DIFF_STREAM", score: -20, display_order: 3 },
      { id: "sub_ni_distance", disposition_id: "disp_not_interested", name: "Location / Distance Issue", code: "NOT_INT_DISTANCE", score: -20, display_order: 4 },

      // For RNR (disp_rnr)
      { id: "sub_rnr_1", disposition_id: "disp_rnr", name: "Attempt 1 (No Answer)", code: "RNR_ATTEMPT_1", score: 10, display_order: 1 },
      { id: "sub_rnr_2", disposition_id: "disp_rnr", name: "Attempt 2 (No Answer)", code: "RNR_ATTEMPT_2", score: 10, display_order: 2 },
      { id: "sub_rnr_3", disposition_id: "disp_rnr", name: "Attempt 3+ Unresponsive", code: "RNR_ATTEMPT_3", score: 5, display_order: 3 },
    ];

    for (const s of defaultSubDispositions) insertSubDisp.run(s);
  }

  // Seed default Saved Views if empty
  const viewCount = db.prepare("SELECT COUNT(*) as count FROM saved_views").get() as { count: number };
  if (viewCount.count === 0) {
    const insertView = db.prepare(`
      INSERT INTO saved_views (id, name, filters, search, visible_columns, sort_by, sort_order, is_default)
      VALUES (@id, @name, @filters, @search, @visible_columns, @sort_by, @sort_order, @is_default)
    `);

    const defaultViews = [
      {
        id: "view_high_intent",
        name: "High-Intent Hot Leads",
        filters: JSON.stringify({ status: ["Interested"] }),
        search: "",
        visible_columns: JSON.stringify(["lead_code", "name", "phone", "status", "assigned_to", "disposition", "campaign"]),
        sort_by: "created_at",
        sort_order: "desc",
        is_default: 1,
      },
      {
        id: "view_callbacks_today",
        name: "Scheduled Callbacks Queue",
        filters: JSON.stringify({ status: ["Follow-up"] }),
        search: "",
        visible_columns: JSON.stringify(["lead_code", "name", "phone", "status", "assigned_to", "disposition", "campaign"]),
        sort_by: "callback_at",
        sort_order: "asc",
        is_default: 0,
      },
      {
        id: "view_unassigned_pool",
        name: "Unallocated Fresh Pool",
        filters: JSON.stringify({ assigned_to: ["unassigned"] }),
        search: "",
        visible_columns: JSON.stringify(["lead_code", "name", "phone", "status", "campaign"]),
        sort_by: "created_at",
        sort_order: "desc",
        is_default: 0,
      },
    ];

    for (const v of defaultViews) insertView.run(v);
  }

  // 12. Seed default WhatsApp Templates if empty
  const tplCount = db.prepare("SELECT COUNT(*) as count FROM whatsapp_templates").get() as { count: number };
  if (tplCount.count === 0) {
    const insertTpl = db.prepare(`
      INSERT INTO whatsapp_templates (id, name, category, template_body, is_default)
      VALUES (@id, @name, @category, @template_body, @is_default)
    `);

    const defaultTpls = [
      {
        id: "tpl_welcome",
        name: "Welcome & Admission Brochure",
        category: "Introduction",
        template_body: "Hello {name}! 👋 Thank you for your interest in our {stream} programs. Here is our official prospectus and 2026 fee structure: https://admissions.dreamdesk.edu/brochure. Would you like to schedule a 1-on-1 counseling call with our senior academic advisor? Reply YES to connect.",
        is_default: 1,
      },
      {
        id: "tpl_counseling_confirm",
        name: "Counseling Session Confirmation",
        category: "Appointment",
        template_body: "Dear {name}, your counseling session is confirmed for {callback_at}. Our expert counselor will call you to discuss stream selection, top university cutoffs, and merit scholarships. Reference Lead ID: {lead_code}.",
        is_default: 1,
      },
      {
        id: "tpl_fee_scholarship",
        name: "Scholarship Test & Fee Structure",
        category: "Admissions",
        template_body: "Hi {name}! 🎉 Based on your academic profile for {stream}, you qualify for the DreamDesk Merit Scholarship Test (up to 40% tuition fee waiver). Register your test slot here: https://admissions.dreamdesk.edu/scholarship-test before Friday.",
        is_default: 0,
      },
      {
        id: "tpl_missed_call",
        name: "Follow-Up After Unanswered Call",
        category: "Follow-up",
        template_body: "Hello {name}, our counselor tried calling your number regarding your admission inquiry for {school}. When would be a convenient time to speak today? You can also reply directly with your questions here on WhatsApp.",
        is_default: 0,
      },
      {
        id: "tpl_campus_visit",
        name: "Campus Visit & Open Day Invitation",
        category: "Events",
        template_body: "Dear {name}, you and your parents are warmly invited to our Campus Open House this Saturday from 10:00 AM! Tour the campus, meet current students, and get on-the-spot admission guidance. Register your visit pass: https://admissions.dreamdesk.edu/visit",
        is_default: 0,
      },
    ];

    for (const t of defaultTpls) insertTpl.run(t);
  }

  // 13. Seed default Lead Routing Rules if empty
  const rulesCount = db.prepare("SELECT COUNT(*) as count FROM assignment_rules").get() as { count: number };
  if (rulesCount.count === 0) {
    const insertRule = db.prepare(`
      INSERT INTO assignment_rules (id, name, criteria_field, criteria_value, assigned_to, is_active, priority)
      VALUES (@id, @name, @criteria_field, @criteria_value, @assigned_to, @is_active, @priority)
    `);

    const defaultRules = [
      {
        id: "rule_medical",
        name: "Medical / NEET Stream -> Admissions Desk",
        criteria_field: "stream",
        criteria_value: "Medical / NEET",
        assigned_to: "usr_admin",
        is_active: 1,
        priority: 1,
      },
      {
        id: "rule_engineering",
        name: "Engineering / JEE Stream -> Admissions Desk",
        criteria_field: "stream",
        criteria_value: "Engineering / JEE",
        assigned_to: "usr_admin",
        is_active: 1,
        priority: 2,
      },
      {
        id: "rule_commerce",
        name: "Commerce / CA Stream -> Admissions Desk",
        criteria_field: "stream",
        criteria_value: "Commerce / CA",
        assigned_to: "usr_admin",
        is_active: 1,
        priority: 3,
      },
      {
        id: "rule_arts",
        name: "Humanities / Arts Stream -> Admissions Desk",
        criteria_field: "stream",
        criteria_value: "Humanities / Arts",
        assigned_to: "usr_admin",
        is_active: 1,
        priority: 4,
      },
    ];

    for (const r of defaultRules) insertRule.run(r);
  }

  db.prepare("UPDATE crm_settings SET seed_completed = 1 WHERE id = 1").run();
}

function initPolicies(db: Database.Database) {
  try {
    const existing = db.prepare("SELECT id FROM crm_policies WHERE id = 'counselor_lock'").get();
    if (!existing) {
      db.prepare(`
        INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config)
        VALUES (
          'counselor_lock',
          'Counselor Ownership Lock-in Policy',
          'Leads assigned to a counselor cannot be reassigned to someone else within 7 days of the last call unless manually overridden by an Admin or Team Leader.',
          'counselor_lock',
          1,
          ?
        )
      `).run(
        JSON.stringify({
          lock_days: 7,
          exempt_roles: ['admin', 'team_lead'],
          activity_types: ['disposition', 'call'],
          allow_unassign: false,
          require_reason_for_override: false,
          notification_message: 'Lead is locked under the 7-day anti-poaching policy. Reassignment is restricted to Admins and Team Leaders.',
        })
      );
    }

    const existingRetry = db.prepare("SELECT id FROM crm_policies WHERE id = 'dialer_retry_policy'").get();
    if (!existingRetry) {
      db.prepare(`
        INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config)
        VALUES (
          'dialer_retry_policy',
          'Unreachable Retry Cadence & Cooldown Policy',
          'Automates retry rules for unanswered calls. Retries are capped at max attempts with cooldown periods to prevent student spamming.',
          'dialer_retry_policy',
          1,
          ?
        )
      `).run(
        JSON.stringify({
          max_attempts: 3,
          cooldown_hours: 3,
          exhausted_status: 'Unreachable',
          auto_advance_dialer: true,
        })
      );
    }

    const existingGuardrail = db.prepare("SELECT id FROM crm_policies WHERE id = 'call_verification_guardrail'").get();
    if (!existingGuardrail) {
      db.prepare(`
        INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config)
        VALUES (
          'call_verification_guardrail',
          'Caller Guardrail & Unreachable Verification Policy',
          'Prevents callers from spamming Quick Unreachable during cooldown, recycling old Other Phone logs, or demoting previously connected leads without a synced call.',
          'call_verification_guardrail',
          1,
          ?
        )
      `).run(
        JSON.stringify({
          enforce_cooldown_lock: true,
          protect_connected_leads: true,
          auto_rollback_unverified: true,
          other_phone_window_minutes: 30,
          require_call_log_strict: false,
        })
      );
    }

    const existingScoring = db.prepare("SELECT id FROM crm_policies WHERE id = 'lead_scoring_policy'").get();
    if (!existingScoring) {
      db.prepare(`
        INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config)
        VALUES (
          'lead_scoring_policy',
          'Lead Ranking & Composite Scoring Engine',
          'Calculates real-time 0–100 priority score from academic baseline, disposition engagement points, and unreachable attempt penalties.',
          'lead_scoring',
          1,
          ?
        )
      `).run(
        JSON.stringify({
          academic_weight: 40,
          disposition_weight: 60,
          attempt_penalty: 5,
          high_intent_threshold: 70,
          auto_recalculate_on_call: true,
        })
      );
    }
  } catch (err) {
    console.error("Failed to initialize policies:", err);
  }
}

/**
 * Executes a database operation with exponential backoff retry on SQLITE_BUSY / locked contention.
 */
export function ensureSchemaAttributeIndex(db: Database.Database, keyName: string): void {
  const cleanKey = keyName.replace(/[^a-zA-Z0-9_]/g, "");
  if (!cleanKey) return;
  try {
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_leads_attr_${cleanKey} ON leads(json_extract(raw_attributes, '$.${cleanKey}'))`
    );
  } catch (err) {
    console.warn(`Failed to create index for attribute ${cleanKey}:`, err);
  }
}

/**
 * Executes a database operation with immediate retry on SQLITE_BUSY / locked contention.
 * SQLite's native busy_timeout handles waiting without spinning the Node.js event loop.
 */
export function withDbRetry<T>(fn: () => T, maxRetries = 3, _baseDelayMs = 50): T {
  let attempt = 0;
  while (true) {
    try {
      return fn();
    } catch (error: any) {
      attempt++;
      const isBusy =
        error?.code === "SQLITE_BUSY" ||
        error?.code === "SQLITE_LOCKED" ||
        error?.message?.includes("database is locked") ||
        error?.message?.includes("busy");

      if (!isBusy || attempt > maxRetries) {
        throw error;
      }
    }
  }
}

/**
 * Persists an unhandled system/server error into the database for admin visibility.
 */
export function logServerError(params: {
  errorCode?: string;
  message: string;
  details?: string;
  stack?: string;
  endpoint?: string;
  httpStatus?: number;
  userId?: string;
  userName?: string;
}) {
  try {
    const db = getDatabase();
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO system_errors (id, error_code, message, details, stack, endpoint, http_status, user_id, user_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      params.errorCode || "INTERNAL_ERROR",
      params.message.slice(0, 500),
      params.details ? params.details.slice(0, 2000) : null,
      params.stack ? params.stack.slice(0, 4000) : null,
      params.endpoint || null,
      params.httpStatus || 500,
      params.userId || null,
      params.userName || null
    );

    // Keep table trimmed to latest 1,000 entries
    db.exec(`
      DELETE FROM system_errors 
      WHERE id NOT IN (
        SELECT id FROM system_errors ORDER BY created_at DESC LIMIT 1000
      )
    `);
  } catch (err) {
    console.error("Failed to log server error to SQLite:", err);
  }
}

export function getDefaultCountryCode(): string {
  try {
    const db = getDatabase();
    const row = db.prepare("SELECT default_country_code FROM crm_settings WHERE id = 1").get() as
      | { default_country_code?: string }
      | undefined;
    return row?.default_country_code?.trim() || "+91";
  } catch {
    return "+91";
  }
}
