import { getDatabase, withDbRetry, logServerError, getDefaultCountryCode, ensureSchemaAttributeIndex } from "@/lib/db/database";
import { CallSyncService } from "@/lib/services/callSyncService";
import { WebhookService } from "@/lib/services/webhookService";
import {
  Lead,
  LeadAlternateContact,
  FilterParams,
  LeadsResponse,
  LeadSummaryStats,
  FacetGroup,
  SchemaMeta,
  BulkAssignRequest,
  User,
  ActivityLog,
  LeadActivity,
  Disposition,
  DispositionCategory,
  Campaign,
  SubDisposition,
  SavedView,
  CallbackTask,
  WhatsAppTemplate,
  AssignmentRule,
  DuplicateCluster,
  CounselorMetric,
  FunnelStage,
  UserScope,
  AnalyticsReportParams,
  AnalyticsReportData,
  AnalyticsDrilldownType,
  FunnelMovementCallerRow,
  FunnelTransitionRow,
  AnalyticsInsightItem,
  CallSyncSummaryMetrics,
  NumberCalledRow,
  CallSyncTrendPoint,
  BulkTaskConfig,
  AssignmentBatchSummary,
  AssignmentBatchCallerStat,
  AssignmentReportStageColumn,
} from "@/types/crm";
import {
  MIN_CONNECTED_SEC,
  SQL_CALL_DIRECTION_CASE,
  getIstTodayBounds,
  resolveIstDateRange,
} from "@/lib/utils/callAnalytics";
import { PolicyService } from "@/lib/services/policyService";
import { TasksService } from "@/lib/services/tasksService";
import { AuthService } from "@/lib/services/authService";
import { SyncService } from "@/lib/services/syncService";
import { ScoringService } from "@/lib/services/scoringService";
import { maskPhoneNumber, isMaskedPhone, cleanPhoneDigits } from "@/lib/utils/phoneMasker";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import { WhatsappCheckerService } from "@/lib/services/whatsappCheckerService";
import { getRetryAndGuardrailPolicy, hasLeadConnectedHistory } from "@/lib/utils/retryPolicyHelper";
import { CallAnalyticsReportService } from "@/lib/services/callAnalyticsReportService";
import { AssignmentBatchService } from "@/lib/services/assignmentBatchService";
import { CampaignDispositionService } from "@/lib/services/campaignDispositionService";

/**
 * Normalizes phone numbers to standard 10-digit format (or clean digits)
 * removing +91, leading zeros, spaces, dashes, and parentheses.
 */
export function normalizePhoneNumber(phone?: string | null): string {
  if (!phone) return "";
  const cleaned = phone.replace(/[^0-9]/g, "");
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    return cleaned.slice(2);
  }
  if (cleaned.length === 11 && cleaned.startsWith("0")) {
    return cleaned.slice(1);
  }
  if (cleaned.length > 10) {
    return cleaned.slice(-10);
  }
  return cleaned;
}

const PHONE_KEY_REGEX = /phone|mobile|contact|whatsapp|tel|father|mother|guardian|cell|number/i;

export interface LeadImpactPreview {
  total_leads: number;
  assigned_count: number;
  reassign_from_others_count: number;
  prior_work_count: number;
  active_batch_count: number;
  different_campaign_count: number;
  no_campaign_count: number;
  same_campaign_count: number;
  other_campaigns_total_count: number;
  affected_callers: Array<{ id: string; name: string; count: number }>;
  affected_batches: Array<{ id: string; name: string; count: number }>;
  affected_campaigns: Array<{ id: string; name: string; count: number }>;
  has_clashes: boolean;
}

export class LeadsService {
  private static _facetCacheMap = new Map<string, { data: FacetGroup[]; timestamp: number }>();
  private static _summaryCacheMap = new Map<string, { data: any; timestamp: number }>();
  private static _schemaCountsCache: { data: Map<string, number>; timestamp: number } | null = null;
  private static _prewarmingFacets = false;
  private static readonly CACHE_TTL_MS = 300_000; // 5m TTL
  private static readonly SCHEMA_COUNTS_TTL_MS = 600000; // 10m TTL

  // Shared SQL predicates for calling_recency filtering and facet counts
  private static getCalledTodayExpr(paramPrefix = "today"): string {
    return `(leads.last_attempt_at IS NOT NULL AND leads.last_attempt_at >= @${paramPrefix}_start_sql AND leads.last_attempt_at <= @${paramPrefix}_end_iso) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id AND cl.call_timestamp >= @${paramPrefix}_start_iso AND cl.call_timestamp <= @${paramPrefix}_end_iso)`;
  }
  private static getTodayBoundsParams(paramPrefix = "today"): Record<string, string> {
    const { startUtcIso, endUtcIso } = getIstTodayBounds();
    return {
      [`${paramPrefix}_start_iso`]: startUtcIso,
      [`${paramPrefix}_end_iso`]: endUtcIso,
      [`${paramPrefix}_start_sql`]: startUtcIso.replace("T", " ").slice(0, 19),
    };
  }
  private static readonly SQL_NEVER_CALLED =
    "(leads.disposition_id IS NULL AND (leads.attempt_count = 0 OR leads.attempt_count IS NULL) AND leads.last_attempt_at IS NULL AND NOT EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id))";

  public static invalidateCache(clearFacetsOrUserId: boolean | string = false, clearFacetsFlag = false) {
    const clearFacets = typeof clearFacetsOrUserId === "boolean" ? clearFacetsOrUserId : clearFacetsFlag;
    const userId = typeof clearFacetsOrUserId === "string" ? clearFacetsOrUserId : undefined;

    CallAnalyticsReportService.invalidateCache();

    if (!userId) {
      if (clearFacets) {
        LeadsService._facetCacheMap.clear();
      }
      LeadsService._summaryCacheMap.clear();
      LeadsService._schemaCountsCache = null;
    } else {
      // Scoped invalidation: clear entries belonging to this user without wiping other active sessions
      if (clearFacets) {
        for (const key of LeadsService._facetCacheMap.keys()) {
          if (key.includes(userId)) {
            LeadsService._facetCacheMap.delete(key);
          }
        }
      }
      for (const key of LeadsService._summaryCacheMap.keys()) {
        if (key.includes(userId)) {
          LeadsService._summaryCacheMap.delete(key);
        }
      }
    }

    if (clearFacets && !LeadsService._prewarmingFacets) {
      LeadsService._prewarmingFacets = true;
      setImmediate(() => {
        try {
          LeadsService.computeDynamicFacets({}, undefined);
          LeadsService.getUnfilteredSummaryStats(undefined);
        } catch {
          // Ignore background pre-warm errors
        } finally {
          LeadsService._prewarmingFacets = false;
        }
      });
    }
  }

  /**
   * Retrieves paginated leads with dynamic faceted filtering, search, and sorting.
   * Scoped by UserScope to guarantee strict private lead isolation.
   */
  static isGlobalIdentifierSearch(search?: string): boolean {
    if (!search) return false;
    const trimmed = search.trim();
    if (!trimmed) return false;
    const cleanDigits = trimmed.replace(/[^0-9]/g, "");
    // Phone number (6+ digits) or Lead ID (LD-... or numeric ID)
    return cleanDigits.length >= 6 || /^ld-\d+/i.test(trimmed) || /^\d{1,10}$/.test(trimmed);
  }

  static getLeads(
    params: FilterParams,
    userScope?: UserScope,
    options?: { includeFacets?: boolean }
  ): LeadsResponse {
    const db = getDatabase();
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(200, Math.max(10, params.limit || 50));
    const offset = (page - 1) * limit;
    const isGlobalLookup = this.isGlobalIdentifierSearch(params.search);
    const includeFacets = options?.includeFacets !== false;

    // Strict security constraint: if user cannot view all leads, force assigned_to = [userScope.userId]
    // EXCEPT when performing a database-wide lookup by phone number or Lead ID
    if (userScope && !userScope.canViewAllLeads && !isGlobalLookup) {
      params.assigned_to = [userScope.userId];
    }

    const { whereClause, queryParams } = this.buildWhereClause(params, undefined, userScope);

    // 1. Get filtered total count (reuse cached unfiltered total when no filters/scope restrict it; otherwise only join tables referenced in WHERE)
    let total: number;
    if (!whereClause && !this.hasActiveFilters(params) && (!userScope || userScope.canViewAllLeads)) {
      total = this.getUnfilteredSummaryStats(userScope).totalLeads;
    } else {
      let countJoins = "";
      if (whereClause.includes("users.")) {
        countJoins += " LEFT JOIN users ON leads.assigned_to = users.id";
      }
      if (whereClause.includes("campaigns.")) {
        countJoins += " LEFT JOIN campaigns ON leads.campaign_id = campaigns.id";
      }
      if (whereClause.includes("dispositions.")) {
        countJoins += " LEFT JOIN dispositions ON leads.disposition_id = dispositions.id";
      }
      const countSql = `
        SELECT COUNT(*) as count
        FROM leads
        ${countJoins}
        ${whereClause}
      `;
      const countResult = db.prepare(countSql).get(queryParams) as { count: number };
      total = countResult.count;
    }

    // 2. Fetch paginated records
    const sortColumn = this.sanitizeSortColumn(params.sort_by);
    const sortDirection = params.sort_order === "asc" ? "ASC" : "DESC";

    const fetchSql = `
      SELECT 
        leads.*,
        users.name as assigned_user_name,
        users.avatar_color as assigned_user_color,
        campaigns.name as campaign_name,
        dispositions.name as disposition_name,
        dispositions.color as disposition_color,
        dispositions.category as disposition_category,
        sub_dispositions.name as sub_disposition_name
      FROM leads
      LEFT JOIN users ON leads.assigned_to = users.id
      LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      LEFT JOIN sub_dispositions ON leads.sub_disposition_id = sub_dispositions.id
      ${whereClause}
      ORDER BY ${sortColumn} ${sortDirection}
      LIMIT @limit OFFSET @offset
    `;

    const rawRows = db.prepare(fetchSql).all({
      ...queryParams,
      limit,
      offset,
    }) as any[];

    const shouldMaskPhone = !userScope || (userScope.role !== "admin" && userScope.role !== "team_lead");

    // Batch-resolve per-number WhatsApp availability
    const allPhonesForCheck: Array<string | null | undefined> = [];
    for (const r of rawRows) {
      allPhonesForCheck.push(r.whatsapp_phone || r.phone);
      const alts = this.parseAlternateContacts(r.alternate_contacts, false);
      for (const a of alts) allPhonesForCheck.push(a.phone);
    }
    const waStatusMap = WhatsappCheckerService.getStatusesBulk(allPhonesForCheck);
    CallSyncService.ensureAutoSyncStarted();
    const pendingDispMap = CallSyncService.getPendingDispositionMap(rawRows.map((r) => r.id));
    const defaultCc = getDefaultCountryCode();
    const ccDigits = defaultCc.replace(/[^0-9]/g, "") || "91";
    const lookupWaStatus = (raw?: string | null) => {
      if (!raw) return "unknown" as const;
      const n = normalizeAndValidatePhone(raw, defaultCc);
      const key = n.valid ? n.digits : String(raw).replace(/[^0-9]/g, "");
      const altKey = key.length === 10 ? `${ccDigits}${key}` : key;
      return waStatusMap.get(altKey) || "unknown";
    };

    const leads: Lead[] = rawRows.map((row) => {
      const rawAlts = this.parseAlternateContacts(row.alternate_contacts, false);
      const maskedAlts = this.parseAlternateContacts(row.alternate_contacts, shouldMaskPhone).map((c, idx) => ({
        ...c,
        whatsapp_status: lookupWaStatus(rawAlts[idx]?.phone),
      }));
      const primaryWaStatus = lookupWaStatus(row.whatsapp_phone || row.phone);
      const hasValidAlt = maskedAlts.some((c) => c.whatsapp_status !== "invalid");
      const effectiveLeadWaStatus =
        primaryWaStatus === "invalid" && !hasValidAlt ? "invalid" : primaryWaStatus === "valid" ? "valid" : "unknown";

      return {
        id: row.id,
        lead_code: row.lead_code,
        name: row.name,
        phone: shouldMaskPhone ? maskPhoneNumber(row.phone) : row.phone,
        phone_label: row.phone_label || "Primary",
        whatsapp_phone: shouldMaskPhone && row.whatsapp_phone ? maskPhoneNumber(row.whatsapp_phone) : row.whatsapp_phone,
        whatsapp_status: effectiveLeadWaStatus,
        alternate_contacts: maskedAlts,
        pending_call_disposition: pendingDispMap.get(row.id) || null,
      email: row.email,
      status: row.status,
      assigned_to: row.assigned_to,
      assigned_user_name: row.assigned_user_name,
      assigned_user_color: row.assigned_user_color,
      assigned_at: row.assigned_at,
      campaign_id: row.campaign_id,
      campaign_name: row.campaign_name,
      disposition_id: row.disposition_id,
      disposition_name: row.disposition_name,
      disposition_color: row.disposition_color,
      sub_disposition_id: row.sub_disposition_id,
      sub_disposition_name: row.sub_disposition_name,
      callback_at: row.callback_at,
      is_reassigned: Boolean(row.is_reassigned),
      previous_counselor_name: row.previous_counselor_name || null,
      previous_disposition_name: row.previous_disposition_name || null,
      previous_notes: row.previous_notes || null,
      reassigned_at: row.reassigned_at || null,
      tags: this.safeParseArray(row.tags),
      raw_attributes: this.maskRawAttributesPhones(this.safeParseJson(row.raw_attributes), shouldMaskPhone),
      notes: row.notes,
      created_at: row.created_at,
      updated_at: row.updated_at,
      };
    });

    // 3. Compute dynamic facets & summary only when requested (skip on quick CommandCenter lookups)
    const facets = includeFacets ? this.computeDynamicFacets(params, userScope) : [];

    // 4. Compute database summary (contextual to active filters when present, strictly scoped by user permissions)
    const { summary, globalSummary } = includeFacets
      ? this.getSummaryStats(userScope, params)
      : {
          summary: {
            totalLeads: total,
            unassignedCount: 0,
            assignedCount: 0,
            statusBreakdown: {},
            isFiltered: true,
          },
          globalSummary: undefined,
        };

    return {
      leads,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      facets,
      summary,
      globalSummary,
    };
  }

  /**
   * Computes dynamic facets and summary stats without fetching lead rows or COUNT(*).
   */
  static getFacetsAndSummary(
    params: FilterParams,
    userScope?: UserScope
  ): { facets: FacetGroup[]; summary: LeadSummaryStats; globalSummary: LeadSummaryStats } {
    const isGlobalLookup = this.isGlobalIdentifierSearch(params.search);
    if (userScope && !userScope.canViewAllLeads && !isGlobalLookup) {
      params.assigned_to = [userScope.userId];
    }
    return {
      facets: this.computeDynamicFacets(params, userScope),
      ...this.getSummaryStats(userScope, params),
    };
  }

