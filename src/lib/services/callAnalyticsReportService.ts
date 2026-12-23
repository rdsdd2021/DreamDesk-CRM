import { getDatabase } from "@/lib/db/database";
import {
  AnalyticsReportParams,
  AnalyticsReportData,
  AnalyticsDrilldownType,
  FunnelMovementCallerRow,
  FunnelTransitionRow,
  AnalyticsInsightItem,
  CallSyncSummaryMetrics,
  NumberCalledRow,
  CallSyncTrendPoint,
  CounselorMetric,
  FunnelStage,
  DispositionCategory,
  UserScope,
} from "@/types/crm";
import {
  MIN_CONNECTED_SEC,
  SQL_CALL_DIRECTION_CASE,
  getIstTodayBounds,
  resolveIstDateRange,
} from "@/lib/utils/callAnalytics";

export class CallAnalyticsReportService {
  private static _analyticsReportCacheMap = new Map<string, { data: AnalyticsReportData; timestamp: number }>();
  private static _performanceMetricsCache: { data: { leaderboard: CounselorMetric[]; funnel: FunnelStage[] }; timestamp: number } | null = null;
  private static readonly ANALYTICS_CACHE_TTL_MS = 15000; // 15s TTL

  public static invalidateCache() {
    this._analyticsReportCacheMap.clear();
    this._performanceMetricsCache = null;
  }

  private static buildDeduplicatedCallsSelectSql(csJoin: string, csWhere: string): string {
    return `
      SELECT
        cs.id,
        cs.lead_id,
        cs.user_id,
        cs.caller_id,
        cs.caller_name,
        cs.phone_digits,
        cs.contact_number,
        cs.call_type,
        cs.call_timestamp,
        cs.duration_sec,
        cs.ring_sec,
        cs.never_attended,
        cs.recording_url,
        cs.sim_label,
        COALESCE(cs.user_id, ccm.user_id) AS resolved_user_id,
        (${SQL_CALL_DIRECTION_CASE}) AS dir,
        ROW_NUMBER() OVER (
          PARTITION BY LOWER(TRIM(COALESCE(NULLIF(cs.caller_name, ''), CAST(cs.caller_id AS TEXT)))), cs.phone_digits, cs.call_timestamp, cs.call_type, cs.duration_sec
          ORDER BY CASE WHEN cs.lead_id IS NOT NULL THEN 0 ELSE 1 END, CASE WHEN COALESCE(cs.user_id, ccm.user_id) IS NOT NULL THEN 0 ELSE 1 END, cs.id ASC
        ) AS _rn
      FROM callsync_logs cs
      LEFT JOIN callsync_caller_map ccm ON ccm.caller_id = cs.caller_id
      ${csJoin}
      ${csWhere}
    `;
  }
  private static queryNumbersCalledFromTempTable(
    db: ReturnType<typeof getDatabase>,
    params: AnalyticsReportParams
  ): { rows: NumberCalledRow[]; total: number; page: number; pageSize: number } {
    const groupedNumbersRows = db.prepare(`
      WITH grouped AS (
        SELECT
          phone_digits AS phoneDigits,
          MAX(contact_number) AS displayNumber,
          MAX(lead_id) AS leadId,
          GROUP_CONCAT(DISTINCT NULLIF(TRIM(COALESCE(caller_name, '')), '')) AS callerNamesRaw,
          COUNT(*) AS totalCalls,
          SUM(CASE WHEN dir = 'outbound' THEN 1 ELSE 0 END) AS dialledCount,
          SUM(CASE WHEN dir = 'inbound' THEN 1 ELSE 0 END) AS inboundCount,
          SUM(CASE WHEN dir IN ('missed', 'rejected') THEN 1 ELSE 0 END) AS missedCount,
          SUM(CASE WHEN duration_sec >= @min_sec THEN 1 ELSE 0 END) AS connectedCount,
          SUM(CASE WHEN duration_sec BETWEEN 1 AND @short_max THEN 1 ELSE 0 END) AS shortDropCount,
          SUM(CASE WHEN duration_sec = 0 THEN 1 ELSE 0 END) AS unansweredCount,
          COALESCE(SUM(duration_sec), 0) AS totalDurationSec,
          COALESCE(SUM(COALESCE(ring_sec, 0)), 0) AS totalRingSec,
          MAX(call_timestamp) AS lastCallAt,
          MAX(printf('%s|%s|%d', call_timestamp, COALESCE(call_type, 'outgoing'), duration_sec)) AS lastCallComposite
        FROM temp_filtered_calls
        GROUP BY phone_digits
      )
      SELECT
        g.*,
        l.lead_code AS leadCode,
        l.name AS leadName,
        l.status AS leadStatus,
        c.name AS campaignName,
        d.name AS lastDisposition
      FROM grouped g
      LEFT JOIN leads l ON g.leadId = l.id
      LEFT JOIN campaigns c ON l.campaign_id = c.id
      LEFT JOIN dispositions d ON l.disposition_id = d.id
    `).all({ min_sec: MIN_CONNECTED_SEC, short_max: MIN_CONNECTED_SEC - 1 }) as any[];

    let mappedNumbers: NumberCalledRow[] = groupedNumbersRows.map((r) => {
      const parts = String(r.lastCallComposite || "").split("|");
      const lastCallType = parts[1] || "outgoing";
      const lastDurationSec = parseInt(parts[2] || "0", 10) || 0;
      const totalCallsNum = r.totalCalls || 0;
      const totalDurNum = r.totalDurationSec || 0;
      return {
        phoneDigits: r.phoneDigits || "",
        displayNumber: r.displayNumber || r.phoneDigits || "",
        leadId: r.leadId || null,
        leadCode: r.leadCode || null,
        leadName: r.leadName || null,
        leadStatus: r.leadStatus || null,
        campaignName: r.campaignName || null,
        callerNames: r.callerNamesRaw
          ? String(r.callerNamesRaw).split(",").map((s) => s.trim()).filter(Boolean)
          : [],
        totalCalls: totalCallsNum,
        dialledCount: r.dialledCount || 0,
        inboundCount: r.inboundCount || 0,
        missedCount: r.missedCount || 0,
        connectedCount: r.connectedCount || 0,
        shortDropCount: r.shortDropCount || 0,
        unansweredCount: r.unansweredCount || 0,
        totalDurationSec: totalDurNum,
        avgDurationSec: totalCallsNum > 0 ? Math.round(totalDurNum / totalCallsNum) : 0,
        totalRingSec: r.totalRingSec || 0,
        lastCallAt: r.lastCallAt || "",
        lastCallType,
        lastDurationSec,
        lastDisposition: r.lastDisposition || null,
      };
    });

    if (params.numbers_search && params.numbers_search.trim()) {
      const q = params.numbers_search.trim().toLowerCase();
      mappedNumbers = mappedNumbers.filter(
        (n) =>
          n.phoneDigits.toLowerCase().includes(q) ||
          n.displayNumber.toLowerCase().includes(q) ||
          (n.leadName && n.leadName.toLowerCase().includes(q)) ||
          (n.leadCode && n.leadCode.toLowerCase().includes(q)) ||
          n.callerNames.some((cn) => cn.toLowerCase().includes(q))
      );
    }
    if (params.numbers_direction && params.numbers_direction !== "all") {
      if (params.numbers_direction === "outbound") mappedNumbers = mappedNumbers.filter((n) => n.dialledCount > 0);
      else if (params.numbers_direction === "inbound") mappedNumbers = mappedNumbers.filter((n) => n.inboundCount > 0);
      else if (params.numbers_direction === "missed") mappedNumbers = mappedNumbers.filter((n) => n.missedCount > 0);
    }
    if (params.numbers_connected && params.numbers_connected !== "all") {
      if (params.numbers_connected === "connected") mappedNumbers = mappedNumbers.filter((n) => n.connectedCount > 0);
      else if (params.numbers_connected === "unconnected") mappedNumbers = mappedNumbers.filter((n) => n.connectedCount === 0);
    }

    const numbersSort = params.numbers_sort || "lastCallAt";
    mappedNumbers.sort((a, b) => {
      if (numbersSort === "totalCalls") return b.totalCalls - a.totalCalls;
      if (numbersSort === "totalDurationSec") return b.totalDurationSec - a.totalDurationSec;
      if (numbersSort === "connectedCount") return b.connectedCount - a.connectedCount;
      return String(b.lastCallAt).localeCompare(String(a.lastCallAt));
    });

    const total = mappedNumbers.length;
    const pageSize = params.numbers_page_size && params.numbers_page_size > 0 ? params.numbers_page_size : 25;
    const page = params.numbers_page && params.numbers_page > 0 ? params.numbers_page : 1;
    const startIdx = (page - 1) * pageSize;
    return {
      rows: mappedNumbers.slice(startIdx, startIdx + pageSize),
      total,
      page,
      pageSize,
    };
  }

  /**
   * Retrieves counselor performance metrics and conversion funnel.
   */
  static getPerformanceMetrics(): { leaderboard: CounselorMetric[]; funnel: FunnelStage[] } {
    const now = Date.now();
    if (
      this._performanceMetricsCache &&
      now - this._performanceMetricsCache.timestamp < this.ANALYTICS_CACHE_TTL_MS
    ) {
      return this._performanceMetricsCache.data;
    }

    const db = getDatabase();
    const counselors = db.prepare("SELECT id, name, avatar_color FROM users").all() as any[];
    const { startUtcIso, endUtcIso } = getIstTodayBounds();

    const callStatsRows = db.prepare(`
      SELECT
        user_id,
        COUNT(*) as total_calls,
        SUM(CASE WHEN duration_sec >= ? THEN 1 ELSE 0 END) as connected_calls,
        SUM(CASE WHEN duration_sec < ? THEN 1 ELSE 0 END) as unreachable_calls,
        COALESCE(SUM(duration_sec), 0) as duration_sec
      FROM callsync_logs
      WHERE user_id IS NOT NULL
        AND call_timestamp >= ? AND call_timestamp <= ?
      GROUP BY user_id
    `).all(MIN_CONNECTED_SEC, MIN_CONNECTED_SEC, startUtcIso, endUtcIso) as {
      user_id: string;
      total_calls: number;
      connected_calls: number;
      unreachable_calls: number;
      duration_sec: number;
    }[];
    const callStatsMap = new Map(callStatsRows.map((r) => [r.user_id, r]));

    const leadStatsRows = db.prepare(`
      SELECT
        assigned_to,
        COUNT(*) as assigned_count,
        SUM(CASE WHEN status != 'New' THEN 1 ELSE 0 END) as contacted_count,
        SUM(CASE WHEN status = 'Admitted' THEN 1 ELSE 0 END) as admissions_count,
        AVG(CAST(json_extract(raw_attributes, '$.score') AS INTEGER)) as avg_s
      FROM leads
      WHERE assigned_to IS NOT NULL
      GROUP BY assigned_to
    `).all() as {
      assigned_to: string;
      assigned_count: number;
      contacted_count: number;
      admissions_count: number;
      avg_s: number | null;
    }[];
    const leadStatsMap = new Map(leadStatsRows.map((r) => [r.assigned_to, r]));

    const leaderboard: CounselorMetric[] = counselors.map((c) => {
      const lStats = leadStatsMap.get(c.id);
      const assignedCount = lStats?.assigned_count || 0;
      const contactedCount = lStats?.contacted_count || 0;
      const admissionsCount = lStats?.admissions_count || 0;

      // Calls logged today (from authoritative callsync_logs table in IST)
      const callStatsToday = callStatsMap.get(c.id);
      const callsToday = callStatsToday?.total_calls || 0;
      const connectedCallsToday = callStatsToday?.connected_calls || 0;
      const unreachableCallsToday = callStatsToday?.unreachable_calls || 0;
      const durationTodaySec = callStatsToday?.duration_sec || 0;

      const contactRate = assignedCount > 0 ? Math.round((contactedCount / assignedCount) * 100) : 0;
      const avgScore = lStats?.avg_s ? Math.round(lStats.avg_s) : 0;

      return {
        counselor_id: c.id,
        name: c.name,
        avatar_color: c.avatar_color || "#3b82f6",
        total_assigned: assignedCount,
        calls_today: callsToday,
        connected_calls_today: connectedCallsToday,
        unreachable_calls_today: unreachableCallsToday,
        duration_today_sec: durationTodaySec,
        contact_rate: contactRate,
        admissions_count: admissionsCount,
        avg_score: avgScore,
      };
    });

    leaderboard.sort((a, b) => b.admissions_count - a.admissions_count || b.calls_today - a.calls_today);

    // Dynamic Conversion Funnel built from configured disposition_categories
    const totalLeads = (db.prepare("SELECT COUNT(*) as count FROM leads").get() as any)?.count || 0;
    const funnelCategories = db
      .prepare("SELECT id, label FROM disposition_categories WHERE is_funnel_stage = 1 ORDER BY display_order ASC")
      .all() as { id: string; label: string }[];

    const catCountRows = db
      .prepare(
        `SELECT d.category, COUNT(*) as count
         FROM leads l
         JOIN dispositions d ON l.disposition_id = d.id
         GROUP BY d.category`
      )
      .all() as { category: string; count: number }[];
    const catCountMap = new Map(catCountRows.map((r) => [r.category, r.count]));

    const stagesRaw: { stage: string; count: number }[] = [
      { stage: "Total Leads", count: totalLeads },
      ...funnelCategories.map((cat) => ({
        stage: cat.label,
        count: catCountMap.get(cat.id) || 0,
      })),
    ];

    const funnel: FunnelStage[] = stagesRaw.map((s, idx) => {
      const percentage = totalLeads > 0 ? Math.round((s.count / totalLeads) * 100) : 0;
      const prevCount = idx === 0 ? s.count : stagesRaw[idx - 1].count;
      const drop_off = prevCount > 0 ? Math.round(((prevCount - s.count) / prevCount) * 100) : 0;
      return {
        stage: s.stage,
        count: s.count,
        percentage,
        drop_off,
      };
    });

    const result = { leaderboard, funnel };
    this._performanceMetricsCache = { data: result, timestamp: now };
    return result;
  }

  public static buildJsonFacetCondition(
    jsonExpr: string,
    values: string[],
    paramPrefix: string,
    startIndex: number,
    queryParams: Record<string, any>
  ): { condition: string | null; nextIndex: number } {
    let idx = startIndex;
    const hasEmpty = values.includes("__empty__");
    const nonEmptyVals = values.filter((v) => v !== "__empty__");
    const facetConds: string[] = [];

    if (hasEmpty) {
      facetConds.push(`(${jsonExpr} IS NULL OR TRIM(CAST(${jsonExpr} AS TEXT)) = '')`);
    }
    if (nonEmptyVals.length > 0) {
      const placeholders = nonEmptyVals.map((val) => {
        const paramKey = `${paramPrefix}_${idx++}`;
        queryParams[paramKey] = val;
        return `@${paramKey}`;
      });
      facetConds.push(`${jsonExpr} IN (${placeholders.join(", ")})`);
    }

    return {
      condition: facetConds.length > 0 ? `(${facetConds.join(" OR ")})` : null,
      nextIndex: idx,
    };
  }

