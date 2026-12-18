import { getDatabase, withDbRetry } from "@/lib/db/database";
import type { JobProgressHelpers } from "@/lib/services/jobsService";
import {
  LeadScoringPolicyConfig,
  Disposition,
  SubDisposition,
  ScoringRule,
  ScoreBreakdown,
  HealthPillarConfig,
  HealthPillarId,
} from "@/types/crm";

export const DEFAULT_BASELINE_FIELDS: string[] = [];

export const DEFAULT_HEALTH_PILLARS: HealthPillarConfig[] = [
  { id: "profile_fit", label: "Profile Fit", enabled: true },
  { id: "outcomes", label: "Outcomes", enabled: true },
  { id: "engagement", label: "Engagement", enabled: true },
  { id: "reachability", label: "Reachability", enabled: true },
  { id: "custom_rules", label: "Custom Rules", enabled: false },
];

export const DEFAULT_SCORING_CONFIG: LeadScoringPolicyConfig = {
  academic_weight: 40,
  disposition_weight: 60,
  attempt_penalty: 5,
  high_intent_threshold: 70,
  auto_recalculate_on_call: true,
  baseline_fields: [...DEFAULT_BASELINE_FIELDS],
  default_baseline: 50,
  points_per_connected_call: 4,
  max_connected_call_points: 16,
  points_per_talk_minute: 2,
  max_talk_duration_points: 14,
  points_per_inbound_callback: 6,
  points_per_whatsapp_reply: 5,
  penalty_per_not_received: 3,
  points_per_vb_answered: 3,
  points_per_vb_dtmf: 8,
  rules: [],
  health_pillars: DEFAULT_HEALTH_PILLARS.map((p) => ({ ...p })),
  auto_hide_zero_weight: true,
};

const GLOBAL_POLICY_ID = "lead_scoring_policy";
const CAMPAIGN_POLICY_PREFIX = "lead_scoring_policy:";

interface CallSyncStats {
  connected_calls: number;
  not_received_calls: number;
  short_drop_calls: number;
  inbound_connected: number;
  total_duration_sec: number;
  total_calls: number;
  whatsapp_replies: number;
  vb_answered?: number;
  vb_dtmf_count?: number;
}

export interface ScoringCaches {
  dispCache?: Map<string, Disposition>;
  subDispCache?: Map<string, SubDisposition>;
  callSyncCache?: Map<number, CallSyncStats>;
  policySource?: "campaign" | "global";
  maxAttempts?: number;
}

function getPolicyId(campaignId?: string | null): string {
  return campaignId ? `${CAMPAIGN_POLICY_PREFIX}${campaignId}` : GLOBAL_POLICY_ID;
}

function normalizeRules(rules: any): ScoringRule[] {
  if (!Array.isArray(rules)) return [];
  return rules
    .filter((r) => r && typeof r === "object" && r.field && r.source && r.operator)
    .map((r, idx) => ({
      id: String(r.id || `rule_${idx + 1}`),
      label: String(r.label || r.field),
      enabled: r.enabled !== undefined ? Boolean(r.enabled) : true,
      source: r.source,
      field: String(r.field),
      operator: r.operator,
      value: r.value,
      points: Number(r.points ?? 0),
    }));
}

function normalizeHealthPillars(
  pillars: unknown,
  fallback: HealthPillarConfig[] = DEFAULT_HEALTH_PILLARS
): HealthPillarConfig[] {
  const base = Array.isArray(fallback) && fallback.length > 0 ? fallback : DEFAULT_HEALTH_PILLARS;
  if (!Array.isArray(pillars)) {
    return base.map((p) => ({ ...p }));
  }

  const validIds = new Set<HealthPillarId>(DEFAULT_HEALTH_PILLARS.map((p) => p.id));
  const byId = new Map<HealthPillarId, HealthPillarConfig>();

  for (const item of pillars) {
    if (!item || typeof item !== "object") continue;
    const rawId = String((item as any).id || "") as HealthPillarId;
    if (!validIds.has(rawId)) continue;
    const fallbackPillar =
      base.find((p) => p.id === rawId) ||
      DEFAULT_HEALTH_PILLARS.find((p) => p.id === rawId)!;
    byId.set(rawId, {
      id: rawId,
      label:
        typeof (item as any).label === "string" && (item as any).label.trim()
          ? (item as any).label.trim()
          : fallbackPillar.label,
      enabled:
        (item as any).enabled !== undefined
          ? Boolean((item as any).enabled)
          : fallbackPillar.enabled,
    });
  }

  return DEFAULT_HEALTH_PILLARS.map((def) => {
    const matched = byId.get(def.id);
    if (matched) return matched;
    const fb = base.find((p) => p.id === def.id);
    return fb ? { ...fb } : { ...def };
  });
}

