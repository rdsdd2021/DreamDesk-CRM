import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const forceNormalize = process.argv.includes("--normalize");
const trigger = process.env.DB_MAINTAIN_TRIGGER || (forceNormalize ? "manual_normalize" : "deploy");

const dataDir = process.env.DATABASE_DIR || path.join(process.cwd(), "data");
const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "crm.db");

let appVersion = "0.0.0";
try {
  const pkgPath = path.join(process.cwd(), "package.json");
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    if (pkg?.version) appVersion = String(pkg.version);
  }
} catch {}

console.log(`\n======================================================`);
console.log(`🛠️  DreamDesk CRM — Database Maintenance (v${appVersion})`);
console.log(`   Database: ${dbPath}`);
console.log(`   Trigger:  ${trigger}`);
console.log(`======================================================`);

if (!fs.existsSync(dbPath)) {
  console.log("ℹ️  No database file found yet. Skipping maintenance (first boot will initialize it).\n");
  process.exit(0);
}

const startedAt = new Date().toISOString();
const startMs = Date.now();
const db = new Database(dbPath);

const summary = {
  coreIndexesChecked: 0,
  dynamicIndexesChecked: 0,
  normalizeRan: false,
  normalizedKeys: [],
  rowsNormalized: 0,
  ftsStatus: "skipped",
  analyzed: false,
  checkpointed: false,
};

let indexesChecked = 0;
let rowsNormalized = 0;
let ftsStatus = "skipped";
let status = "ok";
let errorMessage = null;