  private static splitCsvFilter(raw?: string | string[]): string[] {
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr
      .flatMap((v) => String(v).split(","))
      .map((v) => v.trim())
      .filter((v) => v && v !== "all");
  }

  private static hasAnyLeadLevelFilter(params: AnalyticsReportParams): boolean {
    return Boolean(
      this.splitCsvFilter(params.campaign_id).length > 0 ||
      this.splitCsvFilter(params.status).length > 0 ||
      (params.stream && params.stream !== "all") ||
      this.splitCsvFilter(params.disposition_id).length > 0 ||
      (typeof params.min_score === "number" && params.min_score > 0) ||
      this.splitCsvFilter(params.calling_recency).length > 0 ||
      this.splitCsvFilter(params.call_volume).length > 0 ||
      Boolean(params.custom_recency) ||
      (Array.isArray(params.call_rules) && params.call_rules.length > 0) ||
      (params.facets && Object.values(params.facets).some((v) => Array.isArray(v) && v.length > 0)) ||
      this.splitCsvFilter(params.assigned_to).includes("unassigned")
    );
  }

  private static appendUnifiedLeadConditions(
    params: AnalyticsReportParams,
    userScope: UserScope | undefined,
    tableAlias: string,
    paramPrefix: string,
    conditions: string[],
    queryParams: Record<string, any>,
    options?: {
      dateFrom?: string | null;
      dateTo?: string | null;
      sqlDateFrom?: string | null;
      sqlDateTo?: string | null;
      applyDateFilter?: boolean;
      applyCounselorFilter?: boolean;
    }
  ): void {
    const applyDate = options?.applyDateFilter !== false;
    const applyCounselor = options?.applyCounselorFilter !== false;

    // 1. Counselor / RBAC filter (multi-select; matches assigned OR called by counselor)
    if (applyCounselor) {
      const assignedVals =
        userScope && !userScope.canViewAllLeads
          ? [userScope.userId]
          : this.splitCsvFilter(params.assigned_to);

      if (assignedVals.length > 0) {
        const hasUnassigned = assignedVals.includes("unassigned");
        const userIds = assignedVals.filter((v) => v !== "unassigned");
        const parts: string[] = [];

        if (hasUnassigned) {
          parts.push(`${tableAlias}.assigned_to IS NULL`);
        }
        if (userIds.length > 0) {
          const placeholders = userIds.map((uid, idx) => {
            const pKey = `${paramPrefix}_uid_${idx}`;
            queryParams[pKey] = uid;
            return `@${pKey}`;
          });
          const inList = placeholders.join(", ");
          const dateSubConds: string[] = [];
          if (applyDate && params.date_mode !== "created") {
            if (options?.dateFrom) {
              queryParams[`${paramPrefix}_u_from`] = options.dateFrom;
              dateSubConds.push(`cs_u.call_timestamp >= @${paramPrefix}_u_from`);
            }
            if (options?.dateTo) {
              queryParams[`${paramPrefix}_u_to`] = options.dateTo;
              dateSubConds.push(`cs_u.call_timestamp <= @${paramPrefix}_u_to`);
            }
          }
          const dateSubSql = dateSubConds.length > 0 ? ` AND ${dateSubConds.join(" AND ")}` : "";
          parts.push(
            `(${tableAlias}.assigned_to IN (${inList}) OR EXISTS (SELECT 1 FROM callsync_logs cs_u LEFT JOIN callsync_caller_map ccm_u ON ccm_u.caller_id = cs_u.caller_id WHERE cs_u.lead_id = ${tableAlias}.id AND COALESCE(cs_u.user_id, ccm_u.user_id) IN (${inList})${dateSubSql}))`
          );
        }
        if (parts.length > 0) {
          conditions.push(`(${parts.join(" OR ")})`);
        }
      }
    }

    // 2. Campaign filter (multi-select)
    const campaignVals = this.splitCsvFilter(params.campaign_id);
    if (campaignVals.length > 0) {
      const hasNone = campaignVals.includes("none");
      const campIds = campaignVals.filter((v) => v !== "none");
      const parts: string[] = [];
      if (hasNone) parts.push(`${tableAlias}.campaign_id IS NULL`);
      if (campIds.length > 0) {
        const ph = campIds.map((cid, idx) => {
          const pKey = `${paramPrefix}_camp_${idx}`;
          queryParams[pKey] = cid;
          return `@${pKey}`;
        });
        parts.push(`${tableAlias}.campaign_id IN (${ph.join(", ")})`);
      }
      if (parts.length > 0) conditions.push(`(${parts.join(" OR ")})`);
    }

    // 3. Status filter (multi-select)
    const statusVals = this.splitCsvFilter(params.status);
    if (statusVals.length > 0) {
      const ph = statusVals.map((st, idx) => {
        const pKey = `${paramPrefix}_st_${idx}`;
        queryParams[pKey] = st;
        return `@${pKey}`;
      });
      conditions.push(`${tableAlias}.status IN (${ph.join(", ")})`);
    }

    // 4. Disposition filter (multi-select)
    const dispVals = this.splitCsvFilter(params.disposition_id);
    if (dispVals.length > 0) {
      const hasNone = dispVals.includes("none") || dispVals.includes("No Disposition Logged");
      const dispIds = dispVals.filter((v) => v !== "none" && v !== "No Disposition Logged");
      const parts: string[] = [];
      if (hasNone) parts.push(`${tableAlias}.disposition_id IS NULL`);
      if (dispIds.length > 0) {
        const ph = dispIds.map((did, idx) => {
          const pKey = `${paramPrefix}_disp_${idx}`;
          queryParams[pKey] = did;
          return `@${pKey}`;
        });
        parts.push(`${tableAlias}.disposition_id IN (${ph.join(", ")})`);
      }
      if (parts.length > 0) conditions.push(`(${parts.join(" OR ")})`);
    }

    // 5. Stream & Min Score
    if (params.stream && params.stream !== "all") {
      queryParams[`${paramPrefix}_stream`] = params.stream;
      conditions.push(`json_extract(${tableAlias}.raw_attributes, '$.stream') = @${paramPrefix}_stream`);
    }
    if (typeof params.min_score === "number" && params.min_score > 0) {
      queryParams[`${paramPrefix}_min_score`] = params.min_score;
      conditions.push(`CAST(json_extract(${tableAlias}.raw_attributes, '$.score') AS INTEGER) >= @${paramPrefix}_min_score`);
    }

    // 6. Calling Recency (from Leads drawer)
    const recencyVals = this.splitCsvFilter(params.calling_recency);
    if (recencyVals.length > 0) {
      const { startUtcIso, endUtcIso } = getIstTodayBounds();
      const todayStartSql = startUtcIso.replace("T", " ").slice(0, 19);
      const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const sevenDaysUtc = new Date(sevenDaysAgoMs).toISOString().replace("T", " ").slice(0, 19);
      const sevenDaysIso = new Date(sevenDaysAgoMs).toISOString();

      const calledTodayExpr = `((${tableAlias}.last_attempt_at IS NOT NULL AND ${tableAlias}.last_attempt_at >= @${paramPrefix}_td_start_sql AND ${tableAlias}.last_attempt_at <= @${paramPrefix}_td_end_iso) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = ${tableAlias}.id AND cl.call_timestamp >= @${paramPrefix}_td_start_iso AND cl.call_timestamp <= @${paramPrefix}_td_end_iso))`;
      const neverCalledExpr = `(${tableAlias}.disposition_id IS NULL AND (${tableAlias}.attempt_count = 0 OR ${tableAlias}.attempt_count IS NULL) AND ${tableAlias}.last_attempt_at IS NULL AND NOT EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = ${tableAlias}.id))`;
      const called7dExpr = `((${tableAlias}.last_attempt_at IS NOT NULL AND ${tableAlias}.last_attempt_at >= @${paramPrefix}_7d_utc) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = ${tableAlias}.id AND cl.call_timestamp >= @${paramPrefix}_7d_iso))`;

      const recConds: string[] = [];
      let needsToday = false;
      let needs7d = false;
      for (const val of recencyVals) {
        if (val === "uncalled_today") {
          recConds.push(`NOT (${calledTodayExpr})`);
          needsToday = true;
        } else if (val === "called_today") {
          recConds.push(`(${calledTodayExpr})`);
          needsToday = true;
        } else if (val === "never_called") {
          recConds.push(neverCalledExpr);
        } else if (val === "called_7d") {
          recConds.push(called7dExpr);
          needs7d = true;
        } else if (val === "uncalled_7d") {
          recConds.push(`(NOT ${called7dExpr})`);
          needs7d = true;
        }
      }
      if (needsToday) {
        queryParams[`${paramPrefix}_td_start_sql`] = todayStartSql;
        queryParams[`${paramPrefix}_td_end_iso`] = endUtcIso;
      }
      if (needs7d) {
        queryParams[`${paramPrefix}_7d_utc`] = sevenDaysUtc;
        queryParams[`${paramPrefix}_7d_iso`] = sevenDaysIso;
      }
      if (recConds.length > 0) conditions.push(`(${recConds.join(" OR ")})`);
    }

    // 7. Call Volume & Connection Presets
    const callVolVals = this.splitCsvFilter(params.call_volume);
    if (callVolVals.length > 0) {
      const dialledExpr = `(SELECT COALESCE(SUM(CASE WHEN (${SQL_CALL_DIRECTION_CASE}) = 'outbound' THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = ${tableAlias}.id)`;
      const connExpr = `(SELECT COALESCE(SUM(CASE WHEN COALESCE(cs.duration_sec, 0) >= ${MIN_CONNECTED_SEC} THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = ${tableAlias}.id)`;
      const volConds: string[] = [];
      for (const preset of callVolVals) {
        if (preset === "dialled_1_unreceived") volConds.push(`(${dialledExpr} >= 1 AND ${connExpr} = 0)`);
        else if (preset === "dialled_5_unreceived") volConds.push(`(${dialledExpr} >= 5 AND ${connExpr} = 0)`);
        else if (preset === "dialled_10_received_5") volConds.push(`(${dialledExpr} >= 10 AND ${connExpr} >= 5)`);
        else if (preset === "received_1_plus") volConds.push(`(${connExpr} >= 1)`);
      }
      if (volConds.length > 0) conditions.push(`(${volConds.join(" OR ")})`);
    }

    // 8. Custom Calling Recency
    if (params.custom_recency) {
      const cr = params.custom_recency;
      if ((cr.mode === "called_within_days" || cr.mode === "uncalled_for_days") && cr.days && cr.days > 0) {
        queryParams[`${paramPrefix}_rec_days`] = `-${Math.round(cr.days)} days`;
        const expr = `((${tableAlias}.last_attempt_at IS NOT NULL AND datetime(${tableAlias}.last_attempt_at, 'localtime') >= datetime('now', 'localtime', @${paramPrefix}_rec_days)) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = ${tableAlias}.id AND datetime(cl.call_timestamp, 'localtime') >= datetime('now', 'localtime', @${paramPrefix}_rec_days)))`;
        conditions.push(cr.mode === "called_within_days" ? expr : `NOT ${expr}`);
      } else if ((cr.mode === "called_between" || cr.mode === "uncalled_between") && (cr.from || cr.to)) {
        const fromDate = cr.from || cr.to!;
        const toDate = cr.to || cr.from!;
        queryParams[`${paramPrefix}_rec_from`] = fromDate <= toDate ? fromDate : toDate;
        queryParams[`${paramPrefix}_rec_to`] = fromDate <= toDate ? toDate : fromDate;
        const expr = `((${tableAlias}.last_attempt_at IS NOT NULL AND date(${tableAlias}.last_attempt_at, 'localtime') BETWEEN @${paramPrefix}_rec_from AND @${paramPrefix}_rec_to) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = ${tableAlias}.id AND date(cl.call_timestamp, 'localtime') BETWEEN @${paramPrefix}_rec_from AND @${paramPrefix}_rec_to))`;
        conditions.push(cr.mode === "called_between" ? expr : `NOT ${expr}`);
      }
    }

    // 9. Dynamic Call Count / Duration Rule Builder
    if (Array.isArray(params.call_rules) && params.call_rules.length > 0) {
      const metricExprMap: Record<string, string> = {
        total_calls: `(SELECT COUNT(*) FROM callsync_logs cl WHERE cl.lead_id = ${tableAlias}.id)`,
        dialled: `(SELECT COALESCE(SUM(CASE WHEN (${SQL_CALL_DIRECTION_CASE}) = 'outbound' THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = ${tableAlias}.id)`,
        connected: `(SELECT COALESCE(SUM(CASE WHEN COALESCE(cs.duration_sec, 0) >= ${MIN_CONNECTED_SEC} THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = ${tableAlias}.id)`,
        unanswered: `(SELECT COALESCE(SUM(CASE WHEN COALESCE(cs.duration_sec, 0) < ${MIN_CONNECTED_SEC} THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = ${tableAlias}.id)`,
        talk_minutes: `(SELECT ROUND(COALESCE(SUM(COALESCE(cl.duration_sec, 0)), 0) / 60.0, 1) FROM callsync_logs cl WHERE cl.lead_id = ${tableAlias}.id)`,
      };
      const opSqlMap: Record<string, string> = { gte: ">=", lte: "<=", eq: "=", gt: ">", lt: "<" };
      params.call_rules.forEach((rule, idx) => {
        const expr = metricExprMap[rule.metric];
        const sqlOp = opSqlMap[rule.op];
        if (!expr || !sqlOp || !Number.isFinite(Number(rule.value))) return;
        const pKey = `${paramPrefix}_crule_${idx}`;
        queryParams[pKey] = Number(rule.value);
        conditions.push(`${expr} ${sqlOp} @${pKey}`);
      });
    }

    // 10. Dynamic Schema Attribute Facets
    this.appendAnalyticsFacetConditions(params.facets, tableAlias, `${paramPrefix}_facet`, conditions, queryParams);

    // 11. Date Range Filter (activity vs created)
    if (applyDate) {
      if (params.date_mode === "created") {
        if (options?.sqlDateFrom) {
          queryParams[`${paramPrefix}_c_from`] = options.sqlDateFrom;
          conditions.push(`REPLACE(SUBSTR(${tableAlias}.created_at, 1, 19), 'T', ' ') >= @${paramPrefix}_c_from`);
        }
        if (options?.sqlDateTo) {
          queryParams[`${paramPrefix}_c_to`] = options.sqlDateTo;
          conditions.push(`REPLACE(SUBSTR(${tableAlias}.created_at, 1, 19), 'T', ' ') <= @${paramPrefix}_c_to`);
        }
      } else if (options?.dateFrom || options?.dateTo) {
        const dtConds: string[] = [];
        if (options.dateFrom) {
          queryParams[`${paramPrefix}_act_from`] = options.dateFrom;
          dtConds.push(`cs_dt.call_timestamp >= @${paramPrefix}_act_from`);
        }
        if (options.dateTo) {
          queryParams[`${paramPrefix}_act_to`] = options.dateTo;
          dtConds.push(`cs_dt.call_timestamp <= @${paramPrefix}_act_to`);
        }
        conditions.push(
          `EXISTS (SELECT 1 FROM callsync_logs cs_dt WHERE cs_dt.lead_id = ${tableAlias}.id AND ${dtConds.join(" AND ")})`
        );
      }
    }
  }