function normalizeConfig(
  parsed: Partial<LeadScoringPolicyConfig> & { profile_weight?: number },
  fallback: LeadScoringPolicyConfig = DEFAULT_SCORING_CONFIG
): LeadScoringPolicyConfig {
  const baselineFields = Array.isArray(parsed.baseline_fields)
    ? parsed.baseline_fields.map((f) => String(f).trim()).filter(Boolean)
    : fallback.baseline_fields || [...DEFAULT_BASELINE_FIELDS];

  return {
    academic_weight: Number(
      parsed.profile_weight ?? parsed.academic_weight ?? fallback.academic_weight
    ),
    disposition_weight: Number(parsed.disposition_weight ?? fallback.disposition_weight),
    attempt_penalty: Number(parsed.attempt_penalty ?? fallback.attempt_penalty),
    high_intent_threshold: Number(parsed.high_intent_threshold ?? fallback.high_intent_threshold),
    auto_recalculate_on_call:
      parsed.auto_recalculate_on_call !== undefined
        ? Boolean(parsed.auto_recalculate_on_call)
        : fallback.auto_recalculate_on_call,
    baseline_fields: baselineFields.length > 0 ? baselineFields : [...DEFAULT_BASELINE_FIELDS],
    default_baseline: Number(parsed.default_baseline ?? fallback.default_baseline ?? 50),
    points_per_connected_call: Number(parsed.points_per_connected_call ?? fallback.points_per_connected_call ?? 4),
    max_connected_call_points: Number(parsed.max_connected_call_points ?? fallback.max_connected_call_points ?? 16),
    points_per_talk_minute: Number(parsed.points_per_talk_minute ?? fallback.points_per_talk_minute ?? 2),
    max_talk_duration_points: Number(parsed.max_talk_duration_points ?? fallback.max_talk_duration_points ?? 14),
    points_per_inbound_callback: Number(parsed.points_per_inbound_callback ?? fallback.points_per_inbound_callback ?? 6),
    points_per_whatsapp_reply: Number(parsed.points_per_whatsapp_reply ?? fallback.points_per_whatsapp_reply ?? 5),
    penalty_per_not_received: Number(parsed.penalty_per_not_received ?? fallback.penalty_per_not_received ?? 3),
    points_per_vb_answered: Number(parsed.points_per_vb_answered ?? fallback.points_per_vb_answered ?? 3),
    points_per_vb_dtmf: Number(parsed.points_per_vb_dtmf ?? fallback.points_per_vb_dtmf ?? 8),
    rules:
      parsed.rules !== undefined
        ? normalizeRules(parsed.rules)
        : normalizeRules(fallback.rules || []),
    health_pillars: normalizeHealthPillars(parsed.health_pillars, fallback.health_pillars),
    auto_hide_zero_weight:
      parsed.auto_hide_zero_weight !== undefined
        ? Boolean(parsed.auto_hide_zero_weight)
        : fallback.auto_hide_zero_weight !== undefined
          ? Boolean(fallback.auto_hide_zero_weight)
          : true,
  };
}

function parseRawAttributes(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) || {};
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") return raw;
  return {};
}

function evaluateRuleOperator(
  actual: any,
  operator: ScoringRule["operator"],
  expected: ScoringRule["value"]
): boolean {
  if (operator === "exists") {
    return actual !== undefined && actual !== null && String(actual).trim() !== "";
  }

  if (operator === "in") {
    if (actual === undefined || actual === null) return false;
    const actualNorm = String(actual).trim().toLowerCase();
    const list = Array.isArray(expected)
      ? expected.map((v) => String(v).trim().toLowerCase())
      : String(expected ?? "")
          .split(",")
          .map((v) => v.trim().toLowerCase())
          .filter(Boolean);
    return list.includes(actualNorm);
  }

  if (operator === "contains") {
    if (actual === undefined || actual === null) return false;
    return String(actual).toLowerCase().includes(String(expected ?? "").toLowerCase());
  }

  if (operator === "equals") {
    if (actual === undefined || actual === null) return false;
    return String(actual).trim().toLowerCase() === String(expected ?? "").trim().toLowerCase();
  }

  if (operator === "not_equals") {
    if (actual === undefined || actual === null) return true;
    return String(actual).trim().toLowerCase() !== String(expected ?? "").trim().toLowerCase();
  }

  // Numeric comparisons: gte, lte, gt, lt
  if (actual === undefined || actual === null || actual === "") return false;
  const numActual = Number(String(actual).replace(/[^0-9.-]/g, ""));
  const numExpected = Number(expected);
  if (isNaN(numActual) || isNaN(numExpected)) return false;

  switch (operator) {
    case "gte":
      return numActual >= numExpected;
    case "lte":
      return numActual <= numExpected;
    case "gt":
      return numActual > numExpected;
    case "lt":
      return numActual < numExpected;
    default:
      return false;
  }
}

export class ScoringService {
  /**
   * Retrieves the active Lead Scoring & Ranking Policy Configuration from database.
   * When campaignId is provided, checks for a per-campaign override first, falling back to global.
   */
  static getScoringConfig(campaignId?: string | null): LeadScoringPolicyConfig {
    const db = getDatabase();
    try {
      const globalRow = db
        .prepare("SELECT config FROM crm_policies WHERE id = ?")
        .get(GLOBAL_POLICY_ID) as { config: string } | undefined;

      const globalParsed = globalRow?.config
        ? typeof globalRow.config === "string"
          ? JSON.parse(globalRow.config)
          : globalRow.config
        : {};
      const globalConfig = normalizeConfig(globalParsed, DEFAULT_SCORING_CONFIG);

      if (campaignId) {
        const campRow = db
          .prepare("SELECT config FROM crm_policies WHERE id = ?")
          .get(getPolicyId(campaignId)) as { config: string } | undefined;

        if (campRow?.config) {
          const campParsed =
            typeof campRow.config === "string" ? JSON.parse(campRow.config) : campRow.config;
          return normalizeConfig(campParsed, globalConfig);
        }
      }

      return globalConfig;
    } catch (err) {
      console.error("Failed to load scoring policy config:", err);
      return { ...DEFAULT_SCORING_CONFIG };
    }
  }