try {
  // 1. PRAGMAs & WAL Configuration
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 10000");

  // 2. Ensure tracking tables exist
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

  const tableExists = (name) =>
    Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('table', 'view') AND name = ?").get(name)
    );

  const columnExists = (table, col) => {
    try {
      const cols = db.prepare(`PRAGMA table_info(${table})`).all();
      return cols.some((c) => c.name === col);
    } catch {
      return false;
    }
  };

  // Task A: Core Performance Indexes
  const coreIndexes = [
    { table: "leads", cols: ["phone"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(phone)" },
    { table: "leads", cols: ["status"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status)" },
    { table: "leads", cols: ["assigned_to"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_assigned ON leads(assigned_to)" },
    { table: "leads", cols: ["created_at"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at DESC)" },
    { table: "leads", cols: ["campaign_id"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_campaign ON leads(campaign_id)" },
    { table: "leads", cols: ["disposition_id"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_disposition ON leads(disposition_id)" },
    { table: "leads", cols: ["phone_digits"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_phone_digits ON leads(phone_digits)" },
    { table: "leads", cols: ["lead_code"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_lead_code ON leads(lead_code)" },
    { table: "leads", cols: ["last_attempt_at"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_last_attempt ON leads(last_attempt_at)" },
    { table: "leads", cols: ["updated_at"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_updated_at ON leads(updated_at)" },
    { table: "leads", cols: ["priority_score"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_priority_score ON leads(priority_score)" },
    { table: "leads", cols: ["assigned_to", "status"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_assigned_status ON leads(assigned_to, status)" },
    { table: "leads", cols: ["assigned_to", "id"], sql: "CREATE INDEX IF NOT EXISTS idx_leads_assigned_id ON leads(assigned_to, id DESC)" },

    { table: "callsync_logs", cols: ["lead_id", "call_timestamp"], sql: "CREATE INDEX IF NOT EXISTS idx_callsync_logs_lead ON callsync_logs(lead_id, call_timestamp DESC)" },
    { table: "callsync_logs", cols: ["phone_digits"], sql: "CREATE INDEX IF NOT EXISTS idx_callsync_logs_digits ON callsync_logs(phone_digits)" },
    { table: "callsync_logs", cols: ["user_id", "call_timestamp"], sql: "CREATE INDEX IF NOT EXISTS idx_callsync_logs_user ON callsync_logs(user_id, call_timestamp DESC)" },
    { table: "callsync_logs", cols: ["call_timestamp"], sql: "CREATE INDEX IF NOT EXISTS idx_callsync_logs_ts ON callsync_logs(call_timestamp DESC)" },
    { table: "callsync_logs", cols: ["call_type", "call_timestamp"], sql: "CREATE INDEX IF NOT EXISTS idx_callsync_logs_type_ts ON callsync_logs(call_type, call_timestamp)" },
    { table: "callsync_logs", cols: ["phone_digits", "call_timestamp"], sql: "CREATE INDEX IF NOT EXISTS idx_callsync_logs_digits_ts ON callsync_logs(phone_digits, call_timestamp)" },
    { table: "callsync_logs", cols: ["caller_id", "call_timestamp"], sql: "CREATE INDEX IF NOT EXISTS idx_callsync_logs_caller_ts ON callsync_logs(caller_id, call_timestamp DESC)" },

    { table: "lead_activities", cols: ["lead_id", "created_at"], sql: "CREATE INDEX IF NOT EXISTS idx_lead_activities_lead ON lead_activities(lead_id, created_at DESC)" },
    { table: "lead_activities", cols: ["activity_type"], sql: "CREATE INDEX IF NOT EXISTS idx_lead_activities_type ON lead_activities(activity_type)" },
    { table: "lead_activities", cols: ["performed_by_id", "created_at"], sql: "CREATE INDEX IF NOT EXISTS idx_lead_activities_perf_created ON lead_activities(performed_by_id, created_at)" },
    { table: "lead_activities", cols: ["activity_type", "created_at"], sql: "CREATE INDEX IF NOT EXISTS idx_lead_activities_type_created ON lead_activities(activity_type, created_at)" },
    { table: "lead_activities", cols: ["lead_id", "activity_type", "created_at"], sql: "CREATE INDEX IF NOT EXISTS idx_lead_activities_lead_type_created ON lead_activities(lead_id, activity_type, created_at DESC)" },
    { table: "lead_activities", cols: ["metadata"], sql: "CREATE INDEX IF NOT EXISTS idx_lead_activities_call_log_id ON lead_activities(json_extract(metadata, '$.call_log_id')) WHERE json_extract(metadata, '$.call_log_id') IS NOT NULL" },

    { table: "assignment_batch_members", cols: ["batch_id"], sql: "CREATE INDEX IF NOT EXISTS idx_abm_batch ON assignment_batch_members(batch_id)" },
    { table: "assignment_batch_members", cols: ["assigned_to", "assigned_at"], sql: "CREATE INDEX IF NOT EXISTS idx_abm_user ON assignment_batch_members(assigned_to, assigned_at DESC)" },
    { table: "assignment_batch_members", cols: ["lead_id"], sql: "CREATE INDEX IF NOT EXISTS idx_abm_lead ON assignment_batch_members(lead_id)" },

    { table: "crm_tasks", cols: ["assigned_to", "status"], sql: "CREATE INDEX IF NOT EXISTS idx_crm_tasks_assigned_status ON crm_tasks(assigned_to, status)" },
    { table: "crm_tasks", cols: ["due_date"], sql: "CREATE INDEX IF NOT EXISTS idx_crm_tasks_due ON crm_tasks(due_date)" },
    { table: "crm_tasks", cols: ["lead_id"], sql: "CREATE INDEX IF NOT EXISTS idx_crm_tasks_lead ON crm_tasks(lead_id)" },

    { table: "user_notifications", cols: ["user_id", "is_read"], sql: "CREATE INDEX IF NOT EXISTS idx_user_notif_unread ON user_notifications(user_id, is_read)" },
    { table: "user_notifications", cols: ["user_id", "created_at"], sql: "CREATE INDEX IF NOT EXISTS idx_user_notif_user_time ON user_notifications(user_id, created_at DESC)" },
  ];

  const tCore = Date.now();
  for (const idx of coreIndexes) {
    if (!tableExists(idx.table)) continue;
    if (!idx.cols.every((c) => columnExists(idx.table, c))) continue;
    db.exec(idx.sql);
    summary.coreIndexesChecked++;
    indexesChecked++;
  }
  console.log(`✓ Core indexes verified: ${summary.coreIndexesChecked} (${Date.now() - tCore}ms)`);

  // Task B: Dynamic Schema Attribute Expression Indexes (100% driven by lead_schema_meta)
  const tDyn = Date.now();
  if (tableExists("leads") && tableExists("lead_schema_meta")) {
    const filterableAttrs = db
      .prepare("SELECT key_name FROM lead_schema_meta WHERE is_filterable = 1")
      .all();
    for (const row of filterableAttrs) {
      const cleanKey = String(row.key_name || "").replace(/[^a-zA-Z0-9_]/g, "");
      if (!cleanKey) continue;
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_leads_attr_${cleanKey} ON leads(json_extract(raw_attributes, '$.${cleanKey}'))`
      );
      summary.dynamicIndexesChecked++;
      indexesChecked++;
    }
  }
  console.log(`✓ Dynamic attribute indexes verified: ${summary.dynamicIndexesChecked} (${Date.now() - tDyn}ms)`);

  // Task C: Universal Dynamic Attribute Key & Value Normalization
  const migrationKey = "attr_canonical_normalize_v1";
  const alreadyNormalized = Boolean(
    db.prepare("SELECT 1 FROM schema_migrations WHERE key = ?").get(migrationKey)
  );

  if (tableExists("leads") && tableExists("lead_schema_meta") && (forceNormalize || !alreadyNormalized)) {
    const tNorm = Date.now();
    summary.normalizeRan = true;

    const metaRows = db
      .prepare("SELECT key_name, display_label, is_filterable FROM lead_schema_meta")
      .all();

    const canonicalKeySet = new Set(metaRows.map((m) => m.key_name));
    const aliasToCanonical = new Map();

    // First register exact lowercase key_name mappings
    for (const m of metaRows) {
      aliasToCanonical.set(String(m.key_name).toLowerCase(), m.key_name);
    }
    // Then register display_label and slugified display_label mappings without overwriting distinct keys
    for (const m of metaRows) {
      const label = String(m.display_label || "").trim().toLowerCase();
      const slug = label.replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
      if (label && !aliasToCanonical.has(label)) {
        aliasToCanonical.set(label, m.key_name);
      }
      if (slug && !aliasToCanonical.has(slug)) {
        aliasToCanonical.set(slug, m.key_name);
      }
    }

    // Build canonical value map per filterable attribute (only for keys with case/whitespace collisions)
    const canonicalValueMaps = new Map();
    const filterableMeta = metaRows.filter((m) => Number(m.is_filterable) === 1);
    for (const m of filterableMeta) {
      const cleanKey = String(m.key_name || "").replace(/[^a-zA-Z0-9_]/g, "");
      if (!cleanKey) continue;
      const rows = db
        .prepare(
          `SELECT json_extract(raw_attributes, '$.${cleanKey}') as val, COUNT(*) as c
           FROM leads
           WHERE json_extract(raw_attributes, '$.${cleanKey}') IS NOT NULL
           GROUP BY json_extract(raw_attributes, '$.${cleanKey}')
           ORDER BY c DESC`
        )
        .all();

      const seenLower = new Map(); // lowerTrim -> canonical (most frequent trimmed)
      const needsMap = new Map(); // exactRaw -> canonical
      let hasCollisions = false;

      for (const r of rows) {
        if (r.val === null || r.val === undefined) continue;
        const rawStr = String(r.val);
        const trimmed = rawStr.trim();
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();

        if (!seenLower.has(lower)) {
          seenLower.set(lower, trimmed);
          if (rawStr !== trimmed) {
            needsMap.set(rawStr, trimmed);
            hasCollisions = true;
          }
        } else {
          const canon = seenLower.get(lower);
          if (rawStr !== canon) {
            needsMap.set(rawStr, canon);
            hasCollisions = true;
          }
        }
      }

      if (hasCollisions) {
        canonicalValueMaps.set(m.key_name, needsMap);
        summary.normalizedKeys.push(m.key_name);
      }
    }

    // Always scan in chunks to also catch any stray alias keys (e.g. case-variants or display_label keys)
    const selectChunk = db.prepare(
      "SELECT id, raw_attributes FROM leads WHERE id > ? AND raw_attributes IS NOT NULL ORDER BY id ASC LIMIT 5000"
    );
    const updateLead = db.prepare("UPDATE leads SET raw_attributes = ? WHERE id = ?");

    let lastId = 0;
    const applyChunk = db.transaction((updates) => {
      for (const u of updates) {
        updateLead.run(u.json, u.id);
      }
    });

    while (true) {
      const chunk = selectChunk.all(lastId);
      if (chunk.length === 0) break;

      const updates = [];
      for (const row of chunk) {
        lastId = row.id;
        let attrs;
        try {
          attrs = JSON.parse(row.raw_attributes);
        } catch {
          continue;
        }
        if (!attrs || typeof attrs !== "object" || Array.isArray(attrs)) continue;

        let changed = false;

        // 1. Remap stray alias keys to canonical key_name without overwriting existing non-empty canonical value
        for (const k of Object.keys(attrs)) {
          if (canonicalKeySet.has(k)) continue;
          const lowerK = k.trim().toLowerCase();
          const slugK = lowerK.replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
          const targetKey = aliasToCanonical.get(lowerK) || aliasToCanonical.get(slugK);
          if (!targetKey || targetKey === k) continue;

          const incomingVal = attrs[k];
          const existingVal = attrs[targetKey];
          const hasExisting =
            existingVal !== undefined && existingVal !== null && String(existingVal).trim() !== "";
          const hasIncoming =
            incomingVal !== undefined && incomingVal !== null && String(incomingVal).trim() !== "";

          if (!hasExisting && hasIncoming) {
            attrs[targetKey] = typeof incomingVal === "string" ? incomingVal.trim() : incomingVal;
            delete attrs[k];
            changed = true;
          } else if (hasExisting) {
            delete attrs[k];
            changed = true;
          }
        }

        // 2. Canonicalize casing/whitespace for all filterable keys that have collisions
        for (const [keyName, valMap] of canonicalValueMaps.entries()) {
          const val = attrs[keyName];
          if (val === undefined || val === null) continue;
          const rawStr = String(val);
          const canon = valMap.get(rawStr);
          if (canon !== undefined && canon !== rawStr) {
            attrs[keyName] = canon;
            changed = true;
          }
        }

        if (changed) {
          updates.push({ id: row.id, json: JSON.stringify(attrs) });
        }
      }

      if (updates.length > 0) {
        applyChunk(updates);
        rowsNormalized += updates.length;
      }
    }

    summary.rowsNormalized = rowsNormalized;
    db.prepare("INSERT OR IGNORE INTO schema_migrations (key) VALUES (?)").run(migrationKey);
    console.log(
      `✓ Dynamic normalization complete: ${rowsNormalized} row(s) updated across ${summary.normalizedKeys.length} colliding key(s) (${Date.now() - tNorm}ms)`
    );
  } else {
    console.log(`• Dynamic normalization skipped (already applied; pass --normalize to re-run)`);
  }

  // Task D: FTS5 Integrity Check & Auto-Heal
  const tFts = Date.now();
  if (tableExists("leads") && tableExists("leads_fts")) {
    const ftsHasRow = db.prepare("SELECT rowid FROM leads_fts LIMIT 1").get();
    const leadsHasRow = db.prepare("SELECT id FROM leads LIMIT 1").get();
    if (!ftsHasRow && leadsHasRow) {
      db.exec("INSERT INTO leads_fts(leads_fts) VALUES('rebuild');");
      ftsStatus = "rebuilt";
    } else {
      try {
        db.exec("INSERT INTO leads_fts(leads_fts) VALUES('integrity-check');");
        ftsStatus = "ok";
      } catch {
        db.exec("INSERT INTO leads_fts(leads_fts) VALUES('rebuild');");
        ftsStatus = "rebuilt";
      }
    }
    console.log(`✓ FTS5 status: ${ftsStatus} (${Date.now() - tFts}ms)`);
  }
  summary.ftsStatus = ftsStatus;

  // Task E: Query Planner Stats & WAL Checkpoint
  const tOpt = Date.now();
  db.exec("ANALYZE;");
  db.pragma("optimize");
  summary.analyzed = true;
  try {
    db.pragma("wal_checkpoint(TRUNCATE)");
    summary.checkpointed = true;
  } catch {
    // Non-fatal if another reader holds a snapshot
  }
  console.log(`✓ ANALYZE + PRAGMA optimize + WAL checkpoint (${Date.now() - tOpt}ms)`);
} catch (err) {
  status = "error";
  errorMessage = err?.message || String(err);
  console.error("✗ DB maintenance error:", errorMessage);
} finally {
  const finishedAt = new Date().toISOString();
  const durationMs = Date.now() - startMs;
  try {
    db.prepare(`
      INSERT INTO db_maintenance_runs (
        app_version, trigger, status, started_at, finished_at, duration_ms,
        indexes_checked, rows_normalized, fts_status, summary_json, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      appVersion,
      trigger,
      status,
      startedAt,
      finishedAt,
      durationMs,
      indexesChecked,
      rowsNormalized,
      ftsStatus,
      JSON.stringify(summary),
      errorMessage
    );
  } catch {}
  db.close();
  console.log(`======================================================`);
  console.log(`${status === "ok" ? "✅" : "❌"} Maintenance finished in ${durationMs}ms (status: ${status})`);
  console.log(`======================================================\n`);
  if (status !== "ok") process.exit(1);
}
