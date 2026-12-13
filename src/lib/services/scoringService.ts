import { getDatabase } from "@/lib/db/database";
import {
  LeadScoringPolicyConfig,
  Disposition,
  SubDisposition,
  ScoringRule,
  ScoreBreakdown,
} from "@/types/crm";

export const DEFAULT_BASELINE_FIELDS = [
  "academic_score",
  "percentage",
  "jee_percentile",
  "marks",
];

export const DEFAULT_SCORING_CONFIG: LeadScoringPolicyConfig = {
  academic_weight: 40,
  disposition_weight: 60,
  attempt_penalty: 5,
  high_intent_threshold: 70,
  auto_recalculate_on_call: true,
  baseline_fields: [...DEFAULT_BASELINE_FIELDS],
  default_baseline: 50,
  rules: [],
};

const GLOBAL_POLICY_ID = "lead_scoring_policy";
const CAMPAIGN_POLICY_PREFIX = "lead_scoring_policy:";

interface CallSyncStats {
  connected_calls: number;
  total_duration_sec: number;
  total_calls: number;
}

export interface ScoringCaches {
  dispCache?: Map<string, Disposition>;
  subDispCache?: Map<string, SubDisposition>;
  callSyncCache?: Map<number, CallSyncStats>;
  policySource?: "campaign" | "global";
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

function normalizeConfig(
  parsed: Partial<LeadScoringPolicyConfig>,
  fallback: LeadScoringPolicyConfig = DEFAULT_SCORING_CONFIG
): LeadScoringPolicyConfig {
  const baselineFields = Array.isArray(parsed.baseline_fields)
    ? parsed.baseline_fields.map((f) => String(f).trim()).filter(Boolean)
    : fallback.baseline_fields || [...DEFAULT_BASELINE_FIELDS];

  return {
    academic_weight: Number(parsed.academic_weight ?? fallback.academic_weight),
    disposition_weight: Number(parsed.disposition_weight ?? fallback.disposition_weight),
    attempt_penalty: Number(parsed.attempt_penalty ?? fallback.attempt_penalty),
    high_intent_threshold: Number(parsed.high_intent_threshold ?? fallback.high_intent_threshold),
    auto_recalculate_on_call:
      parsed.auto_recalculate_on_call !== undefined
        ? Boolean(parsed.auto_recalculate_on_call)
        : fallback.auto_recalculate_on_call,
    baseline_fields: baselineFields.length > 0 ? baselineFields : [...DEFAULT_BASELINE_FIELDS],
    default_baseline: Number(parsed.default_baseline ?? fallback.default_baseline ?? 50),
    rules:
      parsed.rules !== undefined
        ? normalizeRules(parsed.rules)
        : normalizeRules(fallback.rules || []),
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
      let sdRow: SubDisposition | undefined;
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

    const normalizedDispPoints = Math.max(0, Math.min(100, 50 + dispScore));
    const dispPart = (normalizedDispPoints / 100) * cfg.disposition_weight;

    // 3. Dynamic Rules (schema, disposition, status, call_sync)
    const enabledRules = (cfg.rules || []).filter((r) => r.enabled);
    let callSyncStats: CallSyncStats | undefined = lead.call_sync;
    const needsCallSync = enabledRules.some((r) => r.source === "call_sync");
    if (needsCallSync && !callSyncStats && lead.id) {
      if (caches?.callSyncCache) {
        callSyncStats = caches.callSyncCache.get(lead.id) || {
          total_calls: 0,
          connected_calls: 0,
          total_duration_sec: 0,
        };
      } else {
        const db = getDatabase();
        const csRow = db
          .prepare(
            `SELECT
               COUNT(*) as total_calls,
               SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) as connected_calls,
               COALESCE(SUM(duration_sec), 0) as total_duration_sec
             FROM callsync_logs
             WHERE lead_id = ?`
          )
          .get(lead.id) as CallSyncStats | undefined;
        callSyncStats = {
          total_calls: Number(csRow?.total_calls || 0),
          connected_calls: Number(csRow?.connected_calls || 0),
          total_duration_sec: Number(csRow?.total_duration_sec || 0),
        };
      }
    }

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
    const attemptPenalty = attempts * cfg.attempt_penalty;

    // 5. Composite clamped integer
    const finalScore = Math.max(
      0,
      Math.min(100, Math.round(academicPart + dispPart + rulesPart - attemptPenalty))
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
        matched_rules: matchedRules,
        attempt_count: attempts,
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
   * High-speed batch recalculation of all leads (or a specific campaign's leads).
   */
  static recalculateAllLeads(
    config?: LeadScoringPolicyConfig,
    performedBy = "Admin",
    campaignId?: string | null
  ): { affectedCount: number; avgScore: number } {
    const db = getDatabase();
    const globalCfg = config || this.getScoringConfig(campaignId);

    // Preload campaign overrides if doing a global recalculation without an explicit override config
    const campaignConfigMap = new Map<string, LeadScoringPolicyConfig>();
    if (!config && !campaignId) {
      for (const ov of this.listCampaignOverrides()) {
        campaignConfigMap.set(ov.campaign_id, ov.config);
      }
    }

    // Cache dispositions for rapid calculation in memory
    const disps = db.prepare("SELECT * FROM dispositions").all() as Disposition[];
    const subDisps = db.prepare("SELECT * FROM sub_dispositions").all() as SubDisposition[];
    const dispMap = new Map<string, Disposition>(disps.map((d) => [d.id, d]));
    const subDispMap = new Map<string, SubDisposition>(subDisps.map((s) => [s.id, s]));

    // Check if any active config uses call_sync rules; if so, pre-aggregate in one pass
    const anyCallSyncRule =
      (globalCfg.rules || []).some((r) => r.enabled && r.source === "call_sync") ||
      Array.from(campaignConfigMap.values()).some((c) =>
        (c.rules || []).some((r) => r.enabled && r.source === "call_sync")
      );

    const callSyncMap = new Map<number, CallSyncStats>();
    if (anyCallSyncRule) {
      const csRows = db
        .prepare(
          `SELECT
             lead_id,
             COUNT(*) as total_calls,
             SUM(CASE WHEN duration_sec > 0 THEN 1 ELSE 0 END) as connected_calls,
             COALESCE(SUM(duration_sec), 0) as total_duration_sec
           FROM callsync_logs
           WHERE lead_id IS NOT NULL
           GROUP BY lead_id`
        )
        .all() as Array<CallSyncStats & { lead_id: number }>;

      for (const row of csRows) {
        callSyncMap.set(row.lead_id, {
          total_calls: Number(row.total_calls || 0),
          connected_calls: Number(row.connected_calls || 0),
          total_duration_sec: Number(row.total_duration_sec || 0),
        });
      }
    }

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

    const caches: ScoringCaches = {
      dispCache: dispMap,
      subDispCache: subDispMap,
      callSyncCache: anyCallSyncRule ? callSyncMap : undefined,
    };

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
}