  /**
   * Returns whether a campaign has an explicit scoring override.
   */
  static hasCampaignOverride(campaignId?: string | null): boolean {
    if (!campaignId) return false;
    const db = getDatabase();
    const row = db
      .prepare("SELECT 1 FROM crm_policies WHERE id = ?")
      .get(getPolicyId(campaignId));
    return Boolean(row);
  }

  /**
   * Lists all per-campaign scoring policy overrides.
   */
  static listCampaignOverrides(): Array<{
    campaign_id: string;
    campaign_name: string | null;
    config: LeadScoringPolicyConfig;
    updated_at: string;
  }> {
    const db = getDatabase();
    const globalConfig = this.getScoringConfig();
    const rows = db
      .prepare(
        `SELECT p.id, p.config, p.updated_at, c.name as campaign_name
         FROM crm_policies p
         LEFT JOIN campaigns c ON substr(p.id, ?) = c.id
         WHERE p.id LIKE ?
         ORDER BY p.updated_at DESC`
      )
      .all(CAMPAIGN_POLICY_PREFIX.length + 1, `${CAMPAIGN_POLICY_PREFIX}%`) as Array<{
      id: string;
      config: string;
      updated_at: string;
      campaign_name: string | null;
    }>;

    return rows.map((r) => {
      const campaignId = r.id.slice(CAMPAIGN_POLICY_PREFIX.length);
      let parsed: any = {};
      try {
        parsed = typeof r.config === "string" ? JSON.parse(r.config) : r.config;
      } catch {
        parsed = {};
      }
      return {
        campaign_id: campaignId,
        campaign_name: r.campaign_name ?? null,
        config: normalizeConfig(parsed, globalConfig),
        updated_at: r.updated_at,
      };
    });
  }

  /**
   * Deletes a per-campaign scoring policy override so the campaign reverts to global defaults.
   */
  static deleteCampaignOverride(campaignId: string, performedBy = "Admin"): boolean {
    const db = getDatabase();
    const result = db
      .prepare("DELETE FROM crm_policies WHERE id = ?")
      .run(getPolicyId(campaignId));

    if (result.changes > 0) {
      db.prepare(
        `INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
         VALUES ('scoring_policy_update', @desc, 0, @meta, @by)`
      ).run({
        desc: `Reset Lead Scoring override for campaign ${campaignId} to global defaults`,
        meta: JSON.stringify({ campaign_id: campaignId, action: "reset_to_global" }),
        by: performedBy,
      });
    }

    return result.changes > 0;
  }

  /**
   * Updates scoring policy weights/rules and saves to crm_policies table (global or per-campaign).
   */
  static updateScoringConfig(
    updates: Partial<LeadScoringPolicyConfig>,
    performedBy = "Admin",
    campaignId?: string | null
  ): LeadScoringPolicyConfig {
    const db = getDatabase();
    const current = this.getScoringConfig(campaignId);
    const merged = normalizeConfig(updates, current);
    const policyId = getPolicyId(campaignId);
    const policyType = campaignId ? "lead_scoring_campaign" : "lead_scoring";
    const policyName = campaignId
      ? `Lead Ranking & Scoring Override (${campaignId})`
      : "Lead Ranking & Composite Scoring Engine";

    db.prepare(
      `INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config, updated_at)
       VALUES (
         @id,
         @name,
         'Calculates real-time 0–100 priority score from profile baseline, disposition engagement points, dynamic rules, and unreachable attempt penalties.',
         @policyType,
         1,
         @config,
         CURRENT_TIMESTAMP
       )
       ON CONFLICT(id) DO UPDATE SET
         config = @config,
         updated_at = CURRENT_TIMESTAMP`
    ).run({
      id: policyId,
      name: policyName,
      policyType,
      config: JSON.stringify(merged),
    });

    db.prepare(
      `INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
       VALUES ('scoring_policy_update', @desc, 0, @meta, @by)`
    ).run({
      desc: campaignId
        ? `Updated campaign (${campaignId}) Lead Scoring: Profile baseline ${merged.academic_weight}%, Disposition ${merged.disposition_weight}%, Rules ${merged.rules?.length || 0}`
        : `Updated Lead Scoring Algorithm weights: Profile baseline ${merged.academic_weight}%, Disposition ${merged.disposition_weight}%, Attempt Penalty -${merged.attempt_penalty}pts`,
      meta: JSON.stringify({ campaign_id: campaignId || null, ...merged }),
      by: performedBy,
    });

    return merged;
  }

  private static getActiveMaxAttempts(): number {
    try {
      const db = getDatabase();
      const row = db
        .prepare("SELECT config FROM crm_policies WHERE id = 'dialer_retry_policy' AND is_enabled = 1")
        .get() as { config: string } | undefined;
      if (row?.config) {
        const parsed = JSON.parse(row.config);
        const max = Number(parsed.max_attempts);
        if (Number.isFinite(max) && max > 0) return max;
      }
    } catch {
      // fall back to default 3
    }
    return 3;
  }