  /**
   * Builds SQL WHERE clause and bindings from FilterParams.
   * If excludeKey is specified, that key's condition is skipped (essential for contextual faceted counts).
   * Note: userScope security constraints are NEVER excluded.
   */
  static buildWhereClause(
    params: FilterParams,
    excludeKey?: string,
    userScope?: UserScope
  ): {
    whereClause: string;
    queryParams: Record<string, any>;
  } {
    const conditions: string[] = [];
    const queryParams: Record<string, any> = {};

    // Global Search (uses FTS5 + indexed phone_digits / lead_code / id instead of 11x full-table LIKE scans)
    if (params.search && params.search.trim()) {
      const searchTrimmed = params.search.trim();
      const cleanDigits = searchTrimmed.replace(/[^0-9]/g, "");
      const ftsTokens = searchTrimmed
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .trim()
        .split(/\s+/)
        .filter((t) => t.length >= 2)
        .slice(0, 5)
        .map((t) => `"${t}"*`);

      const searchParts: string[] = [];
      if (ftsTokens.length > 0) {
        searchParts.push(`leads.id IN (SELECT rowid FROM leads_fts WHERE leads_fts MATCH @fts_query)`);
        queryParams.fts_query = ftsTokens.join(" ");
      } else {
        searchParts.push(`(leads.name LIKE @search OR leads.email LIKE @search)`);
      }

      if (cleanDigits.length >= 3) {
        searchParts.push(`leads.phone_digits LIKE @search_digits`);
        searchParts.push(`leads.alternate_contacts LIKE @search_digits`);
        queryParams.search_digits = `%${cleanDigits}%`;
      }

      searchParts.push(`leads.lead_code LIKE @search`);
      searchParts.push(`CAST(leads.id AS TEXT) = @exact_search`);
      queryParams.search = `%${searchTrimmed}%`;
      queryParams.exact_search = searchTrimmed;

      conditions.push(`(${searchParts.join(" OR ")})`);
    }

    // Status filter
    if (excludeKey !== "status" && params.status && params.status.length > 0) {
      const statusPlaceholders = params.status
        .map((s, idx) => {
          const key = `status_${idx}`;
          queryParams[key] = s;
          return `@${key}`;
        })
        .join(", ");
      conditions.push(`leads.status IN (${statusPlaceholders})`);
    }

    // Assigned Counselor filter & Mandatory User Scope enforcement
    // Bypass strict counselor scope when searching database-wide by phone number or Lead ID
    const isGlobalLookup = this.isGlobalIdentifierSearch(params.search);
    if (userScope && !userScope.canViewAllLeads && !isGlobalLookup) {
      // Security: Counselors & Telecallers MUST ALWAYS be strictly constrained to their own leads
      conditions.push(`leads.assigned_to = @mandatory_user_id`);
      queryParams.mandatory_user_id = userScope.userId;
    } else if (excludeKey !== "assigned_to" && params.assigned_to && params.assigned_to.length > 0) {
      const hasUnassigned = params.assigned_to.includes("unassigned");
      const assignedIds = params.assigned_to.filter((id) => id !== "unassigned");

      const counselorConditions: string[] = [];
      if (hasUnassigned) {
        counselorConditions.push("leads.assigned_to IS NULL");
      }
      if (assignedIds.length > 0) {
        const userPlaceholders = assignedIds
          .map((uid, idx) => {
            const key = `user_${idx}`;
            queryParams[key] = uid;
            return `@${key}`;
          })
          .join(", ");
        counselorConditions.push(`(leads.assigned_to IN (${userPlaceholders}) OR users.name IN (${userPlaceholders}))`);
      }

      if (counselorConditions.length > 0) {
        conditions.push(`(${counselorConditions.join(" OR ")})`);
      }
    }

    // Campaign filter (supports campaign_id or campaign name)
    if (excludeKey !== "campaign_id" && params.campaign_id && params.campaign_id.length > 0) {
      const hasUnassigned = params.campaign_id.includes("unassigned") || params.campaign_id.includes("Unassigned Campaign");
      const campIds = params.campaign_id.filter((id) => id !== "unassigned" && id !== "Unassigned Campaign");

      const campConditions: string[] = [];
      if (hasUnassigned) {
        campConditions.push("leads.campaign_id IS NULL");
      }
      if (campIds.length > 0) {
        const campPlaceholders = campIds
          .map((cid, idx) => {
            const key = `camp_${idx}`;
            queryParams[key] = cid;
            return `@${key}`;
          })
          .join(", ");
        campConditions.push(`(leads.campaign_id IN (${campPlaceholders}) OR campaigns.name IN (${campPlaceholders}))`);
      }

      if (campConditions.length > 0) {
        conditions.push(`(${campConditions.join(" OR ")})`);
      }
    }

    // Disposition filter (supports disposition_id or disposition name)
    if (excludeKey !== "disposition_id" && params.disposition_id && params.disposition_id.length > 0) {
      const hasNone = params.disposition_id.includes("none") || params.disposition_id.includes("No Disposition Logged");
      const dispIds = params.disposition_id.filter((id) => id !== "none" && id !== "No Disposition Logged");

      const dispConditions: string[] = [];
      if (hasNone) {
        dispConditions.push("leads.disposition_id IS NULL");
      }
      if (dispIds.length > 0) {
        const dispPlaceholders = dispIds
          .map((did, idx) => {
            const key = `disp_${idx}`;
            queryParams[key] = did;
            return `@${key}`;
          })
          .join(", ");
        dispConditions.push(`(leads.disposition_id IN (${dispPlaceholders}) OR dispositions.name IN (${dispPlaceholders}))`);
      }

      if (dispConditions.length > 0) {
        conditions.push(`(${dispConditions.join(" OR ")})`);
      }
    }

    // Tags filter
    if (excludeKey !== "tags" && params.tags && params.tags.length > 0) {
      const tagConditions: string[] = [];
      params.tags.forEach((tag, idx) => {
        const key = `tag_${idx}`;
        queryParams[key] = `%"${tag}"%`;
        tagConditions.push(`leads.tags LIKE @${key}`);
      });
      if (tagConditions.length > 0) {
        conditions.push(`(${tagConditions.join(" OR ")})`);
      }
    }

    // Calling Recency Filter (Uncalled Today, Never Called, Called Today, Called 7d, Uncalled 7d)
    const SQL_CALLED_7D = `((leads.last_attempt_at IS NOT NULL AND leads.last_attempt_at >= @seven_days_ago_utc) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id AND cl.call_timestamp >= @seven_days_ago_iso))`;
    const rawRecency =
      params.calling_recency && params.calling_recency !== "all"
        ? params.calling_recency
        : params.facets?.calling_recency;
    if (excludeKey !== "calling_recency" && rawRecency) {
      const recencyInput = Array.isArray(rawRecency) ? rawRecency : [rawRecency];
      const recencyVals = recencyInput
        .flatMap((v) => String(v).split(","))
        .map((v) => v.trim())
        .filter((v) => v && v !== "all");
      const recencyConds: string[] = [];
      let needsTodayBounds = false;
      let needsSevenDaysAgo = false;
      const calledTodayExpr = LeadsService.getCalledTodayExpr("today");
      for (const val of recencyVals) {
        if (val === "uncalled_today") {
          recencyConds.push(`NOT (${calledTodayExpr})`);
          needsTodayBounds = true;
        } else if (val === "never_called") {
          recencyConds.push(LeadsService.SQL_NEVER_CALLED);
        } else if (val === "called_today") {
          recencyConds.push(`(${calledTodayExpr})`);
          needsTodayBounds = true;
        } else if (val === "called_7d") {
          recencyConds.push(SQL_CALLED_7D);
          needsSevenDaysAgo = true;
        } else if (val === "uncalled_7d") {
          recencyConds.push(`(NOT ${SQL_CALLED_7D})`);
          needsSevenDaysAgo = true;
        }
      }
      if (needsTodayBounds) {
        Object.assign(queryParams, LeadsService.getTodayBoundsParams("today"));
      }
      if (needsSevenDaysAgo) {
        const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
        queryParams.seven_days_ago_utc = new Date(sevenDaysAgoMs).toISOString().replace("T", " ").slice(0, 19);
        queryParams.seven_days_ago_iso = new Date(sevenDaysAgoMs).toISOString();
      }
      if (recencyConds.length > 0) {
        conditions.push(`(${recencyConds.join(" OR ")})`);
      }
    }

    // Call Volume & Connection Preset Filter
    const SQL_DIALLED_COUNT = `(SELECT COALESCE(SUM(CASE WHEN (${SQL_CALL_DIRECTION_CASE}) = 'outbound' THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = leads.id)`;
    const SQL_CONNECTED_COUNT = `(SELECT COALESCE(SUM(CASE WHEN COALESCE(cs.duration_sec, 0) >= ${MIN_CONNECTED_SEC} THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = leads.id)`;
    const rawCallVolume =
      params.call_volume && params.call_volume.length > 0
        ? params.call_volume
        : params.facets?.call_volume;
    const callVolumeVals = Array.isArray(rawCallVolume)
      ? rawCallVolume.flatMap((v) => String(v).split(",")).map((v) => v.trim()).filter(Boolean)
      : rawCallVolume
      ? String(rawCallVolume).split(",").map((v) => v.trim()).filter(Boolean)
      : [];
    if (excludeKey !== "call_volume" && callVolumeVals.length > 0) {
      const volConds: string[] = [];
      for (const preset of callVolumeVals) {
        if (preset === "dialled_1_unreceived") volConds.push(`(${SQL_DIALLED_COUNT} >= 1 AND ${SQL_CONNECTED_COUNT} = 0)`);
        else if (preset === "dialled_5_unreceived") volConds.push(`(${SQL_DIALLED_COUNT} >= 5 AND ${SQL_CONNECTED_COUNT} = 0)`);
        else if (preset === "dialled_10_received_5") volConds.push(`(${SQL_DIALLED_COUNT} >= 10 AND ${SQL_CONNECTED_COUNT} >= 5)`);
        else if (preset === "received_1_plus") volConds.push(`(${SQL_CONNECTED_COUNT} >= 1)`);
      }
      if (volConds.length > 0) {
        conditions.push(`(${volConds.join(" OR ")})`);
      }
    }

    // Custom Calling Recency (N days or date range)
    if (params.custom_recency) {
      const cr = params.custom_recency;
      if ((cr.mode === "called_within_days" || cr.mode === "uncalled_for_days") && cr.days && cr.days > 0) {
        queryParams.recency_days_offset = `-${Math.round(cr.days)} days`;
        const calledWithinExpr = `((leads.last_attempt_at IS NOT NULL AND datetime(leads.last_attempt_at, 'localtime') >= datetime('now', 'localtime', @recency_days_offset)) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id AND datetime(cl.call_timestamp, 'localtime') >= datetime('now', 'localtime', @recency_days_offset)))`;
        conditions.push(cr.mode === "called_within_days" ? calledWithinExpr : `NOT ${calledWithinExpr}`);
      } else if ((cr.mode === "called_between" || cr.mode === "uncalled_between") && (cr.from || cr.to)) {
        const fromDate = cr.from || cr.to!;
        const toDate = cr.to || cr.from!;
        queryParams.recency_from = fromDate <= toDate ? fromDate : toDate;
        queryParams.recency_to = fromDate <= toDate ? toDate : fromDate;
        const calledBetweenExpr = `((leads.last_attempt_at IS NOT NULL AND date(leads.last_attempt_at, 'localtime') BETWEEN @recency_from AND @recency_to) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id AND date(cl.call_timestamp, 'localtime') BETWEEN @recency_from AND @recency_to))`;
        conditions.push(cr.mode === "called_between" ? calledBetweenExpr : `NOT ${calledBetweenExpr}`);
      }
    }

    // Dynamic Call Count / Duration Rule Builder
    if (params.call_rules && params.call_rules.length > 0) {
      const metricExprMap: Record<string, string> = {
        total_calls: `(SELECT COUNT(*) FROM callsync_logs cl WHERE cl.lead_id = leads.id)`,
        dialled: `(SELECT COALESCE(SUM(CASE WHEN (${SQL_CALL_DIRECTION_CASE}) = 'outbound' THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = leads.id)`,
        connected: `(SELECT COALESCE(SUM(CASE WHEN COALESCE(cs.duration_sec, 0) >= ${MIN_CONNECTED_SEC} THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = leads.id)`,
        unanswered: `(SELECT COALESCE(SUM(CASE WHEN COALESCE(cs.duration_sec, 0) < ${MIN_CONNECTED_SEC} THEN 1 ELSE 0 END), 0) FROM callsync_logs cs WHERE cs.lead_id = leads.id)`,
        talk_minutes: `(SELECT ROUND(COALESCE(SUM(COALESCE(cl.duration_sec, 0)), 0) / 60.0, 1) FROM callsync_logs cl WHERE cl.lead_id = leads.id)`,
      };
      const opSqlMap: Record<string, string> = {
        gte: ">=",
        lte: "<=",
        eq: "=",
        gt: ">",
        lt: "<",
      };
      params.call_rules.forEach((rule, idx) => {
        const expr = metricExprMap[rule.metric];
        const sqlOp = opSqlMap[rule.op];
        if (!expr || !sqlOp || !Number.isFinite(Number(rule.value))) return;
        const paramKey = `call_rule_${idx}`;
        conditions.push(`${expr} ${sqlOp} @${paramKey}`);
        queryParams[paramKey] = Number(rule.value);
      });
    }

    if (params.reassigned_only) {
      conditions.push(`leads.is_reassigned = 1`);
    }

    // Dynamic Faceted Filters from JSON attributes
    if (params.facets) {
      let facetIndex = 0;
      for (const [keyName, values] of Object.entries(params.facets)) {
        if (keyName === "calling_recency" || keyName === "call_volume") continue;
        if (excludeKey === keyName || !values || values.length === 0) continue;
        const cleanKey = keyName.replace(/[^a-zA-Z0-9_]/g, "");
        if (!cleanKey) continue;
        const jsonExpr = `json_extract(leads.raw_attributes, '$.${cleanKey}')`;
        const { condition, nextIndex } = CallAnalyticsReportService.buildJsonFacetCondition(
          jsonExpr,
          values,
          "facet",
          facetIndex,
          queryParams
        );
        facetIndex = nextIndex;
        if (condition) {
          conditions.push(condition);
        }
      }
    }

    // Date Range Filters
    if (params.date_from) {
      conditions.push(`leads.created_at >= @date_from`);
      queryParams.date_from = params.date_from;
    }
    if (params.date_to) {
      conditions.push(`leads.created_at <= @date_to`);
      queryParams.date_to = params.date_to;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    return { whereClause, queryParams };
  }

  /**
   * Calculates contextual dynamic facet value counts scoped by active filters and user permissions.
   * Employs disjunctive faceted search where each facet group calculates distributions
   * across all other active filters (so options never vanish when checked).
   * Backed by user-scoped filter-keyed LRU caching for sub-10ms response times.
   */
  private static computeDynamicFacets(params: FilterParams, userScope?: UserScope): FacetGroup[] {
    const scopeTag = userScope ? (userScope.canViewAllLeads ? "all" : `user_${userScope.userId}`) : "all";
    const cacheKey = JSON.stringify({
      scope: scopeTag,
      s: params.search || "",
      st: params.status || [],
      a: params.assigned_to || [],
      c: params.campaign_id || [],
      d: params.disposition_id || [],
      cr: params.calling_recency || "",
      re: Boolean(params.reassigned_only),
      f: params.facets || {},
    });

    const now = Date.now();
    const cached = this._facetCacheMap.get(cacheKey);
    if (cached && now - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.data;
    }

    const db = getDatabase();
    const filterableMeta = db
      .prepare(
        `SELECT key_name, display_label 
         FROM lead_schema_meta 
         WHERE is_filterable = 1 AND is_visible = 1 
         ORDER BY display_order ASC`
      )
      .all() as { key_name: string; display_label: string }[];

    const facetGroups: FacetGroup[] = [];

    // Helper to generate minimal JOINs only when necessary (ensuring highest SQLite scan speeds)
    const getJoinClause = (
      whereClause: string,
      extraJoins?: { users?: boolean; campaigns?: boolean; dispositions?: boolean }
    ) => {
      let joins = "";
      if (extraJoins?.users || whereClause.includes("users.")) {
        joins += " LEFT JOIN users ON leads.assigned_to = users.id";
      }
      if (extraJoins?.campaigns || whereClause.includes("campaigns.")) {
        joins += " LEFT JOIN campaigns ON leads.campaign_id = campaigns.id";
      }
      if (extraJoins?.dispositions || whereClause.includes("dispositions.")) {
        joins += " LEFT JOIN dispositions ON leads.disposition_id = dispositions.id";
      }
      return joins;
    };

    // 1. Core Status Facet (scoped by all filters except status, strictly constrained by userScope)
    const { whereClause: statusWhere, queryParams: statusParams } = this.buildWhereClause(params, "status", userScope);
    const statusJoins = getJoinClause(statusWhere);
    const statusRows = db
      .prepare(
        `SELECT leads.status as value, COUNT(*) as count 
         FROM leads 
         ${statusJoins}
         ${statusWhere} 
         GROUP BY leads.status 
         ORDER BY count DESC`
      )
      .all(statusParams) as { value: string; count: number }[];

    const categoryRows = db
      .prepare("SELECT label, target_status FROM disposition_categories ORDER BY display_order ASC")
      .all() as { label: string; target_status: string | null }[];

    const configuredStatuses: string[] = ["New"];
    const seenStatuses = new Set<string>(configuredStatuses);
    for (const row of categoryRows) {
      const statusVal = (row.target_status || row.label)?.trim();
      if (statusVal && !seenStatuses.has(statusVal)) {
        seenStatuses.add(statusVal);
        configuredStatuses.push(statusVal);
      }
    }

    const statusMap = new Map(statusRows.map((r) => [r.value, r.count]));
    const finalStatusOptions = configuredStatuses.map((s) => ({
      value: s,
      count: statusMap.get(s) || 0,
    }));
    for (const r of statusRows) {
      if (r.value && !seenStatuses.has(r.value)) {
        seenStatuses.add(r.value);
        finalStatusOptions.push(r);
      }
    }
    facetGroups.push({
      key_name: "status",
      display_label: "Lead Status",
      options: finalStatusOptions,
    });

    // 2. Core Assignment Facet
    if (userScope && !userScope.canViewAllLeads) {
      // Counselor/Telecaller: NEVER reveal other counselors or unassigned pool!
      const myCountRow = db
        .prepare("SELECT COUNT(*) as count FROM leads WHERE assigned_to = ?")
        .get(userScope.userId) as { count: number };
      const myName = userScope.name || "Assigned to You";
      facetGroups.push({
        key_name: "assigned_to",
        display_label: "Assigned Counselor",
        options: [
          {
            value: userScope.userId,
            label: `${myName} (You)`,
            count: myCountRow ? myCountRow.count : 0,
          },
        ],
      });
    } else {
      const { whereClause: assignWhere, queryParams: assignParams } = this.buildWhereClause(params, "assigned_to", userScope);
      const assignJoins = getJoinClause(assignWhere, { users: true });
      const assignRows = db
        .prepare(
          `SELECT 
            COALESCE(users.name, 'Unassigned') as label, 
            COALESCE(leads.assigned_to, 'unassigned') as value, 
            COUNT(*) as count 
           FROM leads 
           ${assignJoins}
           ${assignWhere} 
           GROUP BY leads.assigned_to 
           ORDER BY count DESC`
        )
        .all(assignParams) as { label: string; value: string; count: number }[];

      facetGroups.push({
        key_name: "assigned_to",
        display_label: "Assigned Counselor",
        options: assignRows.map((r) => ({
          value: r.value,
          label: r.label,
          count: r.count,
        })),
      });
    }

    // 3. Campaign Facet (scoped by all filters except campaign_id, strictly constrained by userScope)
    const { whereClause: campWhere, queryParams: campParams } = this.buildWhereClause(params, "campaign_id", userScope);
    const campJoins = getJoinClause(campWhere, { campaigns: true });
    const campRows = db
      .prepare(
        `SELECT 
          COALESCE(campaigns.name, 'Unassigned Campaign') as label, 
          COALESCE(leads.campaign_id, 'unassigned') as value, 
          COUNT(*) as count 
         FROM leads 
         ${campJoins}
         ${campWhere} 
         GROUP BY leads.campaign_id 
         ORDER BY count DESC`
      )
      .all(campParams) as { label: string; value: string; count: number }[];

    facetGroups.push({
      key_name: "campaign_id",
      display_label: "Campaign / Source",
      options: campRows.map((r) => ({
        value: r.value,
        label: r.label,
        count: r.count,
      })),
    });

    // 4. Call Disposition Facet (scoped by all filters except disposition_id, strictly constrained by userScope)
    const { whereClause: dispWhere, queryParams: dispParams } = this.buildWhereClause(params, "disposition_id", userScope);
    const dispJoins = getJoinClause(dispWhere, { dispositions: true });
    const dispRows = db
      .prepare(
        `SELECT 
          COALESCE(dispositions.name, 'No Disposition Logged') as label, 
          COALESCE(leads.disposition_id, 'none') as value, 
          COUNT(*) as count 
         FROM leads 
         ${dispJoins}
         ${dispWhere} 
         GROUP BY leads.disposition_id 
         ORDER BY count DESC`
      )
      .all(dispParams) as { label: string; value: string; count: number }[];

    facetGroups.push({
      key_name: "disposition_id",
      display_label: "Call Disposition",
      options: dispRows.map((r) => ({
        value: r.value,
        label: r.label,
        count: r.count,
      })),
    });

    // 4b. Calling Recency Facet (Calculated dynamically across active filters)
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const sevenDaysAgoUtcSql = new Date(sevenDaysAgoMs).toISOString().replace("T", " ").slice(0, 19);
    const sevenDaysAgoUtcIso = new Date(sevenDaysAgoMs).toISOString();
    const SQL_CALLED_7D = `((leads.last_attempt_at IS NOT NULL AND leads.last_attempt_at >= @seven_days_ago_utc) OR EXISTS (SELECT 1 FROM callsync_logs cl WHERE cl.lead_id = leads.id AND cl.call_timestamp >= @seven_days_ago_iso))`;
    const calledTodayExpr = LeadsService.getCalledTodayExpr("facet_today");
    const todayBoundsParams = LeadsService.getTodayBoundsParams("facet_today");
    try {
      const { whereClause: recencyWhere, queryParams: recencyParams } = this.buildWhereClause(params, "calling_recency", userScope);
      const recencyJoins = getJoinClause(recencyWhere);
      const recencyStats = db.prepare(`
        SELECT 
          SUM(CASE WHEN NOT (${calledTodayExpr}) THEN 1 ELSE 0 END) as uncalled_today,
          SUM(CASE WHEN ${LeadsService.SQL_NEVER_CALLED} THEN 1 ELSE 0 END) as never_called,
          SUM(CASE WHEN (${calledTodayExpr}) THEN 1 ELSE 0 END) as called_today,
          SUM(CASE WHEN ${SQL_CALLED_7D} THEN 1 ELSE 0 END) as called_7d,
          SUM(CASE WHEN NOT ${SQL_CALLED_7D} THEN 1 ELSE 0 END) as uncalled_7d
        FROM leads
        ${recencyJoins}
        ${recencyWhere}
      `).get({
        ...recencyParams,
        ...todayBoundsParams,
        seven_days_ago_utc: sevenDaysAgoUtcSql,
        seven_days_ago_iso: sevenDaysAgoUtcIso,
      }) as any;

      facetGroups.push({
        key_name: "calling_recency",
        display_label: "Calling Recency",
        options: [
          { label: "Uncalled Today", value: "uncalled_today", count: recencyStats?.uncalled_today || 0 },
          { label: "Never Called", value: "never_called", count: recencyStats?.never_called || 0 },
          { label: "Called Today", value: "called_today", count: recencyStats?.called_today || 0 },
          { label: "Called Last 7 Days", value: "called_7d", count: recencyStats?.called_7d || 0 },
          { label: "Uncalled 7+ Days", value: "uncalled_7d", count: recencyStats?.uncalled_7d || 0 },
        ],
      });
    } catch (recErr) {
      console.error("Failed to compute calling_recency facet:", recErr);
    }

    // 4c. Call Volume & Connection Facet (Single-pass GROUP BY lead_id aggregation)
    try {
      const { whereClause: volWhere, queryParams: volParams } = this.buildWhereClause(params, "call_volume", userScope);
      const clAggSubquery = `
        SELECT
          cs.lead_id,
          SUM(CASE WHEN (${SQL_CALL_DIRECTION_CASE}) = 'outbound' THEN 1 ELSE 0 END) as dialled,
          SUM(CASE WHEN COALESCE(cs.duration_sec, 0) >= ${MIN_CONNECTED_SEC} THEN 1 ELSE 0 END) as connected
        FROM callsync_logs cs
        WHERE cs.lead_id IS NOT NULL
        GROUP BY cs.lead_id
      `;
      let volStats: any;
      if (!volWhere) {
        volStats = db.prepare(`
          SELECT
            SUM(CASE WHEN dialled >= 1 AND connected = 0 THEN 1 ELSE 0 END) as dialled_1_unreceived,
            SUM(CASE WHEN dialled >= 5 AND connected = 0 THEN 1 ELSE 0 END) as dialled_5_unreceived,
            SUM(CASE WHEN dialled >= 10 AND connected >= 5 THEN 1 ELSE 0 END) as dialled_10_received_5,
            SUM(CASE WHEN connected >= 1 THEN 1 ELSE 0 END) as received_1_plus
          FROM (${clAggSubquery})
        `).get();
      } else {
        const volJoins = getJoinClause(volWhere);
        volStats = db.prepare(`
          SELECT
            SUM(CASE WHEN COALESCE(cl_agg.dialled, 0) >= 1 AND COALESCE(cl_agg.connected, 0) = 0 THEN 1 ELSE 0 END) as dialled_1_unreceived,
            SUM(CASE WHEN COALESCE(cl_agg.dialled, 0) >= 5 AND COALESCE(cl_agg.connected, 0) = 0 THEN 1 ELSE 0 END) as dialled_5_unreceived,
            SUM(CASE WHEN COALESCE(cl_agg.dialled, 0) >= 10 AND COALESCE(cl_agg.connected, 0) >= 5 THEN 1 ELSE 0 END) as dialled_10_received_5,
            SUM(CASE WHEN COALESCE(cl_agg.connected, 0) >= 1 THEN 1 ELSE 0 END) as received_1_plus
          FROM leads
          ${volJoins}
          LEFT JOIN (${clAggSubquery}) cl_agg ON cl_agg.lead_id = leads.id
          ${volWhere}
        `).get(volParams);
      }

      facetGroups.push({
        key_name: "call_volume",
        display_label: "Call Volume & Connection",
        options: [
          { label: "Dialled 1+, Never Received", value: "dialled_1_unreceived", count: volStats?.dialled_1_unreceived || 0 },
          { label: "Dialled 5+, Never Received", value: "dialled_5_unreceived", count: volStats?.dialled_5_unreceived || 0 },
          { label: "Dialled 10+, Received 5+", value: "dialled_10_received_5", count: volStats?.dialled_10_received_5 || 0 },
          { label: "Received 1+ Calls", value: "received_1_plus", count: volStats?.received_1_plus || 0 },
        ],
      });
    } catch (volErr) {
      console.error("Failed to compute call_volume facet:", volErr);
    }

    // 5. Dynamic Schema Attribute Facets (scoped by all filters except the current attribute, strictly constrained by userScope)
    for (const meta of filterableMeta) {
      const cleanKey = meta.key_name.replace(/[^a-zA-Z0-9_]/g, "");
      if (!cleanKey) continue;
      const { whereClause: metaWhere, queryParams: metaParams } = this.buildWhereClause(params, meta.key_name, userScope);
      const metaJoins = getJoinClause(metaWhere);
      const jsonExpr = `json_extract(leads.raw_attributes, '$.${cleanKey}')`;
      const facetQuery = `
        SELECT 
          ${jsonExpr} as value,
          COUNT(*) as count
        FROM leads
        ${metaJoins}
        ${metaWhere}
        GROUP BY ${jsonExpr}
        ORDER BY count DESC
        LIMIT 20000
      `;
      try {
        const rawRows = db.prepare(facetQuery).all(metaParams) as { value: any; count: number }[];
        if (rawRows.length > 0) {
          const merged = new Map<string, number>();
          for (const r of rawRows) {
            const rawStr = r.value === null || r.value === undefined ? "" : String(r.value).trim();
            const keyVal = rawStr === "" ? "__empty__" : rawStr;
            merged.set(keyVal, (merged.get(keyVal) || 0) + (r.count || 0));
          }
          const rows = Array.from(merged.entries())
            .map(([value, count]) => ({ value, count }))
            .sort((a, b) => b.count - a.count);
          const options = rows.map((r) => {
            const val = String(r.value);
            return val === "__empty__"
              ? { value: "__empty__", label: "Empty / No Value", count: r.count }
              : { value: val, label: val, count: r.count };
          });
          facetGroups.push({
            key_name: meta.key_name,
            display_label: meta.display_label,
            options,
          });
        }
      } catch (err) {
        console.error(`Facet query failed for ${cleanKey}:`, err);
      }
    }

    if (this._facetCacheMap.size > 200) {
      this._facetCacheMap.clear();
    }
    this._facetCacheMap.set(cacheKey, { data: facetGroups, timestamp: now });
    return facetGroups;
  }

  /**
   * Retrieves an array of matching lead IDs for a filtered cohort without fetching full lead records.
   */
  static getTargetLeadIds(filterParams: FilterParams = {}, limit?: number): number[] {
    const db = getDatabase();
    const { whereClause, queryParams } = this.buildWhereClause(filterParams);
    const limitClause = limit ? `LIMIT ${Math.max(1, limit)}` : "";

    const sql = `
      SELECT leads.id 
      FROM leads 
      LEFT JOIN users ON leads.assigned_to = users.id 
      LEFT JOIN campaigns ON leads.campaign_id = campaigns.id 
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id 
      ${whereClause} 
      ORDER BY leads.id ASC 
      ${limitClause}
    `;
    const rows = db.prepare(sql).all(queryParams) as { id: number }[];
    return rows.map((r) => r.id);
  }

  private static applyReassignmentHandoff(db: any, leadId: number, newUserId: string | null) {
    return AssignmentBatchService.applyReassignmentHandoff(db, leadId, newUserId);
  }

  static bulkAssign(
    request: BulkAssignRequest,
    currentUser?: User | null
  ): { affectedCount: number; skippedLockedCount?: number; counselorTally?: Record<string, number>; message: string } {
    return AssignmentBatchService.bulkAssign(request, currentUser);
  }

  static buildFilterSummary(filterParams?: FilterParams): string {
    return AssignmentBatchService.buildFilterSummary(filterParams);
  }

  static claimUnassignedLeads(
    userId: string,
    count: number = 25,
    currentUser?: User | null
  ): { claimedCount: number; leadIds?: number[]; batchName?: string; remainingInFilter?: number; message: string } {
    return AssignmentBatchService.claimUnassignedLeads(userId, count, currentUser);
  }

  static getAssignmentReports(): AssignmentBatchSummary[] {
    return AssignmentBatchService.getAssignmentReports();
  }

  /**
   * Bulk updates status of selected/filtered leads.
   */
  static bulkUpdateStatus(
    leadIds: number[],
    newStatus: string,
    applyToAllFiltered?: boolean,
    filterParams?: FilterParams
  ): number {
    const db = getDatabase();
    let targetIds = leadIds;

    if (applyToAllFiltered && filterParams) {
      const { whereClause, queryParams } = this.buildWhereClause(filterParams);
      const rows = db.prepare(`
        SELECT leads.id 
        FROM leads 
        LEFT JOIN users ON leads.assigned_to = users.id 
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id 
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id 
        ${whereClause}
      `).all(queryParams) as { id: number }[];
      targetIds = rows.map((r) => r.id);
    }

    if (targetIds.length === 0) return 0;

    const updateStmt = db.prepare(`UPDATE leads SET status = @status, updated_at = CURRENT_TIMESTAMP WHERE id = @id`);
    const insertStatusActivity = db.prepare(`
      INSERT INTO lead_activities (lead_id, activity_type, title, description, old_value, new_value, performed_by_name)
      VALUES (?, 'stage_change', ?, ?, NULL, ?, 'Admin')
    `);

    const tx = db.transaction(() => {
      for (const id of targetIds) {
        updateStmt.run({ id, status: newStatus });
        insertStatusActivity.run(
          id,
          `Lifecycle Stage Changed: ${newStatus}`,
          `Status updated to "${newStatus}" via bulk status action`,
          newStatus
        );
      }
      db.prepare(`
        INSERT INTO activity_logs (action_type, description, affected_count)
        VALUES ('status_update', 'Updated status to ' || @status || ' for ' || @count || ' leads', @count)
      `).run({ status: newStatus, count: targetIds.length });
    });

    tx();
    this.invalidateCache();
    return targetIds.length;
  }

  /**
   * Admin bulk edit for any dynamic schema field (raw_attributes JSON) or safe core field.
   */
  static bulkUpdateField(
    leadIds: number[],
    fieldKey: string,
    rawValue: string | number | null,
    applyToAllFiltered?: boolean,
    filterParams?: FilterParams,
    performedByName = "Admin"
  ): number {
    const db = getDatabase();
    const cleanKey = String(fieldKey || "").replace(/[^a-zA-Z0-9_]/g, "");
    if (!cleanKey) throw new Error("Invalid field key");

    let targetIds = leadIds;
    if (applyToAllFiltered && filterParams) {
      const { whereClause, queryParams } = this.buildWhereClause(filterParams);
      const rows = db.prepare(`
        SELECT leads.id
        FROM leads
        LEFT JOIN users ON leads.assigned_to = users.id
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
        ${whereClause}
      `).all(queryParams) as { id: number }[];
      targetIds = rows.map((r) => r.id);
    }

    if (targetIds.length === 0) return 0;

    const isClear = rawValue === null || rawValue === "";
    const coreTextColumns = new Set(["email", "name"]);
    const isCoreColumn = coreTextColumns.has(cleanKey);

    let normalizedVal: string | number | null = isClear ? null : String(rawValue).trim();
    if (!isClear && cleanKey === "score") {
      const n = Number(rawValue);
      normalizedVal = Number.isFinite(n) ? n : 0;
    }

    const jsonPath = `$.${cleanKey}`;
    const updateCoreStmt = isCoreColumn
      ? db.prepare(`UPDATE leads SET ${cleanKey} = @val, updated_at = CURRENT_TIMESTAMP WHERE id = @id`)
      : null;
    const updateJsonStmt = !isCoreColumn
      ? isClear
        ? db.prepare(`UPDATE leads SET raw_attributes = json_remove(COALESCE(raw_attributes, '{}'), @jsonPath), updated_at = CURRENT_TIMESTAMP WHERE id = @id`)
        : db.prepare(`UPDATE leads SET raw_attributes = json_set(COALESCE(raw_attributes, '{}'), @jsonPath, @val), updated_at = CURRENT_TIMESTAMP WHERE id = @id`)
      : null;

    const insertActivity = db.prepare(`
      INSERT INTO lead_activities (lead_id, activity_type, title, description, old_value, new_value, performed_by_name)
      VALUES (?, 'field_edit', ?, ?, NULL, ?, ?)
    `);

    const displayVal = isClear ? "(cleared)" : String(normalizedVal);

    const tx = db.transaction(() => {
      for (const id of targetIds) {
        if (updateCoreStmt) {
          updateCoreStmt.run({ id, val: normalizedVal });
        } else if (updateJsonStmt) {
          if (isClear) {
            updateJsonStmt.run({ id, jsonPath });
          } else {
            updateJsonStmt.run({ id, jsonPath, val: normalizedVal });
          }
        }
        insertActivity.run(
          id,
          `Bulk Field Updated: ${cleanKey}`,
          `${cleanKey} set to "${displayVal}" via admin bulk edit`,
          displayVal,
          performedByName
        );
      }

      db.prepare(`
        INSERT INTO activity_logs (action_type, description, affected_count)
        VALUES ('bulk_field_update', 'Bulk updated ' || @field || ' to ' || @val || ' for ' || @count || ' leads', @count)
      `).run({ field: cleanKey, val: displayVal, count: targetIds.length });
    });

    tx();
    this.invalidateCache(true);
    return targetIds.length;
  }

  /**
   * Bulk deletes selected/filtered leads.
   */
  static bulkDelete(
    leadIds: number[],
    applyToAllFiltered?: boolean,
    filterParams?: FilterParams
  ): number {
    const db = getDatabase();
    let targetIds = leadIds;

    if (applyToAllFiltered && filterParams) {
      const { whereClause, queryParams } = this.buildWhereClause(filterParams);
      const rows = db.prepare(`
        SELECT leads.id 
        FROM leads 
        LEFT JOIN users ON leads.assigned_to = users.id 
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id 
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id 
        ${whereClause}
      `).all(queryParams) as { id: number }[];
      targetIds = rows.map((r) => r.id);
    }

    if (targetIds.length === 0) return 0;

    const deleteStmt = db.prepare(`DELETE FROM leads WHERE id = @id`);
    const tx = db.transaction(() => {
      for (const id of targetIds) {
        deleteStmt.run({ id });
      }
      db.prepare(`
        INSERT INTO activity_logs (action_type, description, affected_count)
        VALUES ('bulk_delete', 'Deleted ' || @count || ' leads', @count)
      `).run({ count: targetIds.length });
    });

    tx();
    this.invalidateCache(true);
    return targetIds.length;
  }

  /**
   * High-speed bulk CSV lead ingestion engine with custom field mapping:
   * supports campaign attribution, custom/dynamic column mapping, and intelligent phone deduplication!
   */
  static importLeads(
    records: Record<string, any>[],
    sourceName = "Batch Upload",
    campaignId?: string,
    skipDuplicates = false,
    fieldMapping?: Record<string, string>,
    defaultStatus = "New",
    duplicateMode?: "skip" | "merge" | "allow"
  ): {
    importedCount: number;
    skippedDuplicates: number;
    mergedCount: number;
    rejectedCount: number;
    rejectedRows: Array<{ rowNumber: number; name: string; rawPhone: string; reason: string }>;
    duplicateRows: Array<{ rowNumber: number; name: string; phone: string; existingLeadCode: string; matchedVia: string }>;
    newHeadersFound: string[];
  } {
    const db = getDatabase();
    if (!records || records.length === 0) {
      return {
        importedCount: 0,
        skippedDuplicates: 0,
        mergedCount: 0,
        rejectedCount: 0,
        rejectedRows: [],
        duplicateRows: [],
        newHeadersFound: [],
      };
    }

    const effectiveDupMode: "skip" | "merge" | "allow" =
      duplicateMode || (skipDuplicates ? "skip" : "allow");

    const existingMeta = db
      .prepare("SELECT key_name, display_label, is_filterable FROM lead_schema_meta")
      .all() as { key_name: string; display_label: string; is_filterable: number }[];
    const existingSet = new Set(existingMeta.map((m) => m.key_name.toLowerCase()));
    const keyAliasMap = new Map<string, string>();
    for (const m of existingMeta) {
      keyAliasMap.set(m.key_name.toLowerCase(), m.key_name);
    }
    for (const m of existingMeta) {
      const label = String(m.display_label || "").trim().toLowerCase();
      const slug = label.replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
      if (label && !keyAliasMap.has(label)) keyAliasMap.set(label, m.key_name);
      if (slug && !keyAliasMap.has(slug)) keyAliasMap.set(slug, m.key_name);
    }
    const resolveCanonicalKey = (rawKey: string): string => {
      const lower = String(rawKey || "").trim().toLowerCase();
      const slug = lower.replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
      return keyAliasMap.get(lower) || keyAliasMap.get(slug) || slug;
    };

    const standardFields = new Set(["name", "phone", "email", "status", "assigned_to", "campaign_id", "__skip__"]);
    const newHeadersFound: string[] = [];

    const insertMeta = db.prepare(`
      INSERT INTO lead_schema_meta (id, key_name, display_label, data_type, is_filterable, filter_type, is_visible, display_order)
      VALUES (@id, @key_name, @display_label, 'string', 1, 'faceted', 1, @display_order)
    `);

    let nextOrder = (db.prepare("SELECT MAX(display_order) as m FROM lead_schema_meta").get() as any)?.m || 10;

    // 1. Discover target attributes from fieldMapping OR discovered keys
    const metaTx = db.transaction(() => {
      if (fieldMapping && Object.keys(fieldMapping).length > 0) {
        for (const targetKey of Object.values(fieldMapping)) {
          const cleanKey = resolveCanonicalKey(targetKey);
          if (!existingSet.has(cleanKey.toLowerCase()) && !standardFields.has(cleanKey) && cleanKey.length > 0 && cleanKey !== "__skip__") {
            const displayLabel = cleanKey
              .split("_")
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(" ");

            insertMeta.run({
              id: `meta_${cleanKey}_${Date.now()}`,
              key_name: cleanKey,
              display_label: displayLabel,
              display_order: ++nextOrder,
            });
            newHeadersFound.push(cleanKey);
            existingSet.add(cleanKey.toLowerCase());
            keyAliasMap.set(cleanKey.toLowerCase(), cleanKey);
          }
        }
      } else {
        const discoveredKeys = new Set<string>();
        records.forEach((row) => {
          Object.keys(row).forEach((k) => discoveredKeys.add(resolveCanonicalKey(k)));
        });
        for (const key of discoveredKeys) {
          if (!existingSet.has(key.toLowerCase()) && !standardFields.has(key) && key.length > 0) {
            const displayLabel = key
              .split("_")
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(" ");

            insertMeta.run({
              id: `meta_${key}_${Date.now()}`,
              key_name: key,
              display_label: displayLabel,
              display_order: ++nextOrder,
            });
            newHeadersFound.push(key);
            existingSet.add(key.toLowerCase());
            keyAliasMap.set(key.toLowerCase(), key);
          }
        }
      }
    });
    metaTx();

    // Immediately create expression indexes for any newly discovered headers
    for (const newKey of newHeadersFound) {
      ensureSchemaAttributeIndex(db, newKey);
    }

    // Load canonical value casing map per filterable attribute so new uploads never split existing facets
    const canonicalValuesByKey = new Map<string, Map<string, string>>();
    for (const m of existingMeta) {
      if (Number(m.is_filterable) !== 1) continue;
      const safeKey = String(m.key_name || "").replace(/[^a-zA-Z0-9_]/g, "");
      if (!safeKey) continue;
      try {
        const rows = db
          .prepare(
            `SELECT json_extract(raw_attributes, '$.${safeKey}') as val, COUNT(*) as c
             FROM leads
             WHERE json_extract(raw_attributes, '$.${safeKey}') IS NOT NULL
             GROUP BY json_extract(raw_attributes, '$.${safeKey}')
             ORDER BY c DESC
             LIMIT 20000`
          )
          .all() as { val: any; c: number }[];
        const valMap = new Map<string, string>();
        for (const r of rows) {
          if (r.val === null || r.val === undefined) continue;
          const trimmed = String(r.val).trim();
          if (!trimmed) continue;
          const lower = trimmed.toLowerCase();
          if (!valMap.has(lower)) valMap.set(lower, trimmed);
        }
        if (valMap.size > 0) canonicalValuesByKey.set(m.key_name, valMap);
      } catch {
        // non-blocking if index/field not yet populated
      }
    }
    const normalizeAttrValue = (keyName: string, rawVal: string): string => {
      const trimmed = rawVal.trim();
      const map = canonicalValuesByKey.get(keyName);
      if (!map) return trimmed;
      return map.get(trimmed.toLowerCase()) || trimmed;
    };

    // 2. Batch insert leads with E.164 phone validation, multi-contact deduplication, and campaign attribution
    const insertLead = db.prepare(`
      INSERT INTO leads (lead_code, name, phone, phone_digits, email, status, campaign_id, raw_attributes)
      VALUES (@lead_code, @name, @phone, @phone_digits, @email, @status, @campaign_id, @raw_attributes)
    `);

    const updateLeadMerge = db.prepare(`
      UPDATE leads
      SET name = COALESCE(NULLIF(TRIM(name), ''), @name),
          email = COALESCE(NULLIF(TRIM(email), ''), @email),
          raw_attributes = @raw_attributes,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = @id
    `);

    const insertCreatedActivity = db.prepare(`
      INSERT INTO lead_activities (lead_id, activity_type, title, description, old_value, new_value, metadata, performed_by_name)
      VALUES (@lead_id, @activity_type, @title, @description, NULL, @new_value, @metadata, 'System')
    `);

    let importedCount = 0;
    let skippedDuplicates = 0;
    let mergedCount = 0;
    let rejectedCount = 0;
    const rejectedRows: Array<{ rowNumber: number; name: string; rawPhone: string; reason: string }> = [];
    const duplicateRows: Array<{ rowNumber: number; name: string; phone: string; existingLeadCode: string; matchedVia: string }> = [];
    const currentMaxId = (db.prepare("SELECT MAX(id) as maxId FROM leads").get() as any)?.maxId || 0;

    // Index existing leads by normalized digits across BOTH primary phone AND secondary/guardian contacts
    type ExistingLeadHit = {
      id: number;
      lead_code: string;
      matchedVia: "primary" | "secondary_contact";
      contactLabel?: string;
    };
    const existingPhoneIndex = new Map<string, ExistingLeadHit>();

    if (effectiveDupMode !== "allow") {
      const rows = db
        .prepare("SELECT id, lead_code, phone, alternate_contacts, raw_attributes FROM leads")
        .all() as {
          id: number;
          lead_code: string;
          phone: string | null;
          alternate_contacts: string | null;
          raw_attributes: string | null;
        }[];

      for (const r of rows) {
        if (r.phone) {
          const pNorm = normalizeAndValidatePhone(r.phone);
          const key = pNorm.valid ? pNorm.local10 : normalizePhoneNumber(r.phone);
          if (key.length >= 7 && !existingPhoneIndex.has(key)) {
            existingPhoneIndex.set(key, { id: r.id, lead_code: r.lead_code, matchedVia: "primary" });
          }
        }
        if (r.alternate_contacts) {
          try {
            const alts = JSON.parse(r.alternate_contacts);
            if (Array.isArray(alts)) {
              for (const c of alts) {
                if (!c?.phone) continue;
                const cNorm = normalizeAndValidatePhone(c.phone);
                const key = cNorm.valid ? cNorm.local10 : normalizePhoneNumber(c.phone);
                if (key.length >= 7 && !existingPhoneIndex.has(key)) {
                  existingPhoneIndex.set(key, {
                    id: r.id,
                    lead_code: r.lead_code,
                    matchedVia: "secondary_contact",
                    contactLabel: c.label || "Guardian/Alternate",
                  });
                }
              }
            }
          } catch {
            // ignore
          }
        }
        if (r.raw_attributes) {
          try {
            const attrs = JSON.parse(r.raw_attributes);
            for (const [k, v] of Object.entries(attrs || {})) {
              if (!v || !PHONE_KEY_REGEX.test(k)) continue;
              const vNorm = normalizeAndValidatePhone(String(v));
              const key = vNorm.valid ? vNorm.local10 : normalizePhoneNumber(String(v));
              if (key.length >= 7 && !existingPhoneIndex.has(key)) {
                existingPhoneIndex.set(key, {
                  id: r.id,
                  lead_code: r.lead_code,
                  matchedVia: "secondary_contact",
                  contactLabel: k,
                });
              }
            }
          } catch {
            // ignore
          }
        }
      }
    }

    const hasMapping = Boolean(fieldMapping && Object.keys(fieldMapping).length > 0);

    const batchInsert = db.transaction((rows: Record<string, any>[]) => {
      let codeIndex = currentMaxId + 1;
      let rowNum = 0;
      for (const row of rows) {
        rowNum++;
        let name: string | null = null;
        let phone: string | null = null;
        let email: string | null = null;
        let status: string = defaultStatus || "New";
        let rowCampaignId: string | null = campaignId || null;
        const rawAttributes: Record<string, any> = {};

        if (hasMapping) {
          for (const [csvCol, rawVal] of Object.entries(row)) {
            const targetKey = fieldMapping![csvCol];
            if (!targetKey || targetKey === "__skip__") continue;
            const valStr = rawVal !== undefined && rawVal !== null ? String(rawVal).trim() : "";
            if (!valStr) continue;

            const cleanTarget = resolveCanonicalKey(targetKey);

            if (cleanTarget === "name" || cleanTarget === "student_name") {
              name = valStr;
            } else if (cleanTarget === "phone" || cleanTarget === "mobile" || cleanTarget === "contact") {
              phone = valStr;
            } else if (cleanTarget === "email") {
              email = valStr;
            } else if (cleanTarget === "status") {
              status = valStr;
            } else if (cleanTarget === "campaign_id") {
              rowCampaignId = valStr;
            } else {
              rawAttributes[cleanTarget] = normalizeAttrValue(cleanTarget, valStr);
            }
          }
        } else {
          name = row.name || row.student_name || row.full_name || null;
          phone = row.phone || row.mobile || row.contact || row.number || null;
          email = row.email || row.student_email || null;
          status = row.status || defaultStatus || "New";

          for (const [k, v] of Object.entries(row)) {
            const cleanK = resolveCanonicalKey(k);
            if (!["name", "student_name", "full_name", "phone", "mobile", "contact", "number", "email", "status", "campaign_id", "campaign"].includes(cleanK)) {
              if (v !== undefined && v !== null && String(v).trim() !== "") {
                rawAttributes[cleanK] = normalizeAttrValue(cleanK, String(v));
              }
            }
          }
        }

        // Strict E.164 normalization & validation
        const phoneCheck = normalizeAndValidatePhone(phone, getDefaultCountryCode());
        if (!phoneCheck.valid) {
          rejectedCount++;
          if (rejectedRows.length < 100) {
            rejectedRows.push({
              rowNumber: rowNum,
              name: name || "Unnamed",
              rawPhone: String(phone || ""),
              reason: phoneCheck.error || "Invalid phone number",
            });
          }
          continue;
        }
        const canonicalPhone = phoneCheck.e164;
        const canonicalDigits = phoneCheck.digits;

        // Check for duplicate phone across primary & secondary contacts
        if (effectiveDupMode !== "allow") {
          const hit = existingPhoneIndex.get(phoneCheck.local10);
          if (hit) {
            if (effectiveDupMode === "merge") {
              const targetRow = db
                .prepare("SELECT raw_attributes FROM leads WHERE id = ?")
                .get(hit.id) as { raw_attributes: string | null } | undefined;
              let mergedAttrs: Record<string, any> = {};
              try {
                mergedAttrs = targetRow?.raw_attributes ? JSON.parse(targetRow.raw_attributes) : {};
              } catch {
                mergedAttrs = {};
              }
              let addedFields = 0;
              for (const [k, v] of Object.entries(rawAttributes)) {
                if (mergedAttrs[k] === undefined || mergedAttrs[k] === null || String(mergedAttrs[k]).trim() === "") {
                  mergedAttrs[k] = v;
                  addedFields++;
                }
              }
              updateLeadMerge.run({
                id: hit.id,
                name,
                email,
                raw_attributes: JSON.stringify(mergedAttrs),
              });
              insertCreatedActivity.run({
                lead_id: hit.id,
                activity_type: "field_update",
                title: "Lead Merged via Import",
                description: `Matched via ${hit.matchedVia === "secondary_contact" ? `Secondary Contact (${hit.contactLabel || "Guardian"})` : "Primary Phone"} from ${sourceName}; merged ${addedFields} missing attributes.`,
                new_value: sourceName,
                metadata: JSON.stringify({ matchedVia: hit.matchedVia, sourceName, addedFields }),
              });
              mergedCount++;
              continue;
            } else {
              skippedDuplicates++;
              if (duplicateRows.length < 100) {
                duplicateRows.push({
                  rowNumber: rowNum,
                  name: name || "Unnamed",
                  phone: canonicalPhone,
                  existingLeadCode: hit.lead_code,
                  matchedVia:
                    hit.matchedVia === "secondary_contact"
                      ? `Secondary (${hit.contactLabel || "Guardian"})`
                      : "Primary",
                });
              }
              continue;
            }
          }
          existingPhoneIndex.set(phoneCheck.local10, {
            id: -1,
            lead_code: `LD-${String(codeIndex).padStart(6, "0")}`,
            matchedVia: "primary",
          });
        }

        const leadCode = `LD-${String(codeIndex++).padStart(6, "0")}`;

        const leadRes = insertLead.run({
          lead_code: leadCode,
          name,
          phone: canonicalPhone,
          phone_digits: canonicalDigits,
          email,
          status,
          campaign_id: rowCampaignId,
          raw_attributes: JSON.stringify(rawAttributes),
        });
        const newLeadId = Number(leadRes.lastInsertRowid);
        insertCreatedActivity.run({
          lead_id: newLeadId,
          activity_type: "created",
          title: "Lead Ingested / Created",
          description: `Acquired via ${sourceName}${rowCampaignId ? ` (${rowCampaignId})` : ""}`,
          new_value: status,
          metadata: JSON.stringify({ lead_code: leadCode, campaign_id: rowCampaignId }),
        });
        importedCount++;
      }

      this.logActivity(
        "IMPORT",
        `Imported ${importedCount} leads from ${sourceName}${campaignId ? ` (${campaignId})` : ""}${mergedCount > 0 ? ` [${mergedCount} merged]` : ""}${skippedDuplicates > 0 ? ` [${skippedDuplicates} duplicates skipped]` : ""}${rejectedCount > 0 ? ` [${rejectedCount} invalid rejected]` : ""}`,
        importedCount,
        JSON.stringify({ newHeaders: newHeadersFound, skippedDuplicates, mergedCount, rejectedCount }),
        "Admin"
      );
    });

    batchInsert(records);
    if (importedCount >= 500) {
      try {
        db.pragma("optimize");
      } catch {
        // non-blocking
      }
    }
    if (importedCount > 0 || mergedCount > 0) {
      try {
        CallSyncService.relinkUnmatchedCalls();
      } catch {
        // non-blocking
      }
    }
    this.invalidateCache(true);
    return {
      importedCount,
      skippedDuplicates,
      mergedCount,
      rejectedCount,
      rejectedRows,
      duplicateRows,
      newHeadersFound,
    };
  }

  /**
   * Generates realistic Indian student leads for high-volume stress testing.
   */
  static generateSampleLeads(count: number): number {
    const firstNames = ["Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan", "Krishna", "Ishaan", "Diya", "Saanvi", "Aanya", "Aadhya", "Pari", "Ananya", "Riya", "Myra", "Avani", "Meera", "Kavya", "Aryan", "Rohan", "Tanvi", "Pranav", "Nikhil", "Shreya", "Neha"];
    const lastNames = ["Sharma", "Verma", "Gupta", "Malhotra", "Mehta", "Patel", "Reddy", "Singh", "Nair", "Rao", "Iyer", "Chopra", "Bose", "Das", "Sengupta", "Kulkarni", "Deshmukh", "Joshi", "Agarwal", "Bansal", "Mishra", "Pandey"];
    const schools = [
      "Delhi Public School, R.K. Puram",
      "St. Xavier's Collegiate School",
      "The Mother's International School",
      "National Public School, Indiranagar",
      "Bombay Scottish School, Mahim",
      "Modern School, Barakhamba Road",
      "DAV Public School, Sector 14",
      "Amity International School",
      "Bishop Cotton Boys' School",
      "Kendriya Vidyalaya No. 1",
      "Ryan International School",
      "Don Bosco High School",
      "City Montessori School, Lucknow",
      "Heritage Experiential Learning School",
    ];
    const streams = ["Science (PCM)", "Science (PCB)", "Commerce with Maths", "Commerce without Maths", "Humanities / Arts", "Computer Science"];
    const boards = ["CBSE", "ICSE / ISC", "State Board", "IB (International Baccalaureate)", "Cambridge (IGCSE)"];
    const cities = ["Delhi NCR", "Mumbai", "Bengaluru", "Kolkata", "Hyderabad", "Pune", "Chennai", "Kota", "Jaipur", "Ahmedabad", "Lucknow", "Chandigarh", "Patna"];
    const preferredBranches = ["B.Tech Computer Science", "B.Tech AI & Data Science", "B.Tech Electronics", "MBBS / Pre-Med", "B.Com (Honours)", "BBA Finance", "BA Economics", "B.Des Product Design", "Law (BA LLB)"];

    const sampleRecords: Record<string, any>[] = [];

    for (let i = 0; i < count; i++) {
      const fName = firstNames[Math.floor(Math.random() * firstNames.length)];
      const lName = lastNames[Math.floor(Math.random() * lastNames.length)];
      const school = schools[Math.floor(Math.random() * schools.length)];
      const stream = streams[Math.floor(Math.random() * streams.length)];
      const board = boards[Math.floor(Math.random() * boards.length)];
      const city = cities[Math.floor(Math.random() * cities.length)];
      const branch = preferredBranches[Math.floor(Math.random() * preferredBranches.length)];
      
      const scoreNum = (68 + Math.random() * 30).toFixed(1);
      const score = `${scoreNum}%`;
      const phone = `+91 ${9000000000 + Math.floor(Math.random() * 999999999)}`;
      const parentPhone = `+91 ${8000000000 + Math.floor(Math.random() * 999999999)}`;
      const email = `${fName.toLowerCase()}.${lName.toLowerCase()}${Math.floor(Math.random() * 900) + 100}@gmail.com`;

      const record: Record<string, any> = {
        name: `${fName} ${lName}`,
        phone,
        email,
        school,
        stream,
        board,
        city,
        score,
        preferred_branch: branch,
        parent_phone: parentPhone,
      };

      // Occasionally add random unexpected dynamic headers to simulate varied imports
      if (i % 5 === 0) {
        record["jee_percentile"] = (75 + Math.random() * 24.9).toFixed(2);
      }
      if (i % 7 === 0) {
        record["hostel_required"] = Math.random() > 0.5 ? "Yes" : "No";
      }
      if (i % 11 === 0) {
        record["scholarship_eligible"] = Math.random() > 0.6 ? "Tier 1" : "Tier 2";
      }

      sampleRecords.push(record);
    }

    const { importedCount } = this.importLeads(sampleRecords, `Synthetic Generator (${count} leads)`);
    return importedCount;
  }

  /**
   * Retrieves registered dynamic schema headers.
   * Usage counts (9x json_extract scans) are only computed when includeCounts=true (Schema Studio) and cached for 10m.
   */
  static getSchemaMeta(includeCounts = false): SchemaMeta[] {
    const db = getDatabase();
    const headers = db
      .prepare(`SELECT * FROM lead_schema_meta ORDER BY display_order ASC`)
      .all() as SchemaMeta[];

    if (!includeCounts) {
      return headers.map((h) => ({ ...h, lead_count: 0 }));
    }

    const now = Date.now();
    if (
      LeadsService._schemaCountsCache &&
      now - LeadsService._schemaCountsCache.timestamp < LeadsService.SCHEMA_COUNTS_TTL_MS
    ) {
      const cached = LeadsService._schemaCountsCache.data;
      return headers.map((h) => ({ ...h, lead_count: cached.get(h.key_name) ?? 0 }));
    }

    const countsMap = new Map<string, number>();
    const result = headers.map((h) => {
      const cleanKey = h.key_name.replace(/[^a-zA-Z0-9_]/g, "");
      let leadCount = 0;
      try {
        const countRow = db
          .prepare(
            `SELECT COUNT(*) as c 
             FROM leads 
             WHERE json_extract(raw_attributes, '$.' || '${cleanKey}') IS NOT NULL 
               AND json_extract(raw_attributes, '$.' || '${cleanKey}') != ''`
          )
          .get() as { c: number };
        leadCount = countRow?.c || 0;
      } catch {
        leadCount = 0;
      }
      countsMap.set(h.key_name, leadCount);
      return {
        ...h,
        lead_count: leadCount,
      };
    });

    LeadsService._schemaCountsCache = { data: countsMap, timestamp: now };
    return result;
  }

  /**
   * Creates a new dynamic schema header.
   */
  static createSchemaMeta(data: {
    key_name: string;
    display_label: string;
    data_type?: 'string' | 'number' | 'date' | 'boolean';
    is_filterable?: number | boolean;
    filter_type?: 'faceted' | 'range' | 'search';
    is_visible?: number | boolean;
    display_order?: number;
    icon?: string | null;
  }): SchemaMeta {
    const db = getDatabase();
    const cleanKey = data.key_name.toLowerCase().trim().replace(/[^a-z0-9_]/g, "_");
    if (!cleanKey) {
      throw new Error("Invalid key name");
    }

    const existing = db
      .prepare("SELECT key_name FROM lead_schema_meta WHERE key_name = ?")
      .get(cleanKey);
    if (existing) {
      throw new Error(`A field with key "${cleanKey}" already exists.`);
    }

    const maxOrderRow = db.prepare("SELECT MAX(display_order) as m FROM lead_schema_meta").get() as any;
    const display_order = data.display_order ?? (maxOrderRow?.m || 0) + 1;
    const id = `meta_${cleanKey}_${Date.now()}`;
    const dataType = data.data_type || "string";
    const isFilterable = data.is_filterable !== undefined ? (data.is_filterable ? 1 : 0) : 1;
    const filterType = data.filter_type || (dataType === "number" ? "range" : "faceted");
    const isVisible = data.is_visible !== undefined ? (data.is_visible ? 1 : 0) : 1;
    const icon = data.icon ? data.icon.trim() : null;

    db.prepare(`
      INSERT INTO lead_schema_meta (id, key_name, display_label, data_type, is_filterable, filter_type, is_visible, display_order, icon)
      VALUES (@id, @key_name, @display_label, @data_type, @is_filterable, @filter_type, @is_visible, @display_order, @icon)
    `).run({
      id,
      key_name: cleanKey,
      display_label: data.display_label.trim(),
      data_type: dataType,
      is_filterable: isFilterable,
      filter_type: filterType,
      is_visible: isVisible,
      display_order,
      icon,
    });

    if (isFilterable) {
      ensureSchemaAttributeIndex(db, cleanKey);
    }
    this.invalidateCache(true);

    db.prepare(`
      INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
      VALUES ('schema_create', @desc, 0, @meta, 'Admin')
    `).run({
      desc: `Created dynamic field "${data.display_label}" (${cleanKey})`,
      meta: JSON.stringify({ key_name: cleanKey, data_type: dataType }),
    });

    return {
      id,
      key_name: cleanKey,
      display_label: data.display_label.trim(),
      data_type: dataType,
      is_filterable: isFilterable,
      filter_type: filterType,
      is_visible: isVisible,
      display_order,
      icon,
      lead_count: 0,
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Deletes a dynamic schema header and optionally purges it from all existing leads' raw_attributes JSON.
   */
  static deleteSchemaMeta(keyName: string, purgeFromLeads = true): { affectedLeads: number } {
    const db = getDatabase();
    const cleanKey = keyName.toLowerCase().trim().replace(/[^a-z0-9_]/g, "_");

    let affectedLeads = 0;

    const tx = db.transaction(() => {
      // 1. Delete from lead_schema_meta
      db.prepare("DELETE FROM lead_schema_meta WHERE key_name = ?").run(cleanKey);

      // 2. If purgeFromLeads, remove the key from leads.raw_attributes JSON
      if (purgeFromLeads) {
        const updateResult = db.prepare(`
          UPDATE leads 
          SET raw_attributes = json_remove(raw_attributes, '$.' || '${cleanKey}'),
              updated_at = CURRENT_TIMESTAMP
          WHERE json_extract(raw_attributes, '$.' || '${cleanKey}') IS NOT NULL
        `).run();
        affectedLeads = updateResult.changes;
      }

      // 3. Log activity
      db.prepare(`
        INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
        VALUES ('schema_delete', @desc, @count, @meta, 'Admin')
      `).run({
        desc: `Deleted dynamic field "${cleanKey}" (purged from ${affectedLeads} leads)`,
        count: affectedLeads,
        meta: JSON.stringify({ key_name: cleanKey, purgeFromLeads }),
      });
    });

    tx();
    return { affectedLeads };
  }

  /**
   * Updates metadata settings (visibility, filterability, label).
   */
  static updateSchemaMeta(keyName: string, updates: Partial<SchemaMeta>): void {
    const db = getDatabase();
    const setClauses: string[] = [];
    const params: Record<string, any> = { keyName };

    if (updates.display_label !== undefined) {
      setClauses.push("display_label = @display_label");
      params.display_label = updates.display_label;
    }
    if (updates.data_type !== undefined) {
      setClauses.push("data_type = @data_type");
      params.data_type = updates.data_type;
    }
    if (updates.is_filterable !== undefined) {
      setClauses.push("is_filterable = @is_filterable");
      params.is_filterable = updates.is_filterable ? 1 : 0;
    }
    if (updates.filter_type !== undefined) {
      setClauses.push("filter_type = @filter_type");
      params.filter_type = updates.filter_type;
    }
    if (updates.is_visible !== undefined) {
      setClauses.push("is_visible = @is_visible");
      params.is_visible = updates.is_visible ? 1 : 0;
    }
    if (updates.display_order !== undefined) {
      setClauses.push("display_order = @display_order");
      params.display_order = Number(updates.display_order);
    }
    if (updates.icon !== undefined) {
      setClauses.push("icon = @icon");
      params.icon = updates.icon ? updates.icon.trim() : null;
    }

    if (setClauses.length > 0) {
      db.prepare(`UPDATE lead_schema_meta SET ${setClauses.join(", ")} WHERE key_name = @keyName`).run(params);
      if (updates.is_filterable) {
        ensureSchemaAttributeIndex(db, keyName);
      }
      LeadsService._facetCacheMap.clear();
    }
  }

  /**
   * Reorders schema metadata fields by updating display_order sequentially.
   */
  static reorderSchemaMeta(order: string[]): void {
    if (!Array.isArray(order) || order.length === 0) return;
    const db = getDatabase();
    const stmt = db.prepare(`UPDATE lead_schema_meta SET display_order = @order WHERE key_name = @keyName`);
    const tx = db.transaction((keys: string[]) => {
      keys.forEach((keyName, idx) => {
        stmt.run({ order: idx + 1, keyName });
      });
    });
    tx(order);
  }

  /**
   * Retrieves active users/counselors with their current assigned lead counts.
   */
  static getUsers(): User[] {
    const db = getDatabase();
    const users = db.prepare(`
      SELECT 
        users.*,
        tl.name as team_lead_name,
        COUNT(leads.id) as assigned_count
      FROM users
      LEFT JOIN users tl ON users.team_lead_id = tl.id
      LEFT JOIN leads ON users.id = leads.assigned_to
      GROUP BY users.id
      ORDER BY users.name ASC
    `).all() as any[];

    return users.map((u) => {
      let parsedOverride: Record<string, boolean> | null = null;
      if (u.permissions_override) {
        try {
          parsedOverride = JSON.parse(u.permissions_override);
        } catch {
          parsedOverride = null;
        }
      }
      return {
        ...u,
        max_leads_cap: u.max_leads_cap || 500,
        permissions_override: parsedOverride,
        assigned_count: u.assigned_count || 0,
      };
    });
  }

  static updateUserProfile(
    userId: string,
    patch: {
      name?: string;
      email?: string;
      role?: string;
      team_lead_id?: string | null;
      max_leads_cap?: number;
      permissions_override?: Record<string, boolean> | null;
    },
    performedBy: string
  ): void {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as any;
    if (!existing) throw new Error("User not found.");

    const nextName = patch.name?.trim() || existing.name;
    const nextEmail = patch.email?.toLowerCase().trim() || existing.email;
    const nextRole = patch.role || existing.role;
    const nextTeamLeadId =
      patch.team_lead_id !== undefined
        ? patch.team_lead_id && patch.team_lead_id !== userId
          ? patch.team_lead_id
          : null
        : existing.team_lead_id;
    const nextCap =
      patch.max_leads_cap !== undefined
        ? Math.max(10, Number(patch.max_leads_cap) || 500)
        : existing.max_leads_cap || 500;
    const nextOverride =
      patch.permissions_override !== undefined
        ? patch.permissions_override && Object.keys(patch.permissions_override).length > 0
          ? JSON.stringify(patch.permissions_override)
          : null
        : existing.permissions_override;

    db.prepare(
      `
      UPDATE users
      SET name = ?, email = ?, role = ?, team_lead_id = ?, max_leads_cap = ?, permissions_override = ?
      WHERE id = ?
    `
    ).run(nextName, nextEmail, nextRole, nextTeamLeadId, nextCap, nextOverride, userId);

    try {
      db.prepare(
        `INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by) VALUES ('USER_UPDATED', ?, 1, ?, ?)`
      ).run(
        `Updated user ${nextName} (${nextEmail}) — Role: ${nextRole}, Cap: ${nextCap}`,
        JSON.stringify({ userId, role: nextRole, team_lead_id: nextTeamLeadId, max_leads_cap: nextCap }),
        performedBy
      );
    } catch {}
  }

  /**
   * Creates a new counselor / team member.
   */
  static createUser(data: { name: string; email: string; role?: string; password?: string; team_lead_id?: string | null }): User {
    const db = getDatabase();
    const cleanEmail = data.email.toLowerCase().trim();
    const id = `usr_${Date.now()}`;
    const colors = ["#2563eb", "#db2777", "#16a34a", "#ea580c", "#9333ea", "#0891b2", "#d97706"];
    const avatar_color = colors[Math.floor(Math.random() * colors.length)];

    const initialPassword = data.password && data.password.trim().length >= 6
      ? data.password.trim()
      : "password123";

    const { hash, salt } = AuthService.hashPassword(initialPassword);
    const teamLeadId = data.team_lead_id ? String(data.team_lead_id).trim() : null;

    db.prepare(`
      INSERT INTO users (id, name, email, role, status, avatar_color, password_hash, salt, team_lead_id)
      VALUES (@id, @name, @email, @role, 'active', @avatar_color, @password_hash, @salt, @team_lead_id)
    `).run({
      id,
      name: data.name.trim(),
      email: cleanEmail,
      role: data.role || "counselor",
      avatar_color,
      password_hash: hash,
      salt: salt,
      team_lead_id: teamLeadId,
    });

    db.prepare(`
      INSERT INTO activity_logs (action_type, description, affected_count, performed_by)
      VALUES ('user_create', @desc, 0, 'Admin')
    `).run({ desc: `Added counselor ${data.name.trim()} (${cleanEmail})` });

    return {
      id,
      name: data.name.trim(),
      email: cleanEmail,
      role: (data.role as any) || "counselor",
      status: "active",
      avatar_color,
      team_lead_id: teamLeadId,
      assigned_count: 0,
      created_at: new Date().toISOString(),
    };
  }

  static updateUserTeamLead(userId: string, teamLeadId: string | null, performedBy: string): void {
    const db = getDatabase();
    const cleanLeadId = teamLeadId && teamLeadId !== userId ? teamLeadId : null;
    db.prepare("UPDATE users SET team_lead_id = ? WHERE id = ?").run(cleanLeadId, userId);
    db.prepare(`
      INSERT INTO activity_logs (action_type, description, affected_count, performed_by)
      VALUES ('user_update', @desc, 1, @by)
    `).run({
      desc: `Updated team lead assignment for user ${userId} -> ${cleanLeadId || "Unassigned (Admin)"}`,
      by: performedBy,
    });
  }

  /**
   * Retrieves audit activity logs.
   */
  static getActivityLogs(limit = 50): ActivityLog[] {
    const db = getDatabase();
    return db.prepare(`SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?`).all(limit) as ActivityLog[];
  }

  /**
   * Retrieves chronological audit trail activities for a specific lead.
   */
  static getLeadActivities(leadId: number): LeadActivity[] {
    const db = getDatabase();
    const baseRows = db.prepare(`
      SELECT * FROM lead_activities 
      WHERE lead_id = ?
        AND (title IS NULL OR title NOT LIKE 'Outbound Call Initiated%')
      ORDER BY datetime(created_at) DESC, id DESC
    `).all(leadId) as LeadActivity[];

    // Track call_log_id values already represented as explicit 'call' activities
    const existingCallIds = new Set<number>();
    for (const r of baseRows) {
      if (String(r.activity_type) === "call" && r.metadata) {
        try {
          const m = typeof r.metadata === "string" ? JSON.parse(r.metadata) : r.metadata;
          if (m?.call_log_id) existingCallIds.add(Number(m.call_log_id));
        } catch {}
      }
    }

    // Merge CallSync logs linked to this lead
    const callRows = db.prepare(`
      SELECT cs.*, COALESCE(u.name, cs.caller_name, 'Caller') AS resolved_caller_name,
             COALESCE(cs.user_id, ccm.user_id) AS resolved_user_id
      FROM callsync_logs cs
      LEFT JOIN callsync_caller_map ccm ON ccm.caller_id = cs.caller_id
      LEFT JOIN users u ON u.id = COALESCE(cs.user_id, ccm.user_id)
      WHERE cs.lead_id = ?
      ORDER BY datetime(cs.call_timestamp) DESC, cs.id DESC
    `).all(leadId) as any[];

    const syntheticCalls: LeadActivity[] = [];
    for (const cs of callRows) {
      if (existingCallIds.has(Number(cs.id))) continue;
      const dur = Number(cs.duration_sec || 0);
      const callType = String(cs.call_type || "outgoing");
      syntheticCalls.push({
        id: -1000000 - Number(cs.id),
        lead_id: leadId,
        activity_type: "call" as any,
        title: `${callType} Call`,
        description: cs.note || null,
        old_value: null,
        new_value: dur > 0 ? `${dur}s` : "No Answer",
        metadata: JSON.stringify({
          call_log_id: cs.id,
          call_type: callType,
          duration_sec: dur,
          ring_sec: cs.ring_sec ?? null,
          contact_number: cs.contact_number,
          matched_label: cs.matched_label || null,
          caller_name: cs.resolved_caller_name || cs.caller_name || null,
          recording_url: CallSyncService.resolveRecordingUrl(cs.recording_url),
          note: cs.note || null,
          attempt_summary: cs.attempt_summary || null,
          sim_label: cs.sim_label || null,
          contact_name: cs.contact_name || null,
          attempts_after_missed: cs.attempts_after_missed ?? null,
          never_attended: Boolean(cs.never_attended),
          callback_after_sec: cs.callback_after_sec ?? null,
        }),
        performed_by_id: cs.resolved_user_id || null,
        performed_by_name: cs.resolved_caller_name || cs.caller_name || "Caller",
        performed_by_role: null,
        created_at: cs.call_timestamp || cs.created_at,
      });
    }

    // Merge WhatsApp messages linked to this lead's conversation(s)
    const waRows = db.prepare(`
      SELECT wm.*
      FROM whatsapp_messages wm
      JOIN whatsapp_conversations wc ON wm.conversation_id = wc.id
      WHERE wc.lead_id = ?
      ORDER BY datetime(wm.created_at) DESC, wm.id DESC
      LIMIT 100
    `).all(leadId) as any[];

    const syntheticWa: LeadActivity[] = waRows.map((wm) => {
      const isOut = wm.direction === "outbound";
      const bodyPreview = wm.message_text || (wm.media_type ? `[${wm.media_type}]` : "WhatsApp message");
      return {
        id: -2000000 - Number(wm.id),
        lead_id: leadId,
        activity_type: "whatsapp" as any,
        title: isOut ? "WhatsApp Sent" : "WhatsApp Received",
        description: bodyPreview,
        old_value: null,
        new_value: isOut ? (wm.status || "Sent") : "Received",
        metadata: JSON.stringify({
          direction: wm.direction,
          status: wm.status,
          media_type: wm.media_type || null,
          wa_message_id: wm.wa_message_id || null,
        }),
        performed_by_id: wm.sent_by_user_id || null,
        performed_by_name: wm.sent_by_name || (isOut ? "Agent" : "Lead"),
        performed_by_role: null,
        created_at: wm.created_at,
      };
    });

    const toMs = (iso: string) => {
      const s = String(iso || "").trim();
      if (!s) return 0;
      const d = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)
        ? new Date(s.replace(" ", "T") + "Z")
        : new Date(s);
      return Number.isNaN(d.getTime()) ? 0 : d.getTime();
    };

    return [...baseRows, ...syntheticCalls, ...syntheticWa].sort(
      (a, b) => toMs(b.created_at) - toMs(a.created_at)
    );
  }

  /**
   * Logs an immutable event to the individual lead audit trail.
   */
  static logLeadActivity(data: {
    lead_id: number;
    activity_type: string;
    title: string;
    description?: string | null;
    old_value?: string | null;
    new_value?: string | null;
    metadata?: Record<string, any> | string | null;
    performed_by_id?: string | null;
    performed_by_name?: string | null;
    performed_by_role?: string | null;
    created_at?: string;
  }): void {
    const db = getDatabase();
    db.prepare(`
      INSERT INTO lead_activities (
        lead_id, activity_type, title, description, old_value, new_value, metadata, performed_by_id, performed_by_name, performed_by_role, created_at
      ) VALUES (
        @lead_id, @activity_type, @title, @description, @old_value, @new_value, @metadata, @performed_by_id, @performed_by_name, @performed_by_role, COALESCE(@created_at, CURRENT_TIMESTAMP)
      )
    `).run({
      lead_id: data.lead_id,
      activity_type: data.activity_type,
      title: data.title,
      description: data.description || null,
      old_value: data.old_value || null,
      new_value: data.new_value || null,
      metadata: typeof data.metadata === 'object' && data.metadata !== null ? JSON.stringify(data.metadata) : (data.metadata || null),
      performed_by_id: data.performed_by_id || null,
      performed_by_name: data.performed_by_name || 'System',
      performed_by_role: data.performed_by_role || null,
      created_at: data.created_at || null,
    });
  }

  /**
   * Helper to check if any user filters or query parameters are active.
   */
  private static hasActiveFilters(params?: FilterParams): boolean {
    if (!params) return false;
    return Boolean(
      (params.search && params.search.trim()) ||
      (params.status && params.status.length > 0) ||
      (params.assigned_to && params.assigned_to.length > 0) ||
      (params.campaign_id && params.campaign_id.length > 0) ||
      (params.disposition_id && params.disposition_id.length > 0) ||
      (params.tags && params.tags.length > 0) ||
      (params.facets && Object.keys(params.facets).length > 0) ||
      params.date_from ||
      params.date_to
    );
  }

  /**
   * Baseline summary statistics across the whole database or assigned scope.
   */
  private static getUnfilteredSummaryStats(userScope?: UserScope): LeadSummaryStats {
    const now = Date.now();
    const cacheKey = userScope && !userScope.canViewAllLeads ? `counselor_${userScope.userId}` : "global";
    const cached = this._summaryCacheMap.get(cacheKey);
    if (cached && now - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.data;
    }

    const db = getDatabase();

    // If user is counselor or telecaller, strictly isolate counts to assigned leads
    if (userScope && !userScope.canViewAllLeads) {
      const totalRow = db
        .prepare("SELECT COUNT(*) as count FROM leads WHERE assigned_to = ?")
        .get(userScope.userId) as { count: number };
      const statusRows = db
        .prepare("SELECT status, COUNT(*) as count FROM leads WHERE assigned_to = ? GROUP BY status")
        .all(userScope.userId) as { status: string; count: number }[];

      const statusBreakdown: Record<string, number> = {};
      statusRows.forEach((r) => {
        statusBreakdown[r.status] = r.count;
      });

      const userTotal = totalRow ? totalRow.count : 0;
      const result: LeadSummaryStats = {
        totalLeads: userTotal,
        unassignedCount: 0,
        assignedCount: userTotal,
        statusBreakdown,
        isFiltered: false,
      };
      this._summaryCacheMap.set(cacheKey, { data: result, timestamp: now });
      return result;
    }

    const countsRow = db.prepare(`
      SELECT
        COUNT(*) as totalLeads,
        SUM(CASE WHEN assigned_to IS NULL THEN 1 ELSE 0 END) as unassignedCount,
        SUM(CASE WHEN assigned_to IS NOT NULL THEN 1 ELSE 0 END) as assignedCount
      FROM leads
    `).get() as { totalLeads: number; unassignedCount: number; assignedCount: number };

    const statusRows = db.prepare("SELECT status, COUNT(*) as count FROM leads GROUP BY status").all() as { status: string; count: number }[];
    const statusBreakdown: Record<string, number> = {};
    statusRows.forEach((r) => {
      statusBreakdown[r.status] = r.count;
    });

    const result: LeadSummaryStats = {
      totalLeads: countsRow.totalLeads,
      unassignedCount: countsRow.unassignedCount || 0,
      assignedCount: countsRow.assignedCount || 0,
      statusBreakdown,
      isFiltered: false,
    };
    this._summaryCacheMap.set(cacheKey, { data: result, timestamp: now });
    return result;
  }

  /**
   * High level summary statistics, dynamically contextual to active filters when present.
   */
  private static getSummaryStats(
    userScope?: UserScope,
    params?: FilterParams
  ): { summary: LeadSummaryStats; globalSummary: LeadSummaryStats } {
    const globalSummary = this.getUnfilteredSummaryStats(userScope);

    if (!this.hasActiveFilters(params)) {
      return {
        summary: { ...globalSummary, isFiltered: false },
        globalSummary,
      };
    }

    const db = getDatabase();
    const { whereClause, queryParams } = this.buildWhereClause(params!, undefined, userScope);

    let joins = "";
    if (whereClause.includes("users.")) {
      joins += " LEFT JOIN users ON leads.assigned_to = users.id";
    }
    if (whereClause.includes("campaigns.")) {
      joins += " LEFT JOIN campaigns ON leads.campaign_id = campaigns.id";
    }
    if (whereClause.includes("dispositions.")) {
      joins += " LEFT JOIN dispositions ON leads.disposition_id = dispositions.id";
    }

    const countSql = `
      SELECT 
        COUNT(*) as totalLeads,
        SUM(CASE WHEN leads.assigned_to IS NULL OR leads.assigned_to = '' THEN 1 ELSE 0 END) as unassignedCount,
        SUM(CASE WHEN leads.assigned_to IS NOT NULL AND leads.assigned_to != '' THEN 1 ELSE 0 END) as assignedCount
      FROM leads
      ${joins}
      ${whereClause}
    `;
    const countsRow = db.prepare(countSql).get(queryParams) as {
      totalLeads: number;
      unassignedCount: number;
      assignedCount: number;
    } | undefined;

    const statusSql = `
      SELECT leads.status, COUNT(*) as count
      FROM leads
      ${joins}
      ${whereClause}
      GROUP BY leads.status
    `;
    const statusRows = db.prepare(statusSql).all(queryParams) as { status: string; count: number }[];

    const statusBreakdown: Record<string, number> = {};
    statusRows.forEach((r) => {
      statusBreakdown[r.status] = r.count;
    });

    const filteredSummary: LeadSummaryStats = {
      totalLeads: countsRow?.totalLeads || 0,
      unassignedCount: countsRow?.unassignedCount || 0,
      assignedCount: countsRow?.assignedCount || 0,
      statusBreakdown,
      isFiltered: true,
    };

    return {
      summary: filteredSummary,
      globalSummary,
    };
  }

  private static sanitizeSortColumn(column?: string): string {
    const allowed = ["id", "lead_code", "name", "phone", "email", "status", "assigned_to", "created_at", "updated_at"];
    if (column && allowed.includes(column)) {
      return `leads.${column}`;
    }
    return "leads.id";
  }

  private static safeParseJson(jsonString?: string): Record<string, any> {
    if (!jsonString) return {};
    try {
      return JSON.parse(jsonString);
    } catch {
      return {};
    }
  }

  private static maskRawAttributesPhones(
    attrs: Record<string, any>,
    shouldMask: boolean
  ): Record<string, any> {
    if (!shouldMask || !attrs || typeof attrs !== "object") return attrs;
    const result: Record<string, any> = {};
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined) {
        result[key] = val;
        continue;
      }
      const str = String(val).trim();
      const digits = str.replace(/[^0-9]/g, "");
      const looksLikePhoneValue = digits.length >= 10 && digits.length <= 15 && /^[+\d\s().-]+$/.test(str);
      const isPhoneKey = PHONE_KEY_REGEX.test(key) && digits.length >= 7;
      result[key] = looksLikePhoneValue || isPhoneKey ? maskPhoneNumber(str) : val;
    }
    return result;
  }

