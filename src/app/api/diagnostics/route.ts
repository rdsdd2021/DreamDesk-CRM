import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db/database";
import { AuthService } from "@/lib/services/authService";
import fs from "fs";
import path from "path";

interface ChangelogSection {
  title: string;
  items: string[];
}

interface ChangelogEntry {
  version: string;
  date: string;
  sections: ChangelogSection[];
}

function parseRecentChangelog(limit = 8): ChangelogEntry[] {
  try {
    const changelogPath = path.join(process.cwd(), "CHANGELOG.md");
    if (!fs.existsSync(/*turbopackIgnore: true*/ changelogPath)) return [];
    const content = fs.readFileSync(/*turbopackIgnore: true*/ changelogPath, "utf8");
    const lines = content.split(/\r?\n/);
    const entries: ChangelogEntry[] = [];
    let currentEntry: ChangelogEntry | null = null;
    let currentSection: ChangelogSection | null = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const releaseMatch = line.match(/^##\s+\[?([^\]\s]+)\]?\s*(?:[—–-]\s*(.+))?$/);
      if (releaseMatch) {
        if (currentEntry) entries.push(currentEntry);
        if (entries.length >= limit) {
          currentEntry = null;
          break;
        }
        currentEntry = {
          version: releaseMatch[1],
          date: (releaseMatch[2] || "").trim(),
          sections: [],
        };
        currentSection = null;
        continue;
      }
      if (!currentEntry) continue;

      const secMatch = line.match(/^###\s+(.+)$/);
      if (secMatch) {
        currentSection = { title: secMatch[1].trim(), items: [] };
        currentEntry.sections.push(currentSection);
        continue;
      }

      const bulletMatch = line.match(/^-\s+(.+)$/);
      if (bulletMatch) {
        if (!currentSection) {
          currentSection = { title: "Updates", items: [] };
          currentEntry.sections.push(currentSection);
        }
        currentSection.items.push(bulletMatch[1].trim());
      }
    }
    if (currentEntry && entries.length < limit) entries.push(currentEntry);
    return entries;
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  try {
    const { errorResponse } = AuthService.requireAuth(request, "canManagePolicies");
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const db = getDatabase();

    // 0. App Version & Release Notes
    let appVersion = "0.0.0";
    try {
      const pkgPath = path.join(process.cwd(), "package.json");
      if (fs.existsSync(/*turbopackIgnore: true*/ pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ pkgPath, "utf8"));
        if (pkg?.version) appVersion = String(pkg.version);
      }
    } catch {}
    const changelog = parseRecentChangelog(8);

    // 1. Database file stats
    const dataDir = process.env.DATABASE_DIR || path.join(process.cwd(), "data");
    const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "crm.db");
    const walPath = `${dbPath}-wal`;

    let dbSizeBytes = 0;
    let walSizeBytes = 0;

    try {
      if (fs.existsSync(dbPath)) dbSizeBytes = fs.statSync(dbPath).size;
      if (fs.existsSync(walPath)) walSizeBytes = fs.statSync(walPath).size;
    } catch {}

    // 2. Pragmas and database health
    let journalMode = "unknown";
    let busyTimeout = 0;
    try {
      journalMode = (db.pragma("journal_mode", { simple: true }) as string) || "unknown";
      busyTimeout = Number(db.pragma("busy_timeout", { simple: true }) || 0);
    } catch {}

    // 3. Table counts & index health
    const leadCount = (db.prepare("SELECT COUNT(*) as c FROM leads").get() as any)?.c || 0;
    const userCount = (db.prepare("SELECT COUNT(*) as c FROM users").get() as any)?.c || 0;
    const activityCount = (db.prepare("SELECT COUNT(*) as c FROM lead_activities").get() as any)?.c || 0;
    const taskCount = (db.prepare("SELECT COUNT(*) as c FROM crm_tasks").get() as any)?.c || 0;

    let dynamicIndexCount = 0;
    let filterableFieldCount = 0;
    try {
      dynamicIndexCount =
        (
          db
            .prepare("SELECT COUNT(*) as c FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_leads_attr_%'")
            .get() as any
        )?.c || 0;
      filterableFieldCount =
        (db.prepare("SELECT COUNT(*) as c FROM lead_schema_meta WHERE is_filterable = 1").get() as any)?.c || 0;
    } catch {}

    // 4. Recent DB Maintenance / Deploy Runs
    let maintenanceRuns: any[] = [];
    try {
      maintenanceRuns = db
        .prepare("SELECT * FROM db_maintenance_runs ORDER BY id DESC LIMIT 10")
        .all();
    } catch {}

    // 5. Recent Server Errors (last 50)
    let recentErrors: any[] = [];
    try {
      recentErrors = db.prepare(`
        SELECT * FROM system_errors 
        ORDER BY created_at DESC 
        LIMIT 50
      `).all();
    } catch {}

    return NextResponse.json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      app: {
        version: appVersion,
      },
      indexHealth: {
        dynamicIndexCount,
        filterableFieldCount,
      },
      maintenanceRuns,
      changelog,
      database: {
        engine: "SQLite WAL (better-sqlite3)",
        path: dbPath,
        dbSizeMb: (dbSizeBytes / (1024 * 1024)).toFixed(2),
        walSizeMb: (walSizeBytes / (1024 * 1024)).toFixed(2),
        journalMode,
        busyTimeoutMs: busyTimeout,
      },
      counts: {
        leads: leadCount,
        users: userCount,
        activities: activityCount,
        tasks: taskCount,
        recentErrorsCount: recentErrors.length,
      },
      recentErrors,
    });
  } catch (error: any) {
    console.error("Diagnostics error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to retrieve diagnostics" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { errorResponse } = AuthService.requireAuth(request, "canManagePolicies");
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const db = getDatabase();
    db.exec("DELETE FROM system_errors;");

    return NextResponse.json({ success: true, message: "System error logs purged successfully." });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Failed to purge error logs" }, { status: 500 });
  }
}