  /**
   * Computes the 0–100 composite ranking score along with a detailed breakdown.
   */
  static calculateScoreWithBreakdown(
    lead: {
      id?: number;
      raw_attributes?: any;
      disposition_id?: string | null;
      sub_disposition_id?: string | null;
      status?: string | null;
      campaign_id?: string | null;
      attempt_count?: number;
      call_sync?: CallSyncStats;
    },
    config?: LeadScoringPolicyConfig,
    caches?: ScoringCaches
  ): { score: number; breakdown: ScoreBreakdown } {
    const cfg = config || this.getScoringConfig(lead.campaign_id);
    const rawAttrs = parseRawAttributes(lead.raw_attributes);

    // 1. Profile Baseline
    const baselineFields =
      cfg.baseline_fields && cfg.baseline_fields.length > 0
        ? cfg.baseline_fields
        : DEFAULT_BASELINE_FIELDS;
    const defaultBaseline = Math.max(
      0,
      Math.min(100, Number(cfg.default_baseline ?? DEFAULT_SCORING_CONFIG.default_baseline ?? 50))
    );

    let baselineValue = defaultBaseline;
    let baselineSource: string | null = null;
    for (const key of baselineFields) {
      const cand = rawAttrs[key];
      if (cand !== undefined && cand !== null && cand !== "") {
        const parsed = parseFloat(String(cand).replace(/[^0-9.]/g, ""));
        if (!isNaN(parsed) && parsed > 0) {
          baselineValue = Math.min(100, parsed);
          baselineSource = key;
          break;
        }
      }
    }
    const academicPart = (baselineValue / 100) * cfg.academic_weight;

    // 2. Disposition engagement points
    let dispRow: Disposition | undefined;
    let sdRow: SubDisposition | undefined;
    let dispScore = 0;
    if (lead.disposition_id) {
      if (caches?.dispCache?.has(lead.disposition_id)) {
        dispRow = caches.dispCache.get(lead.disposition_id);
      } else {
        const db = getDatabase();
        dispRow = db
          .prepare("SELECT * FROM dispositions WHERE id = ?")
          .get(lead.disposition_id) as Disposition | undefined;
      }
      if (dispRow) dispScore += Number(dispRow.score || 0);
    }

    if (lead.sub_disposition_id) {
      if (caches?.subDispCache?.has(lead.sub_disposition_id)) {
        sdRow = caches.subDispCache.get(lead.sub_disposition_id);
      } else {
        const db = getDatabase();
        sdRow = db
          .prepare("SELECT * FROM sub_dispositions WHERE id = ?")
          .get(lead.sub_disposition_id) as SubDisposition | undefined;
      }
      if (sdRow) dispScore += Number(sdRow.score || 0);
    }

    const hasDispOutcome = Boolean(dispRow || sdRow);
    const normalizedDispPoints = hasDispOutcome
      ? Math.max(0, Math.min(100, 50 + dispScore))
      : defaultBaseline;
    const dispPart = (normalizedDispPoints / 100) * cfg.disposition_weight;

    // 3. Dynamic Rules & Activity Signals (schema, disposition, status, call_sync, whatsapp)
    const enabledRules = (cfg.rules || []).filter((r) => r.enabled);
    let callSyncStats: CallSyncStats | undefined = lead.call_sync;
    const hasActivityWeights = Boolean(
      (cfg.points_per_connected_call || 0) !== 0 ||
      (cfg.points_per_talk_minute || 0) !== 0 ||
      (cfg.points_per_inbound_callback || 0) !== 0 ||
      (cfg.points_per_whatsapp_reply || 0) !== 0 ||
      (cfg.penalty_per_not_received || 0) !== 0 ||
      (cfg.points_per_vb_answered || 0) !== 0 ||
      (cfg.points_per_vb_dtmf || 0) !== 0
    );
    const needsCallSync = hasActivityWeights || enabledRules.some((r) => r.source === "call_sync");
    if (needsCallSync && !callSyncStats && lead.id) {
      if (caches?.callSyncCache) {
        callSyncStats = caches.callSyncCache.get(lead.id) || {
          total_calls: 0,
          connected_calls: 0,
          not_received_calls: 0,
          short_drop_calls: 0,
          inbound_connected: 0,
          total_duration_sec: 0,
          whatsapp_replies: 0,
        };
      } else {
        const db = getDatabase();
        const csRow = db
          .prepare(
            `SELECT
               COUNT(*) as total_calls,
               SUM(CASE WHEN duration_sec >= 5 THEN 1 ELSE 0 END) as connected_calls,
               SUM(CASE WHEN duration_sec = 0 OR LOWER(COALESCE(call_type,'')) IN ('missed','rejected') THEN 1 ELSE 0 END) as not_received_calls,
               SUM(CASE WHEN duration_sec BETWEEN 1 AND 4 THEN 1 ELSE 0 END) as short_drop_calls,
               SUM(CASE WHEN LOWER(COALESCE(call_type,'')) IN ('incoming','inbound','in') AND duration_sec >= 5 THEN 1 ELSE 0 END) as inbound_connected,
               COALESCE(SUM(duration_sec), 0) as total_duration_sec
             FROM callsync_logs
             WHERE lead_id = ?`
          )
          .get(lead.id) as any;
        const waRow = db
          .prepare(
            `SELECT COUNT(*) as cnt
             FROM whatsapp_messages wm
             JOIN whatsapp_conversations wc ON wm.conversation_id = wc.id
             WHERE wc.lead_id = ? AND wm.direction = 'inbound'`
          )
          .get(lead.id) as { cnt: number } | undefined;
        let vbAnswered = 0;
        let vbDtmfCount = 0;
        try {
          const vbRow = db
            .prepare(
              `SELECT
                 SUM(CASE WHEN LOWER(COALESCE(status,'')) = 'answered' OR COALESCE(duration, 0) > 0 THEN 1 ELSE 0 END) as vb_answered,
                 SUM(CASE WHEN dtmf IS NOT NULL AND TRIM(CAST(dtmf AS TEXT)) != '' THEN 1 ELSE 0 END) as vb_dtmf_count
               FROM vb_campaign_leads
               WHERE crm_lead_id = ?`
            )
            .get(lead.id) as { vb_answered?: number; vb_dtmf_count?: number } | undefined;
          vbAnswered = Number(vbRow?.vb_answered || 0);
          vbDtmfCount = Number(vbRow?.vb_dtmf_count || 0);
        } catch {
          // vb_campaign_leads table may not exist yet
        }
        callSyncStats = {
          total_calls: Number(csRow?.total_calls || 0),
          connected_calls: Number(csRow?.connected_calls || 0),
          not_received_calls: Number(csRow?.not_received_calls || 0),
          short_drop_calls: Number(csRow?.short_drop_calls || 0),
          inbound_connected: Number(csRow?.inbound_connected || 0),
          total_duration_sec: Number(csRow?.total_duration_sec || 0),
          whatsapp_replies: Number(waRow?.cnt || 0),
          vb_answered: vbAnswered,
          vb_dtmf_count: vbDtmfCount,
        };
      }
    }

    const csSafe = callSyncStats || {
      total_calls: 0,
      connected_calls: 0,
      not_received_calls: 0,
      short_drop_calls: 0,
      inbound_connected: 0,
      total_duration_sec: 0,
      whatsapp_replies: 0,
    };
    const connectedPts = Math.min(
      Number(cfg.max_connected_call_points ?? 16),
      csSafe.connected_calls * Number(cfg.points_per_connected_call ?? 4)
    );
    const talkMinutes = Math.floor(csSafe.total_duration_sec / 60);
    const durationPts = Math.min(
      Number(cfg.max_talk_duration_points ?? 14),
      talkMinutes * Number(cfg.points_per_talk_minute ?? 2)
    );
    const inboundPts =
      csSafe.inbound_connected > 0 ? Number(cfg.points_per_inbound_callback ?? 6) : 0;
    const whatsappPts =
      csSafe.whatsapp_replies > 0 ? Number(cfg.points_per_whatsapp_reply ?? 5) : 0;
    const notReceivedPenalty =
      csSafe.not_received_calls * Number(cfg.penalty_per_not_received ?? 3);
    const vbAnsweredPts =
      (csSafe.vb_answered || 0) > 0 ? Number(cfg.points_per_vb_answered ?? 3) : 0;
    const vbDtmfPts =
      (csSafe.vb_dtmf_count || 0) > 0 ? Number(cfg.points_per_vb_dtmf ?? 8) : 0;
    const activityPart =
      connectedPts + durationPts + inboundPts + whatsappPts + vbAnsweredPts + vbDtmfPts - notReceivedPenalty;

    let rulesPart = 0;
    const matchedRules: Array<{ id: string; label: string; points: number }> = [];

    for (const rule of enabledRules) {
      let actualValue: any;
      switch (rule.source) {
        case "schema":
          actualValue = rawAttrs[rule.field];
          break;
        case "disposition":
          if (rule.field === "category") actualValue = dispRow?.category ?? null;
          else if (rule.field === "code") actualValue = dispRow?.code ?? null;
          else if (rule.field === "sub_disposition_id") actualValue = lead.sub_disposition_id ?? null;
          else actualValue = lead.disposition_id ?? null;
          break;
        case "status":
          actualValue = lead.status ?? null;
          break;
        case "call_sync":
          if (callSyncStats) {
            actualValue = (callSyncStats as Record<string, any>)[rule.field];
          }
          break;
      }

      if (evaluateRuleOperator(actualValue, rule.operator, rule.value)) {
        const pts = Number(rule.points || 0);
        rulesPart += pts;
        matchedRules.push({ id: rule.id, label: rule.label, points: pts });
      }
    }

    // 4. Dial Attempt Penalties
    const attempts = Math.max(0, Number(lead.attempt_count || 0));
    const maxAttempts = caches?.maxAttempts ?? this.getActiveMaxAttempts();
    const attemptPenalty = attempts * cfg.attempt_penalty;

    // 5. Composite clamped integer
    const finalScore = Math.max(
      0,
      Math.min(100, Math.round(academicPart + dispPart + rulesPart + activityPart - attemptPenalty))
    );

    const policySource =
      caches?.policySource ||
      (lead.campaign_id && this.hasCampaignOverride(lead.campaign_id) ? "campaign" : "global");

    return {
      score: finalScore,
      breakdown: {
        final_score: finalScore,
        baseline_value: baselineValue,
        baseline_source: baselineSource,
        academic_part: Math.round(academicPart * 10) / 10,
        disposition_raw: dispScore,
        disposition_part: Math.round(dispPart * 10) / 10,
        rules_part: Math.round(rulesPart * 10) / 10,
        activity_part: Math.round(activityPart * 10) / 10,
        activity_details: {
          total_calls: csSafe.total_calls,
          connected_calls: csSafe.connected_calls,
          connected_pts: connectedPts,
          talk_minutes: talkMinutes,
          duration_pts: durationPts,
          inbound_connected: csSafe.inbound_connected,
          inbound_pts: inboundPts,
          whatsapp_replies: csSafe.whatsapp_replies,
          whatsapp_pts: whatsappPts,
          not_received_calls: csSafe.not_received_calls,
          not_received_penalty: notReceivedPenalty,
          vb_answered: csSafe.vb_answered || 0,
          vb_answered_pts: vbAnsweredPts,
          vb_dtmf_count: csSafe.vb_dtmf_count || 0,
          vb_dtmf_pts: vbDtmfPts,
        },
        matched_rules: matchedRules,
        attempt_count: attempts,
        max_attempts: maxAttempts,
        attempt_penalty: attemptPenalty,
        campaign_id: lead.campaign_id ?? null,
        policy_source: policySource,
      },
    };
  }