  private static appendAnalyticsFacetConditions(
    facets: Record<string, string[]> | undefined,
    tableAlias: string,
    paramPrefix: string,
    conditions: string[],
    queryParams: Record<string, any>
  ): void {
    if (!facets) return;
    let idx = 0;
    for (const [keyName, values] of Object.entries(facets)) {
      const cleanKey = keyName.replace(/[^a-zA-Z0-9_]/g, "");
      if (!cleanKey || !Array.isArray(values) || values.length === 0) continue;
      const cleanVals = values.map((v) => String(v).trim()).filter(Boolean);
      if (cleanVals.length === 0) continue;
      const jsonExpr = `json_extract(${tableAlias}.raw_attributes, '$.${cleanKey}')`;
      const { condition, nextIndex } = this.buildJsonFacetCondition(
        jsonExpr,
        cleanVals,
        paramPrefix,
        idx,
        queryParams
      );
      idx = nextIndex;
      if (condition) {
        conditions.push(condition);
      }
    }
  }

  /**
   * Generates a comprehensive filtered analytics report with dynamic date/time ranges,
   * counselor workloads, conversion funnels, campaign ROI, dispositions, and tabular drilldowns.
   */
  private static computeAttributeBreakdown(
    db: ReturnType<typeof getDatabase>,
    whereClause: string,
    queryParams: Record<string, any>,
    breakdownFieldParam?: string,
    breakdownSplitParam?: string
  ): {
    streamBreakdown: AnalyticsReportData["streamBreakdown"];
    breakdownFieldKey: string;
    breakdownFieldLabel: string;
    breakdownSplitKey?: string;
    breakdownSplitSeries?: { key: string; label: string; color: string }[];
  } {
    const streamColors = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#059669", "#0891b2", "#d97706", "#4f46e5"];
    const splitColors = ["#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#ec4899", "#64748b"];
    const connectivityColors: Record<string, string> = {
      Connected: "#10b981",
      "Dialled Only": "#f59e0b",
      "Never Called": "#94a3b8",
    };

    const resolvePrimary = (): {
      key: string;
      label: string;
      expr: string;
      join: string;
      notNullExpr: string | null;
    } => {
      const requested = breakdownFieldParam?.trim();
      if (requested === "status") {
        return {
          key: "status",
          label: "Lead Stage",
          expr: "leads.status",
          join: "",
          notNullExpr: "leads.status IS NOT NULL AND TRIM(leads.status) != ''",
        };
      }
      if (requested === "campaign") {
        return {
          key: "campaign",
          label: "Campaign",
          expr: "COALESCE(campaigns.name, 'Unassigned')",
          join: "LEFT JOIN campaigns ON leads.campaign_id = campaigns.id",
          notNullExpr: null,
        };
      }
      if (requested === "counselor") {
        return {
          key: "counselor",
          label: "Counselor",
          expr: "COALESCE(users.name, 'Unassigned')",
          join: "LEFT JOIN users ON leads.assigned_to = users.id",
          notNullExpr: null,
        };
      }
      if (requested === "disposition") {
        return {
          key: "disposition",
          label: "Disposition",
          expr: "COALESCE(dispositions.name, 'Unlogged')",
          join: "LEFT JOIN dispositions ON leads.disposition_id = dispositions.id",
          notNullExpr: null,
        };
      }

      if (requested && /^[a-zA-Z0-9_]+$/.test(requested)) {
        const metaRow = db
          .prepare("SELECT key_name, display_label FROM lead_schema_meta WHERE key_name = ?")
          .get(requested) as { key_name: string; display_label: string } | undefined;
        if (metaRow) {
          return {
            key: metaRow.key_name,
            label: metaRow.display_label || metaRow.key_name,
            expr: `json_extract(leads.raw_attributes, '$.${metaRow.key_name}')`,
            join: "",
            notNullExpr: `json_extract(leads.raw_attributes, '$.${metaRow.key_name}') IS NOT NULL AND json_extract(leads.raw_attributes, '$.${metaRow.key_name}') != ''`,
          };
        }
      }

      const defaultRow = db
        .prepare(`
          SELECT key_name, display_label
          FROM lead_schema_meta
          WHERE is_visible = 1
            AND is_filterable = 1
            AND data_type = 'string'
            AND key_name NOT IN ('score', 'priority_score')
          ORDER BY display_order ASC
          LIMIT 1
        `)
        .get() as { key_name: string; display_label: string } | undefined;

      const rawKey = defaultRow?.key_name || "stream";
      const safeKey = /^[a-zA-Z0-9_]+$/.test(rawKey) ? rawKey : "stream";
      const label = defaultRow?.display_label || (safeKey === "stream" ? "Stream" : safeKey);
      return {
        key: safeKey,
        label,
        expr: `json_extract(leads.raw_attributes, '$.${safeKey}')`,
        join: "",
        notNullExpr: `json_extract(leads.raw_attributes, '$.${safeKey}') IS NOT NULL AND json_extract(leads.raw_attributes, '$.${safeKey}') != ''`,
      };
    };

    const resolveSplit = (): {
      key: string;
      expr: string;
      join: string;
    } | null => {
      const requested = breakdownSplitParam?.trim();
      if (!requested || requested === "none") return null;
      if (requested === "status") {
        return {
          key: "status",
          expr: "COALESCE(NULLIF(TRIM(leads.status), ''), 'Unknown')",
          join: "",
        };
      }
      if (requested === "connectivity") {
        return {
          key: "connectivity",
          expr: `CASE WHEN EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id AND COALESCE(cl.duration_sec, 0) >= ${MIN_CONNECTED_SEC}) THEN 'Connected' WHEN EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id) THEN 'Dialled Only' ELSE 'Never Called' END`,
          join: "",
        };
      }
      if (requested === "disp_category") {
        return {
          key: "disp_category",
          expr: "COALESCE(dc_split.label, 'Unlogged')",
          join: "LEFT JOIN dispositions d_split ON leads.disposition_id = d_split.id LEFT JOIN disposition_categories dc_split ON d_split.category = dc_split.id",
        };
      }
      if (/^[a-zA-Z0-9_]+$/.test(requested)) {
        const metaRow = db
          .prepare("SELECT key_name FROM lead_schema_meta WHERE key_name = ?")
          .get(requested) as { key_name: string } | undefined;
        if (metaRow) {
          return {
            key: metaRow.key_name,
            expr: `COALESCE(NULLIF(json_extract(leads.raw_attributes, '$.${metaRow.key_name}'), ''), 'Unspecified')`,
            join: "",
          };
        }
      }
      return null;
    };

    const primary = resolvePrimary();
    const primaryWhere = primary.notNullExpr
      ? `${whereClause ? `${whereClause} AND` : "WHERE"} (${primary.notNullExpr})`
      : whereClause;

    const streamRows = db
      .prepare(`
        SELECT ${primary.expr} as val, COUNT(*) as count
        FROM leads
        ${primary.join}
        ${primaryWhere}
        GROUP BY ${primary.expr}
        ORDER BY count DESC
        LIMIT 8
      `)
      .all(queryParams) as { val: any; count: number }[];

    const streamBreakdown: AnalyticsReportData["streamBreakdown"] = streamRows.map((r, idx) => {
      const displayVal = r.val !== null && r.val !== undefined ? String(r.val) : "General";
      return {
        name: displayVal,
        fullName: displayVal,
        count: r.count,
        color: streamColors[idx % streamColors.length],
      };
    });

    const split = resolveSplit();
    if (!split || streamRows.length === 0) {
      return {
        streamBreakdown,
        breakdownFieldKey: primary.key,
        breakdownFieldLabel: primary.label,
      };
    }

    const bucketParams: Record<string, any> = { ...queryParams };
    const bucketPlaceholders = streamRows.map((r, idx) => {
      const pName = `bd_bucket_${idx}`;
      bucketParams[pName] = String(r.val);
      return `@${pName}`;
    });

    const splitWhere = `${primaryWhere ? `${primaryWhere} AND` : "WHERE"} ${primary.expr} IN (${bucketPlaceholders.join(", ")})`;
    const splitRows = db
      .prepare(`
        SELECT
          ${primary.expr} as primary_val,
          ${split.expr} as split_val,
          COUNT(*) as count
        FROM leads
        ${primary.join}
        ${split.join}
        ${splitWhere}
        GROUP BY ${primary.expr}, ${split.expr}
        ORDER BY count DESC
      `)
      .all(bucketParams) as { primary_val: any; split_val: any; count: number }[];

    const splitTotals = new Map<string, number>();
    for (const row of splitRows) {
      const sKey = row.split_val ?? "Unspecified";
      splitTotals.set(sKey, (splitTotals.get(sKey) || 0) + row.count);
    }

    const orderedSplitKeys = Array.from(splitTotals.entries())
      .sort((a, b) => {
        if (split.key === "connectivity") {
          const order = ["Connected", "Dialled Only", "Never Called"];
          return order.indexOf(a[0]) - order.indexOf(b[0]);
        }
        return b[1] - a[1];
      })
      .map(([k]) => k);

    const topSplitKeys = orderedSplitKeys.slice(0, 8);
    const hasOverflow = orderedSplitKeys.length > 8;
    const topSplitSet = new Set(topSplitKeys);

    const bucketStackedMap = new Map<string, Record<string, number>>();
    for (const row of splitRows) {
      const pKey = String(row.primary_val);
      const rawSKey = row.split_val ?? "Unspecified";
      const targetKey = topSplitSet.has(rawSKey) ? rawSKey : "Other";
      const rec = bucketStackedMap.get(pKey) || {};
      rec[targetKey] = (rec[targetKey] || 0) + row.count;
      bucketStackedMap.set(pKey, rec);
    }

    for (const item of streamBreakdown) {
      item.stackedCounts = bucketStackedMap.get(item.fullName) || {};
    }

    const seriesKeys = hasOverflow ? [...topSplitKeys, "Other"] : topSplitKeys;
    const breakdownSplitSeries = seriesKeys.map((k, idx) => ({
      key: k,
      label: k,
      color:
        split.key === "connectivity"
          ? connectivityColors[k] || splitColors[idx % splitColors.length]
          : k === "Other"
            ? "#94a3b8"
            : splitColors[idx % splitColors.length],
    }));

    return {
      streamBreakdown,
      breakdownFieldKey: primary.key,
      breakdownFieldLabel: primary.label,
      breakdownSplitKey: split.key,
      breakdownSplitSeries,
    };
  }