  private static safeParseArray(jsonString?: string | null): string[] {
    if (!jsonString) return [];
    try {
      const parsed = JSON.parse(jsonString);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static getDispositions(campaignId?: string): Disposition[] {
    return CampaignDispositionService.getDispositions(campaignId);
  }

  static createSubDisposition(data: {
    disposition_id: string;
    name: string;
    code?: string;
    score?: number;
  }): SubDisposition {
    return CampaignDispositionService.createSubDisposition(data);
  }

  static deleteSubDisposition(id: string): void {
    return CampaignDispositionService.deleteSubDisposition(id);
  }

  static createDisposition(data: {
    name: string;
    code?: string;
    category: 'positive' | 'neutral' | 'negative' | 'unreachable';
    color: string;
    score?: number;
    requires_callback?: number | boolean;
    is_active?: number | boolean;
    linked_campaign_ids?: string[];
  }): Disposition {
    return CampaignDispositionService.createDisposition(data);
  }

  static updateDisposition(
    id: string,
    updates: Partial<Disposition> & { linked_campaign_ids?: string[] }
  ): void {
    return CampaignDispositionService.updateDisposition(id, updates);
  }

  static getDispositionUsage(id: string): { leadCount: number; linkedRuleNames: string[] } {
    return CampaignDispositionService.getDispositionUsage(id);
  }

  static deleteDisposition(id: string): void {
    return CampaignDispositionService.deleteDisposition(id);
  }

  static getCampaigns(): Campaign[] {
    return CampaignDispositionService.getCampaigns();
  }

  static createCampaign(data: {
    name: string;
    channel: string;
    description?: string;
    target_audience?: string;
    status?: 'active' | 'completed' | 'paused';
    linked_disposition_ids?: string[];
  }): Campaign {
    return CampaignDispositionService.createCampaign(data);
  }

  static updateCampaign(
    id: string,
    updates: Partial<Campaign> & { linked_disposition_ids?: string[] }
  ): void {
    return CampaignDispositionService.updateCampaign(id, updates);
  }

  static deleteCampaign(id: string): void {
    return CampaignDispositionService.deleteCampaign(id);
  }

  /**
   * Fast Counselor Call Logging & Disposition Updater.
   */
  static updateLeadDisposition(
    leadId: number,
    dispositionId: string | null,
    notes?: string,
    callbackAt?: string | null,
    status?: string,
    subDispositionId?: string | null,
    currentUser?: User | null,
    callOutcome?: string | null
  ): Lead {
    const db = getDatabase();

    const currentLead = db.prepare(`
      SELECT 
        leads.*,
        users.name as assigned_user_name,
        campaigns.name as campaign_name,
        dispositions.name as disposition_name,
        dispositions.color as disposition_color,
        dispositions.score as disposition_score
      FROM leads
      LEFT JOIN users ON leads.assigned_to = users.id
      LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      WHERE leads.id = ?
    `).get(leadId) as any;
    if (!currentLead) {
      throw new Error(`Lead #${leadId} not found.`);
    }

    // Read retry & cooldown policy + call_verification_guardrail from crm_policies
    const policy = getRetryAndGuardrailPolicy(db);

    let disp: Disposition | undefined = undefined;
    let resolvedDispositionId: string | null = null;
    let dispBehavior: string | undefined = undefined;
    let stageTargetStatus: string | null = null;
    if (dispositionId) {
      disp = db.prepare("SELECT * FROM dispositions WHERE id = ?").get(dispositionId) as Disposition | undefined;
      if (!disp) {
        // Fallback: check if dispositionId is a fallback ID (e.g. disp_rnr -> RNR) or code
        const fallbackCodeMap: Record<string, string> = {
          disp_rnr: "RNR",
          disp_busy: "BUSY",
          disp_switched_off: "SWITCH_OFF",
          disp_invalid_num: "INVALID_NUM",
        };
        const lookupCode = fallbackCodeMap[dispositionId] || dispositionId;
        disp = db.prepare("SELECT * FROM dispositions WHERE code = ?").get(lookupCode) as Disposition | undefined;
      }
      if (disp) {
        resolvedDispositionId = disp.id;
        if (disp.category) {
          const catRow = db
            .prepare("SELECT behavior, target_status FROM disposition_categories WHERE id = ?")
            .get(disp.category) as { behavior: string; target_status?: string | null } | undefined;
          dispBehavior = catRow?.behavior || disp.category;
          stageTargetStatus = catRow?.target_status || null;
        }
      }
    }

    // Determine if call was unreachable
    const isUnreachable =
      callOutcome === "unreachable" ||
      callOutcome === "no_answer" ||
      callOutcome === "busy" ||
      callOutcome === "switched_off" ||
      dispBehavior === "unreachable" ||
      disp?.category === "unreachable" ||
      ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(disp?.code || "");

    let targetStatus = status || currentLead.status;
    let nextAttemptCount = currentLead.attempt_count || 0;
    let cooldownUntil: string | null = null;
    const finalCallOutcome = callOutcome || (isUnreachable ? "unreachable" : "answered");

    const hasPriorConnectedCall =
      isUnreachable && policy.protectConnectedLeads
        ? hasLeadConnectedHistory(db, leadId, currentLead.call_outcome)
        : false;

    if (isUnreachable) {
      nextAttemptCount += 1;
      const isExhausted = nextAttemptCount >= policy.maxAttempts && !hasPriorConnectedCall;
      cooldownUntil = isExhausted
        ? null
        : new Date(Date.now() + policy.cooldownHours * 60 * 60 * 1000).toISOString();

      if (!status) {
        if (isExhausted) {
          targetStatus = policy.exhausted_status;
        } else {
          // Keep lead in active retry state — DO NOT mark as Contacted or demote previously connected leads!
          targetStatus = currentLead.status === "New" ? "New" : (currentLead.status || "New");
        }
      }
    } else if (disp) {
      // Call connected / answered!
      cooldownUntil = null;
      if (!status) {
        if (stageTargetStatus) targetStatus = stageTargetStatus;
        else if (disp.code === "ADM_SUBMITTED") targetStatus = "Admitted";
        else if (disp.code === "COUNS_BOOKED" || disp.code === "INT_HIGH") targetStatus = "Interested";
        else if (disp.requires_callback) targetStatus = "Follow-up";
        else if (dispBehavior === "negative" || disp.category === "negative") targetStatus = "Not Interested";
        else targetStatus = "Contacted";
      }
    }

    let subDisp: SubDisposition | undefined = undefined;
    if (subDispositionId) {
      subDisp = db.prepare("SELECT * FROM sub_dispositions WHERE id = ?").get(subDispositionId) as SubDisposition | undefined;
    }

    let updatedNotes = currentLead.notes;
    if (notes && notes.trim()) {
      const timestamp = new Date().toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
      const newEntry = `[${timestamp}] ${notes.trim()}`;
      updatedNotes = updatedNotes ? `${newEntry}\n${updatedNotes}` : newEntry;
    }

    const counselorName = currentUser?.name || currentLead.assigned_user_name || "Counselor";
    const counselorId = currentUser?.id || currentLead.assigned_to || null;
    const counselorRole = currentUser?.role || "counselor";

    let newScore = currentLead.priority_score ?? currentLead.raw_attributes?.score ?? 50;

    withDbRetry(() => {
      db.transaction(() => {
        db.prepare(`
          UPDATE leads
          SET 
            disposition_id = @dispositionId,
            sub_disposition_id = @subDispositionId,
            callback_at = @callbackAt,
            notes = @notes,
            status = @status,
            attempt_count = @attemptCount,
            last_attempt_at = CURRENT_TIMESTAMP,
            cooldown_until = @cooldownUntil,
            call_outcome = @callOutcome,
            is_reassigned = 0,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = @leadId
        `).run({
          leadId,
          dispositionId: resolvedDispositionId,
          subDispositionId: subDisp ? subDispositionId : null,
          callbackAt: callbackAt || null,
          notes: updatedNotes,
          status: targetStatus,
          attemptCount: nextAttemptCount,
          cooldownUntil: cooldownUntil,
          callOutcome: finalCallOutcome,
        });

        // Automatically recalculate composite Lead Ranking Score (0-100) if enabled
        try {
          const scoringCfg = ScoringService.getScoringConfig(currentLead.campaign_id);
          if (scoringCfg.auto_recalculate_on_call) {
            newScore = ScoringService.recalculateLead(leadId, scoringCfg);
          }
        } catch (sErr) {
          console.error("Failed to recalculate lead score:", sErr);
        }

        // 1. Audit Trail: Call Disposition outcome or Unreachable Attempt
        if (isUnreachable) {
          const title = `Attempt #${nextAttemptCount}: ${disp?.name || "Unreachable"}`;
          const desc =
            nextAttemptCount >= policy.maxAttempts && hasPriorConnectedCall
              ? `Attempt #${nextAttemptCount}/${policy.maxAttempts} logged. Lead kept in "${targetStatus}" (protected by prior connected call history).`
              : nextAttemptCount >= policy.maxAttempts
              ? `Student unreachable. Max attempts exhausted (${nextAttemptCount}/${policy.maxAttempts}). Lead marked as ${policy.exhausted_status}.`
              : `Student unreachable. Attempt #${nextAttemptCount} logged. Cooldown active for ${policy.cooldownHours}h (Next eligible retry at ${new Date(cooldownUntil!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).`;

          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "call_attempt",
            title,
            description: notes && notes.trim() ? `${desc} Note: ${notes.trim()}` : desc,
            new_value: disp?.name || "Unreachable",
            metadata: {
              attempt_count: nextAttemptCount,
              max_attempts: policy.maxAttempts,
              cooldown_until: cooldownUntil,
              previous_status: currentLead.status,
              protected_connected_lead: hasPriorConnectedCall || undefined,
              is_unreachable: true,
              call_notes: notes || undefined,
            },
            performed_by_id: counselorId,
            performed_by_name: counselorName,
            performed_by_role: counselorRole,
          });
        } else if (dispositionId && disp) {
          const title = `Call Connected: ${disp.name}${subDisp ? ` (${subDisp.name})` : ""}`;
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "disposition",
            title,
            description: notes && notes.trim() ? notes.trim() : `Call outcome recorded: ${disp.name}`,
            new_value: disp.name,
            metadata: {
              disposition_id: dispositionId,
              disposition_name: disp.name,
              sub_disposition_id: subDispositionId,
              sub_disposition_name: subDisp?.name,
              color: disp.color,
              score: disp.score,
              call_notes: notes || undefined,
              call_outcome: "answered",
            },
            performed_by_id: counselorId,
            performed_by_name: counselorName,
            performed_by_role: counselorRole,
          });
        }

        // 2. Audit Trail: Lifecycle stage transition
        if (targetStatus && targetStatus !== currentLead.status) {
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "stage_change",
            title: `Stage Changed: ${currentLead.status} → ${targetStatus}`,
            description: `Lead status updated to "${targetStatus}"`,
            old_value: currentLead.status,
            new_value: targetStatus,
            performed_by_id: counselorId,
            performed_by_name: counselorName,
            performed_by_role: counselorRole,
          });
        }

        // 3. Audit Trail: Scheduled callback
        if (callbackAt) {
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "callback_scheduled",
            title: "Follow-up Callback Scheduled",
            description: `Scheduled callback for ${new Date(callbackAt).toLocaleString()}`,
            new_value: callbackAt,
            metadata: { callback_at: callbackAt },
            performed_by_id: counselorId,
            performed_by_name: counselorName,
            performed_by_role: counselorRole,
          });
        }

        // 4. Audit Trail: Standalone note if added without disposition
        if (notes && notes.trim() && !dispositionId) {
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "note",
            title: "Counselor Interaction Note",
            description: notes.trim(),
            performed_by_name: counselorName,
          });
        }

        // High level activity log
        db.prepare(`
          INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
          VALUES ('DISPOSITION_LOGGED', @desc, 1, @meta, @performedBy)
        `).run({
          desc: `Logged disposition for Lead ${currentLead.lead_code}: ${disp?.name || 'Call Outcome'}`,
          meta: JSON.stringify({
            leadId,
            dispositionId,
            subDispositionId,
            callbackAt,
            status: targetStatus,
            assigned_to: counselorId,
            counselor_name: counselorName,
            call_outcome: finalCallOutcome,
          }),
          performedBy: counselorName,
        });
      })();
    });

    try {
      SyncService.publish("lead_updated", "DISPOSITION_LOGGED", {
        entityId: leadId,
        userId: counselorId,
        data: { leadCode: currentLead.lead_code, status: targetStatus, disposition: disp?.name },
      });
    } catch {}

    // Return the updated lead
    const updated = db.prepare(`
      SELECT 
        leads.*,
        users.name as assigned_user_name,
        users.avatar_color as assigned_user_color,
        campaigns.name as campaign_name,
        dispositions.name as disposition_name,
        dispositions.color as disposition_color,
        dispositions.category as disposition_category,
        sub_dispositions.name as sub_disposition_name
      FROM leads
      LEFT JOIN users ON leads.assigned_to = users.id
      LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      LEFT JOIN sub_dispositions ON leads.sub_disposition_id = sub_dispositions.id
      WHERE leads.id = ?
    `).get(leadId) as any;

    this.invalidateCache(currentLead.assigned_to || counselorId || undefined);

    const shouldMaskPhone = !currentUser || (currentUser.role !== "admin" && currentUser.role !== "team_lead");

    return {
      id: updated.id,
      lead_code: updated.lead_code,
      name: updated.name,
      phone: shouldMaskPhone ? maskPhoneNumber(updated.phone) : updated.phone,
      phone_label: updated.phone_label || "Primary",
      alternate_contacts: this.parseAlternateContacts(updated.alternate_contacts, shouldMaskPhone),
      email: updated.email,
      status: updated.status,
      assigned_to: updated.assigned_to,
      assigned_user_name: updated.assigned_user_name,
      assigned_user_color: updated.assigned_user_color,
      assigned_at: updated.assigned_at,
      campaign_id: updated.campaign_id,
      campaign_name: updated.campaign_name,
      disposition_id: updated.disposition_id,
      disposition_name: updated.disposition_name,
      disposition_color: updated.disposition_color,
      sub_disposition_id: updated.sub_disposition_id,
      sub_disposition_name: updated.sub_disposition_name,
      callback_at: updated.callback_at,
      tags: this.safeParseArray(updated.tags),
      raw_attributes: this.maskRawAttributesPhones(this.safeParseJson(updated.raw_attributes), shouldMaskPhone),
      notes: updated.notes,
      created_at: updated.created_at,
      updated_at: updated.updated_at,
    };
  }

  /**
   * Logs a user or system action to activity_logs table.
   */
  static logActivity(
    actionType: string,
    description: string,
    affectedCount: number = 1,
    metadata?: string | null,
    performedBy: string = "system"
  ) {
    const db = getDatabase();
    db.prepare(`
      INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(actionType, description, affectedCount, metadata || null, performedBy);

    try {
      SyncService.publish("leads_bulk_updated", actionType, {
        userId: performedBy,
        data: { description, affectedCount },
      });
    } catch {}
  }

  /**
   * Fetches a single enriched lead by primary ID.
   * Masks phone numbers for non-admin/team-lead users unless unmask is explicitly true.
   */
  static getLeadById(leadId: number, userScope?: UserScope | null, unmask: boolean = false): Lead | null {
    const db = getDatabase();
    const row = db.prepare(`
      SELECT 
        leads.*,
        users.name as assigned_user_name,
        users.avatar_color as assigned_user_color,
        campaigns.name as campaign_name,
        dispositions.name as disposition_name,
        dispositions.color as disposition_color,
        dispositions.category as disposition_category,
        sub_dispositions.name as sub_disposition_name
      FROM leads
      LEFT JOIN users ON leads.assigned_to = users.id
      LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      LEFT JOIN sub_dispositions ON leads.sub_disposition_id = sub_dispositions.id
      WHERE leads.id = ?
    `).get(leadId) as any;

    if (!row) return null;

    const shouldMaskPhone = !unmask && (!userScope || (userScope.role !== "admin" && userScope.role !== "team_lead"));

    return {
      id: row.id,
      lead_code: row.lead_code,
      name: row.name,
      phone: shouldMaskPhone ? maskPhoneNumber(row.phone) : row.phone,
      phone_label: row.phone_label || "Primary",
      alternate_contacts: this.parseAlternateContacts(row.alternate_contacts, shouldMaskPhone),
      pending_call_disposition: CallSyncService.getPendingDispositionMap([row.id]).get(row.id) || null,
      email: row.email,
      status: row.status,
      assigned_to: row.assigned_to,
      assigned_user_name: row.assigned_user_name,
      assigned_user_color: row.assigned_user_color,
      assigned_at: row.assigned_at,
      campaign_id: row.campaign_id,
      campaign_name: row.campaign_name,
      disposition_id: row.disposition_id,
      disposition_name: row.disposition_name,
      disposition_color: row.disposition_color,
      sub_disposition_id: row.sub_disposition_id,
      sub_disposition_name: row.sub_disposition_name,
      callback_at: row.callback_at,
      is_reassigned: Boolean(row.is_reassigned),
      previous_counselor_name: row.previous_counselor_name || null,
      previous_disposition_name: row.previous_disposition_name || null,
      previous_notes: row.previous_notes || null,
      reassigned_at: row.reassigned_at || null,
      tags: this.safeParseArray(row.tags),
      raw_attributes: this.maskRawAttributesPhones(this.safeParseJson(row.raw_attributes), shouldMaskPhone),
      notes: row.notes,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  static parseAlternateContacts(raw: any, shouldMaskPhone: boolean): LeadAlternateContact[] {
    const arr = Array.isArray(raw) ? raw : this.safeParseArray(raw);
    return arr
      .filter((c: any) => c && typeof c.phone === "string" && c.phone.trim().length > 0)
      .map((c: any) => ({
        id: String(c.id || ""),
        phone: shouldMaskPhone ? maskPhoneNumber(c.phone) : c.phone,
        label: String(c.label || "Alternate"),
        added_by_name: c.added_by_name ? String(c.added_by_name) : undefined,
        added_at: String(c.added_at || new Date().toISOString()),
      }));
  }

  /**
   * Retrieves raw unmasked contact details directly from database for secure click-to-dial or WhatsApp intents.
   */
  static getRawLeadContact(leadId: number): {
    id: number;
    name: string;
    phone: string | null;
    phone_label: string | null;
    alternate_contacts: LeadAlternateContact[];
    assigned_to: string | null;
  } | null {
    const db = getDatabase();
    const row = db
      .prepare("SELECT id, name, phone, phone_label, alternate_contacts, assigned_to FROM leads WHERE id = ?")
      .get(leadId) as any;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      phone_label: row.phone_label || "Primary",
      alternate_contacts: this.parseAlternateContacts(row.alternate_contacts, false),
      assigned_to: row.assigned_to,
    };
  }

  /**
   * Adds a new phone number (Student, Guardian, Father, Mother, Sibling, etc.) to a lead.
   * When makePrimary is true, preserves the previous primary number inside alternate_contacts.
   */
  static addLeadContact(
    leadId: number,
    payload: { phone: string; label?: string; makePrimary?: boolean },
    currentUser?: User | null
  ): {
    lead: Lead;
    duplicateMatches: Array<{ id: number; lead_code: string; name: string | null }>;
  } {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as any;
    if (!existing) throw new Error(`Lead ${leadId} not found`);

    const rawPhone = String(payload.phone || "").trim();
    const phoneCheck = normalizeAndValidatePhone(rawPhone, getDefaultCountryCode());
    if (!phoneCheck.valid) {
      throw new Error(phoneCheck.error || "Please enter a valid 10-digit or E.164 phone number.");
    }
    const canonicalPhone = phoneCheck.e164;
    const normNew = phoneCheck.local10;
    const cleanLabel = String(payload.label || "Guardian").trim() || "Guardian";
    const makePrimary = Boolean(payload.makePrimary);
    const performerName = currentUser?.name || "Counselor";

    const currentContacts = this.parseAlternateContacts(existing.alternate_contacts, false);
    const existingPrimaryNorm = existing.phone ? normalizePhoneNumber(existing.phone) : "";

    const alreadyInAlternates = currentContacts.some((c) => normalizePhoneNumber(c.phone) === normNew);
    if (normNew && (normNew === existingPrimaryNorm || alreadyInAlternates)) {
      throw new Error("This phone number is already saved on this student profile.");
    }

    const nowIso = new Date().toISOString();
    let nextPrimaryPhone = existing.phone;
    let nextPrimaryDigits = existing.phone_digits;
    let nextPrimaryLabel = existing.phone_label || "Primary";
    let nextContacts = [...currentContacts];

    if (makePrimary || !existing.phone || !existing.phone.trim()) {
      if (existing.phone && existing.phone.trim()) {
        const preservedLabel =
          existing.phone_label && existing.phone_label !== "Primary"
            ? existing.phone_label
            : "Guardian";
        nextContacts.unshift({
          id: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          phone: existing.phone.trim(),
          label: preservedLabel,
          added_by_name: performerName,
          added_at: nowIso,
        });
      }
      nextPrimaryPhone = canonicalPhone;
      nextPrimaryDigits = phoneCheck.digits;
      nextPrimaryLabel = cleanLabel;
    } else {
      nextContacts.push({
        id: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        phone: canonicalPhone,
        label: cleanLabel,
        added_by_name: performerName,
        added_at: nowIso,
      });
    }

    db.prepare(
      "UPDATE leads SET phone = ?, phone_digits = ?, phone_label = ?, alternate_contacts = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).run(nextPrimaryPhone, nextPrimaryDigits, nextPrimaryLabel, JSON.stringify(nextContacts), leadId);

    const maskedNew = maskPhoneNumber(canonicalPhone);
    const activityTitle = makePrimary
      ? `Primary Contact Set to ${cleanLabel}`
      : `Added ${cleanLabel} Contact`;
    const activityDesc = makePrimary && existing.phone
      ? `Saved ${cleanLabel} number (${maskedNew}) as Primary; preserved previous number (${maskPhoneNumber(existing.phone)}) as Alternate.`
      : `Saved ${cleanLabel} number (${maskedNew}) to profile.`;

    this.logLeadActivity({
      lead_id: leadId,
      activity_type: "field_update",
      title: activityTitle,
      description: activityDesc,
      new_value: `${cleanLabel}: ${maskedNew}`,
      performed_by_name: performerName,
    });

    const last10 = phoneCheck.local10;
    const duplicateMatches = db
      .prepare(
        `SELECT id, lead_code, name FROM leads
         WHERE id != ? AND (REPLACE(REPLACE(REPLACE(phone, '+', ''), ' ', ''), '-', '') LIKE ? OR alternate_contacts LIKE ?)
         LIMIT 3`
      )
      .all(leadId, `%${last10}`, `%${last10}%`) as Array<{ id: number; lead_code: string; name: string | null }>;

    this.invalidateCache();
    try {
      SyncService.publish("lead_updated", "contact_added", {
        entityId: leadId,
        userId: currentUser?.id,
      });
    } catch {}

    const userScope: UserScope | null = currentUser
      ? { userId: currentUser.id, role: currentUser.role, canViewAllLeads: currentUser.role === "admin" || currentUser.role === "team_lead", name: currentUser.name }
      : null;

    const updatedLead = this.getLeadById(leadId, userScope);
    if (!updatedLead) throw new Error("Failed to reload updated lead");

    return { lead: updatedLead, duplicateMatches };
  }

  /**
   * Sets which contact number (primary or an alternate contactId) is designated for WhatsApp outreach.
   */
  static setWhatsAppContact(
    leadId: number,
    contactIdOrPrimary: string,
    currentUser?: User | null
  ): Lead {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as any;
    if (!existing) throw new Error(`Lead ${leadId} not found`);

    const currentContacts = this.parseAlternateContacts(existing.alternate_contacts, false);
    let targetPhone: string | null = null;
    let targetLabel = existing.phone_label || "Primary";

    if (contactIdOrPrimary === "primary") {
      targetPhone = existing.phone || null;
      const updatedAlts = currentContacts.map((c) => ({ ...c, is_whatsapp: false }));
      db.prepare(
        "UPDATE leads SET whatsapp_phone = ?, alternate_contacts = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
      ).run(targetPhone, JSON.stringify(updatedAlts), leadId);
    } else {
      const target = currentContacts.find((c) => c.id === contactIdOrPrimary);
      if (!target) throw new Error("Selected contact not found on lead");
      targetPhone = target.phone;
      targetLabel = target.label || "Alternate";
      const updatedAlts = currentContacts.map((c) => ({
        ...c,
        is_whatsapp: c.id === contactIdOrPrimary,
      }));
      db.prepare(
        "UPDATE leads SET whatsapp_phone = ?, alternate_contacts = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
      ).run(targetPhone, JSON.stringify(updatedAlts), leadId);
    }

    this.logLeadActivity({
      lead_id: leadId,
      activity_type: "field_update",
      title: `WhatsApp Number Set to ${targetLabel}`,
      description: `Designated ${targetLabel} (${maskPhoneNumber(targetPhone || "")}) for WhatsApp outreach.`,
      new_value: targetLabel,
      performed_by_name: currentUser?.name || "Counselor",
    });

    this.invalidateCache();
    try {
      SyncService.publish("lead_updated", "whatsapp_contact_updated", {
        entityId: leadId,
        userId: currentUser?.id,
      });
    } catch {}
    const userScope: UserScope | null = currentUser
      ? { userId: currentUser.id, role: currentUser.role, canViewAllLeads: currentUser.role === "admin" || currentUser.role === "team_lead", name: currentUser.name }
      : null;
    const updatedLead = this.getLeadById(leadId, userScope);
    if (!updatedLead) throw new Error("Failed to reload updated lead");
    return updatedLead;
  }

  /**
   * Swaps an existing alternate contact into the Primary phone slot, preserving the old Primary in alternate_contacts.
   */
  static promoteAlternateContact(
    leadId: number,
    contactId: string,
    currentUser?: User | null
  ): Lead {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as any;
    if (!existing) throw new Error(`Lead ${leadId} not found`);

    const currentContacts = this.parseAlternateContacts(existing.alternate_contacts, false);
    const targetIdx = currentContacts.findIndex((c) => c.id === contactId);
    if (targetIdx === -1) {
      throw new Error("Contact not found on this lead");
    }

    const target = currentContacts[targetIdx];
    const remaining = currentContacts.filter((c) => c.id !== contactId);
    const performerName = currentUser?.name || "Counselor";

    if (existing.phone && existing.phone.trim()) {
      remaining.unshift({
        id: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        phone: existing.phone.trim(),
        label: existing.phone_label && existing.phone_label !== "Primary" ? existing.phone_label : "Guardian",
        added_by_name: performerName,
        added_at: new Date().toISOString(),
      });
    }

    db.prepare(
      "UPDATE leads SET phone = ?, phone_label = ?, alternate_contacts = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).run(target.phone, target.label, JSON.stringify(remaining), leadId);

    this.logLeadActivity({
      lead_id: leadId,
      activity_type: "field_update",
      title: `Primary Number Switched to ${target.label}`,
      description: `Promoted ${target.label} (${maskPhoneNumber(target.phone)}) to Primary contact.`,
      new_value: `${target.label}: ${maskPhoneNumber(target.phone)}`,
      performed_by_name: performerName,
    });

    this.invalidateCache();
    try {
      SyncService.publish("lead_updated", "contact_promoted", {
        entityId: leadId,
        userId: currentUser?.id,
      });
    } catch {}

    const userScope: UserScope | null = currentUser
      ? { userId: currentUser.id, role: currentUser.role, canViewAllLeads: currentUser.role === "admin" || currentUser.role === "team_lead", name: currentUser.name }
      : null;

    const updatedLead = this.getLeadById(leadId, userScope);
    if (!updatedLead) throw new Error("Failed to reload updated lead");
    return updatedLead;
  }

  /**
   * Retrieves all saved views for the filter toolbar.
   */
  static getSavedViews(): SavedView[] {
    const db = getDatabase();
    const rows = db.prepare("SELECT * FROM saved_views ORDER BY is_default DESC, created_at DESC").all() as any[];
    return rows.map((r) => {
      let visibleCols: string[] | undefined = undefined;
      if (r.visible_columns) {
        try {
          const parsed = JSON.parse(r.visible_columns);
          if (Array.isArray(parsed)) visibleCols = parsed;
        } catch {
          // ignore
        }
      }
      return {
        id: r.id,
        name: r.name,
        filters: this.safeParseJson(r.filters),
        search: r.search || "",
        visible_columns: visibleCols,
        sort_by: r.sort_by || "created_at",
        sort_order: r.sort_order || "desc",
        is_default: r.is_default || 0,
        created_at: r.created_at,
      };
    });
  }

  /**
   * Creates a new saved filter preset view.
   */
  static createSavedView(view: {
    name: string;
    filters: Record<string, string[]>;
    search?: string;
    visible_columns?: string[];
    sort_by?: string;
    sort_order?: 'asc' | 'desc';
  }): SavedView {
    const db = getDatabase();
    const id = `view_${Date.now()}`;
    db.prepare(`
      INSERT INTO saved_views (id, name, filters, search, visible_columns, sort_by, sort_order)
      VALUES (@id, @name, @filters, @search, @visible_columns, @sort_by, @sort_order)
    `).run({
      id,
      name: view.name.trim(),
      filters: JSON.stringify(view.filters || {}),
      search: view.search || "",
      visible_columns: view.visible_columns ? JSON.stringify(view.visible_columns) : null,
      sort_by: view.sort_by || "created_at",
      sort_order: view.sort_order || "desc",
    });

    return {
      id,
      name: view.name.trim(),
      filters: view.filters || {},
      search: view.search || "",
      visible_columns: view.visible_columns,
      sort_by: view.sort_by || "created_at",
      sort_order: view.sort_order || "desc",
      is_default: 0,
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Deletes a saved view.
   */
  static deleteSavedView(id: string): void {
    const db = getDatabase();
    db.prepare("DELETE FROM saved_views WHERE id = ?").run(id);
  }

  /**
   * Retrieves scheduled callbacks bucketed into Overdue, Today, and Upcoming.
   */
  static getScheduledCallbacks(counselorId?: string): {
    overdue: CallbackTask[];
    today: CallbackTask[];
    upcoming: CallbackTask[];
    totalCount: number;
  } {
    const db = getDatabase();
    let sql = `
      SELECT 
        leads.id as lead_id,
        leads.lead_code,
        leads.name,
        leads.phone,
        leads.status,
        leads.callback_at,
        leads.assigned_to,
        users.name as assigned_user_name,
        dispositions.name as disposition_name,
        sub_dispositions.name as sub_disposition_name,
        leads.notes
      FROM leads
      LEFT JOIN users ON leads.assigned_to = users.id
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      LEFT JOIN sub_dispositions ON leads.sub_disposition_id = sub_dispositions.id
      WHERE leads.callback_at IS NOT NULL
    `;
    const params: any[] = [];
    if (counselorId) {
      sql += " AND leads.assigned_to = ?";
      params.push(counselorId);
    }
    sql += " ORDER BY leads.callback_at ASC LIMIT 100";

    const rows = db.prepare(sql).all(...params) as any[];

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endOfToday = startOfToday + 86400000;

    const overdue: CallbackTask[] = [];
    const today: CallbackTask[] = [];
    const upcoming: CallbackTask[] = [];

    for (const r of rows) {
      const taskTime = new Date(r.callback_at).getTime();
      const task: CallbackTask = {
        lead_id: r.lead_id,
        lead_code: r.lead_code,
        name: r.name,
        phone: r.phone,
        status: r.status,
        callback_at: r.callback_at,
        assigned_to: r.assigned_to,
        assigned_user_name: r.assigned_user_name,
        disposition_name: r.disposition_name,
        sub_disposition_name: r.sub_disposition_name,
        notes: r.notes,
      };

      if (taskTime < startOfToday) {
        overdue.push(task);
      } else if (taskTime <= endOfToday) {
        today.push(task);
      } else {
        upcoming.push(task);
      }
    }

    return {
      overdue,
      today,
      upcoming,
      totalCount: rows.length,
    };
  }

  /**
   * Retrieves all WhatsApp message templates.
   */
  static getWhatsAppTemplates(): WhatsAppTemplate[] {
    const db = getDatabase();
    return db.prepare("SELECT * FROM whatsapp_templates ORDER BY is_default DESC, name ASC").all() as WhatsAppTemplate[];
  }

  /**
   * Creates a new WhatsApp message template.
   */
  static createWhatsAppTemplate(tpl: { name: string; category?: string; template_body: string }): WhatsAppTemplate {
    const db = getDatabase();
    const id = `tpl_${Date.now()}`;
    db.prepare(`
      INSERT INTO whatsapp_templates (id, name, category, template_body, is_default)
      VALUES (@id, @name, @category, @template_body, 0)
    `).run({
      id,
      name: tpl.name.trim(),
      category: tpl.category?.trim() || "General",
      template_body: tpl.template_body.trim(),
    });
    return {
      id,
      name: tpl.name.trim(),
      category: tpl.category?.trim() || "General",
      template_body: tpl.template_body.trim(),
      is_default: 0,
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Updates an existing WhatsApp message template.
   */
  static updateWhatsAppTemplate(tpl: {
    id: string;
    name?: string;
    category?: string;
    template_body?: string;
    is_default?: number;
  }): WhatsAppTemplate {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM whatsapp_templates WHERE id = ?").get(tpl.id) as WhatsAppTemplate;
    if (!existing) {
      throw new Error("WhatsApp template not found.");
    }

    const name = tpl.name !== undefined ? tpl.name.trim() : existing.name;
    const category = tpl.category !== undefined ? tpl.category.trim() : existing.category;
    const template_body = tpl.template_body !== undefined ? tpl.template_body.trim() : existing.template_body;
    const is_default = tpl.is_default !== undefined ? Number(tpl.is_default) : (existing.is_default || 0);

    if (is_default === 1) {
      db.prepare("UPDATE whatsapp_templates SET is_default = 0 WHERE id != ?").run(tpl.id);
    }

    db.prepare(`
      UPDATE whatsapp_templates
      SET name = @name, category = @category, template_body = @template_body, is_default = @is_default
      WHERE id = @id
    `).run({
      id: tpl.id,
      name,
      category,
      template_body,
      is_default,
    });

    return {
      ...existing,
      name,
      category,
      template_body,
      is_default,
    };
  }

  /**
   * Deletes a WhatsApp message template.
   */
  static deleteWhatsAppTemplate(id: string): void {
    const db = getDatabase();
    db.prepare("DELETE FROM whatsapp_templates WHERE id = ?").run(id);
  }

  /**
   * Finds duplicate lead clusters by phone number or email address.
   */
  static getDuplicateClusters(): { phoneDuplicates: DuplicateCluster[]; emailDuplicates: DuplicateCluster[]; totalDuplicateLeads: number } {
    const db = getDatabase();

    // 1. Phone duplicates (normalized to 10-digit clean phone to catch +91, spaces and formatting variations)
    const phoneRows = db.prepare(`
      SELECT 
        SUBSTR(REPLACE(REPLACE(REPLACE(REPLACE(phone, '+91', ''), '+', ''), ' ', ''), '-', ''), -10) as clean_phone,
        COUNT(*) as cnt 
      FROM leads 
      WHERE phone IS NOT NULL AND LENGTH(REPLACE(REPLACE(REPLACE(phone, '+', ''), ' ', ''), '-', '')) >= 10
      GROUP BY clean_phone 
      HAVING cnt > 1 
      ORDER BY cnt DESC 
      LIMIT 100
    `).all() as { clean_phone: string; cnt: number }[];

    const phoneDuplicates: DuplicateCluster[] = [];
    let leadCount = 0;

    for (const pr of phoneRows) {
      const clusterLeads = db.prepare(`
        SELECT leads.*, users.name as assigned_user_name, dispositions.name as disposition_name, campaigns.name as campaign_name
        FROM leads
        LEFT JOIN users ON leads.assigned_to = users.id
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
        WHERE SUBSTR(REPLACE(REPLACE(REPLACE(REPLACE(leads.phone, '+91', ''), '+', ''), ' ', ''), '-', ''), -10) = ?
        ORDER BY leads.created_at DESC
      `).all(pr.clean_phone) as any[];

      const mappedLeads: Lead[] = clusterLeads.map((r) => ({
        ...r,
        raw_attributes: this.safeParseJson(r.raw_attributes),
      }));

      leadCount += mappedLeads.length;
      phoneDuplicates.push({
        key: pr.clean_phone,
        field: 'phone',
        count: pr.cnt,
        leads: mappedLeads,
      });
    }

    // 2. Email duplicates
    const emailRows = db.prepare(`
      SELECT email, COUNT(*) as cnt 
      FROM leads 
      WHERE email IS NOT NULL AND TRIM(email) != '' 
      GROUP BY email 
      HAVING cnt > 1 
      ORDER BY cnt DESC 
      LIMIT 100
    `).all() as { email: string; cnt: number }[];

    const emailDuplicates: DuplicateCluster[] = [];
    for (const er of emailRows) {
      const clusterLeads = db.prepare(`
        SELECT leads.*, users.name as assigned_user_name, dispositions.name as disposition_name, campaigns.name as campaign_name
        FROM leads
        LEFT JOIN users ON leads.assigned_to = users.id
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
        WHERE leads.email = ?
        ORDER BY leads.created_at DESC
      `).all(er.email) as any[];

      const mappedLeads: Lead[] = clusterLeads.map((r) => ({
        ...r,
        raw_attributes: this.safeParseJson(r.raw_attributes),
      }));

      leadCount += mappedLeads.length;
      emailDuplicates.push({
        key: er.email,
        field: 'email',
        count: er.cnt,
        leads: mappedLeads,
      });
    }

    return {
      phoneDuplicates,
      emailDuplicates,
      totalDuplicateLeads: leadCount,
    };
  }

  /**
   * Merges duplicate leads into a primary lead and removes duplicates.
   */
  static mergeLeads(primaryLeadId: number, duplicateLeadIds: number[]): { success: boolean; primaryLead: Lead } {
    const db = getDatabase();
    if (!duplicateLeadIds || duplicateLeadIds.length === 0) {
      throw new Error("No duplicate lead IDs provided for merge");
    }

    const mergeTx = db.transaction(() => {
      const primaryRow = db.prepare("SELECT * FROM leads WHERE id = ?").get(primaryLeadId) as any;
      if (!primaryRow) throw new Error(`Primary lead ID ${primaryLeadId} not found`);

      const placeholders = duplicateLeadIds.map(() => "?").join(",");
      const duplicateRows = db.prepare(`SELECT * FROM leads WHERE id IN (${placeholders})`).all(...duplicateLeadIds) as any[];

      // Consolidate raw_attributes
      const primaryAttrs = this.safeParseJson(primaryRow.raw_attributes);
      let consolidatedScore = primaryAttrs.score || 0;
      const consolidatedNotes: string[] = primaryRow.notes ? [primaryRow.notes] : [];

      for (const d of duplicateRows) {
        const dAttrs = this.safeParseJson(d.raw_attributes);
        for (const [k, v] of Object.entries(dAttrs)) {
          if (primaryAttrs[k] === undefined || primaryAttrs[k] === null || primaryAttrs[k] === "") {
            primaryAttrs[k] = v;
          }
        }
        if (typeof dAttrs.score === "number" && dAttrs.score > consolidatedScore) {
          consolidatedScore = dAttrs.score;
        }
        if (d.notes && !consolidatedNotes.includes(d.notes)) {
          consolidatedNotes.push(`[Merged from ${d.lead_code}]: ${d.notes}`);
        }
      }
      primaryAttrs.score = consolidatedScore;

      // Update primary lead
      db.prepare(`
        UPDATE leads 
        SET raw_attributes = @attrs, notes = @notes, updated_at = CURRENT_TIMESTAMP
        WHERE id = @id
      `).run({
        id: primaryLeadId,
        attrs: JSON.stringify(primaryAttrs),
        notes: consolidatedNotes.join("\n\n"),
      });

      // Crucial: Re-link historical activity logs and tasks to the primary surviving record
      // to prevent ON DELETE CASCADE from wiping out past consultation calls, notes and callbacks!
      db.prepare(`UPDATE lead_activities SET lead_id = ? WHERE lead_id IN (${placeholders})`).run(primaryLeadId, ...duplicateLeadIds);
      db.prepare(`UPDATE crm_tasks SET lead_id = ? WHERE lead_id IN (${placeholders})`).run(primaryLeadId, ...duplicateLeadIds);

      // Delete duplicate leads
      db.prepare(`DELETE FROM leads WHERE id IN (${placeholders})`).run(...duplicateLeadIds);

      // Log lead activity on primary surviving record
      const duplicateCodes = duplicateRows.map((d) => d.lead_code).join(", ");
      this.logLeadActivity({
        lead_id: primaryLeadId,
        activity_type: "field_update",
        title: `Duplicate Records Merged (${duplicateLeadIds.length})`,
        description: `Merged data, consultation history and notes from duplicate records: ${duplicateCodes}`,
        new_value: `${duplicateLeadIds.length} records consolidated`,
        performed_by_name: "Admin",
      });

      // Log global system activity
      this.logActivity(
        "LEAD_MERGE",
        `Merged ${duplicateLeadIds.length} duplicate record(s) into primary lead ${primaryRow.lead_code}`,
        duplicateLeadIds.length + 1,
        JSON.stringify({ primaryLeadId, duplicateLeadIds }),
        "admin"
      );
    });

    mergeTx();
    this.invalidateCache();

    return {
      success: true,
      primaryLead: this.getLeadById(primaryLeadId)!,
    };
  }

  static getAssignmentRules(): AssignmentRule[] {
    return AssignmentBatchService.getAssignmentRules();
  }

  static autoDistributeLeads(maxCount: number = 250): {
    totalAssigned: number;
    ruleAssigned: number;
    roundRobinAssigned: number;
    counselorBreakdown: Record<string, number>;
  } {
    return AssignmentBatchService.autoDistributeLeads(maxCount);
  }

  static getPerformanceMetrics(): { leaderboard: CounselorMetric[]; funnel: FunnelStage[] } {
    return CallAnalyticsReportService.getPerformanceMetrics();
  }

  /**
   * Fast inline single-field update (status, score, assigned_to, raw_attributes).
   */
  static updateLeadField(
    leadId: number,
    field: string,
    value: any,
    options?: { currentUser?: User | null; overridePolicy?: boolean }
  ): { success: boolean; lead: Lead } {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as any;
    if (!existing) throw new Error(`Lead ${leadId} not found`);

    withDbRetry(() => {
      db.transaction(() => {
        if (field === "status") {
          const isExempt =
            options?.currentUser?.role === "admin" ||
            options?.currentUser?.role === "team_lead";
          if (options?.currentUser && !isExempt && !options?.overridePolicy) {
            throw new Error(
              "Policy Restriction: Lead stage is calculated automatically by CRM from validated call outcomes. Manual stage change requires Supervisor (Admin or Team Lead) permission."
            );
          }
          db.prepare("UPDATE leads SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(value, leadId);
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "stage_change",
            title: `Stage Changed: ${existing.status} → ${value}${isExempt ? " (Supervisor Override)" : ""}`,
            description: `Stage updated directly to "${value}"`,
            old_value: existing.status,
            new_value: String(value),
            performed_by_name: options?.currentUser?.name || "User",
          });
        } else if (field === "assigned_to") {
          // Enforce Counselor Lock Policy
          const policyCheck = PolicyService.validateReassignment({
            leadId,
            newUserId: value || null,
            currentUser: options?.currentUser,
            overridePolicy: options?.overridePolicy,
          });

          if (!policyCheck.allowed) {
            throw new Error(policyCheck.message || "Reassignment blocked by Counselor Ownership Lock Policy");
          }

          this.applyReassignmentHandoff(db, leadId, value || null);
          db.prepare("UPDATE leads SET assigned_to = ?, assigned_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(value || null, leadId);
          const user = value ? (db.prepare("SELECT name FROM users WHERE id = ?").get(value) as { name: string } | undefined) : undefined;
          const counselorName = user ? user.name : (value ? "Counselor" : "Unassigned");
          const performerRole = options?.currentUser?.role === "team_lead" ? "Team Leader" : "Admin";

          const title = policyCheck.is_override
            ? `Counselor Lock Overridden: Assigned to ${counselorName}`
            : `Assigned to: ${counselorName}`;

          const description = policyCheck.is_override
            ? `Manual override by ${performerRole} (previous call with ${policyCheck.counselor_name} was ${policyCheck.days_since_call}d ago)`
            : `Ownership updated to ${counselorName}`;

          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "assigned",
            title,
            description,
            old_value: existing.assigned_to ? String(existing.assigned_to) : "Unassigned",
            new_value: counselorName,
            metadata: policyCheck.is_override
              ? { is_override: true, days_since_call: policyCheck.days_since_call, previous_counselor: policyCheck.counselor_name }
              : null,
            performed_by_name: options?.currentUser?.name || performerRole,
          });
        } else if (field === "disposition_id") {
          db.prepare("UPDATE leads SET disposition_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(value || null, leadId);
          const disp = value ? (db.prepare("SELECT name, color, score FROM dispositions WHERE id = ?").get(value) as any) : null;
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "disposition",
            title: `Disposition: ${disp ? disp.name : "Cleared"}`,
            description: disp ? `Call outcome marked as ${disp.name}` : "Disposition removed",
            new_value: disp?.name || null,
            metadata: disp ? { color: disp.color, score: disp.score } : null,
            performed_by_name: "Counselor",
          });
        } else if (field === "campaign_id") {
          db.prepare("UPDATE leads SET campaign_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(value || null, leadId);
          const camp = value ? (db.prepare("SELECT name FROM campaigns WHERE id = ?").get(value) as { name: string } | undefined) : undefined;
          const newCampName = camp ? camp.name : (value ? "Campaign" : "None / Unassigned");
          const oldCamp = existing.campaign_id ? (db.prepare("SELECT name FROM campaigns WHERE id = ?").get(existing.campaign_id) as { name: string } | undefined)?.name : "None";
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "field_update",
            title: `Campaign Re-attributed: ${newCampName}`,
            description: `Lead transferred from "${oldCamp}" to "${newCampName}"`,
            old_value: oldCamp,
            new_value: newCampName,
            performed_by_name: "Admin",
          });
        } else if (field === "phone") {
          // If the incoming value is masked, staff didn't type a new number; preserve existing raw digits
          if (!isMaskedPhone(value) && value && value.trim() !== existing.phone) {
            db.prepare("UPDATE leads SET phone = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(value.trim(), leadId);
            this.logLeadActivity({
              lead_id: leadId,
              activity_type: "field_update",
              title: "Student Phone Updated",
              description: `Phone number updated by ${options?.currentUser?.name || "Staff"}`,
              performed_by_name: options?.currentUser?.name || "Staff",
            });
          }
        } else if (field === "tags") {
          const tagsArr = Array.isArray(value) ? value : [];
          db.prepare("UPDATE leads SET tags = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(JSON.stringify(tagsArr), leadId);
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "field_update",
            title: "Lead Tags Updated",
            description: tagsArr.length > 0 ? `Active tags: ${tagsArr.join(", ")}` : "All tags cleared",
            new_value: tagsArr.join(", "),
            performed_by_name: "Counselor",
          });
        } else {
          // Attribute field (e.g. score, school, city, stream)
          const attrs = this.safeParseJson(existing.raw_attributes);
          const oldValue = attrs[field];
          attrs[field] = value;
          db.prepare("UPDATE leads SET raw_attributes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(JSON.stringify(attrs), leadId);
          this.logLeadActivity({
            lead_id: leadId,
            activity_type: "field_update",
            title: `Field Updated: ${field}`,
            description: `Changed from "${oldValue ?? "—"}" to "${value}"`,
            old_value: oldValue !== undefined ? String(oldValue) : null,
            new_value: String(value),
            performed_by_name: "User",
          });
        }
      })();
    });

    this.invalidateCache(existing.assigned_to || options?.currentUser?.id || undefined);
    try {
      SyncService.publish("lead_updated", "FIELD_UPDATED", {
        entityId: leadId,
        data: { field, value },
      });
    } catch {}
    const userScope = options?.currentUser
      ? {
          userId: options.currentUser.id,
          role: options.currentUser.role,
          canViewAllLeads: options.currentUser.role === "admin" || options.currentUser.role === "team_lead",
          name: options.currentUser.name,
        }
      : null;
    return {
      success: true,
      lead: this.getLeadById(leadId, userScope)!,
    };
  }

  /**
   * Updates tags on a single lead with rich audit trail tracking.
   */
  static updateLeadTags(leadId: number, tags: string[]): Lead {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId) as any;
    if (!existing) throw new Error(`Lead ${leadId} not found`);

    const oldTags = this.safeParseArray(existing.tags);
    const cleanTags = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
    const tagsJson = JSON.stringify(cleanTags);

    db.prepare("UPDATE leads SET tags = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(tagsJson, leadId);

    // Compute diff for audit log
    const added = cleanTags.filter((t) => !oldTags.includes(t));
    const removed = oldTags.filter((t) => !cleanTags.includes(t));

    if (added.length > 0 || removed.length > 0) {
      let desc = "";
      if (added.length > 0 && removed.length > 0) {
        desc = `Added: [${added.join(", ")}], Removed: [${removed.join(", ")}]`;
      } else if (added.length > 0) {
        desc = `Added tags: ${added.join(", ")}`;
      } else {
        desc = `Removed tags: ${removed.join(", ")}`;
      }

      this.logLeadActivity({
        lead_id: leadId,
        activity_type: "field_update",
        title: added.length > 0 ? `Tags Updated (+${added.join(", ")})` : `Tags Removed (-${removed.join(", ")})`,
        description: desc,
        old_value: oldTags.join(", ") || null,
        new_value: cleanTags.join(", ") || null,
        performed_by_name: "Counselor",
      });
    }

    this.invalidateCache(existing.assigned_to || undefined);
    try {
      SyncService.publish("lead_updated", "TAGS_UPDATED", {
        entityId: leadId,
        data: { tags: cleanTags },
      });
    } catch {}
    return this.getLeadById(leadId)!;
  }

  /**
   * Bulk updates campaign attribution for selected or filtered leads.
   */
  static bulkUpdateCampaign(
    leadIds: number[],
    campaignId: string | null,
    applyToAllFiltered?: boolean,
    filterParams?: FilterParams,
    performedByName: string = "Admin",
    taskConfig?: BulkTaskConfig
  ): { affectedCount: number; message: string } {
    const db = getDatabase();
    let targetIds = leadIds;

    if (applyToAllFiltered && filterParams) {
      const { whereClause, queryParams } = this.buildWhereClause(filterParams);
      const rows = db.prepare(`
        SELECT leads.id 
        FROM leads 
        LEFT JOIN users ON leads.assigned_to = users.id 
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id 
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id 
        ${whereClause}
      `).all(queryParams) as { id: number }[];
      targetIds = rows.map((r) => r.id);
    }

    if (targetIds.length === 0) {
      return { affectedCount: 0, message: "No leads selected for campaign re-attribution." };
    }

    const cleanCampId =
      campaignId && campaignId !== "unassigned" && campaignId !== "none" && String(campaignId).trim() !== ""
        ? String(campaignId).trim()
        : null;

    let campName = "None / Unassigned";
    if (cleanCampId) {
      const camp = db.prepare("SELECT name FROM campaigns WHERE id = ?").get(cleanCampId) as { name: string } | undefined;
      if (!camp) {
        throw new Error(`Campaign "${cleanCampId}" not found.`);
      }
      campName = camp.name;
    }

    const updateStmt = db.prepare(`UPDATE leads SET campaign_id = @campaignId, updated_at = CURRENT_TIMESTAMP WHERE id = @id`);
    const insertActivity = db.prepare(`
      INSERT INTO lead_activities (lead_id, activity_type, title, description, new_value, performed_by_name)
      VALUES (?, 'field_update', ?, ?, ?, ?)
    `);

    const tx = db.transaction(() => {
      for (const id of targetIds) {
        updateStmt.run({ id, campaignId: cleanCampId });
        insertActivity.run(
          id,
          `Campaign Re-attributed: ${campName}`,
          `Lead transferred to campaign "${campName}" via bulk action`,
          campName,
          performedByName
        );
      }
      db.prepare(`
        INSERT INTO activity_logs (action_type, description, affected_count, performed_by)
        VALUES ('bulk_campaign_update', 'Re-attributed ' || @count || ' leads to campaign ' || @campName, @count, @performedBy)
      `).run({ count: targetIds.length, campName, performedBy: performedByName });
    });

    tx();
    this.invalidateCache();

    let resultMessage = `Successfully re-attributed ${targetIds.length} leads to "${campName}"!`;

    // Optional: Create Follow-up Tasks and notify Callers
    if (taskConfig?.create_task && targetIds.length > 0) {
      const taskRes = TasksService.createBulkTasksForLeads({
        leadIds: targetIds,
        taskConfig,
        createdBy: performedByName,
        sourceAction: "bulk_campaign",
      });
      if (taskRes.tasksCreated > 0) {
        resultMessage += ` Scheduled ${taskRes.tasksCreated} [${taskConfig.priority.toUpperCase()}] priority task(s) for ${taskRes.counselorCount} assigned caller(s).`;
      }
    }

    return {
      affectedCount: targetIds.length,
      message: resultMessage,
    };
  }

  /**
   * Bulk adds, removes, or sets tags for selected or filtered leads.
   */
  static bulkUpdateTags(request: {
    lead_ids?: number[];
    action: "add" | "remove" | "set";
    tags: string[];
    apply_to_all_filtered?: boolean;
    filter_params?: FilterParams;
    task_config?: BulkTaskConfig;
    performed_by_name?: string;
  }): { affectedCount: number; message: string } {
    const db = getDatabase();
    let targetIds = request.lead_ids || [];

    if (request.apply_to_all_filtered && request.filter_params) {
      const { whereClause, queryParams } = this.buildWhereClause(request.filter_params);
      const rows = db.prepare(`
        SELECT leads.id 
        FROM leads 
        LEFT JOIN users ON leads.assigned_to = users.id 
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id 
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id 
        ${whereClause}
      `).all(queryParams) as { id: number }[];
      targetIds = rows.map((r) => r.id);
    }

    if (targetIds.length === 0) {
      return { affectedCount: 0, message: "No leads selected for tag modification." };
    }

    const targetTags = request.tags.map((t) => t.trim()).filter(Boolean);
    if (targetTags.length === 0) {
      return { affectedCount: 0, message: "No tags specified." };
    }

    const placeholders = targetIds.map(() => "?").join(",");
    const rows = db.prepare(`SELECT id, tags FROM leads WHERE id IN (${placeholders})`).all(...targetIds) as { id: number; tags: string }[];

    const updateStmt = db.prepare(`UPDATE leads SET tags = @tags, updated_at = CURRENT_TIMESTAMP WHERE id = @id`);
    const insertActivity = db.prepare(`
      INSERT INTO lead_activities (lead_id, activity_type, title, description, new_value, performed_by_name)
      VALUES (?, 'field_update', ?, ?, ?, ?)
    `);

    const performerName = request.performed_by_name || "Counselor";

    const tx = db.transaction(() => {
      for (const row of rows) {
        const curTags = LeadsService.safeParseArray(row.tags);
        let nextTags: string[] = [];

        if (request.action === "add") {
          nextTags = Array.from(new Set([...curTags, ...targetTags]));
        } else if (request.action === "remove") {
          nextTags = curTags.filter((t) => !targetTags.includes(t));
        } else {
          nextTags = targetTags;
        }

        const tagsJson = JSON.stringify(nextTags);
        updateStmt.run({ id: row.id, tags: tagsJson });

        const title = request.action === "add"
          ? `Bulk Tag Added (+${targetTags.join(", ")})`
          : `Bulk Tag Removed (-${targetTags.join(", ")})`;
        const desc = request.action === "add"
          ? `Added tags [${targetTags.join(", ")}] via bulk action. Active: [${nextTags.join(", ")}]`
          : `Removed tags [${targetTags.join(", ")}] via bulk action. Active: [${nextTags.join(", ")}]`;

        insertActivity.run(row.id, title, desc, nextTags.join(", "), performerName);
      }

      db.prepare(`
        INSERT INTO activity_logs (action_type, description, affected_count, performed_by)
        VALUES ('bulk_tags', 'Updated tags for ' || @count || ' leads', @count, @performedBy)
      `).run({ count: targetIds.length, performedBy: performerName });
    });

    tx();
    this.invalidateCache();

    let resultMessage = `Successfully updated tags for ${targetIds.length} leads (${request.action}: ${targetTags.join(", ")})!`;

    // Optional: Create Follow-up Tasks and notify Callers
    if (request.task_config?.create_task && targetIds.length > 0) {
      const taskRes = TasksService.createBulkTasksForLeads({
        leadIds: targetIds,
        taskConfig: request.task_config,
        createdBy: performerName,
        sourceAction: "bulk_tags",
      });
      if (taskRes.tasksCreated > 0) {
        resultMessage += ` Scheduled ${taskRes.tasksCreated} [${request.task_config.priority.toUpperCase()}] priority task(s) for ${taskRes.counselorCount} assigned caller(s).`;
      }
    }

    return {
      affectedCount: targetIds.length,
      message: resultMessage,
    };
  }

  static getFilteredAnalyticsReport(
    params: AnalyticsReportParams,
    userScope?: UserScope,
    options?: { numbersOnly?: boolean; breakdownOnly?: boolean }
  ): AnalyticsReportData {
    return CallAnalyticsReportService.getFilteredAnalyticsReport(params, userScope, options);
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
    rows: any[];
  } {
    return CallAnalyticsReportService.getAnalyticsDrilldown(params, drilldownType, extra, userScope);
  }

  /**
   * Resolves either a numeric lead ID or a lead_code (e.g. "LD-265380") to numeric lead.id.
   */
  static resolveLeadId(identifier: string | number): number | null {
    const raw = decodeURIComponent(String(identifier || "")).trim();
    if (!raw) return null;
    const asNum = Number(raw);
    if (Number.isInteger(asNum) && asNum > 0) return asNum;

    const db = getDatabase();
    const row = db
      .prepare("SELECT id FROM leads WHERE UPPER(lead_code) = UPPER(?) LIMIT 1")
      .get(raw) as { id: number } | undefined;
    return row?.id ?? null;
  }

  /**
   * Finds all leads matching any linked phone number (Primary, WhatsApp, Alternate Contacts, or dynamic attributes).
   */
  static resolveLeadsByPhone(rawPhone: string, userScope?: UserScope | null) {
    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();
    const norm = normalizeAndValidatePhone(String(rawPhone || ""), defaultCc);
    const digits = norm.valid ? norm.digits : String(rawPhone || "").replace(/[^0-9]/g, "");
    const last10 = norm.valid ? norm.local10 : digits.slice(-10);
    if (last10.length < 7) return [];

    const scopeClause =
      userScope && !userScope.canViewAllLeads
        ? "WHERE assigned_to = ?"
        : "";
    const scopeParams = userScope && !userScope.canViewAllLeads ? [userScope.userId] : [];

    const rows = db
      .prepare(
        `SELECT id, lead_code, name, phone, phone_digits, whatsapp_phone, alternate_contacts, raw_attributes, updated_at
         FROM leads ${scopeClause}
         ORDER BY updated_at DESC, id DESC`
      )
      .all(...scopeParams) as any[];

    const matches: Array<{
      id: number;
      lead_code: string;
      name: string;
      matched_label: string;
      priority: number;
    }> = [];

    const matchesDigits = (val?: string | null): boolean => {
      if (!val) return false;
      const d = String(val).replace(/[^0-9]/g, "");
      if (d.length < 7) return false;
      return d === digits || d.slice(-10) === last10;
    };

    for (const r of rows) {
      if (matchesDigits(r.phone_digits) || matchesDigits(r.phone)) {
        matches.push({ id: r.id, lead_code: r.lead_code, name: r.name, matched_label: "Primary", priority: 1 });
        continue;
      }
      if (matchesDigits(r.whatsapp_phone)) {
        matches.push({ id: r.id, lead_code: r.lead_code, name: r.name, matched_label: "WhatsApp", priority: 2 });
        continue;
      }

      let foundLabel: string | null = null;
      if (r.alternate_contacts) {
        try {
          const alts = JSON.parse(r.alternate_contacts);
          if (Array.isArray(alts)) {
            for (const c of alts) {
              if (matchesDigits(c?.phone)) {
                foundLabel = String(c?.label || "Alternate");
                break;
              }
            }
          }
        } catch {}
      }
      if (foundLabel) {
        matches.push({ id: r.id, lead_code: r.lead_code, name: r.name, matched_label: foundLabel, priority: 3 });
        continue;
      }

      if (r.raw_attributes) {
        try {
          const attrs = JSON.parse(r.raw_attributes);
          if (attrs && typeof attrs === "object") {
            for (const [k, v] of Object.entries(attrs)) {
              if (/phone|mobile|contact|whatsapp|tel|father|mother|guardian|cell|number/i.test(k) && typeof v === "string") {
                if (matchesDigits(v)) {
                  foundLabel = k;
                  break;
                }
              }
            }
          }
        } catch {}
      }
      if (foundLabel) {
        matches.push({ id: r.id, lead_code: r.lead_code, name: r.name, matched_label: foundLabel, priority: 4 });
      }
    }

    matches.sort((a, b) => a.priority - b.priority);
    return matches;
  }

  /**
   * Returns a complete 360° bundle for a lead: profile, timeline activities, CallSync calls, tasks, and WhatsApp history.
   */
  static getLeadFullBundle(leadId: number, userScope?: UserScope | null, unmask = false) {
    const lead = this.getLeadById(leadId, userScope, unmask);
    if (!lead) return null;

    const db = getDatabase();
    const activities = this.getLeadActivities(leadId);
    const calls = db
      .prepare(
        `SELECT l.id, l.call_type, l.duration_sec, l.ring_sec, l.contact_number, l.matched_label,
                l.caller_name, l.user_id, l.recording_url, l.note, l.call_timestamp, l.call_time_ist
         FROM callsync_logs l
         WHERE l.lead_id = ?
         ORDER BY l.call_timestamp DESC
         LIMIT 50`
      )
      .all(leadId);

    let tasks: any[] = [];
    try {
      tasks = db
        .prepare("SELECT * FROM lead_tasks WHERE lead_id = ? ORDER BY created_at DESC LIMIT 25")
        .all(leadId);
    } catch {
      try {
        tasks = db
          .prepare("SELECT * FROM tasks WHERE lead_id = ? ORDER BY created_at DESC LIMIT 25")
          .all(leadId);
      } catch {
        tasks = [];
      }
    }

    let conversations: any[] = [];
    let recentMessages: any[] = [];
    try {
      conversations = db
        .prepare("SELECT * FROM whatsapp_conversations WHERE lead_id = ? ORDER BY last_message_at DESC")
        .all(leadId);
      if (conversations.length > 0) {
        const convIds = conversations.map((c) => c.id);
        const placeholders = convIds.map(() => "?").join(",");
        recentMessages = db
          .prepare(
            `SELECT * FROM whatsapp_messages WHERE conversation_id IN (${placeholders})
             ORDER BY created_at DESC LIMIT 30`
          )
          .all(...convIds);
      }
    } catch {
      conversations = [];
      recentMessages = [];
    }

    const scoringConfig = ScoringService.getScoringConfig(lead.campaign_id);
    const scoreResult = ScoringService.calculateScoreWithBreakdown(lead, scoringConfig);
    const scoredLead = { ...lead, lead_score: scoreResult.score };

    return {
      lead: scoredLead,
      activities,
      calls,
      tasks,
      whatsapp: {
        conversations,
        recent_messages: recentMessages,
      },
      scoring_config: scoringConfig,
      score_breakdown: scoreResult.breakdown,
    };
  }

  static createSingleLead(
    input: {
      name: string;
      phone: string;
      email?: string | null;
      whatsapp_phone?: string | null;
      campaign_id?: string | null;
      assigned_to?: string | null;
      status?: string;
      tags?: string[];
      attributes?: Record<string, any>;
      alternate_contacts?: LeadAlternateContact[];
      allow_duplicate?: boolean;
      source?: "manual" | "api";
    },
    currentUser?: User | null
  ) {
    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();
    const norm = normalizeAndValidatePhone(String(input.phone || ""), defaultCc);
    if (!norm.valid) {
      throw new Error(norm.error || "Invalid phone number");
    }

    if (!input.allow_duplicate) {
      const existing = this.resolveLeadsByPhone(norm.e164);
      if (existing.length > 0) {
        const err: any = new Error(`Lead already exists with this phone (${existing[0].lead_code})`);
        err.status = 409;
        err.existingLead = this.getLeadById(existing[0].id) || existing[0];
        throw err;
      }
    }

    const maxId = (db.prepare("SELECT MAX(id) as maxId FROM leads").get() as any)?.maxId || 0;
    const leadCode = `LD-${String(maxId + 1).padStart(6, "0")}`;
    const waNorm = input.whatsapp_phone ? normalizeAndValidatePhone(String(input.whatsapp_phone), defaultCc) : null;
    const whatsappPhone = waNorm?.valid ? waNorm.e164 : input.whatsapp_phone || null;
    const normalizedAssignee =
      input.assigned_to && input.assigned_to !== "unassigned" ? input.assigned_to : null;
    const normalizedCampaign = input.campaign_id ? input.campaign_id : null;
    const source = input.source === "manual" ? "manual" : "api";

    const res = db
      .prepare(
        `INSERT INTO leads (
          lead_code, name, phone, phone_digits, email, whatsapp_phone,
          campaign_id, assigned_to, status, tags, raw_attributes, alternate_contacts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        leadCode,
        String(input.name || "").trim(),
        norm.e164,
        norm.digits,
        input.email || null,
        whatsappPhone,
        normalizedCampaign,
        normalizedAssignee,
        input.status || "New",
        JSON.stringify(Array.isArray(input.tags) ? input.tags : []),
        JSON.stringify(input.attributes && typeof input.attributes === "object" ? input.attributes : {}),
        JSON.stringify(Array.isArray(input.alternate_contacts) ? input.alternate_contacts : [])
      );

    const leadId = Number(res.lastInsertRowid);
    this.invalidateCache();
    try {
      CallSyncService.relinkUnmatchedCalls([leadId]);
    } catch {
      // non-blocking
    }
    this.logLeadActivity({
      lead_id: leadId,
      activity_type: "created",
      title: source === "manual" ? "Lead Created Manually" : "Lead Created via API",
      description: `Lead ${leadCode} created (${norm.e164})`,
      performed_by_id: currentUser?.id || null,
      performed_by_name: currentUser?.name || (source === "manual" ? "Admin" : "API"),
      performed_by_role: currentUser?.role || "admin",
    });

    const created = this.getLeadById(leadId);
    WebhookService.dispatch("lead.created", { lead: created });
    return created;
  }

  static upsertLeadByPhone(
    input: {
      name?: string;
      phone: string;
      email?: string | null;
      whatsapp_phone?: string | null;
      campaign_id?: string | null;
      assigned_to?: string | null;
      status?: string;
      tags?: string[];
      attributes?: Record<string, any>;
      force_overwrite_status?: boolean;
      force_reassign?: boolean;
    },
    currentUser?: User | null
  ) {
    const db = getDatabase();
    const defaultCc = getDefaultCountryCode();
    const norm = normalizeAndValidatePhone(String(input.phone || ""), defaultCc);
    if (!norm.valid) {
      throw new Error(norm.error || "Invalid phone number");
    }

    const existingMatches = this.resolveLeadsByPhone(norm.e164);
    if (existingMatches.length === 0) {
      const lead = this.createSingleLead(
        {
          name: input.name || `Lead (${norm.local10.slice(-4)})`,
          phone: norm.e164,
          email: input.email,
          whatsapp_phone: input.whatsapp_phone,
          campaign_id: input.campaign_id,
          assigned_to: input.assigned_to,
          status: input.status,
          tags: input.tags,
          attributes: input.attributes,
          allow_duplicate: true,
        },
        currentUser
      );
      return { action: "created" as const, lead };
    }

    const targetId = existingMatches[0].id;
    const current = db.prepare("SELECT * FROM leads WHERE id = ?").get(targetId) as any;

    let mergedAttrs: Record<string, any> = {};
    try {
      mergedAttrs = current.raw_attributes ? JSON.parse(current.raw_attributes) : {};
    } catch {}
    if (input.attributes && typeof input.attributes === "object") {
      for (const [k, v] of Object.entries(input.attributes)) {
        if (v !== undefined && v !== null && v !== "") mergedAttrs[k] = v;
      }
    }

    let mergedTags: string[] = [];
    try {
      mergedTags = current.tags ? JSON.parse(current.tags) : [];
    } catch {}
    if (Array.isArray(input.tags)) {
      mergedTags = Array.from(new Set([...mergedTags, ...input.tags.filter(Boolean)]));
    }

    const waNorm = input.whatsapp_phone ? normalizeAndValidatePhone(String(input.whatsapp_phone), defaultCc) : null;
    const nextWhatsapp = waNorm?.valid ? waNorm.e164 : input.whatsapp_phone || current.whatsapp_phone;
    const nextName = input.name && input.name.trim() ? input.name.trim() : current.name;
    const nextEmail = input.email || current.email;
    const nextCampaign = input.campaign_id || current.campaign_id;
    const nextAssignedTo = input.force_reassign && input.assigned_to ? input.assigned_to : current.assigned_to;
    const nextStatus = input.force_overwrite_status && input.status ? input.status : current.status;

    db.prepare(
      `UPDATE leads
       SET name = ?, email = ?, whatsapp_phone = ?, campaign_id = ?, assigned_to = ?, status = ?,
           tags = ?, raw_attributes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(
      nextName,
      nextEmail,
      nextWhatsapp,
      nextCampaign,
      nextAssignedTo,
      nextStatus,
      JSON.stringify(mergedTags),
      JSON.stringify(mergedAttrs),
      targetId
    );

    this.logLeadActivity({
      lead_id: targetId,
      activity_type: "field_update",
      title: "Lead Updated via Upsert API",
      description: `Merged incoming API fields (${existingMatches[0].matched_label} match)`,
      performed_by_id: currentUser?.id || null,
      performed_by_name: currentUser?.name || "API",
      performed_by_role: currentUser?.role || "admin",
    });
    try {
      CallSyncService.relinkUnmatchedCalls([targetId]);
    } catch {
      // non-blocking
    }

    const updated = this.getLeadById(targetId);
    WebhookService.dispatch("lead.updated", { lead: updated, matched_label: existingMatches[0].matched_label });
    return { action: "updated" as const, matched_label: existingMatches[0].matched_label, lead: updated };
  }

  static deleteLeadById(leadId: number) {
    const db = getDatabase();
    const existing = db.prepare("SELECT id, lead_code, name FROM leads WHERE id = ?").get(leadId) as any;
    if (!existing) return false;
    db.prepare("DELETE FROM leads WHERE id = ?").run(leadId);
    WebhookService.dispatch("lead.deleted", { id: existing.id, lead_code: existing.lead_code, name: existing.name });
    return true;
  }

  static previewImpact(params: {
    action: "campaign_change" | "assign_change";
    lead_ids?: number[];
    apply_to_all_filtered?: boolean;
    filter_params?: FilterParams;
    target_campaign_id?: string | null;
    target_user_id?: string | null;
    skip_other_campaigns?: boolean;
  }): LeadImpactPreview {
    const emptyPreview: LeadImpactPreview = {
      total_leads: 0,
      assigned_count: 0,
      reassign_from_others_count: 0,
      prior_work_count: 0,
      active_batch_count: 0,
      different_campaign_count: 0,
      no_campaign_count: 0,
      same_campaign_count: 0,
      other_campaigns_total_count: 0,
      affected_callers: [],
      affected_batches: [],
      affected_campaigns: [],
      has_clashes: false,
    };

    const {
      action,
      lead_ids,
      apply_to_all_filtered,
      filter_params,
      target_campaign_id,
      target_user_id,
      skip_other_campaigns,
    } = params;

    const cleanLeadIds = Array.isArray(lead_ids)
      ? Array.from(new Set(lead_ids.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)))
      : [];

    if (!(apply_to_all_filtered && filter_params) && cleanLeadIds.length === 0) {
      return emptyPreview;
    }

    const db = getDatabase();
    const targetCampaignId =
      target_campaign_id && String(target_campaign_id).trim() !== "" ? String(target_campaign_id).trim() : null;
    const targetUserId =
      target_user_id && String(target_user_id).trim() !== "" ? String(target_user_id).trim() : null;

    const runQueries = (): LeadImpactPreview => {
      const conditions: string[] = [];
      const queryParams: Record<string, any> = {
        target_campaign_id: targetCampaignId,
        target_user_id: targetUserId,
      };
      let extraJoin = "";

      if (apply_to_all_filtered && filter_params) {
        const built = this.buildWhereClause(filter_params);
        if (built.whereClause) {
          conditions.push(built.whereClause.replace(/^WHERE\s+/i, ""));
        }
        Object.assign(queryParams, built.queryParams);
      } else if (cleanLeadIds.length <= 500) {
        const placeholders = cleanLeadIds.map((id, idx) => {
          const key = `impact_id_${idx}`;
          queryParams[key] = id;
          return `@${key}`;
        });
        conditions.push(`leads.id IN (${placeholders.join(", ")})`);
      } else {
        extraJoin = " INNER JOIN temp._impact_preview_ids ipi ON ipi.id = leads.id";
      }

      if (skip_other_campaigns && targetCampaignId) {
        conditions.push(`(leads.campaign_id IS NULL OR leads.campaign_id = @target_campaign_id)`);
      }

      const buildWhere = (extraCond?: string) => {
        const all = extraCond ? [...conditions, extraCond] : conditions;
        return all.length > 0 ? `WHERE ${all.join(" AND ")}` : "";
      };

      const baseJoins = `
        ${extraJoin}
        LEFT JOIN users ON leads.assigned_to = users.id
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      `;

      const diffCampExpr =
        action === "campaign_change"
          ? `COALESCE(leads.campaign_id, '') != COALESCE(@target_campaign_id, '')`
          : `leads.campaign_id IS NOT NULL AND leads.campaign_id != COALESCE(@target_campaign_id, '')`;

      const summaryRow = db
        .prepare(
          `
          SELECT
            COUNT(*) AS total_leads,
            SUM(CASE WHEN leads.assigned_to IS NOT NULL THEN 1 ELSE 0 END) AS assigned_count,
            SUM(CASE WHEN leads.assigned_to IS NOT NULL AND leads.assigned_to != COALESCE(@target_user_id, '') THEN 1 ELSE 0 END) AS reassign_from_others_count,
            SUM(CASE WHEN leads.disposition_id IS NOT NULL OR (leads.status IS NOT NULL AND leads.status != 'New') OR COALESCE(leads.attempt_count, 0) > 0 THEN 1 ELSE 0 END) AS prior_work_count,
            SUM(CASE WHEN EXISTS (SELECT 1 FROM assignment_batch_members abm WHERE abm.lead_id = leads.id AND abm.handed_off_at IS NULL) THEN 1 ELSE 0 END) AS active_batch_count,
            SUM(CASE WHEN ${diffCampExpr} THEN 1 ELSE 0 END) AS different_campaign_count,
            SUM(CASE WHEN leads.campaign_id IS NULL THEN 1 ELSE 0 END) AS no_campaign_count,
            SUM(CASE WHEN @target_campaign_id IS NOT NULL AND leads.campaign_id = @target_campaign_id THEN 1 ELSE 0 END) AS same_campaign_count,
            COUNT(DISTINCT CASE WHEN ${diffCampExpr} THEN COALESCE(leads.campaign_id, '__unassigned__') END) AS other_campaigns_total_count
          FROM leads
          ${baseJoins}
          ${buildWhere()}
        `
        )
        .get(queryParams) as Record<string, number | null> | undefined;

      const total_leads = Number(summaryRow?.total_leads || 0);
      if (total_leads === 0) {
        return emptyPreview;
      }

      const assigned_count = Number(summaryRow?.assigned_count || 0);
      const reassign_from_others_count = Number(summaryRow?.reassign_from_others_count || 0);
      const prior_work_count = Number(summaryRow?.prior_work_count || 0);
      const active_batch_count = Number(summaryRow?.active_batch_count || 0);
      const different_campaign_count = Number(summaryRow?.different_campaign_count || 0);
      const no_campaign_count = Number(summaryRow?.no_campaign_count || 0);
      const same_campaign_count = Number(summaryRow?.same_campaign_count || 0);
      const other_campaigns_total_count = Number(summaryRow?.other_campaigns_total_count || 0);

      const callerExtraCond =
        action === "assign_change" && targetUserId
          ? `leads.assigned_to IS NOT NULL AND leads.assigned_to != @target_user_id`
          : `leads.assigned_to IS NOT NULL`;

      const affected_callers = db
        .prepare(
          `
          SELECT
            leads.assigned_to AS id,
            COALESCE(users.name, leads.assigned_to) AS name,
            COUNT(*) AS count
          FROM leads
          ${baseJoins}
          ${buildWhere(callerExtraCond)}
          GROUP BY leads.assigned_to
          ORDER BY count DESC
          LIMIT 5
        `
        )
        .all(queryParams) as Array<{ id: string; name: string; count: number }>;

      const affected_batches = db
        .prepare(
          `
          SELECT
            ab.id AS id,
            ab.name AS name,
            COUNT(DISTINCT leads.id) AS count
          FROM leads
          ${baseJoins}
          INNER JOIN assignment_batch_members abm ON abm.lead_id = leads.id AND abm.handed_off_at IS NULL
          INNER JOIN assignment_batches ab ON ab.id = abm.batch_id
          ${buildWhere()}
          GROUP BY ab.id
          ORDER BY count DESC
          LIMIT 5
        `
        )
        .all(queryParams) as Array<{ id: string; name: string; count: number }>;

      const affected_campaigns = db
        .prepare(
          `
          SELECT
            COALESCE(leads.campaign_id, 'unassigned') AS id,
            COALESCE(campaigns.name, 'Unassigned Campaign') AS name,
            COUNT(*) AS count
          FROM leads
          ${baseJoins}
          ${buildWhere(diffCampExpr)}
          GROUP BY COALESCE(leads.campaign_id, 'unassigned')
          ORDER BY count DESC
          LIMIT 25
        `
        )
        .all(queryParams) as Array<{ id: string; name: string; count: number }>;

      const has_clashes =
        action === "campaign_change"
          ? assigned_count > 0 || active_batch_count > 0 || different_campaign_count > 0
          : reassign_from_others_count > 0 ||
            prior_work_count > 0 ||
            active_batch_count > 0 ||
            different_campaign_count > 0;

      return {
        total_leads,
        assigned_count,
        reassign_from_others_count,
        prior_work_count,
        active_batch_count,
        different_campaign_count,
        no_campaign_count,
        same_campaign_count,
        other_campaigns_total_count,
        affected_callers,
        affected_batches,
        affected_campaigns,
        has_clashes,
      };
    };

    if (!(apply_to_all_filtered && filter_params) && cleanLeadIds.length > 500) {
      const tx = db.transaction(() => {
        db.exec(`CREATE TEMP TABLE IF NOT EXISTS _impact_preview_ids (id INTEGER PRIMARY KEY); DELETE FROM _impact_preview_ids;`);
        const insertStmt = db.prepare(`INSERT OR IGNORE INTO temp._impact_preview_ids (id) VALUES (?)`);
        for (const id of cleanLeadIds) {
          insertStmt.run(id);
        }
        try {
          return runQueries();
        } finally {
          db.exec(`DROP TABLE IF EXISTS temp._impact_preview_ids;`);
        }
      });
      return tx();
    }

    return runQueries();
  }
}