  /**
   * Pure calculation algorithm: Computes the 0–100 composite ranking score for a lead.
   */
  static calculateScore(
    lead: {
      id?: number;
      raw_attributes?: any;
      disposition_id?: string | null;
      sub_disposition_id?: string | null;
      status?: string | null;
      campaign_id?: string | null;
      attempt_count?: number;
    },
    config?: LeadScoringPolicyConfig,
    dispCache?: Map<string, Disposition>,
    subDispCache?: Map<string, SubDisposition>
  ): number {
    return this.calculateScoreWithBreakdown(lead, config, { dispCache, subDispCache }).score;
  }

  /**
   * Dry-run score preview for a lead with an optional draft config (no DB writes).
   */
  static previewLeadScore(
    leadId: number,
    draftConfig?: Partial<LeadScoringPolicyConfig>,
    campaignId?: string | null
  ): ScoreBreakdown | null {
    const db = getDatabase();
    const lead = db
      .prepare(
        `SELECT id, raw_attributes, disposition_id, sub_disposition_id, status, campaign_id, attempt_count
         FROM leads
         WHERE id = ?`
      )
      .get(leadId) as any;

    if (!lead) return null;

    const effectiveCampaignId = campaignId !== undefined ? campaignId : lead.campaign_id;
    const baseCfg = this.getScoringConfig(effectiveCampaignId);
    const mergedCfg = draftConfig ? normalizeConfig(draftConfig, baseCfg) : baseCfg;
    const policySource =
      effectiveCampaignId && this.hasCampaignOverride(effectiveCampaignId) ? "campaign" : "global";

    return this.calculateScoreWithBreakdown(lead, mergedCfg, { policySource }).breakdown;
  }