  static getFilteredAnalyticsReport(
    params: AnalyticsReportParams,
    userScope?: UserScope,
    options?: { numbersOnly?: boolean; breakdownOnly?: boolean }
  ): AnalyticsReportData {
    const numbersOnly = Boolean(options?.numbersOnly);
    const breakdownOnly = Boolean(options?.breakdownOnly);
    const cacheKey = JSON.stringify({
      scope: userScope ? (userScope.canViewAllLeads ? "all" : `user_${userScope.userId}`) : "anon",
      numbersOnly,
      breakdownOnly,
      params,
    });
    const now = Date.now();
    const cached = this._analyticsReportCacheMap.get(cacheKey);
    if (cached && now - cached.timestamp < this.ANALYTICS_CACHE_TTL_MS) {
      return cached.data;
    }

    const db = getDatabase();

    // 1. Resolve IST (+05:30) date range from preset or explicit bounds
    const preset = params.date_preset || "all";
    const {
      startUtcIso: dateFrom,
      endUtcIso: dateTo,
      startIstDate,
      endIstDate,
    } = resolveIstDateRange(preset, params.date_from, params.date_to);

    const sqlDateFrom = dateFrom ? dateFrom.slice(0, 19).replace("T", " ") : null;
    const sqlDateTo = dateTo ? dateTo.slice(0, 19).replace("T", " ") : null;

    // 2. Build WHERE clause for leads (supports multi-select, calling recency/volume, custom rules, and activity/created date mode)
    const conditions: string[] = [];
    const queryParams: Record<string, any> = {};
    this.appendUnifiedLeadConditions(params, userScope, "leads", "l_main", conditions, queryParams, {
      dateFrom,
      dateTo,
      sqlDateFrom,
      sqlDateTo,
      applyDateFilter: true,
      applyCounselorFilter: true,
    });

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    if (breakdownOnly) {
      const breakdownOnlyData = this.computeAttributeBreakdown(
        db,
        whereClause,
        queryParams,
        params.breakdown_field,
        params.breakdown_split
      );
      const breakdownOnlyResult = breakdownOnlyData as unknown as AnalyticsReportData;
      if (this._analyticsReportCacheMap.size > 100) this._analyticsReportCacheMap.clear();
      this._analyticsReportCacheMap.set(cacheKey, { data: breakdownOnlyResult, timestamp: now });
      return breakdownOnlyResult;
    }

    // 3. Overall Summary Metrics (no double-counting Admitted inside interestedCount)
    const summaryRow = db.prepare(`
      SELECT 
        COUNT(*) as total_leads,
        SUM(CASE WHEN leads.assigned_to IS NOT NULL THEN 1 ELSE 0 END) as assigned_count,
        SUM(CASE WHEN leads.assigned_to IS NULL THEN 1 ELSE 0 END) as unassigned_count,
        SUM(CASE WHEN leads.status != 'New' THEN 1 ELSE 0 END) as contacted_count,
        SUM(CASE WHEN leads.status IN ('Interested', 'Follow-up') AND leads.status NOT IN ('Admitted', 'Converted', 'Won') THEN 1 ELSE 0 END) as interested_count,
        SUM(CASE WHEN leads.status IN ('Admitted', 'Converted', 'Won') OR EXISTS (SELECT 1 FROM dispositions wd JOIN disposition_categories wdc ON wd.category = wdc.id WHERE wd.id = leads.disposition_id AND wdc.is_won = 1) THEN 1 ELSE 0 END) as admitted_count,
        AVG(leads.priority_score) as avg_score
      FROM leads
      ${whereClause}
    `).get(queryParams) as any;

    const totalLeads = summaryRow?.total_leads || 0;
    const assignedCount = summaryRow?.assigned_count || 0;
    const unassignedCount = summaryRow?.unassigned_count || 0;
    const contactedCount = summaryRow?.contacted_count || 0;
    const interestedCount = summaryRow?.interested_count || 0;
    const admittedCount = summaryRow?.admitted_count || 0;
    const positiveCount = admittedCount + interestedCount;
    const conversionRate = totalLeads > 0 ? ((positiveCount / totalLeads) * 100).toFixed(1) : "0.0";
    const avgScore = summaryRow?.avg_score ? Math.round(summaryRow.avg_score) : 0;

    // 3b. Call Sync Metrics from authoritative callsync_logs table
    const hasLeadLevelFilter = this.hasAnyLeadLevelFilter(params);

    const csJoin = hasLeadLevelFilter
      ? "INNER JOIN leads l ON cs.lead_id = l.id"
      : "";
    const csConditions: string[] = [];
    const csParams: Record<string, any> = {
      min_sec: MIN_CONNECTED_SEC,
      short_max: MIN_CONNECTED_SEC - 1,
    };

    if (userScope && !userScope.canViewAllLeads) {
      csConditions.push("COALESCE(cs.user_id, ccm.user_id) = @cs_uid");
      csParams.cs_uid = userScope.userId;
    } else {
      const assignedVals = this.splitCsvFilter(params.assigned_to);
      if (assignedVals.length > 0) {
        const hasUnassigned = assignedVals.includes("unassigned");
        const userIds = assignedVals.filter((v) => v !== "unassigned");
        const parts: string[] = [];
        if (hasUnassigned) parts.push("l.assigned_to IS NULL");
        if (userIds.length > 0) {
          const ph = userIds.map((uid, idx) => {
            const k = `cs_uid_${idx}`;
            csParams[k] = uid;
            return `@${k}`;
          });
          parts.push(`COALESCE(cs.user_id, ccm.user_id) IN (${ph.join(", ")})`);
        }
        if (parts.length > 0) csConditions.push(`(${parts.join(" OR ")})`);
      }
    }

    this.appendUnifiedLeadConditions(params, userScope, "l", "cs_l", csConditions, csParams, {
      applyDateFilter: false,
      applyCounselorFilter: false,
    });
    if (dateFrom) {
      csConditions.push("cs.call_timestamp >= @cs_from");
      csParams.cs_from = dateFrom;
    }
    if (dateTo) {
      csConditions.push("cs.call_timestamp <= @cs_to");
      csParams.cs_to = dateTo;
    }

    const csWhere = csConditions.length > 0 ? `WHERE ${csConditions.join(" AND ")}` : "";
    db.exec("DROP TABLE IF EXISTS temp_filtered_calls;");
    try {
      db.prepare(`
        CREATE TEMP TABLE temp_filtered_calls AS
        SELECT * FROM (
          ${this.buildDeduplicatedCallsSelectSql(csJoin, csWhere)}
        ) WHERE _rn = 1
      `).run(csParams);

      if (numbersOnly) {
        const numbersCalled = this.queryNumbersCalledFromTempTable(db, params);
        const numbersOnlyResult = {
          numbersCalled,
        } as AnalyticsReportData;
        if (this._analyticsReportCacheMap.size > 100) this._analyticsReportCacheMap.clear();
        this._analyticsReportCacheMap.set(cacheKey, { data: numbersOnlyResult, timestamp: now });
        return numbersOnlyResult;
      }

      const csAggRow = db.prepare(`
        SELECT
          COUNT(*) AS totalCalls,
          SUM(CASE WHEN dir = 'outbound' THEN 1 ELSE 0 END) AS totalDialled,
          SUM(CASE WHEN dir = 'inbound' THEN 1 ELSE 0 END) AS totalInbound,
          SUM(CASE WHEN dir IN ('missed', 'rejected') THEN 1 ELSE 0 END) AS totalMissed,
          SUM(CASE WHEN dir = 'rejected' THEN 1 ELSE 0 END) AS totalRejected,
          SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN 1 ELSE 0 END) AS connectedCalls,
          SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec BETWEEN 1 AND @short_max THEN 1 ELSE 0 END) AS shortDropCalls,
          SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec = 0 THEN 1 ELSE 0 END) AS unansweredCalls,
          SUM(CASE WHEN dir = 'outbound' AND duration_sec >= @min_sec THEN 1 ELSE 0 END) AS outboundConnected,
          SUM(CASE WHEN dir = 'outbound' AND duration_sec BETWEEN 1 AND @short_max THEN 1 ELSE 0 END) AS outboundShortDrop,
          SUM(CASE WHEN dir = 'outbound' AND duration_sec = 0 THEN 1 ELSE 0 END) AS outboundUnanswered,
          SUM(CASE WHEN dir = 'inbound' AND duration_sec >= @min_sec THEN 1 ELSE 0 END) AS inboundConnected,
          SUM(CASE WHEN COALESCE(never_attended, 0) = 1 THEN 1 ELSE 0 END) AS neverAttendedCount,
          COUNT(DISTINCT phone_digits) AS totalUniqueCalls,
          COUNT(DISTINCT CASE WHEN dir = 'outbound' THEN phone_digits END) AS totalUniqueDialled,
          COUNT(DISTINCT CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN phone_digits END) AS totalUniqueConnected,
          COUNT(DISTINCT CASE WHEN dir = 'outbound' AND lead_id IS NOT NULL THEN lead_id END) AS leadsDialled,
          COALESCE(SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN duration_sec ELSE 0 END), 0) AS totalDurationSec,
          COALESCE(SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN duration_sec ELSE 0 END), 0) AS connectedDurationSec,
          COALESCE(SUM(CASE WHEN dir = 'outbound' THEN duration_sec ELSE 0 END), 0) AS outboundDurationSec,
          COALESCE(SUM(CASE WHEN dir = 'inbound' THEN duration_sec ELSE 0 END), 0) AS inboundDurationSec,
          COALESCE(SUM(COALESCE(ring_sec, 0)), 0) AS totalRingSec,
          SUM(CASE WHEN ring_sec IS NOT NULL THEN 1 ELSE 0 END) AS ringCount,
          SUM(CASE WHEN lead_id IS NOT NULL THEN 1 ELSE 0 END) AS matchedCallsCount,
          SUM(CASE WHEN lead_id IS NULL THEN 1 ELSE 0 END) AS unmatchedCallsCount
        FROM temp_filtered_calls
      `).get({ min_sec: MIN_CONNECTED_SEC, short_max: MIN_CONNECTED_SEC - 1 }) as any;

    // Verification tally in same IST window
    const actConditions: string[] = ["la.activity_type IN ('disposition', 'call_attempt')"];
    const actParams: Record<string, any> = {};
    if (userScope && !userScope.canViewAllLeads) {
      actConditions.push("la.performed_by_id = @act_uid");
      actParams.act_uid = userScope.userId;
    } else {
      const assignedVals = this.splitCsvFilter(params.assigned_to);
      if (assignedVals.length > 0) {
        const hasUnassigned = assignedVals.includes("unassigned");
        const userIds = assignedVals.filter((v) => v !== "unassigned");
        const parts: string[] = [];
        if (hasUnassigned) parts.push("l.assigned_to IS NULL");
        if (userIds.length > 0) {
          const ph = userIds.map((uid, idx) => {
            const k = `act_uid_${idx}`;
            actParams[k] = uid;
            return `@${k}`;
          });
          parts.push(`la.performed_by_id IN (${ph.join(", ")})`);
        }
        if (parts.length > 0) actConditions.push(`(${parts.join(" OR ")})`);
      }
    }
    if (sqlDateFrom) {
      actConditions.push("REPLACE(SUBSTR(la.created_at, 1, 19), 'T', ' ') >= @act_from");
      actParams.act_from = sqlDateFrom;
    }
    if (sqlDateTo) {
      actConditions.push("REPLACE(SUBSTR(la.created_at, 1, 19), 'T', ' ') <= @act_to");
      actParams.act_to = sqlDateTo;
    }

    const actJoin = hasLeadLevelFilter ? "INNER JOIN leads l ON la.lead_id = l.id" : "LEFT JOIN leads l ON la.lead_id = l.id";
    this.appendUnifiedLeadConditions(params, userScope, "l", "act_l", actConditions, actParams, {
      applyDateFilter: false,
      applyCounselorFilter: false,
    });

    const actWhere = `WHERE ${actConditions.join(" AND ")}`;
    const verifyAggRow = db.prepare(`
      SELECT
        SUM(CASE WHEN la.metadata LIKE '%"call_verified":true%' AND COALESCE(la.metadata, '') NOT LIKE '%"verification_flag":"mismatch_%' THEN 1 ELSE 0 END) AS verifiedDispositions,
        SUM(CASE WHEN COALESCE(la.metadata, '') NOT LIKE '%"call_verified":"exempt"%' AND (la.metadata IS NULL OR la.metadata LIKE '%"call_verified":false%' OR la.metadata LIKE '%"call_verified":"pending"%' OR la.metadata NOT LIKE '%"call_verified":%') THEN 1 ELSE 0 END) AS unverifiedDispositions,
        SUM(CASE WHEN la.metadata LIKE '%"verification_flag":"mismatch_%' THEN 1 ELSE 0 END) AS mismatchCount
      FROM lead_activities la
      ${actJoin}
      ${actWhere}
    `).get(actParams) as any;

    const unloggedRow = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM temp_filtered_calls fc
      WHERE fc.duration_sec >= @min_sec
        AND fc.lead_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM lead_activities la
          WHERE la.lead_id = fc.lead_id
            AND la.activity_type IN ('disposition', 'call_attempt')
            AND json_extract(la.metadata, '$.call_log_id') = fc.id
        )
    `).get({ min_sec: MIN_CONNECTED_SEC }) as { cnt: number } | undefined;

    const csTotalCalls = csAggRow?.totalCalls || 0;
    const csConnectedCalls = csAggRow?.connectedCalls || 0;
    const csTotalUniqueCalls = csAggRow?.totalUniqueCalls || 0;
    const csTotalUniqueConnected = csAggRow?.totalUniqueConnected || 0;
    const csTotalDurationSec = csAggRow?.totalDurationSec || 0;
    const csConnectedDurationSec = csAggRow?.connectedDurationSec || 0;
    const csTotalRingSec = csAggRow?.totalRingSec || 0;
    const csRingCount = csAggRow?.ringCount || 0;

    const callSync: CallSyncSummaryMetrics = {
      totalCalls: csTotalCalls,
      totalDialled: csAggRow?.totalDialled || 0,
      totalInbound: csAggRow?.totalInbound || 0,
      totalMissed: csAggRow?.totalMissed || 0,
      totalRejected: csAggRow?.totalRejected || 0,
      connectedCalls: csConnectedCalls,
      shortDropCalls: csAggRow?.shortDropCalls || 0,
      unansweredCalls: csAggRow?.unansweredCalls || 0,
      outboundConnected: csAggRow?.outboundConnected || 0,
      outboundShortDrop: csAggRow?.outboundShortDrop || 0,
      outboundUnanswered: csAggRow?.outboundUnanswered || 0,
      inboundConnected: csAggRow?.inboundConnected || 0,
      neverAttendedCount: csAggRow?.neverAttendedCount || 0,
      totalUniqueCalls: csTotalUniqueCalls,
      totalUniqueDialled: csAggRow?.totalUniqueDialled || 0,
      totalUniqueConnected: csTotalUniqueConnected,
      leadsDialled: csAggRow?.leadsDialled || 0,
      totalDurationSec: csTotalDurationSec,
      connectedDurationSec: csConnectedDurationSec,
      outboundDurationSec: csAggRow?.outboundDurationSec || 0,
      inboundDurationSec: csAggRow?.inboundDurationSec || 0,
      totalRingSec: csTotalRingSec,
      avgRingSec: csRingCount > 0 ? Math.round(csTotalRingSec / csRingCount) : 0,
      avgCallDurationSec: csTotalCalls > 0 ? Math.round(csTotalDurationSec / csTotalCalls) : 0,
      avgConnectedDurationSec: csConnectedCalls > 0 ? Math.round(csConnectedDurationSec / csConnectedCalls) : 0,
      connectRate: csTotalCalls > 0 ? Math.round((csConnectedCalls / csTotalCalls) * 100) : 0,
      uniqueConnectRate: csTotalUniqueCalls > 0 ? Math.round((csTotalUniqueConnected / csTotalUniqueCalls) * 100) : 0,
      matchedCallsCount: csAggRow?.matchedCallsCount || 0,
      unmatchedCallsCount: csAggRow?.unmatchedCallsCount || 0,
      verifiedDispositions: verifyAggRow?.verifiedDispositions || 0,
      unverifiedDispositions: verifyAggRow?.unverifiedDispositions || 0,
      mismatchCount: verifyAggRow?.mismatchCount || 0,
      unloggedConnectedCount: unloggedRow?.cnt || 0,
    };

    const callsLogged = callSync.totalCalls;
    const connectedCalls = callSync.connectedCalls;
    const unreachableCalls = callSync.unansweredCalls + callSync.shortDropCalls;

    // 4. Dynamic Conversion Funnel built from disposition_categories (strictly constrained by filters)
    const allCategoriesMeta = db
      .prepare(`
        SELECT
          dc.*,
          (SELECT COUNT(*) FROM dispositions d WHERE d.category = dc.id AND d.is_active = 1) as recipe_count
        FROM disposition_categories dc
        ORDER BY dc.display_order ASC, dc.created_at ASC
      `)
      .all() as DispositionCategory[];

    const catCountRows = db
      .prepare(`
        SELECT d.category as cat_id, COUNT(*) as count
        FROM leads
        JOIN dispositions d ON leads.disposition_id = d.id
        ${whereClause}
        GROUP BY d.category
      `)
      .all(queryParams) as { cat_id: string; count: number }[];
    const catCountMap = new Map(catCountRows.map((r) => [r.cat_id, r.count || 0]));

    const filteredFunnelCategories: DispositionCategory[] = allCategoriesMeta.map((cat) => ({
      ...cat,
      lead_count: catCountMap.get(cat.id) || 0,
    }));

    const filteredUnloggedLeads =
      (
        db
          .prepare(
            `SELECT COUNT(*) as cnt
             FROM leads
             ${whereClause ? `${whereClause} AND` : "WHERE"} leads.disposition_id IS NULL`
          )
          .get(queryParams) as { cnt: number } | undefined
      )?.cnt || 0;

    const funnelCategories = filteredFunnelCategories.filter((c) => c.is_funnel_stage === 1);

    const stagesRaw: { stage: string; count: number }[] = [
      { stage: "Total Leads", count: totalLeads },
      ...funnelCategories.map((cat) => ({
        stage: cat.label,
        count: cat.lead_count || 0,
      })),
    ];

    const funnel: FunnelStage[] = stagesRaw.map((s, idx) => {
      const percentage = totalLeads > 0 ? Math.round((s.count / totalLeads) * 100) : 0;
      const prevCount = idx === 0 ? s.count : stagesRaw[idx - 1].count;
      const drop_off = prevCount > 0 ? Math.round(((prevCount - s.count) / prevCount) * 100) : 0;
      return { stage: s.stage, count: s.count, percentage, drop_off };
    });

    // 5. Status Breakdown
    const statusRows = db.prepare(`
      SELECT leads.status, COUNT(*) as count
      FROM leads
      ${whereClause}
      GROUP BY leads.status
      ORDER BY count DESC
    `).all(queryParams) as { status: string; count: number }[];

    const statusColors: Record<string, string> = {
      New: "#3b82f6",
      Contacted: "#f59e0b",
      Interested: "#10b981",
      "Follow-up": "#8b5cf6",
      Admitted: "#6366f1",
      "Not Interested": "#f43f5e",
      Invalid: "#94a3b8",
    };

    const statusBreakdown = statusRows.map((r) => ({
      name: r.status,
      value: r.count,
      color: statusColors[r.status] || "#64748b",
    }));

    // 6. Dynamic Category / Attribute Breakdown (supports breakdown_field + breakdown_split)
    const {
      streamBreakdown,
      breakdownFieldKey,
      breakdownFieldLabel,
      breakdownSplitKey,
      breakdownSplitSeries,
    } = this.computeAttributeBreakdown(
      db,
      whereClause,
      queryParams,
      params.breakdown_field,
      params.breakdown_split
    );

    // 7. Campaign Attribution & ROI Breakdown
    const campaignRows = db.prepare(`
      SELECT 
        campaigns.id,
        campaigns.name,
        COUNT(leads.id) as total,
        SUM(CASE WHEN leads.status != 'New' THEN 1 ELSE 0 END) as contacted,
        SUM(CASE WHEN leads.status IN ('Admitted', 'Converted', 'Won') OR EXISTS (SELECT 1 FROM dispositions wd JOIN disposition_categories wdc ON wd.category = wdc.id WHERE wd.id = leads.disposition_id AND wdc.is_won = 1) THEN 1 ELSE 0 END) as admitted
      FROM leads
      JOIN campaigns ON leads.campaign_id = campaigns.id
      ${whereClause}
      GROUP BY campaigns.id
      ORDER BY total DESC
      LIMIT 8
    `).all(queryParams) as any[];

    const campaignBreakdown = campaignRows.map((r) => ({
      id: r.id,
      name: r.name,
      total: r.total || 0,
      contacted: r.contacted || 0,
      admitted: r.admitted || 0,
      conversionRate: r.total > 0 ? Math.round(((r.admitted || 0) / r.total) * 100) : 0,
    }));

    // 8. Disposition Breakdown (enriched with CallSync dial/duration/won/caller metrics)
    const dispRows = db.prepare(`
      WITH lead_call_stats AS (
        SELECT
          lead_id,
          COUNT(*) AS totalDials,
          SUM(CASE WHEN duration_sec >= @min_sec THEN 1 ELSE 0 END) AS connectedCalls,
          COALESCE(SUM(duration_sec), 0) AS totalDurationSec
        FROM temp_filtered_calls
        WHERE lead_id IS NOT NULL
        GROUP BY lead_id
      )
      SELECT 
        dispositions.id,
        dispositions.name,
        dispositions.color,
        dispositions.category,
        COUNT(leads.id) as count,
        SUM(CASE WHEN COALESCE(lcs.totalDials, 0) > 0 THEN 1 ELSE 0 END) AS leadsDialled,
        COALESCE(SUM(lcs.totalDials), 0) AS totalDials,
        COALESCE(SUM(lcs.connectedCalls), 0) AS connectedCalls,
        COALESCE(SUM(lcs.totalDurationSec), 0) AS totalDurationSec,
        SUM(CASE WHEN leads.status IN ('Admitted', 'Converted', 'Won') OR COALESCE(wdc.is_won, 0) = 1 THEN 1 ELSE 0 END) AS wonCount
      FROM leads
      JOIN dispositions ON leads.disposition_id = dispositions.id
      LEFT JOIN disposition_categories wdc ON dispositions.category = wdc.id
      LEFT JOIN lead_call_stats lcs ON lcs.lead_id = leads.id
      ${whereClause}
      GROUP BY dispositions.id
      ORDER BY count DESC
      LIMIT 8
    `).all({ ...queryParams, min_sec: MIN_CONNECTED_SEC }) as any[];

    const dispCallerRows = db.prepare(`
      SELECT
        leads.disposition_id AS disp_id,
        COALESCE(u.name, NULLIF(TRIM(fc.caller_name), ''), 'Unknown') AS caller_name,
        COUNT(*) AS call_count
      FROM temp_filtered_calls fc
      JOIN leads ON fc.lead_id = leads.id
      LEFT JOIN users u ON u.id = fc.resolved_user_id
      ${whereClause ? `${whereClause} AND leads.disposition_id IS NOT NULL` : "WHERE leads.disposition_id IS NOT NULL"}
      GROUP BY leads.disposition_id, caller_name
      ORDER BY call_count DESC
    `).all(queryParams) as { disp_id: string; caller_name: string; call_count: number }[];

    const dispCallersMap = new Map<string, { name: string; count: number }[]>();
    for (const cr of dispCallerRows) {
      const list = dispCallersMap.get(cr.disp_id) || [];
      if (list.length < 4) {
        list.push({ name: cr.caller_name, count: cr.call_count || 0 });
        dispCallersMap.set(cr.disp_id, list);
      }
    }

    const dispositionBreakdown = dispRows.map((r) => ({
      id: r.id,
      name: r.name.length > 20 ? r.name.slice(0, 18) + "..." : r.name,
      fullName: r.name,
      count: r.count,
      color: r.color || "#3b82f6",
      category: r.category || "neutral",
      callers: dispCallersMap.get(r.id) || [],
      leadsDialled: r.leadsDialled || 0,
      totalDials: r.totalDials || 0,
      connectedCalls: r.connectedCalls || 0,
      totalDurationSec: r.totalDurationSec || 0,
      wonCount: r.wonCount || 0,
    }));

    // 9. Counselor Leaderboard Breakdown (tallies to callSync.totalCalls & callSync.totalDurationSec)
    const allActiveCounselors = db.prepare("SELECT id, name, avatar_color, status FROM users WHERE status = 'active'").all() as any[];
    const counselors =
      userScope && !userScope.canViewAllLeads
        ? allActiveCounselors.filter((c) => c.id === userScope.userId)
        : params.assigned_to && params.assigned_to !== "all"
        ? params.assigned_to === "unassigned"
          ? []
          : allActiveCounselors.filter((c) => c.id === params.assigned_to)
        : allActiveCounselors;
    const activeCounselorIds = new Set(allActiveCounselors.map((c) => c.id));

    const csPerUserRows = db.prepare(`
      SELECT
        COALESCE(resolved_user_id, '__unmapped__') AS uid,
        COUNT(*) AS totalCalls,
        SUM(CASE WHEN dir = 'outbound' THEN 1 ELSE 0 END) AS totalDialled,
        SUM(CASE WHEN dir = 'inbound' THEN 1 ELSE 0 END) AS totalInbound,
        SUM(CASE WHEN dir IN ('missed', 'rejected') THEN 1 ELSE 0 END) AS totalMissed,
        SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN 1 ELSE 0 END) AS connectedCalls,
        SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec BETWEEN 1 AND @short_max THEN 1 ELSE 0 END) AS shortDropCalls,
        SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec = 0 THEN 1 ELSE 0 END) AS unansweredCalls,
        COUNT(DISTINCT phone_digits) AS uniqueNumbers,
        COUNT(DISTINCT CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN phone_digits END) AS uniqueConnected,
        COUNT(DISTINCT CASE WHEN dir = 'outbound' AND lead_id IS NOT NULL THEN lead_id END) AS leadsDialled,
        COALESCE(SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN duration_sec ELSE 0 END), 0) AS totalDurationSec,
        COALESCE(SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN duration_sec ELSE 0 END), 0) AS connectedDurationSec,
        COALESCE(SUM(COALESCE(ring_sec, 0)), 0) AS totalRingSec,
        SUM(CASE WHEN ring_sec IS NOT NULL THEN 1 ELSE 0 END) AS ringCount,
        SUM(CASE WHEN lead_id IS NULL THEN 1 ELSE 0 END) AS unmatchedCallsCount
      FROM temp_filtered_calls
      GROUP BY uid
    `).all({ min_sec: MIN_CONNECTED_SEC, short_max: MIN_CONNECTED_SEC - 1 }) as any[];

    const csUserMap = new Map<string, any>();
    const unmappedBucket = {
      totalCalls: 0,
      totalDialled: 0,
      totalInbound: 0,
      totalMissed: 0,
      connectedCalls: 0,
      shortDropCalls: 0,
      unansweredCalls: 0,
      uniqueNumbers: 0,
      uniqueConnected: 0,
      leadsDialled: 0,
      totalDurationSec: 0,
      connectedDurationSec: 0,
      totalRingSec: 0,
      ringCount: 0,
      unmatchedCallsCount: 0,
    };

    for (const row of csPerUserRows) {
      if (row.uid !== "__unmapped__" && activeCounselorIds.has(row.uid)) {
        csUserMap.set(row.uid, row);
      } else {
        unmappedBucket.totalCalls += row.totalCalls || 0;
        unmappedBucket.totalDialled += row.totalDialled || 0;
        unmappedBucket.totalInbound += row.totalInbound || 0;
        unmappedBucket.totalMissed += row.totalMissed || 0;
        unmappedBucket.connectedCalls += row.connectedCalls || 0;
        unmappedBucket.shortDropCalls += row.shortDropCalls || 0;
        unmappedBucket.unansweredCalls += row.unansweredCalls || 0;
        unmappedBucket.uniqueNumbers += row.uniqueNumbers || 0;
        unmappedBucket.uniqueConnected += row.uniqueConnected || 0;
        unmappedBucket.leadsDialled += row.leadsDialled || 0;
        unmappedBucket.totalDurationSec += row.totalDurationSec || 0;
        unmappedBucket.connectedDurationSec += row.connectedDurationSec || 0;
        unmappedBucket.totalRingSec += row.totalRingSec || 0;
        unmappedBucket.ringCount += row.ringCount || 0;
        unmappedBucket.unmatchedCallsCount += row.unmatchedCallsCount || 0;
      }
    }

    const verifyPerUserRows = db.prepare(`
      SELECT
        la.performed_by_id AS uid,
        SUM(CASE WHEN la.metadata LIKE '%"call_verified":true%' AND COALESCE(la.metadata, '') NOT LIKE '%"verification_flag":"mismatch_%' THEN 1 ELSE 0 END) AS verifiedCount,
        SUM(CASE WHEN la.metadata LIKE '%"verification_flag":"mismatch_%' THEN 1 ELSE 0 END) AS mismatchCount,
        SUM(CASE WHEN COALESCE(la.metadata, '') NOT LIKE '%"call_verified":"exempt"%' AND COALESCE(la.metadata, '') NOT LIKE '%"call_verified":true%' THEN 1 ELSE 0 END) AS dispWithoutLogCount
      FROM lead_activities la
      ${actJoin}
      ${actWhere}
      GROUP BY la.performed_by_id
    `).all(actParams) as any[];
    const verifyUserMap = new Map<string, { verifiedCount: number; mismatchCount: number; dispWithoutLogCount: number }>();
    for (const vr of verifyPerUserRows) {
      if (vr.uid) {
        verifyUserMap.set(vr.uid, {
          verifiedCount: vr.verifiedCount || 0,
          mismatchCount: vr.mismatchCount || 0,
          dispWithoutLogCount: vr.dispWithoutLogCount || 0,
        });
      }
    }

    const unloggedPerUserRows = db.prepare(`
      SELECT
        COALESCE(fc.resolved_user_id, '__unmapped__') AS uid,
        COUNT(*) AS logWithoutDispCount
      FROM temp_filtered_calls fc
      WHERE fc.duration_sec >= @min_sec
        AND fc.lead_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM lead_activities la
          WHERE la.lead_id = fc.lead_id
            AND la.activity_type IN ('disposition', 'call_attempt')
            AND json_extract(la.metadata, '$.call_log_id') = fc.id
        )
      GROUP BY uid
    `).all({ min_sec: MIN_CONNECTED_SEC }) as { uid: string; logWithoutDispCount: number }[];
    const unloggedUserMap = new Map<string, number>();
    let unmappedLogWithoutDisp = 0;
    for (const ur of unloggedPerUserRows) {
      if (ur.uid !== "__unmapped__" && activeCounselorIds.has(ur.uid)) {
        unloggedUserMap.set(ur.uid, ur.logWithoutDispCount || 0);
      } else {
        unmappedLogWithoutDisp += ur.logWithoutDispCount || 0;
      }
    }

    const cAllWhere = whereClause ? `${whereClause} AND leads.assigned_to IS NOT NULL` : "WHERE leads.assigned_to IS NOT NULL";
    const cLeadRows = db.prepare(`
      SELECT
        leads.assigned_to as uid,
        COUNT(*) as total,
        SUM(CASE WHEN leads.status != 'New' THEN 1 ELSE 0 END) as contacted,
        SUM(CASE WHEN leads.status IN ('Admitted', 'Converted', 'Won') OR EXISTS (SELECT 1 FROM dispositions wd JOIN disposition_categories wdc ON wd.category = wdc.id WHERE wd.id = leads.disposition_id AND wdc.is_won = 1) THEN 1 ELSE 0 END) as admitted,
        AVG(leads.priority_score) as avg_s
      FROM leads
      ${cAllWhere}
      GROUP BY leads.assigned_to
    `).all(queryParams) as any[];
    const cLeadMap = new Map<string, any>(cLeadRows.map((r) => [r.uid, r]));

    const counselorBreakdown = counselors.map((c) => {
      const cLeadRow = cLeadMap.get(c.id);

      const csRow = csUserMap.get(c.id);
      const vRow = verifyUserMap.get(c.id);

      const totalCalls = csRow?.totalCalls || 0;
      const totalDialled = csRow?.totalDialled || 0;
      const totalInbound = csRow?.totalInbound || 0;
      const totalMissed = csRow?.totalMissed || 0;
      const cConnected = csRow?.connectedCalls || 0;
      const shortDropCalls = csRow?.shortDropCalls || 0;
      const unansweredCalls = csRow?.unansweredCalls || 0;
      const uniqueNumbers = csRow?.uniqueNumbers || 0;
      const uniqueConnected = csRow?.uniqueConnected || 0;
      const totalDurationSec = csRow?.totalDurationSec || 0;
      const connectedDurationSec = csRow?.connectedDurationSec || 0;
      const avgConnectedDurationSec = cConnected > 0 ? Math.round(connectedDurationSec / cConnected) : 0;
      const avgRingSec = (csRow?.ringCount || 0) > 0 ? Math.round((csRow?.totalRingSec || 0) / csRow.ringCount) : 0;
      const unmatchedCallsCount = csRow?.unmatchedCallsCount || 0;

      const cTotal = cLeadRow?.total || 0;
      const cContacted = cLeadRow?.contacted || 0;
      const cAdmitted = cLeadRow?.admitted || 0;
      const cContactRate = cTotal > 0 ? Math.round((cContacted / cTotal) * 100) : 0;
      const cConvRate = cTotal > 0 ? Math.round((cAdmitted / cTotal) * 100) : 0;
      const cAvgScore = cLeadRow?.avg_s ? Math.round(cLeadRow.avg_s) : 0;

      return {
        counselor_id: c.id,
        name: c.name,
        avatar_color: c.avatar_color || "#3b82f6",
        total_assigned: cTotal,
        calls_in_period: totalCalls,
        connected_calls: cConnected,
        unreachable_calls: unansweredCalls + shortDropCalls,
        contact_rate: cContactRate,
        admissions_count: cAdmitted,
        conversion_rate: cConvRate,
        avg_score: cAvgScore,
        totalCalls,
        totalDialled,
        totalInbound,
        totalMissed,
        connectedCalls: cConnected,
        shortDropCalls,
        unansweredCalls,
        uniqueNumbers,
        uniqueConnected,
        totalDurationSec,
        avgConnectedDurationSec,
        avgRingSec,
        unmatchedCallsCount,
        verifiedCount: vRow?.verifiedCount || 0,
        mismatchCount: vRow?.mismatchCount || 0,
        dispWithoutLogCount: vRow?.dispWithoutLogCount || 0,
        logWithoutDispCount: unloggedUserMap.get(c.id) || 0,
        leadsDialled: csRow?.leadsDialled || 0,
      };
    });

    const isFilteredToSingleCounselor = Boolean(
      (userScope && !userScope.canViewAllLeads) ||
      (params.assigned_to && params.assigned_to !== "all")
    );
    if (unmappedBucket.totalCalls > 0 && !isFilteredToSingleCounselor) {
      counselorBreakdown.push({
        counselor_id: "__unmapped__",
        name: "Unmapped / Inactive Callers",
        avatar_color: "#64748b",
        total_assigned: 0,
        calls_in_period: unmappedBucket.totalCalls,
        connected_calls: unmappedBucket.connectedCalls,
        unreachable_calls: unmappedBucket.unansweredCalls + unmappedBucket.shortDropCalls,
        contact_rate: 0,
        admissions_count: 0,
        conversion_rate: 0,
        avg_score: 0,
        totalCalls: unmappedBucket.totalCalls,
        totalDialled: unmappedBucket.totalDialled,
        totalInbound: unmappedBucket.totalInbound,
        totalMissed: unmappedBucket.totalMissed,
        connectedCalls: unmappedBucket.connectedCalls,
        shortDropCalls: unmappedBucket.shortDropCalls,
        unansweredCalls: unmappedBucket.unansweredCalls,
        uniqueNumbers: unmappedBucket.uniqueNumbers,
        uniqueConnected: unmappedBucket.uniqueConnected,
        totalDurationSec: unmappedBucket.totalDurationSec,
        avgConnectedDurationSec:
          unmappedBucket.connectedCalls > 0
            ? Math.round(unmappedBucket.connectedDurationSec / unmappedBucket.connectedCalls)
            : 0,
        avgRingSec:
          unmappedBucket.ringCount > 0
            ? Math.round(unmappedBucket.totalRingSec / unmappedBucket.ringCount)
            : 0,
        unmatchedCallsCount: unmappedBucket.unmatchedCallsCount,
        verifiedCount: 0,
        mismatchCount: 0,
        dispWithoutLogCount: 0,
        logWithoutDispCount: unmappedLogWithoutDisp,
        leadsDialled: unmappedBucket.leadsDialled,
      });
    }

    counselorBreakdown.sort((a, b) => b.admissions_count - a.admissions_count || b.calls_in_period - a.calls_in_period);

    // 10. Call Sync Trend (24 IST hours for single-day presets; IST YYYY-MM-DD for multi-day) & Daily Intake Trend
    const isSingleDay = Boolean(
      preset === "today" ||
      preset === "yesterday" ||
      (startIstDate && endIstDate && startIstDate === endIstDate)
    );

    let callSyncTrend: CallSyncTrendPoint[] = [];
    let dailyCallingTrend: {
      date: string;
      total_calls: number;
      connected_calls: number;
      unreachable_calls: number;
      admitted_count: number;
      time_label?: string;
    }[] = [];

    try {
      if (isSingleDay) {
        const hourlyRows = db.prepare(`
          SELECT
            strftime('%H:00', datetime(call_timestamp, '+330 minutes')) AS label,
            COUNT(*) AS totalCalls,
            SUM(CASE WHEN dir = 'outbound' THEN 1 ELSE 0 END) AS dialled,
            SUM(CASE WHEN dir = 'inbound' THEN 1 ELSE 0 END) AS inbound,
            SUM(CASE WHEN dir IN ('missed', 'rejected') THEN 1 ELSE 0 END) AS missed,
            SUM(CASE WHEN duration_sec >= @min_sec THEN 1 ELSE 0 END) AS connected,
            COALESCE(SUM(duration_sec), 0) AS durationSec
          FROM temp_filtered_calls
          GROUP BY label
          ORDER BY label ASC
        `).all({ min_sec: MIN_CONNECTED_SEC }) as CallSyncTrendPoint[];

        const hourMap = new Map(hourlyRows.map((r) => [r.label, r]));
        const all24Hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
        callSyncTrend = all24Hours.map((slot) => {
          const hit = hourMap.get(slot);
          return hit || { label: slot, totalCalls: 0, dialled: 0, inbound: 0, missed: 0, connected: 0, durationSec: 0 };
        });

        dailyCallingTrend = callSyncTrend.map((pt) => ({
          date: pt.label,
          total_calls: pt.totalCalls,
          connected_calls: pt.connected,
          unreachable_calls: pt.totalCalls - pt.connected,
          admitted_count: 0,
          time_label: pt.label,
        }));
      } else {
        callSyncTrend = db.prepare(`
          SELECT
            strftime('%Y-%m-%d', datetime(call_timestamp, '+330 minutes')) AS label,
            COUNT(*) AS totalCalls,
            SUM(CASE WHEN dir = 'outbound' THEN 1 ELSE 0 END) AS dialled,
            SUM(CASE WHEN dir = 'inbound' THEN 1 ELSE 0 END) AS inbound,
            SUM(CASE WHEN dir IN ('missed', 'rejected') THEN 1 ELSE 0 END) AS missed,
            SUM(CASE WHEN duration_sec >= @min_sec THEN 1 ELSE 0 END) AS connected,
            COALESCE(SUM(duration_sec), 0) AS durationSec
          FROM temp_filtered_calls
          GROUP BY label
          ORDER BY label ASC
        `).all({ min_sec: MIN_CONNECTED_SEC }) as CallSyncTrendPoint[];

        dailyCallingTrend = callSyncTrend.map((pt) => ({
          date: pt.label,
          total_calls: pt.totalCalls,
          connected_calls: pt.connected,
          unreachable_calls: pt.totalCalls - pt.connected,
          admitted_count: 0,
        }));
      }
    } catch (e) {
      console.error("Failed to aggregate callSyncTrend:", e);
    }

    // Lead intake trend from leads.created_at (IST calendar date)
    const leadIntakeRows = db.prepare(`
      SELECT
        strftime('%Y-%m-%d', datetime(REPLACE(SUBSTR(leads.created_at, 1, 19), 'T', ' '), '+330 minutes')) AS ist_date,
        COUNT(*) AS leads_count,
        SUM(CASE WHEN leads.status IN ('Admitted', 'Converted', 'Won') OR EXISTS (SELECT 1 FROM dispositions wd JOIN disposition_categories wdc ON wd.category = wdc.id WHERE wd.id = leads.disposition_id AND wdc.is_won = 1) THEN 1 ELSE 0 END) AS admitted_count
      FROM leads
      ${whereClause}
      GROUP BY ist_date
      ORDER BY ist_date ASC
    `).all(queryParams) as { ist_date: string; leads_count: number; admitted_count: number }[];
    const intakeMap = new Map(leadIntakeRows.map((r) => [r.ist_date, r]));

    const dailyIntakeTrend = isSingleDay
      ? dailyCallingTrend.map((t) => ({
          date: t.date,
          leads: startIstDate && t.date === "00:00" ? intakeMap.get(startIstDate)?.leads_count || 0 : 0,
          calls: t.total_calls,
          connected: t.connected_calls,
          unreachable: t.unreachable_calls,
          admitted: startIstDate && t.date === "00:00" ? intakeMap.get(startIstDate)?.admitted_count || 0 : 0,
        }))
      : Array.from(new Set([...callSyncTrend.map((c) => c.label), ...leadIntakeRows.map((l) => l.ist_date)]))
          .filter(Boolean)
          .sort()
          .map((dt) => {
            const c = callSyncTrend.find((x) => x.label === dt);
            const l = intakeMap.get(dt);
            return {
              date: dt,
              leads: l?.leads_count || 0,
              calls: c?.totalCalls || 0,
              connected: c?.connected || 0,
              unreachable: c ? c.totalCalls - c.connected : 0,
              admitted: l?.admitted_count || 0,
            };
          });

    // 10b. Numbers Called Drill-Down (grouped by phone_digits)
    const numbersCalled = this.queryNumbersCalledFromTempTable(db, params);

    // 11. Sample Filtered Leads (for detailed report table)
    const sampleRows = db.prepare(`
      SELECT 
        leads.id,
        leads.lead_code,
        leads.name,
        leads.phone,
        leads.status,
        json_extract(leads.raw_attributes, '$.school') as school,
        json_extract(leads.raw_attributes, '$.stream') as stream,
        CAST(json_extract(leads.raw_attributes, '$.score') AS INTEGER) as score,
        users.name as assigned_user_name,
        campaigns.name as campaign_name,
        dispositions.name as disposition_name,
        leads.created_at
      FROM leads
      LEFT JOIN users ON leads.assigned_to = users.id
      LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      ${whereClause}
      ORDER BY leads.id DESC
      LIMIT 25
    `).all(queryParams) as any[];

    const sampleLeads = sampleRows.map((r) => ({
      id: r.id,
      lead_code: r.lead_code,
      name: r.name || "Student Applicant",
      phone: r.phone || "—",
      status: r.status,
      school: r.school || "Unspecified School",
      stream: r.stream || "General",
      score: r.score || 0,
      assigned_user_name: r.assigned_user_name || null,
      campaign_name: r.campaign_name || null,
      disposition_name: r.disposition_name || null,
      created_at: r.created_at,
    }));

    // 12. Funnel Movement (stage_change + disposition/call_attempt in active IST window)
    const fmConditions = [
      "la.activity_type IN ('stage_change', 'disposition', 'call_attempt')",
      ...actConditions.slice(1),
    ];
    const fmWhere = `WHERE ${fmConditions.join(" AND ")}`;

    const fmCallerRows = db.prepare(`
      SELECT
        COALESCE(la.performed_by_id, '__system__') AS callerId,
        COALESCE(u.name, NULLIF(TRIM(la.performed_by_name), ''), 'System') AS callerName,
        COALESCE(u.avatar_color, '#64748b') AS avatarColor,
        COUNT(DISTINCT CASE WHEN la.activity_type = 'stage_change' THEN la.lead_id END) AS totalMovedLeads,
        SUM(CASE WHEN la.activity_type = 'stage_change' AND COALESCE(la.new_value, '') NOT IN ('New', 'Not Interested', 'Invalid', 'Lost', 'Closed Lost', '') THEN 1 ELSE 0 END) AS progressedCount,
        SUM(CASE WHEN la.activity_type = 'stage_change' AND la.new_value IN ('Admitted', 'Converted', 'Won') THEN 1 ELSE 0 END) AS wonMovesCount,
        SUM(CASE WHEN la.activity_type = 'stage_change' AND la.new_value IN ('Not Interested', 'Invalid', 'Lost', 'Closed Lost') THEN 1 ELSE 0 END) AS lostMovesCount,
        SUM(CASE WHEN la.activity_type IN ('disposition', 'call_attempt') THEN 1 ELSE 0 END) AS dispositionUpdatesCount
      FROM lead_activities la
      ${actJoin}
      LEFT JOIN users u ON u.id = la.performed_by_id
      ${fmWhere}
      GROUP BY callerId
      ORDER BY totalMovedLeads DESC, dispositionUpdatesCount DESC
    `).all(actParams) as FunnelMovementCallerRow[];

    const fmSummaryRow = db.prepare(`
      SELECT
        COUNT(DISTINCT la.lead_id) AS totalMovedLeads,
        COUNT(*) AS totalTransitions
      FROM lead_activities la
      ${actJoin}
      ${fmWhere}
        AND la.activity_type = 'stage_change'
    `).get(actParams) as { totalMovedLeads: number; totalTransitions: number } | undefined;

    const fmTransitionRows = db.prepare(`
      SELECT
        COALESCE(NULLIF(TRIM(la.old_value), ''), 'Unknown') AS fromStage,
        COALESCE(NULLIF(TRIM(la.new_value), ''), 'Unknown') AS toStage,
        COALESCE(u.name, NULLIF(TRIM(la.performed_by_name), ''), 'System') AS callerName,
        COUNT(*) AS cnt
      FROM lead_activities la
      ${actJoin}
      LEFT JOIN users u ON u.id = la.performed_by_id
      ${fmWhere}
        AND la.activity_type = 'stage_change'
      GROUP BY fromStage, toStage, callerName
      ORDER BY cnt DESC
    `).all(actParams) as { fromStage: string; toStage: string; callerName: string; cnt: number }[];

    const transitionMap = new Map<string, FunnelTransitionRow>();
    for (const tr of fmTransitionRows) {
      const key = `${tr.fromStage}|||${tr.toStage}`;
      const existing = transitionMap.get(key);
      if (!existing) {
        transitionMap.set(key, {
          fromStage: tr.fromStage,
          toStage: tr.toStage,
          count: tr.cnt,
          callers: [{ name: tr.callerName, count: tr.cnt }],
        });
      } else {
        existing.count += tr.cnt;
        existing.callers.push({ name: tr.callerName, count: tr.cnt });
      }
    }
    const topTransitions = Array.from(transitionMap.values())
      .map((t) => ({
        ...t,
        callers: t.callers.sort((a, b) => b.count - a.count).slice(0, 4),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);

    const funnelMovement = {
      totalMovedLeads: fmSummaryRow?.totalMovedLeads || 0,
      totalTransitions: fmSummaryRow?.totalTransitions || 0,
      byCaller: fmCallerRows,
      topTransitions,
    };

    // 13. Prioritized Insights
    const insights: AnalyticsInsightItem[] = [];
    if (callSync.unloggedConnectedCount > 0) {
      const topUnlogged = [...counselorBreakdown]
        .filter((c) => c.counselor_id !== "__unmapped__" && (c.logWithoutDispCount || 0) > 0)
        .sort((a, b) => (b.logWithoutDispCount || 0) - (a.logWithoutDispCount || 0))[0];
      insights.push({
        id: "unlogged-connected-calls",
        severity: "warning",
        title: `${callSync.unloggedConnectedCount} connected call${callSync.unloggedConnectedCount === 1 ? "" : "s"} without CRM disposition`,
        detail: topUnlogged
          ? `Highest gap: ${topUnlogged.name} (${topUnlogged.logWithoutDispCount} unlogged). Connected calls (>=${MIN_CONNECTED_SEC}s) on matched leads lack a linked disposition.`
          : `Connected calls (>=${MIN_CONNECTED_SEC}s) on matched leads have no linked disposition or call attempt log.`,
        drilldownType: "log_without_disp",
        callerId: topUnlogged?.counselor_id,
      });
    }

    if (callSync.unverifiedDispositions > 0) {
      const topDispNoLog = [...counselorBreakdown]
        .filter((c) => c.counselor_id !== "__unmapped__" && (c.dispWithoutLogCount || 0) > 0)
        .sort((a, b) => (b.dispWithoutLogCount || 0) - (a.dispWithoutLogCount || 0))[0];
      insights.push({
        id: "disp-without-log",
        severity: "warning",
        title: `${callSync.unverifiedDispositions} disposition${callSync.unverifiedDispositions === 1 ? "" : "s"} logged without verified call`,
        detail: topDispNoLog
          ? `Highest count: ${topDispNoLog.name} (${topDispNoLog.dispWithoutLogCount}). Dispositions were saved without a matching verified CallSync log.`
          : `Dispositions were saved without a matching verified CallSync call log.`,
        drilldownType: "disp_without_log",
        callerId: topDispNoLog?.counselor_id,
      });
    }

    if (callSync.mismatchCount > 0) {
      const topMismatch = [...counselorBreakdown]
        .filter((c) => c.counselor_id !== "__unmapped__" && (c.mismatchCount || 0) > 0)
        .sort((a, b) => (b.mismatchCount || 0) - (a.mismatchCount || 0))[0];
      insights.push({
        id: "mismatch-dials",
        severity: "warning",
        title: `${callSync.mismatchCount} call verification mismatch${callSync.mismatchCount === 1 ? "" : "es"} detected`,
        detail: topMismatch
          ? `Top mismatch caller: ${topMismatch.name} (${topMismatch.mismatchCount}). Logged call outcomes did not match CallSync duration/direction.`
          : `Logged dispositions were flagged with duration or verification mismatches against CallSync.`,
        drilldownType: "mismatch_dials",
        callerId: topMismatch?.counselor_id,
      });
    }

    if (callSync.totalCalls >= 5) {
      const dropAndUnanswered = callSync.shortDropCalls + callSync.unansweredCalls;
      const dropRate = Math.round((dropAndUnanswered / callSync.totalCalls) * 100);
      if (dropRate >= 40) {
        insights.push({
          id: "high-short-drop-rate",
          severity: dropRate >= 65 ? "warning" : "info",
          title: `${dropRate}% of calls were short-drop or unanswered`,
          detail: `${callSync.shortDropCalls} short-drop (<${MIN_CONNECTED_SEC}s) and ${callSync.unansweredCalls} unanswered out of ${callSync.totalCalls} total calls.`,
          drilldownType: callSync.shortDropCalls > 0 ? "short_drop_calls" : "all_calls",
        });
      }
    }

    if (funnelMovement.totalTransitions > 0) {
      const topMover = funnelMovement.byCaller.find((c) => c.totalMovedLeads > 0);
      const totalWonMoves = funnelMovement.byCaller.reduce((acc, c) => acc + c.wonMovesCount, 0);
      insights.push({
        id: "funnel-moves",
        severity: "success",
        title: `${funnelMovement.totalMovedLeads} lead${funnelMovement.totalMovedLeads === 1 ? "" : "s"} moved across ${funnelMovement.totalTransitions} stage transition${funnelMovement.totalTransitions === 1 ? "" : "s"}`,
        detail: topMover
          ? `Top mover: ${topMover.callerName} (${topMover.totalMovedLeads} leads moved${totalWonMoves > 0 ? `, ${totalWonMoves} total won moves` : ""}).`
          : `${totalWonMoves} won stage transitions recorded in this period.`,
        drilldownType: "funnel_moves",
        callerId: topMover?.callerId && topMover.callerId !== "__system__" ? topMover.callerId : undefined,
      });
    }

    const reportResult: AnalyticsReportData = {
      filters: {
        date_preset: preset,
        date_from: dateFrom,
        date_to: dateTo,
        assigned_to: params.assigned_to || null,
        campaign_id: params.campaign_id || null,
        status: params.status || null,
        stream: params.stream || null,
      },
      summary: {
        totalLeads,
        assignedCount,
        unassignedCount,
        contactedCount,
        interestedCount,
        admittedCount,
        positiveCount,
        conversionRate,
        callsLogged,
        connectedCalls,
        unreachableCalls,
        avgScore,
      },
      funnel,
      funnelCategories: filteredFunnelCategories,
      unloggedLeads: filteredUnloggedLeads,
      statusBreakdown,
      streamBreakdown,
      breakdownFieldKey,
      breakdownFieldLabel,
      breakdownSplitKey,
      breakdownSplitSeries,
      campaignBreakdown,
      dispositionBreakdown,
      counselorBreakdown,
      funnelMovement,
      insights,
      callSync,
      numbersCalled,
      callSyncTrend,
      dailyIntakeTrend,
      dailyCallingTrend,
      sampleLeads,
    };

    if (this._analyticsReportCacheMap.size > 100) {
      this._analyticsReportCacheMap.clear();
    }
    this._analyticsReportCacheMap.set(cacheKey, { data: reportResult, timestamp: now });
    return reportResult;
    } finally {
      try {
        db.exec("DROP TABLE IF EXISTS temp_filtered_calls;");
      } catch {}
    }
  }

  static getAnalyticsDrilldown(
    params: AnalyticsReportParams,
    drilldownType: AnalyticsDrilldownType,
    extra: {
      callerId?: string;
      dispositionId?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    } = {},
    userScope?: UserScope
  ): {
    mode: "leads" | "calls";
    title: string;
    total: number;
    page: number;
    pageSize: number;
    summary?: {
      totalDurationSec: number;
      matchedCount: number;
      unmatchedCount: number;
    };
    rows: any[];
  } {
    const db = getDatabase();
    const preset = params.date_preset || "all";
    const { startUtcIso: dateFrom, endUtcIso: dateTo } = resolveIstDateRange(
      preset,
      params.date_from,
      params.date_to
    );
    const sqlDateFrom = dateFrom ? dateFrom.slice(0, 19).replace("T", " ") : null;
    const sqlDateTo = dateTo ? dateTo.slice(0, 19).replace("T", " ") : null;

    const page = extra.page && extra.page > 0 ? Math.floor(extra.page) : 1;
    const pageSize =
      extra.pageSize && extra.pageSize > 0 ? Math.min(Math.floor(extra.pageSize), 200) : 25;
    const offset = (page - 1) * pageSize;

    const hasLeadLevelFilter = this.hasAnyLeadLevelFilter(params);

    // Build shared CallSync CTE
    const csJoin = hasLeadLevelFilter
      ? "INNER JOIN leads l ON cs.lead_id = l.id"
      : "";
    const csConditions: string[] = [];
    const csParams: Record<string, any> = {
      min_sec: MIN_CONNECTED_SEC,
      short_max: MIN_CONNECTED_SEC - 1,
    };

    if (userScope && !userScope.canViewAllLeads) {
      csConditions.push("COALESCE(cs.user_id, ccm.user_id) = @cs_uid");
      csParams.cs_uid = userScope.userId;
    } else {
      const assignedVals = this.splitCsvFilter(params.assigned_to);
      if (assignedVals.length > 0) {
        const hasUnassigned = assignedVals.includes("unassigned");
        const userIds = assignedVals.filter((v) => v !== "unassigned");
        const parts: string[] = [];
        if (hasUnassigned) parts.push("l.assigned_to IS NULL");
        if (userIds.length > 0) {
          const ph = userIds.map((uid, idx) => {
            const k = `cs_uid_${idx}`;
            csParams[k] = uid;
            return `@${k}`;
          });
          parts.push(`COALESCE(cs.user_id, ccm.user_id) IN (${ph.join(", ")})`);
        }
        if (parts.length > 0) csConditions.push(`(${parts.join(" OR ")})`);
      }
    }
    this.appendUnifiedLeadConditions(params, userScope, "l", "cs_l", csConditions, csParams, {
      applyDateFilter: false,
      applyCounselorFilter: false,
    });
    if (dateFrom) {
      csConditions.push("cs.call_timestamp >= @cs_from");
      csParams.cs_from = dateFrom;
    }
    if (dateTo) {
      csConditions.push("cs.call_timestamp <= @cs_to");
      csParams.cs_to = dateTo;
    }

    const csWhere = csConditions.length > 0 ? `WHERE ${csConditions.join(" AND ")}` : "";
    const filteredCallsCte = `
      WITH filtered_calls_raw AS (
        ${this.buildDeduplicatedCallsSelectSql(csJoin, csWhere)}
      ),
      filtered_calls AS (
        SELECT * FROM filtered_calls_raw WHERE _rn = 1
      )
    `;

    const callModes: Record<string, string> = {
      all_calls: "All Call Logs",
      dialled_calls: "Dialled (Outbound) Calls",
      duration_calls: `Talk Duration Calls (>= ${MIN_CONNECTED_SEC}s)`,
      connected_calls: `Connected Calls (>= ${MIN_CONNECTED_SEC}s)`,
      short_drop_calls: `Short Drop Calls (< ${MIN_CONNECTED_SEC}s)`,
      missed_inbound: "Missed & Rejected Calls",
      unmatched_calls: "Unmatched Call Logs",
      log_without_disp: "Connected Calls Without CRM Disposition",
    };

    if (drilldownType in callModes) {
      const drillConds: string[] = [];
      const callParams: Record<string, any> = { ...csParams, limit: pageSize, offset };

      if (drilldownType === "dialled_calls") {
        drillConds.push("fc.dir = 'outbound'");
      } else if (drilldownType === "duration_calls" || drilldownType === "connected_calls") {
        drillConds.push("fc.dir IN ('outbound', 'inbound')");
        drillConds.push("fc.duration_sec >= @min_sec");
      } else if (drilldownType === "short_drop_calls") {
        drillConds.push("fc.dir IN ('outbound', 'inbound')");
        drillConds.push("fc.duration_sec BETWEEN 1 AND @short_max");
      } else if (drilldownType === "missed_inbound") {
        drillConds.push("fc.dir IN ('missed', 'rejected')");
      } else if (drilldownType === "unmatched_calls") {
        drillConds.push("fc.lead_id IS NULL");
      } else if (drilldownType === "log_without_disp") {
        drillConds.push("fc.dir IN ('outbound', 'inbound')");
        drillConds.push("fc.duration_sec >= @min_sec");
        drillConds.push("fc.lead_id IS NOT NULL");
        drillConds.push(`NOT EXISTS (
          SELECT 1 FROM lead_activities la
          WHERE la.lead_id = fc.lead_id
            AND la.activity_type IN ('disposition', 'call_attempt')
            AND json_extract(la.metadata, '$.call_log_id') = fc.id
        )`);
      }

      if (extra.callerId && extra.callerId !== "all") {
        if (extra.callerId === "__unmapped__") {
          drillConds.push("fc.resolved_user_id IS NULL");
        } else {
          drillConds.push("fc.resolved_user_id = @extra_caller_id");
          callParams.extra_caller_id = extra.callerId;
        }
      }

      if (extra.search && extra.search.trim()) {
        callParams.search_like = `%${extra.search.trim().toLowerCase()}%`;
        drillConds.push(`(
          LOWER(COALESCE(fc.contact_number, '')) LIKE @search_like
          OR LOWER(COALESCE(fc.phone_digits, '')) LIKE @search_like
          OR LOWER(COALESCE(u.name, fc.caller_name, '')) LIKE @search_like
          OR LOWER(COALESCE(l.name, '')) LIKE @search_like
          OR LOWER(COALESCE(l.lead_code, '')) LIKE @search_like
        )`);
      }

      const drillWhere = drillConds.length > 0 ? `WHERE ${drillConds.join(" AND ")}` : "";
      const totalRow = db
        .prepare(`
          ${filteredCallsCte}
          SELECT
            COUNT(*) AS cnt,
            COALESCE(SUM(CASE WHEN fc.dir IN ('outbound', 'inbound') AND fc.duration_sec >= @min_sec THEN fc.duration_sec ELSE 0 END), 0) AS totalDurationSec,
            SUM(CASE WHEN fc.lead_id IS NOT NULL THEN 1 ELSE 0 END) AS matchedCount,
            SUM(CASE WHEN fc.lead_id IS NULL THEN 1 ELSE 0 END) AS unmatchedCount
          FROM filtered_calls fc
          LEFT JOIN leads l ON fc.lead_id = l.id
          LEFT JOIN users u ON fc.resolved_user_id = u.id
          ${drillWhere}
        `)
        .get(callParams) as { cnt: number; totalDurationSec: number; matchedCount: number; unmatchedCount: number } | undefined;

      const rawRows = db
        .prepare(`
          ${filteredCallsCte}
          SELECT
            fc.id,
            fc.call_timestamp AS callTimestamp,
            strftime('%Y-%m-%d %H:%M:%S', datetime(fc.call_timestamp, '+330 minutes')) AS callTimeIst,
            fc.dir,
            COALESCE(fc.contact_number, fc.phone_digits, '—') AS contactNumber,
            COALESCE(u.name, NULLIF(TRIM(fc.caller_name), ''), 'Unmapped') AS callerName,
            COALESCE(fc.duration_sec, 0) AS durationSec,
            COALESCE(fc.ring_sec, 0) AS ringSec,
            fc.lead_id AS leadId,
            l.lead_code AS leadCode,
            l.name AS leadName,
            CASE
              WHEN fc.lead_id IS NULL THEN 'unmatched'
              WHEN fc.duration_sec = 0 THEN 'unanswered'
              WHEN fc.duration_sec < @min_sec THEN 'short_drop'
              WHEN EXISTS (
                SELECT 1 FROM lead_activities la
                WHERE la.lead_id = fc.lead_id
                  AND la.activity_type IN ('disposition', 'call_attempt')
                  AND json_extract(la.metadata, '$.call_log_id') = fc.id
                  AND la.metadata LIKE '%"verification_flag":"mismatch_%'
              ) THEN 'mismatch'
              WHEN EXISTS (
                SELECT 1 FROM lead_activities la
                WHERE la.lead_id = fc.lead_id
                  AND la.activity_type IN ('disposition', 'call_attempt')
                  AND json_extract(la.metadata, '$.call_log_id') = fc.id
              ) THEN 'verified'
              ELSE 'unlogged'
            END AS verificationStatus
          FROM filtered_calls fc
          LEFT JOIN leads l ON fc.lead_id = l.id
          LEFT JOIN users u ON fc.resolved_user_id = u.id
          ${drillWhere}
          ORDER BY ${drilldownType === "duration_calls" ? "fc.duration_sec DESC, fc.call_timestamp DESC" : "fc.call_timestamp DESC"}
          LIMIT @limit OFFSET @offset
        `)
        .all(callParams) as any[];

      return {
        mode: "calls",
        title: callModes[drilldownType],
        total: totalRow?.cnt || 0,
        page,
        pageSize,
        summary: {
          totalDurationSec: totalRow?.totalDurationSec || 0,
          matchedCount: totalRow?.matchedCount || 0,
          unmatchedCount: totalRow?.unmatchedCount || 0,
        },
        rows: rawRows,
      };
    }

    // Distinct unique phone number modes (exact parity with Unique Clients / Unique Conn.)
    if (drilldownType === "unique_numbers" || drilldownType === "unique_connected") {
      const uConds: string[] = [];
      const uParams: Record<string, any> = { ...csParams, limit: pageSize, offset };
      if (drilldownType === "unique_connected") {
        uConds.push("fc.dir IN ('outbound', 'inbound')");
        uConds.push("fc.duration_sec >= @min_sec");
      }
      if (extra.callerId && extra.callerId !== "all") {
        if (extra.callerId === "__unmapped__") {
          uConds.push("fc.resolved_user_id IS NULL");
        } else {
          uConds.push("fc.resolved_user_id = @extra_caller_id");
          uParams.extra_caller_id = extra.callerId;
        }
      }
      if (extra.search && extra.search.trim()) {
        uParams.search_like = `%${extra.search.trim().toLowerCase()}%`;
        uConds.push(`(LOWER(COALESCE(fc.contact_number, fc.phone_digits, '')) LIKE @search_like OR LOWER(COALESCE(l.name, '')) LIKE @search_like)`);
      }
      const uWhere = uConds.length > 0 ? `WHERE ${uConds.join(" AND ")}` : "";
      const uTotal = db.prepare(`
        ${filteredCallsCte}
        SELECT
          COUNT(DISTINCT fc.phone_digits) AS cnt,
          COALESCE(SUM(CASE WHEN fc.dir IN ('outbound', 'inbound') AND fc.duration_sec >= @min_sec THEN fc.duration_sec ELSE 0 END), 0) AS totalDurationSec
        FROM filtered_calls fc
        LEFT JOIN leads l ON fc.lead_id = l.id
        ${uWhere}
      `).get(uParams) as { cnt: number; totalDurationSec: number } | undefined;

      const uRows = db.prepare(`
        ${filteredCallsCte}
        SELECT
          MIN(fc.id) AS id,
          MAX(fc.call_timestamp) AS callTimestamp,
          MAX(strftime('%Y-%m-%d %H:%M:%S', datetime(fc.call_timestamp, '+330 minutes'))) AS callTimeIst,
          'outbound' AS dir,
          COALESCE(MAX(fc.contact_number), fc.phone_digits, '—') AS contactNumber,
          COALESCE(MAX(u.name), MAX(fc.caller_name), 'Unmapped') AS callerName,
          COALESCE(SUM(CASE WHEN fc.dir IN ('outbound', 'inbound') AND fc.duration_sec >= @min_sec THEN fc.duration_sec ELSE 0 END), 0) AS durationSec,
          0 AS ringSec,
          MAX(fc.lead_id) AS leadId,
          MAX(l.lead_code) AS leadCode,
          MAX(l.name) AS leadName,
          CASE WHEN MAX(fc.lead_id) IS NULL THEN 'unmatched' ELSE 'verified' END AS verificationStatus,
          COUNT(*) AS attemptsCount
        FROM filtered_calls fc
        LEFT JOIN leads l ON fc.lead_id = l.id
        LEFT JOIN users u ON fc.resolved_user_id = u.id
        ${uWhere}
        GROUP BY fc.phone_digits
        ORDER BY durationSec DESC, attemptsCount DESC
        LIMIT @limit OFFSET @offset
      `).all(uParams) as any[];

      return {
        mode: "calls",
        title: drilldownType === "unique_connected" ? "Unique Connected Numbers" : "Unique Client Numbers",
        total: uTotal?.cnt || 0,
        page,
        pageSize,
        summary: {
          totalDurationSec: uTotal?.totalDurationSec || 0,
          matchedCount: 0,
          unmatchedCount: 0,
        },
        rows: uRows,
      };
    }

    // Leads mode
    const leadTitles: Record<string, string> = {
      duration_leads: "Leads by Call Duration",
      won_leads: "Won / Admitted Leads",
      unlogged_leads: "Unlogged Leads (No Disposition)",
      leads_dialled: "Dialled Leads",
      verified_leads: "Verified Dispositions",
      disp_without_log: "Dispositions Without Verified Call Log",
      mismatch_dials: "Verification Mismatch Leads",
      disposition_dialled: "Leads by Disposition",
      funnel_moves: "Funnel Stage Movements",
      stage_won_moves: "Won Stage Transitions",
    };

    const isCallDrivenLeadDrill =
      drilldownType === "leads_dialled" || drilldownType === "duration_leads";

    const isLeadTableDateDrill =
      drilldownType === "won_leads" ||
      drilldownType === "unlogged_leads" ||
      drilldownType === "disposition_dialled";

    const leadConds: string[] = [];
    const leadParams: Record<string, any> = { ...csParams, limit: pageSize, offset };

    this.appendUnifiedLeadConditions(params, userScope, "leads", "l_drill", leadConds, leadParams, {
      dateFrom,
      dateTo,
      sqlDateFrom,
      sqlDateTo,
      applyDateFilter: isLeadTableDateDrill,
      applyCounselorFilter: !isCallDrivenLeadDrill,
    });
    if (isCallDrivenLeadDrill && this.splitCsvFilter(params.assigned_to).includes("unassigned")) {
      leadConds.push("leads.assigned_to IS NULL");
    }

    // Activity date/user filters for activity-driven drilldowns
    const actFilterConds: string[] = [];
    if (userScope && !userScope.canViewAllLeads) {
      actFilterConds.push("la.performed_by_id = @act_uid");
      leadParams.act_uid = userScope.userId;
    } else {
      const assignedVals = this.splitCsvFilter(params.assigned_to).filter((v) => v !== "unassigned");
      if (assignedVals.length > 0) {
        const ph = assignedVals.map((uid, idx) => {
          const k = `act_uid_${idx}`;
          leadParams[k] = uid;
          return `@${k}`;
        });
        actFilterConds.push(`la.performed_by_id IN (${ph.join(", ")})`);
      }
    }
    if (sqlDateFrom) {
      actFilterConds.push("REPLACE(SUBSTR(la.created_at, 1, 19), 'T', ' ') >= @act_from");
      leadParams.act_from = sqlDateFrom;
    }
    if (sqlDateTo) {
      actFilterConds.push("REPLACE(SUBSTR(la.created_at, 1, 19), 'T', ' ') <= @act_to");
      leadParams.act_to = sqlDateTo;
    }
    const hasSpecificCallerId = Boolean(
      extra.callerId &&
      extra.callerId !== "all" &&
      extra.callerId !== "__unmapped__" &&
      extra.callerId !== "__system__"
    );
    if (hasSpecificCallerId) {
      leadParams.extra_caller_id = extra.callerId;
    }

    if (extra.dispositionId && extra.dispositionId !== "all") {
      leadConds.push("leads.disposition_id = @extra_disp_id");
      leadParams.extra_disp_id = extra.dispositionId;
    }

    if (drilldownType === "won_leads") {
      leadConds.push(
        "(leads.status IN ('Admitted', 'Converted', 'Won') OR EXISTS (SELECT 1 FROM dispositions wd JOIN disposition_categories wdc ON wd.category = wdc.id WHERE wd.id = leads.disposition_id AND wdc.is_won = 1))"
      );
      if (hasSpecificCallerId) {
        leadConds.push("leads.assigned_to = @extra_caller_id");
      } else if (extra.callerId === "__unmapped__") {
        leadConds.push("leads.assigned_to IS NULL");
      }
    } else if (drilldownType === "unlogged_leads") {
      leadConds.push("leads.disposition_id IS NULL");
      if (hasSpecificCallerId) {
        leadConds.push("leads.assigned_to = @extra_caller_id");
      } else if (extra.callerId === "__unmapped__") {
        leadConds.push("leads.assigned_to IS NULL");
      }
    } else if (drilldownType === "disposition_dialled") {
      if (!extra.dispositionId || extra.dispositionId === "all") {
        leadConds.push("leads.disposition_id IS NOT NULL");
      }
      if (hasSpecificCallerId) {
        leadConds.push("leads.assigned_to = @extra_caller_id");
      } else if (extra.callerId === "__unmapped__") {
        leadConds.push("leads.assigned_to IS NULL");
      }
    } else if (drilldownType === "duration_leads") {
      const callerSub =
        extra.callerId && extra.callerId !== "all"
          ? extra.callerId === "__unmapped__"
            ? "AND fc.resolved_user_id IS NULL"
            : "AND fc.resolved_user_id = @extra_caller_id"
          : "";
      leadConds.push(`EXISTS (SELECT 1 FROM filtered_calls fc WHERE fc.lead_id = leads.id AND fc.duration_sec > 0 ${callerSub})`);
    } else if (drilldownType === "leads_dialled") {
      const callerSub =
        extra.callerId && extra.callerId !== "all"
          ? extra.callerId === "__unmapped__"
            ? "AND fc.resolved_user_id IS NULL"
            : "AND fc.resolved_user_id = @extra_caller_id"
          : "";
      leadConds.push(`EXISTS (SELECT 1 FROM filtered_calls fc WHERE fc.lead_id = leads.id AND fc.dir = 'outbound' ${callerSub})`);
    } else if (drilldownType === "verified_leads") {
      const callerSub =
        extra.callerId && extra.callerId !== "all" && extra.callerId !== "__system__"
          ? "AND la.performed_by_id = @extra_caller_id"
          : "";
      const actExtra = actFilterConds.length > 0 ? `AND ${actFilterConds.join(" AND ")}` : "";
      leadConds.push(`EXISTS (
        SELECT 1 FROM lead_activities la
        WHERE la.lead_id = leads.id
          AND la.activity_type IN ('disposition', 'call_attempt')
          AND la.metadata LIKE '%"call_verified":true%'
          ${actExtra}
          ${callerSub}
      )`);
    } else if (drilldownType === "disp_without_log") {
      const callerSub =
        extra.callerId && extra.callerId !== "all" && extra.callerId !== "__system__"
          ? "AND la.performed_by_id = @extra_caller_id"
          : "";
      const actExtra = actFilterConds.length > 0 ? `AND ${actFilterConds.join(" AND ")}` : "";
      leadConds.push(`EXISTS (
        SELECT 1 FROM lead_activities la
        WHERE la.lead_id = leads.id
          AND la.activity_type IN ('disposition', 'call_attempt')
          AND COALESCE(la.metadata, '') NOT LIKE '%"call_verified":"exempt"%'
          AND COALESCE(la.metadata, '') NOT LIKE '%"call_verified":true%'
          ${actExtra}
          ${callerSub}
      )`);
    } else if (drilldownType === "mismatch_dials") {
      const callerSub =
        extra.callerId && extra.callerId !== "all" && extra.callerId !== "__system__"
          ? "AND la.performed_by_id = @extra_caller_id"
          : "";
      const actExtra = actFilterConds.length > 0 ? `AND ${actFilterConds.join(" AND ")}` : "";
      leadConds.push(`EXISTS (
        SELECT 1 FROM lead_activities la
        WHERE la.lead_id = leads.id
          AND la.activity_type IN ('disposition', 'call_attempt')
          AND la.metadata LIKE '%"verification_flag":"mismatch_%'
          ${actExtra}
          ${callerSub}
      )`);
    } else if (drilldownType === "funnel_moves" || drilldownType === "stage_won_moves") {
      const callerSub =
        extra.callerId && extra.callerId !== "all" && extra.callerId !== "__system__"
          ? "AND la.performed_by_id = @extra_caller_id"
          : "";
      const wonSub =
        drilldownType === "stage_won_moves"
          ? "AND la.new_value IN ('Admitted', 'Converted', 'Won')"
          : "";
      const actExtra = actFilterConds.length > 0 ? `AND ${actFilterConds.join(" AND ")}` : "";
      leadConds.push(`EXISTS (
        SELECT 1 FROM lead_activities la
        WHERE la.lead_id = leads.id
          AND la.activity_type = 'stage_change'
          ${wonSub}
          ${actExtra}
          ${callerSub}
      )`);
    }

    if (extra.search && extra.search.trim()) {
      leadParams.search_like = `%${extra.search.trim().toLowerCase()}%`;
      leadConds.push(`(
        LOWER(COALESCE(leads.name, '')) LIKE @search_like
        OR LOWER(COALESCE(leads.phone, '')) LIKE @search_like
        OR LOWER(COALESCE(leads.lead_code, '')) LIKE @search_like
        OR LOWER(COALESCE(d.name, '')) LIKE @search_like
        OR LOWER(COALESCE(u.name, '')) LIKE @search_like
      )`);
    }

    const leadWhere = leadConds.length > 0 ? `WHERE ${leadConds.join(" AND ")}` : "";
    const orderBy =
      drilldownType === "duration_leads"
        ? "totalDurationSec DESC, callsCount DESC, leads.id DESC"
        : drilldownType === "leads_dialled" || drilldownType === "disposition_dialled"
        ? "callsCount DESC, totalDurationSec DESC, leads.id DESC"
        : "lastActivityAt DESC, leads.id DESC";

    const totalRow = db
      .prepare(`
        ${filteredCallsCte}
        SELECT COUNT(*) AS cnt
        FROM leads
        LEFT JOIN dispositions d ON leads.disposition_id = d.id
        LEFT JOIN users u ON leads.assigned_to = u.id
        ${leadWhere}
      `)
      .get(leadParams) as { cnt: number } | undefined;

    const rows = db
      .prepare(`
        ${filteredCallsCte}
        , lead_calls AS (
          SELECT
            lead_id,
            COUNT(*) AS callsCount,
            COALESCE(SUM(CASE WHEN dir IN ('outbound', 'inbound') AND duration_sec >= @min_sec THEN duration_sec ELSE 0 END), 0) AS totalDurationSec
          FROM filtered_calls
          WHERE lead_id IS NOT NULL
            ${extra.callerId && extra.callerId !== "all" ? (extra.callerId === "__unmapped__" ? "AND resolved_user_id IS NULL" : "AND resolved_user_id = @extra_caller_id") : ""}
          GROUP BY lead_id
        )
        SELECT
          leads.id,
          leads.lead_code AS leadCode,
          COALESCE(leads.name, 'Student Applicant') AS name,
          COALESCE(leads.phone, '—') AS phone,
          leads.status,
          d.name AS dispositionName,
          u.name AS callerName,
          COALESCE(lc.callsCount, 0) AS callsCount,
          COALESCE(lc.totalDurationSec, 0) AS totalDurationSec,
          (
            SELECT COALESCE(NULLIF(TRIM(la.old_value), ''), 'Unknown') || ' -> ' || COALESCE(NULLIF(TRIM(la.new_value), ''), 'Unknown')
            FROM lead_activities la
            WHERE la.lead_id = leads.id AND la.activity_type = 'stage_change'
            ORDER BY la.created_at DESC, la.id DESC
            LIMIT 1
          ) AS lastTransition,
          COALESCE(
            (SELECT MAX(la.created_at) FROM lead_activities la WHERE la.lead_id = leads.id),
            leads.updated_at,
            leads.created_at
          ) AS lastActivityAt
        FROM leads
        LEFT JOIN dispositions d ON leads.disposition_id = d.id
        LEFT JOIN users u ON leads.assigned_to = u.id
        LEFT JOIN lead_calls lc ON lc.lead_id = leads.id
        ${leadWhere}
        ORDER BY ${orderBy}
        LIMIT @limit OFFSET @offset
      `)
      .all(leadParams) as any[];

    return {
      mode: "leads",
      title: leadTitles[drilldownType] || "Leads Drilldown",
      total: totalRow?.cnt || 0,
      page,
      pageSize,
      rows,
    };
  }
}