  /**
   * Recalculates and persists the lead's rank score in leads.priority_score and raw_attributes.score.
   */
  static recalculateLead(leadId: number, config?: LeadScoringPolicyConfig): number {
    const db = getDatabase();
    const lead = db
      .prepare(
        `SELECT id, raw_attributes, disposition_id, sub_disposition_id, status, campaign_id, attempt_count
         FROM leads
         WHERE id = ?`
      )
      .get(leadId) as any;

    if (!lead) return 50;

    const cfg = config || this.getScoringConfig(lead.campaign_id);
    const { score: newScore } = this.calculateScoreWithBreakdown(lead, cfg);

    const rawAttrs = parseRawAttributes(lead.raw_attributes);
    rawAttrs.score = newScore;

    db.prepare(
      `UPDATE leads
       SET priority_score = @priorityScore,
           raw_attributes = @rawAttrs,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = @leadId`
    ).run({
      leadId,
      priorityScore: newScore,
      rawAttrs: JSON.stringify(rawAttrs),
    });

    return newScore;
  }

  /**
   * Recalculates scores for a specific batch of lead IDs (respecting auto_recalculate_on_call).
   */
  static recalculateLeads(leadIds: number[]): number {
    const cleanIds = Array.from(
      new Set(leadIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
    );
    if (cleanIds.length === 0) return 0;

    const globalCfg = this.getScoringConfig();
    if (!globalCfg.auto_recalculate_on_call) return 0;

    let updated = 0;
    const db = getDatabase();
    db.transaction(() => {
      for (const id of cleanIds) {
        this.recalculateLead(id);
        updated++;
      }
    })();
    return updated;
  }

  /**
   * Preloads dispositions, sub-dispositions, call sync stats, WhatsApp replies, and campaign configs
   * for high-speed batch scoring.
   */
  private static preloadBatchContext(
    config?: LeadScoringPolicyConfig,
    campaignId?: string | null
  ): {
    globalCfg: LeadScoringPolicyConfig;
    campaignConfigMap: Map<string, LeadScoringPolicyConfig>;
    caches: ScoringCaches;
  } {
    const db = getDatabase();
    const globalCfg = config || this.getScoringConfig(campaignId);

    const campaignConfigMap = new Map<string, LeadScoringPolicyConfig>();
    if (!config && !campaignId) {
      for (const ov of this.listCampaignOverrides()) {
        campaignConfigMap.set(ov.campaign_id, ov.config);
      }
    }

    const disps = db.prepare("SELECT * FROM dispositions").all() as Disposition[];
    const subDisps = db.prepare("SELECT * FROM sub_dispositions").all() as SubDisposition[];
    const dispMap = new Map<string, Disposition>(disps.map((d) => [d.id, d]));
    const subDispMap = new Map<string, SubDisposition>(subDisps.map((s) => [s.id, s]));

    const callSyncMap = new Map<number, CallSyncStats>();
    const csRows = db
      .prepare(
        `SELECT
           lead_id,
           COUNT(*) as total_calls,
           SUM(CASE WHEN duration_sec >= 5 THEN 1 ELSE 0 END) as connected_calls,
           SUM(CASE WHEN duration_sec = 0 OR LOWER(COALESCE(call_type,'')) IN ('missed','rejected') THEN 1 ELSE 0 END) as not_received_calls,
           SUM(CASE WHEN duration_sec BETWEEN 1 AND 4 THEN 1 ELSE 0 END) as short_drop_calls,
           SUM(CASE WHEN LOWER(COALESCE(call_type,'')) IN ('incoming','inbound','in') AND duration_sec >= 5 THEN 1 ELSE 0 END) as inbound_connected,
           COALESCE(SUM(duration_sec), 0) as total_duration_sec
         FROM callsync_logs
         WHERE lead_id IS NOT NULL
         GROUP BY lead_id`
      )
      .all() as any[];

    const waRows = db
      .prepare(
        `SELECT wc.lead_id, COUNT(*) as cnt
         FROM whatsapp_messages wm
         JOIN whatsapp_conversations wc ON wm.conversation_id = wc.id
         WHERE wc.lead_id IS NOT NULL AND wm.direction = 'inbound'
         GROUP BY wc.lead_id`
      )
      .all() as Array<{ lead_id: number; cnt: number }>;
    const waMap = new Map(waRows.map((w) => [Number(w.lead_id), Number(w.cnt || 0)]));

    const vbMap = new Map<number, { vb_answered: number; vb_dtmf_count: number }>();
    try {
      const vbRows = db
        .prepare(
          `SELECT
             crm_lead_id,
             SUM(CASE WHEN LOWER(COALESCE(status,'')) = 'answered' OR COALESCE(duration, 0) > 0 THEN 1 ELSE 0 END) as vb_answered,
             SUM(CASE WHEN dtmf IS NOT NULL AND TRIM(CAST(dtmf AS TEXT)) != '' THEN 1 ELSE 0 END) as vb_dtmf_count
           FROM vb_campaign_leads
           WHERE crm_lead_id IS NOT NULL
           GROUP BY crm_lead_id`
        )
        .all() as Array<{ crm_lead_id: number; vb_answered: number; vb_dtmf_count: number }>;
      for (const row of vbRows) {
        vbMap.set(Number(row.crm_lead_id), {
          vb_answered: Number(row.vb_answered || 0),
          vb_dtmf_count: Number(row.vb_dtmf_count || 0),
        });
      }
    } catch {
      // vb_campaign_leads table may not exist yet
    }

    for (const row of csRows) {
      const lid = Number(row.lead_id);
      const vb = vbMap.get(lid);
      callSyncMap.set(lid, {
        total_calls: Number(row.total_calls || 0),
        connected_calls: Number(row.connected_calls || 0),
        not_received_calls: Number(row.not_received_calls || 0),
        short_drop_calls: Number(row.short_drop_calls || 0),
        inbound_connected: Number(row.inbound_connected || 0),
        total_duration_sec: Number(row.total_duration_sec || 0),
        whatsapp_replies: waMap.get(lid) || 0,
        vb_answered: vb?.vb_answered || 0,
        vb_dtmf_count: vb?.vb_dtmf_count || 0,
      });
    }
    for (const [lid, cnt] of waMap.entries()) {
      if (!callSyncMap.has(lid)) {
        const vb = vbMap.get(lid);
        callSyncMap.set(lid, {
          total_calls: 0,
          connected_calls: 0,
          not_received_calls: 0,
          short_drop_calls: 0,
          inbound_connected: 0,
          total_duration_sec: 0,
          whatsapp_replies: cnt,
          vb_answered: vb?.vb_answered || 0,
          vb_dtmf_count: vb?.vb_dtmf_count || 0,
        });
      }
    }
    for (const [lid, vb] of vbMap.entries()) {
      if (!callSyncMap.has(lid)) {
        callSyncMap.set(lid, {
          total_calls: 0,
          connected_calls: 0,
          not_received_calls: 0,
          short_drop_calls: 0,
          inbound_connected: 0,
          total_duration_sec: 0,
          whatsapp_replies: 0,
          vb_answered: vb.vb_answered,
          vb_dtmf_count: vb.vb_dtmf_count,
        });
      }
    }

    return {
      globalCfg,
      campaignConfigMap,
      caches: {
        dispCache: dispMap,
        subDispCache: subDispMap,
        callSyncCache: callSyncMap,
        maxAttempts: this.getActiveMaxAttempts(),
      },
    };
  }

  /**
   * High-speed batch recalculation of all leads (or a specific campaign's leads).
   */
  static recalculateAllLeads(
    config?: LeadScoringPolicyConfig,
    performedBy = "Admin",
    campaignId?: string | null
  ): { affectedCount: number; avgScore: number } {
    const db = getDatabase();
    const { globalCfg, campaignConfigMap, caches } = this.preloadBatchContext(config, campaignId);

    const leads = (
      campaignId
        ? db
            .prepare(
              `SELECT id, raw_attributes, disposition_id, sub_disposition_id, status, campaign_id, attempt_count
               FROM leads
               WHERE campaign_id = ?`
            )
            .all(campaignId)
        : db
            .prepare(
              `SELECT id, raw_attributes, disposition_id, sub_disposition_id, status, campaign_id, attempt_count
               FROM leads`
            )
            .all()
    ) as any[];

    if (leads.length === 0) {
      return { affectedCount: 0, avgScore: 0 };
    }

    const updateStmt = db.prepare(
      `UPDATE leads
       SET priority_score = @priorityScore,
           raw_attributes = @rawAttrs,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = @id`
    );

    let totalScoreSum = 0;
    const batchTx = db.transaction(() => {
      for (const lead of leads) {
        const leadCfg =
          !config && !campaignId && lead.campaign_id && campaignConfigMap.has(lead.campaign_id)
            ? campaignConfigMap.get(lead.campaign_id)!
            : globalCfg;

        const { score: calculated } = this.calculateScoreWithBreakdown(lead, leadCfg, caches);
        totalScoreSum += calculated;

        const rawAttrs = parseRawAttributes(lead.raw_attributes);
        rawAttrs.score = calculated;

        updateStmt.run({
          id: lead.id,
          priorityScore: calculated,
          rawAttrs: JSON.stringify(rawAttrs),
        });
      }

      db.prepare(
        `INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
         VALUES ('batch_score_recalculate', @desc, @count, @meta, @by)`
      ).run({
        desc: campaignId
          ? `Batch recalculated Lead Ranking Scores for ${leads.length} leads in campaign ${campaignId}.`
          : `Batch recalculated Lead Ranking Scores for ${leads.length} leads.`,
        count: leads.length,
        meta: JSON.stringify({ campaign_id: campaignId || null, ...globalCfg }),
        by: performedBy,
      });
    });

    batchTx();

    const avgScore = Math.round(totalScoreSum / leads.length);
    return { affectedCount: leads.length, avgScore };
  }

  /**
   * Chunked background recalculation of all leads (1,000 leads per transaction)
   * with progress updates, cancellation checks, and event-loop yielding.
   */
  static async recalculateAllLeadsBackground(params: {
    config?: LeadScoringPolicyConfig;
    performedBy?: string;
    campaignId?: string | null;
    helpers: JobProgressHelpers;
  }): Promise<{ affectedCount: number; avgScore: number }> {
    const { config, performedBy = "Admin", campaignId = null, helpers } = params;
    const db = getDatabase();

    helpers.appendLog("info", "Preloading scoring caches (dispositions, call logs, WhatsApp replies)...");
    const { globalCfg, campaignConfigMap, caches } = this.preloadBatchContext(config, campaignId);

    const countRow = (
      campaignId
        ? db.prepare("SELECT COUNT(*) as cnt FROM leads WHERE campaign_id = ?").get(campaignId)
        : db.prepare("SELECT COUNT(*) as cnt FROM leads").get()
    ) as { cnt: number };
    const total = Number(countRow?.cnt || 0);

    if (total === 0) {
      helpers.updateProgress(0, 0, 0, 0);
      helpers.appendLog("info", "No leads found to recalculate.");
      return { affectedCount: 0, avgScore: 0 };
    }

    helpers.updateProgress(0, 0, 0, total);
    helpers.appendLog("info", `Recalculating scores for ${total.toLocaleString()} leads in batches of 1,000...`);

    const batchSelectStmt = campaignId
      ? db.prepare(
          `SELECT id, raw_attributes, disposition_id, sub_disposition_id, status, campaign_id, attempt_count
           FROM leads
           WHERE campaign_id = ? AND id > ?
           ORDER BY id ASC
           LIMIT 1000`
        )
      : db.prepare(
          `SELECT id, raw_attributes, disposition_id, sub_disposition_id, status, campaign_id, attempt_count
           FROM leads
           WHERE id > ?
           ORDER BY id ASC
           LIMIT 1000`
        );

    const updateStmt = db.prepare(
      `UPDATE leads
       SET priority_score = @priorityScore,
           raw_attributes = @rawAttrs,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = @id`
    );

    let lastId = 0;
    let processed = 0;
    let totalScoreSum = 0;
    let cancelled = false;

    while (true) {
      if (helpers.isCancelled()) {
        cancelled = true;
        helpers.appendLog("warn", `Recalculation cancelled after ${processed.toLocaleString()} leads.`);
        break;
      }

      const batch = (
        campaignId ? batchSelectStmt.all(campaignId, lastId) : batchSelectStmt.all(lastId)
      ) as any[];

      if (batch.length === 0) {
        break;
      }

      lastId = Number(batch[batch.length - 1].id);

      let batchScoreSum = 0;
      withDbRetry(() => {
        const tx = db.transaction(() => {
          for (const lead of batch) {
            const leadCfg =
              !config && !campaignId && lead.campaign_id && campaignConfigMap.has(lead.campaign_id)
                ? campaignConfigMap.get(lead.campaign_id)!
                : globalCfg;

            const { score: calculated } = this.calculateScoreWithBreakdown(lead, leadCfg, caches);
            batchScoreSum += calculated;

            const rawAttrs = parseRawAttributes(lead.raw_attributes);
            rawAttrs.score = calculated;

            updateStmt.run({
              id: lead.id,
              priorityScore: calculated,
              rawAttrs: JSON.stringify(rawAttrs),
            });
          }
        });
        tx();
      });

      processed += batch.length;
      totalScoreSum += batchScoreSum;
      helpers.updateProgress(processed, processed, 0, total);

      await helpers.yieldLoop();
    }

    const avgScore = processed > 0 ? Math.round(totalScoreSum / processed) : 0;

    if (!cancelled && processed > 0) {
      withDbRetry(() => {
        db.prepare(
          `INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
           VALUES ('batch_score_recalculate', @desc, @count, @meta, @by)`
        ).run({
          desc: campaignId
            ? `Batch recalculated Lead Ranking Scores for ${processed} leads in campaign ${campaignId}.`
            : `Batch recalculated Lead Ranking Scores for ${processed} leads.`,
          count: processed,
          meta: JSON.stringify({ campaign_id: campaignId || null, avgScore, ...globalCfg }),
          by: performedBy,
        });
      });
    }

    return { affectedCount: processed, avgScore };
  }
}
