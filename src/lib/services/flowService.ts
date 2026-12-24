import { getDatabase, withDbRetry } from "@/lib/db/database";
import { getFlowTemplateById, FLOW_STARTER_TEMPLATES } from "@/lib/flowTemplates";
import { SyncService } from "@/lib/services/syncService";
import {
  BEHAVIOR_META,
  DEFAULT_TEMPERATURE_THRESHOLDS,
  FlowBehaviorCategory,
  FlowBlueprint,
  FlowCallLogRule,
  FlowInputRequirement,
  FlowLinkedActions,
  FlowOutcome,
  FlowStage,
  FlowSubDispositionConfig,
  FlowSummary,
  FlowTemperatureThresholds,
  FollowUpPreset,
  legacyBehaviorToFlow,
  resolveEffectiveOutcomeAction,
} from "@/types/flow";

const VALID_BEHAVIORS: FlowBehaviorCategory[] = [
  "positive",
  "follow_up",
  "retry",
  "closed_lost",
];

const VALID_FOLLOW_UPS: FollowUpPreset[] = [
  "none",
  "2h",
  "tomorrow_10am",
  "2d",
  "ask_caller",
];

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function slugCode(name: string, suffix?: string): string {
  const base =
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || "OUTCOME";
  return suffix ? `${base}_${suffix}` : base;
}

function parseThresholds(raw?: string | null): FlowTemperatureThresholds {
  if (!raw) return { ...DEFAULT_TEMPERATURE_THRESHOLDS };
  try {
    const parsed = JSON.parse(raw);
    const hot = Number.isFinite(Number(parsed.hot)) ? Number(parsed.hot) : 70;
    const warm = Number.isFinite(Number(parsed.warm)) ? Number(parsed.warm) : 40;
    const cool = Number.isFinite(Number(parsed.cool)) ? Number(parsed.cool) : 15;
    return {
      hot: Math.max(cool + 2, hot),
      warm: Math.max(cool + 1, Math.min(hot - 1, warm)),
      cool: Math.max(0, cool),
    };
  } catch {
    return { ...DEFAULT_TEMPERATURE_THRESHOLDS };
  }
}

function parseSubDispositions(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((s) => String(s || "").trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function sanitizeBehavior(v?: string | null): FlowBehaviorCategory {
  if (v && VALID_BEHAVIORS.includes(v as FlowBehaviorCategory)) {
    return v as FlowBehaviorCategory;
  }
  return "follow_up";
}

function sanitizeFollowUp(v?: string | null): FollowUpPreset {
  if (v && VALID_FOLLOW_UPS.includes(v as FollowUpPreset)) {
    return v as FollowUpPreset;
  }
  return "none";
}

interface DbFlowRow {
  id: string;
  name: string;
  description: string | null;
  template_id: string | null;
  is_default: number;
  temperature_thresholds_json: string | null;
  created_at: string;
  updated_at: string;
  stage_count?: number;
  outcome_count?: number;
}

interface DbStageRow {
  id: string;
  flow_id: string;
  name: string;
  subtitle: string | null;
  color: string | null;
  icon: string | null;
  is_won: number;
  is_terminal: number;
  display_order: number;
  legacy_category_id: string | null;
}

interface DbOutcomeRow {
  id: string;
  flow_id: string;
  stage_id: string | null;
  name: string;
  behavior: string | null;
  color: string | null;
  next_stage_id: string | null;
  score_delta: number;
  follow_up_preset: string | null;
  require_note: number;
  suppress_acquisition: number;
  whatsapp_intent: number;
  sub_dispositions_json: string | null;
  inputs_json?: string | null;
  sub_configs_json?: string | null;
  actions_json?: string | null;
  call_log_rule_json?: string | null;
  display_order: number;
  legacy_disposition_id: string | null;
}

function parseCallLogRuleJson(raw?: string | null): FlowCallLogRule | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as FlowCallLogRule) : null;
  } catch {
    return null;
  }
}

function parseActionsJson(raw?: string | null): FlowLinkedActions {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as FlowLinkedActions) : {};
  } catch {
    return {};
  }
}

function parseInputsJson(raw?: string | null): FlowInputRequirement[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseSubConfigsJson(raw?: string | null): FlowSubDispositionConfig[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface LegacyCategoryRow {
  id: string;
  label: string | null;
  subtitle: string | null;
  behavior: string | null;
  color: string | null;
  icon: string | null;
  is_won: number;
}

interface LegacyDispositionRow {
  id: string;
  name: string | null;
  category: string;
  color: string | null;
  score: number | null;
  requires_callback: number;
}

interface LegacySubDispositionRow {
  disposition_id: string;
  name: string | null;
}

function mapStageRow(r: DbStageRow): FlowStage {
  return {
    id: r.id,
    flow_id: r.flow_id,
    name: r.name,
    subtitle: r.subtitle || "",
    color: r.color || "blue",
    icon: r.icon || "sparkles",
    is_won: Boolean(r.is_won),
    is_terminal: Boolean(r.is_terminal),
    display_order: Number(r.display_order || 0),
    legacy_category_id: r.legacy_category_id || null,
  };
}

function mapOutcomeRow(r: DbOutcomeRow): FlowOutcome {
  return {
    id: r.id,
    flow_id: r.flow_id,
    stage_id: r.stage_id || null,
    name: r.name,
    behavior: sanitizeBehavior(r.behavior),
    color: r.color || BEHAVIOR_META[sanitizeBehavior(r.behavior)].color,
    next_stage_id: r.next_stage_id || null,
    score_delta: Number(r.score_delta || 0),
    follow_up_preset: sanitizeFollowUp(r.follow_up_preset),
    require_note: Boolean(r.require_note),
    suppress_acquisition: Boolean(r.suppress_acquisition),
    whatsapp_intent: Boolean(r.whatsapp_intent),
    sub_dispositions: parseSubDispositions(r.sub_dispositions_json),
    actions: parseActionsJson(r.actions_json),
    call_log_rule: parseCallLogRuleJson(r.call_log_rule_json),
    inputs: parseInputsJson(r.inputs_json),
    sub_disposition_configs: parseSubConfigsJson(r.sub_configs_json),
    display_order: Number(r.display_order || 0),
    legacy_disposition_id: r.legacy_disposition_id || null,
  };
}

export class FlowService {
  /**
   * Ensures at least one Default Flow exists in SQLite.
   * Migrates existing disposition_categories / dispositions / sub_dispositions
   * on first run so existing workspaces preserve 100% of their data.
   */
  static ensureDefaultFlowSeeded(): void {
    const db = getDatabase();
    const countRow = db
      .prepare("SELECT COUNT(*) as cnt FROM flows")
      .get() as { cnt: number };
    if (countRow.cnt > 0) return;

    const legacyCats = db
      .prepare(
        "SELECT * FROM disposition_categories ORDER BY display_order ASC, created_at ASC"
      )
      .all() as LegacyCategoryRow[];

    if (legacyCats.length === 0) {
      // Seed from Education Admissions starter template
      const tpl = FLOW_STARTER_TEMPLATES[0];
      this.createFlow({
        name: tpl.name,
        description: tpl.description,
        template_id: tpl.id,
        is_default: true,
      });
      return;
    }

    const legacyDisps = db
      .prepare(
        "SELECT * FROM dispositions WHERE is_active = 1 ORDER BY display_order ASC, score DESC"
      )
      .all() as LegacyDispositionRow[];

    const legacySubs = db
      .prepare(
        "SELECT * FROM sub_dispositions WHERE is_active = 1 ORDER BY display_order ASC"
      )
      .all() as LegacySubDispositionRow[];

    const subsByDisp = new Map<string, string[]>();
    for (const s of legacySubs) {
      const list = subsByDisp.get(s.disposition_id) || [];
      if (s.name) list.push(String(s.name));
      subsByDisp.set(s.disposition_id, list);
    }

    const flowId = genId("flow");
    const catToStageId = new Map<string, string>();
    const catBehaviorMap = new Map<string, FlowBehaviorCategory>();

    withDbRetry(() => {
      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO flows (id, name, description, template_id, is_default, temperature_thresholds_json)
           VALUES (?, ?, ?, ?, 1, ?)`
        ).run(
          flowId,
          "Default Calling Flow",
          "Migrated automatically from your existing pipeline stages and call outcomes.",
          null,
          JSON.stringify(DEFAULT_TEMPERATURE_THRESHOLDS)
        );

        const insertStage = db.prepare(
          `INSERT INTO flow_stages
           (id, flow_id, name, subtitle, color, icon, is_won, is_terminal, display_order, legacy_category_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        legacyCats.forEach((cat, idx) => {
          const stageId = genId("stg");
          catToStageId.set(cat.id, stageId);
          const beh = legacyBehaviorToFlow(cat.behavior);
          catBehaviorMap.set(cat.id, beh);
          const isWon = Boolean(cat.is_won);
          const isTerminal = isWon || beh === "closed_lost";
          insertStage.run(
            stageId,
            flowId,
            cat.label || `Stage ${idx + 1}`,
            cat.subtitle || "",
            cat.color || "blue",
            cat.icon || "sparkles",
            isWon ? 1 : 0,
            isTerminal ? 1 : 0,
            idx,
            cat.id
          );
        });

        const insertOutcome = db.prepare(
          `INSERT INTO flow_outcomes
           (id, flow_id, stage_id, name, behavior, color, next_stage_id, score_delta,
            follow_up_preset, require_note, suppress_acquisition, whatsapp_intent,
            sub_dispositions_json, display_order, legacy_disposition_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        legacyDisps.forEach((d, idx) => {
          const stageId = catToStageId.get(d.category) || null;
          const behavior =
            catBehaviorMap.get(d.category) || legacyBehaviorToFlow(d.category);
          const followUp: FollowUpPreset = d.requires_callback
            ? behavior === "retry"
              ? "2h"
              : "ask_caller"
            : "none";
          insertOutcome.run(
            genId("out"),
            flowId,
            stageId,
            d.name || "Outcome",
            behavior,
            d.color || BEHAVIOR_META[behavior].color,
            null,
            Number(d.score ?? 0),
            followUp,
            0,
            behavior === "closed_lost" ? 1 : 0,
            0,
            JSON.stringify(subsByDisp.get(d.id) || []),
            idx,
            d.id
          );
        });
      });
      tx();
    });
  }

  static listFlows(): FlowSummary[] {
    this.ensureDefaultFlowSeeded();
    const db = getDatabase();
    const rows = db
      .prepare(
        `SELECT
           f.*,
           (SELECT COUNT(*) FROM flow_stages s WHERE s.flow_id = f.id) as stage_count,
           (SELECT COUNT(*) FROM flow_outcomes o WHERE o.flow_id = f.id) as outcome_count
         FROM flows f
         ORDER BY f.is_default DESC, f.updated_at DESC, f.created_at ASC`
      )
      .all() as DbFlowRow[];

    const links = db
      .prepare("SELECT flow_id, campaign_id FROM flow_campaign_links")
      .all() as Array<{ flow_id: string; campaign_id: string }>;
    const linkMap = new Map<string, string[]>();
    for (const l of links) {
      const list = linkMap.get(l.flow_id) || [];
      list.push(l.campaign_id);
      linkMap.set(l.flow_id, list);
    }

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || "",
      template_id: r.template_id || null,
      is_default: Boolean(r.is_default),
      stage_count: Number(r.stage_count || 0),
      outcome_count: Number(r.outcome_count || 0),
      campaign_ids: linkMap.get(r.id) || [],
      updated_at: r.updated_at || r.created_at,
    }));
  }

  static getFlowById(id: string): FlowBlueprint | null {
    this.ensureDefaultFlowSeeded();
    const db = getDatabase();
    const row = db
      .prepare("SELECT * FROM flows WHERE id = ?")
      .get(id) as DbFlowRow | undefined;
    if (!row) return null;

    const stages = (
      db
        .prepare(
          "SELECT * FROM flow_stages WHERE flow_id = ? ORDER BY display_order ASC, created_at ASC"
        )
        .all(id) as DbStageRow[]
    ).map(mapStageRow);

    const outcomes = (
      db
        .prepare(
          "SELECT * FROM flow_outcomes WHERE flow_id = ? ORDER BY display_order ASC, created_at ASC"
        )
        .all(id) as DbOutcomeRow[]
    ).map(mapOutcomeRow);

    const links = db
      .prepare("SELECT campaign_id FROM flow_campaign_links WHERE flow_id = ?")
      .all(id) as Array<{ campaign_id: string }>;

    return {
      id: row.id,
      name: row.name,
      description: row.description || "",
      template_id: row.template_id || null,
      is_default: Boolean(row.is_default),
      temperature_thresholds: parseThresholds(row.temperature_thresholds_json),
      campaign_ids: links.map((l) => l.campaign_id),
      stages,
      outcomes,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  /**
   * Resolves the Flow Blueprint linked to a campaign (or falls back to the Default Flow).
   */
  static getFlowForCampaign(campaignId?: string | null): FlowBlueprint | null {
    this.ensureDefaultFlowSeeded();
    const db = getDatabase();
    if (campaignId) {
      const link = db
        .prepare("SELECT flow_id FROM flow_campaign_links WHERE campaign_id = ? LIMIT 1")
        .get(campaignId) as { flow_id: string } | undefined;
      if (link?.flow_id) {
        const linked = this.getFlowById(link.flow_id);
        if (linked) return linked;
      }
    }
    const def = db
      .prepare("SELECT id FROM flows WHERE is_default = 1 ORDER BY updated_at DESC LIMIT 1")
      .get() as { id: string } | undefined;
    return def ? this.getFlowById(def.id) : null;
  }

  /**
   * Returns Disposition-compatible records directly from the campaign's linked Flow Blueprint
   * so switching a lead's campaign immediately reflects that flow's outcomes & automation rules.
   */
  static getDispositionsForCampaign(
    campaignId?: string | null
  ): Array<Record<string, unknown>> | null {
    const flow = this.getFlowForCampaign(campaignId);
    if (!flow || flow.outcomes.length === 0) return null;

    const stageById = new Map(flow.stages.map((s) => [s.id, s]));
    return flow.outcomes.map((oc, idx) => {
      const legacyCategory = BEHAVIOR_META[oc.behavior]?.legacy || "neutral";
      const nextStage = oc.next_stage_id ? stageById.get(oc.next_stage_id) : undefined;
      const dispId = oc.legacy_disposition_id || oc.id;
      return {
        id: dispId,
        name: oc.name,
        code: slugCode(oc.name, dispId.slice(-4)),
        category: legacyCategory,
        color: oc.color || BEHAVIOR_META[oc.behavior]?.color || "#3b82f6",
        score: oc.score_delta ?? 0,
        requires_callback: oc.follow_up_preset && oc.follow_up_preset !== "none" ? 1 : 0,
        is_active: 1,
        display_order: oc.display_order ?? idx,
        sub_dispositions: (oc.sub_dispositions || []).map((name, sIdx) => ({
          id: `${dispId}_sub_${sIdx}`,
          disposition_id: dispId,
          name,
          score: 0,
          is_active: 1,
          display_order: sIdx,
        })),
        linked_campaign_ids: flow.campaign_ids,
        flow_id: flow.id,
        flow_name: flow.name,
        flow_outcome_id: oc.id,
        flow_behavior: oc.behavior,
        suggested_funnel_stage: nextStage?.legacy_category_id || oc.next_stage_id || null,
        suggested_stage_name: nextStage?.name || null,
        follow_up_preset: oc.follow_up_preset,
        require_note: oc.require_note,
        suppress_acquisition: oc.suppress_acquisition,
        whatsapp_intent: oc.whatsapp_intent,
        actions: oc.actions || {},
        call_log_rule: oc.call_log_rule || null,
        inputs: oc.inputs || [],
        sub_disposition_configs: oc.sub_disposition_configs || [],
      };
    });
  }

  /**
   * Resolves the effective merged outcome/sub-outcome action rules for backend execution.
   */
  static resolveActionForDispositionLog(
    campaignId: string | null | undefined,
    dispositionIdOrName: string | null | undefined,
    subDispositionName?: string | null
  ) {
    const flow = this.getFlowForCampaign(campaignId);
    if (!flow || !dispositionIdOrName) return null;
    const outcome = flow.outcomes.find(
      (o) =>
        o.id === dispositionIdOrName ||
        o.legacy_disposition_id === dispositionIdOrName ||
        o.name.toLowerCase() === String(dispositionIdOrName).toLowerCase()
    );
    if (!outcome) return null;
    const effective = resolveEffectiveOutcomeAction(outcome, subDispositionName);
    return {
      flow,
      outcome,
      effective,
    };
  }

  static createFlow(input: {
    name?: string;
    description?: string;
    template_id?: string | null;
    is_default?: boolean;
    campaign_ids?: string[];
  }): FlowBlueprint {
    const db = getDatabase();
    const tpl = getFlowTemplateById(input.template_id);
    const flowId = genId("flow");
    const name = String(input.name || tpl?.name || "New Calling Flow").trim();
    const description = String(
      input.description ?? tpl?.description ?? ""
    ).trim();
    const thresholds =
      tpl?.temperature_thresholds || DEFAULT_TEMPERATURE_THRESHOLDS;

    const existingDefault = db
      .prepare("SELECT 1 FROM flows WHERE is_default = 1 LIMIT 1")
      .get();
    const isDefault = input.is_default || !existingDefault;

    withDbRetry(() => {
      const tx = db.transaction(() => {
        if (isDefault) {
          db.prepare("UPDATE flows SET is_default = 0").run();
        }

        db.prepare(
          `INSERT INTO flows (id, name, description, template_id, is_default, temperature_thresholds_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          flowId,
          name,
          description,
          tpl?.id || null,
          isDefault ? 1 : 0,
          JSON.stringify(thresholds)
        );

        const keyToStageId = new Map<string, string>();
        const insertStage = db.prepare(
          `INSERT INTO flow_stages
           (id, flow_id, name, subtitle, color, icon, is_won, is_terminal, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        const stagesToCreate = tpl?.stages || [
          {
            key: "new",
            name: "New Lead",
            subtitle: "Initial outreach stage",
            color: "blue",
            icon: "sparkles",
          },
          {
            key: "won",
            name: "Won",
            subtitle: "Successfully converted",
            color: "emerald",
            icon: "award",
            is_won: true,
            is_terminal: true,
          },
        ];

        stagesToCreate.forEach((st, idx) => {
          const stId = genId("stg");
          keyToStageId.set(st.key, stId);
          insertStage.run(
            stId,
            flowId,
            st.name,
            st.subtitle || "",
            st.color || "blue",
            st.icon || "sparkles",
            st.is_won ? 1 : 0,
            st.is_terminal ? 1 : 0,
            idx
          );
        });

        const insertOutcome = db.prepare(
          `INSERT INTO flow_outcomes
           (id, flow_id, stage_id, name, behavior, color, next_stage_id, score_delta,
            follow_up_preset, require_note, suppress_acquisition, whatsapp_intent,
            sub_dispositions_json, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        const outcomesToCreate = tpl?.outcomes || [
          {
            stage_key: null,
            name: "No Answer",
            behavior: "retry" as const,
            color: "#3b82f6",
            next_stage_key: null,
            score_delta: -5,
            follow_up_preset: "2h" as const,
            sub_dispositions: ["Ringing", "Busy"],
          },
        ];

        outcomesToCreate.forEach((oc, idx) => {
          const stId = oc.stage_key ? keyToStageId.get(oc.stage_key) || null : null;
          const nextStId = oc.next_stage_key
            ? keyToStageId.get(oc.next_stage_key) || null
            : null;
          insertOutcome.run(
            genId("out"),
            flowId,
            stId,
            oc.name,
            oc.behavior,
            oc.color || BEHAVIOR_META[oc.behavior].color,
            nextStId,
            Number(oc.score_delta ?? 0),
            oc.follow_up_preset || "none",
            oc.require_note ? 1 : 0,
            oc.suppress_acquisition ? 1 : 0,
            oc.whatsapp_intent ? 1 : 0,
            JSON.stringify(oc.sub_dispositions || []),
            idx
          );
        });

        if (Array.isArray(input.campaign_ids) && input.campaign_ids.length > 0) {
          const deleteExistingLink = db.prepare(
            "DELETE FROM flow_campaign_links WHERE campaign_id = ?"
          );
          const insertLink = db.prepare(
            "INSERT OR IGNORE INTO flow_campaign_links (flow_id, campaign_id) VALUES (?, ?)"
          );
          const seen = new Set<string>();
          for (const cid of input.campaign_ids) {
            const trimmed = typeof cid === "string" ? cid.trim() : "";
            if (trimmed && !seen.has(trimmed)) {
              seen.add(trimmed);
              deleteExistingLink.run(trimmed);
              insertLink.run(flowId, trimmed);
            }
          }
        }
      });
      tx();
    });

    const created = this.getFlowById(flowId)!;
    if (created.is_default) {
      this.syncFlowToLegacyTables(created);
    }
    const finalCreated = this.getFlowById(flowId)!;
    try {
      SyncService.publish("flow_updated", "created", {
        entityId: finalCreated.id,
        data: {
          name: finalCreated.name,
          is_default: finalCreated.is_default,
          campaign_ids: finalCreated.campaign_ids,
        },
      });
      if (finalCreated.is_default) {
        SyncService.publish("disposition_updated", "synced_from_flow", {
          entityId: finalCreated.id,
        });
      }
      if (finalCreated.campaign_ids.length > 0) {
        SyncService.publish("campaign_updated", "flow_linked", {
          entityId: finalCreated.id,
          data: { campaign_ids: finalCreated.campaign_ids },
        });
      }
    } catch {}
    return finalCreated;
  }

  static updateFlow(
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      temperature_thresholds: FlowTemperatureThresholds;
      campaign_ids: string[];
      stages: Array<Partial<FlowStage> & { id: string; name: string }>;
      outcomes: Array<Partial<FlowOutcome> & { id: string; name: string }>;
    }>
  ): FlowBlueprint | null {
    const db = getDatabase();
    const existing = this.getFlowById(id);
    if (!existing) return null;

    withDbRetry(() => {
      const tx = db.transaction(() => {
        const nextName =
          payload.name !== undefined
            ? String(payload.name).trim() || existing.name
            : existing.name;
        const nextDesc =
          payload.description !== undefined
            ? String(payload.description).trim()
            : existing.description;
        const nextThresholds =
          payload.temperature_thresholds !== undefined
            ? parseThresholds(JSON.stringify(payload.temperature_thresholds))
            : existing.temperature_thresholds;

        db.prepare(
          `UPDATE flows
           SET name = ?, description = ?, temperature_thresholds_json = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        ).run(nextName, nextDesc, JSON.stringify(nextThresholds), id);

        if (Array.isArray(payload.campaign_ids)) {
          db.prepare("DELETE FROM flow_campaign_links WHERE flow_id = ?").run(id);
          const deleteExistingLink = db.prepare(
            "DELETE FROM flow_campaign_links WHERE campaign_id = ?"
          );
          const insertLink = db.prepare(
            "INSERT OR IGNORE INTO flow_campaign_links (flow_id, campaign_id) VALUES (?, ?)"
          );
          const seen = new Set<string>();
          for (const cid of payload.campaign_ids) {
            const trimmed = String(cid || "").trim();
            if (trimmed && !seen.has(trimmed)) {
              seen.add(trimmed);
              deleteExistingLink.run(trimmed);
              insertLink.run(id, trimmed);
            }
          }
        }

        const existingStageLegacy = new Map<string, string | null>();
        for (const s of existing.stages) {
          existingStageLegacy.set(s.id, s.legacy_category_id || null);
        }

        const validStageIds = new Set<string>();
        if (Array.isArray(payload.stages)) {
          db.prepare("DELETE FROM flow_stages WHERE flow_id = ?").run(id);
          const insertStage = db.prepare(
            `INSERT INTO flow_stages
             (id, flow_id, name, subtitle, color, icon, is_won, is_terminal, display_order, legacy_category_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          payload.stages.forEach((st, idx) => {
            const stId = String(st.id || genId("stg")).trim();
            if (!stId) return;
            validStageIds.add(stId);
            const legacyCatId =
              st.legacy_category_id !== undefined
                ? st.legacy_category_id
                : existingStageLegacy.get(stId) || null;
            insertStage.run(
              stId,
              id,
              String(st.name || `Stage ${idx + 1}`).trim(),
              String(st.subtitle || "").trim(),
              String(st.color || "blue").trim(),
              String(st.icon || "sparkles").trim(),
              st.is_won ? 1 : 0,
              st.is_terminal ? 1 : 0,
              Number(st.display_order ?? idx),
              legacyCatId || null
            );
          });
        } else {
          existing.stages.forEach((s) => validStageIds.add(s.id));
        }

        const existingOutcomeLegacy = new Map<string, string | null>();
        for (const o of existing.outcomes) {
          existingOutcomeLegacy.set(o.id, o.legacy_disposition_id || null);
        }

        if (Array.isArray(payload.outcomes)) {
          db.prepare("DELETE FROM flow_outcomes WHERE flow_id = ?").run(id);
          const insertOutcome = db.prepare(
            `INSERT INTO flow_outcomes
             (id, flow_id, stage_id, name, behavior, color, next_stage_id, score_delta,
              follow_up_preset, require_note, suppress_acquisition, whatsapp_intent,
              sub_dispositions_json, actions_json, call_log_rule_json, inputs_json, sub_configs_json, display_order, legacy_disposition_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          payload.outcomes.forEach((oc, idx) => {
            const ocId = String(oc.id || genId("out")).trim();
            if (!ocId) return;
            const behavior = sanitizeBehavior(oc.behavior);
            const stageId =
              oc.stage_id && validStageIds.has(oc.stage_id) ? oc.stage_id : null;
            const nextStageId =
              oc.next_stage_id && validStageIds.has(oc.next_stage_id)
                ? oc.next_stage_id
                : null;
            const subConfigs = Array.isArray(oc.sub_disposition_configs)
              ? oc.sub_disposition_configs
                  .map((cfg) => ({
                    ...cfg,
                    id: cfg?.id || genId("sub"),
                    name: String(cfg?.name || "").trim(),
                    next_stage_id:
                      cfg?.next_stage_id &&
                      cfg.next_stage_id !== "__stay__" &&
                      !validStageIds.has(cfg.next_stage_id)
                        ? null
                        : cfg?.next_stage_id ?? null,
                  }))
                  .filter((cfg) => Boolean(cfg.name))
              : [];
            const subDisps = Array.isArray(oc.sub_dispositions)
              ? oc.sub_dispositions
                  .map((s) => String(s || "").trim())
                  .filter(Boolean)
              : subConfigs.map((c) => c.name);
            const actions = oc.actions && typeof oc.actions === "object" ? oc.actions : {};
            const callLogRule =
              oc.call_log_rule && typeof oc.call_log_rule === "object"
                ? JSON.stringify(oc.call_log_rule)
                : null;
            const inputs = Array.isArray(oc.inputs) ? oc.inputs : [];
            const legacyDispId =
              oc.legacy_disposition_id !== undefined
                ? oc.legacy_disposition_id
                : existingOutcomeLegacy.get(ocId) || null;
            insertOutcome.run(
              ocId,
              id,
              stageId,
              String(oc.name || "Outcome").trim(),
              behavior,
              String(oc.color || BEHAVIOR_META[behavior].color).trim(),
              nextStageId,
              Number(oc.score_delta ?? 0),
              sanitizeFollowUp(oc.follow_up_preset),
              oc.require_note ? 1 : 0,
              oc.suppress_acquisition ? 1 : 0,
              oc.whatsapp_intent ? 1 : 0,
              JSON.stringify(subDisps),
              JSON.stringify(actions),
              callLogRule,
              JSON.stringify(inputs),
              JSON.stringify(subConfigs),
              Number(oc.display_order ?? idx),
              legacyDispId || null
            );
          });
        }
      });
      tx();
    });

    const updated = this.getFlowById(id)!;
    const removedCampaignIds = existing.campaign_ids.filter(
      (cid) => !updated.campaign_ids.includes(cid)
    );
    let finalFlow = updated;
    if (updated.is_default) {
      this.syncFlowToLegacyTables(updated, removedCampaignIds);
      finalFlow = this.getFlowById(id)!;
    } else if (removedCampaignIds.length > 0) {
      withDbRetry(() => {
        const delCfs = db.prepare(
          "DELETE FROM campaign_funnel_stages WHERE campaign_id = ?"
        );
        for (const cid of removedCampaignIds) {
          delCfs.run(cid);
        }
      });
    }
    try {
      SyncService.publish("flow_updated", "updated", {
        entityId: id,
        data: {
          name: finalFlow.name,
          is_default: finalFlow.is_default,
          campaign_ids: finalFlow.campaign_ids,
        },
      });
      if (finalFlow.is_default) {
        SyncService.publish("disposition_updated", "synced_from_flow", {
          entityId: id,
        });
      }
      const campaignsChanged =
        removedCampaignIds.length > 0 ||
        finalFlow.campaign_ids.some((cid) => !existing.campaign_ids.includes(cid));
      if (campaignsChanged) {
        SyncService.publish("campaign_updated", "flow_links_updated", {
          entityId: id,
          data: {
            campaign_ids: finalFlow.campaign_ids,
            removed_campaign_ids: removedCampaignIds,
          },
        });
      }
    } catch {}
    return finalFlow;
  }

  static duplicateFlow(id: string): FlowBlueprint | null {
    const source = this.getFlowById(id);
    if (!source) return null;
    const db = getDatabase();
    const newFlowId = genId("flow");

    withDbRetry(() => {
      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO flows (id, name, description, template_id, is_default, temperature_thresholds_json)
           VALUES (?, ?, ?, ?, 0, ?)`
        ).run(
          newFlowId,
          `${source.name} (Copy)`,
          source.description,
          source.template_id,
          JSON.stringify(source.temperature_thresholds)
        );

        const stageMap = new Map<string, string>();
        const insertStage = db.prepare(
          `INSERT INTO flow_stages
           (id, flow_id, name, subtitle, color, icon, is_won, is_terminal, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        source.stages.forEach((st, idx) => {
          const nextId = genId("stg");
          stageMap.set(st.id, nextId);
          insertStage.run(
            nextId,
            newFlowId,
            st.name,
            st.subtitle,
            st.color,
            st.icon,
            st.is_won ? 1 : 0,
            st.is_terminal ? 1 : 0,
            idx
          );
        });

        const insertOutcome = db.prepare(
          `INSERT INTO flow_outcomes
           (id, flow_id, stage_id, name, behavior, color, next_stage_id, score_delta,
            follow_up_preset, require_note, suppress_acquisition, whatsapp_intent,
            sub_dispositions_json, actions_json, call_log_rule_json, inputs_json, sub_configs_json, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        source.outcomes.forEach((oc, idx) => {
          const remappedSubs = (oc.sub_disposition_configs || []).map((cfg) => ({
            ...cfg,
            id: genId("sub"),
            next_stage_id:
              cfg.next_stage_id && cfg.next_stage_id !== "__stay__"
                ? stageMap.get(cfg.next_stage_id) || null
                : cfg.next_stage_id ?? null,
          }));
          insertOutcome.run(
            genId("out"),
            newFlowId,
            oc.stage_id ? stageMap.get(oc.stage_id) || null : null,
            oc.name,
            oc.behavior,
            oc.color,
            oc.next_stage_id ? stageMap.get(oc.next_stage_id) || null : null,
            oc.score_delta,
            oc.follow_up_preset,
            oc.require_note ? 1 : 0,
            oc.suppress_acquisition ? 1 : 0,
            oc.whatsapp_intent ? 1 : 0,
            JSON.stringify(oc.sub_dispositions),
            JSON.stringify(oc.actions || {}),
            oc.call_log_rule ? JSON.stringify(oc.call_log_rule) : null,
            JSON.stringify(oc.inputs || []),
            JSON.stringify(remappedSubs),
            idx
          );
        });
      });
      tx();
    });

    const duplicated = this.getFlowById(newFlowId);
    if (duplicated) {
      try {
        SyncService.publish("flow_updated", "created", {
          entityId: duplicated.id,
          data: { name: duplicated.name, duplicated_from: id },
        });
      } catch {}
    }
    return duplicated;
  }

  static setDefaultFlow(id: string): FlowBlueprint | null {
    const existing = this.getFlowById(id);
    if (!existing) return null;
    const db = getDatabase();
    withDbRetry(() => {
      const tx = db.transaction(() => {
        db.prepare("UPDATE flows SET is_default = 0").run();
        db.prepare(
          "UPDATE flows SET is_default = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).run(id);
      });
      tx();
    });
    const nextDefault = this.getFlowById(id)!;
    this.syncFlowToLegacyTables(nextDefault);
    const finalFlow = this.getFlowById(id)!;
    try {
      SyncService.publish("flow_updated", "set_default", {
        entityId: id,
        data: { name: finalFlow.name },
      });
      SyncService.publish("disposition_updated", "synced_from_flow", {
        entityId: id,
      });
    } catch {}
    return finalFlow;
  }

  static deleteFlow(id: string): { ok: boolean; error?: string; status?: number } {
    const existing = this.getFlowById(id);
    if (!existing) {
      return { ok: false, error: "Flow not found", status: 404 };
    }
    if (existing.is_default) {
      return {
        ok: false,
        error: "Cannot delete the Default Flow. Set another flow as default first.",
        status: 400,
      };
    }
    const db = getDatabase();
    withDbRetry(() => {
      const tx = db.transaction(() => {
        db.prepare("DELETE FROM flow_campaign_links WHERE flow_id = ?").run(id);
        db.prepare("DELETE FROM flow_outcomes WHERE flow_id = ?").run(id);
        db.prepare("DELETE FROM flow_stages WHERE flow_id = ?").run(id);
        db.prepare("DELETE FROM flows WHERE id = ?").run(id);
      });
      tx();
    });
    try {
      SyncService.publish("flow_updated", "deleted", { entityId: id });
      if (existing.campaign_ids.length > 0) {
        SyncService.publish("campaign_updated", "flow_unlinked", {
          entityId: id,
          data: { campaign_ids: existing.campaign_ids },
        });
      }
    } catch {}
    return { ok: true };
  }

  /**
   * Synchronizes the Default Flow back into legacy CRM tables
   * (disposition_categories, dispositions, sub_dispositions, campaign_funnel_stages)
   * without deleting rows that historical leads or call logs may reference.
   */
  private static syncFlowToLegacyTables(
    flow: FlowBlueprint,
    removedCampaignIds: string[] = []
  ): void {
    const db = getDatabase();

    withDbRetry(() => {
      const tx = db.transaction(() => {
        const stageToLegacyCat = new Map<string, string>();
        const activeLegacyCatIds = new Set<string>();

        const catExistsStmt = db.prepare(
          "SELECT id FROM disposition_categories WHERE id = ?"
        );
        const insertCatStmt = db.prepare(
          `INSERT INTO disposition_categories
           (id, label, subtitle, behavior, color, icon, display_order, is_funnel_stage, is_won, department)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 'general')`
        );
        const updateCatStmt = db.prepare(
          `UPDATE disposition_categories
           SET label = ?, subtitle = ?, behavior = ?, color = ?, icon = ?, display_order = ?, is_funnel_stage = 1, is_won = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        );
        const updateStageLegacyStmt = db.prepare(
          "UPDATE flow_stages SET legacy_category_id = ? WHERE id = ?"
        );

        // Determine a stage's dominant legacy behavior from its outcomes (or won/terminal flags)
        const inferStageBehavior = (stage: FlowStage): "positive" | "neutral" | "unreachable" | "negative" => {
          if (stage.is_won) return "positive";
          if (stage.is_terminal) return "negative";
          const stageOutcomes = flow.outcomes.filter((o) => o.stage_id === stage.id);
          if (stageOutcomes.some((o) => o.behavior === "positive")) return "positive";
          if (stageOutcomes.some((o) => o.behavior === "retry")) return "unreachable";
          if (stageOutcomes.some((o) => o.behavior === "closed_lost")) return "negative";
          return "neutral";
        };

        flow.stages.forEach((stage, idx) => {
          let legacyCatId = stage.legacy_category_id || null;
          const exists = legacyCatId ? catExistsStmt.get(legacyCatId) : null;
          const beh = inferStageBehavior(stage);

          if (exists && legacyCatId) {
            updateCatStmt.run(
              stage.name,
              stage.subtitle || "",
              beh,
              stage.color || "blue",
              stage.icon || "sparkles",
              idx + 1,
              stage.is_won ? 1 : 0,
              legacyCatId
            );
          } else {
            legacyCatId = `stage_${slugCode(stage.name).toLowerCase()}_${stage.id.slice(-4)}`;
            let attempts = 0;
            while (catExistsStmt.get(legacyCatId) && attempts < 5) {
              attempts += 1;
              legacyCatId = `stage_${slugCode(stage.name).toLowerCase()}_${Math.random().toString(36).slice(2, 6)}`;
            }
            insertCatStmt.run(
              legacyCatId,
              stage.name,
              stage.subtitle || "",
              beh,
              stage.color || "blue",
              stage.icon || "sparkles",
              idx + 1,
              stage.is_won ? 1 : 0
            );
            updateStageLegacyStmt.run(legacyCatId, stage.id);
          }
          stageToLegacyCat.set(stage.id, legacyCatId);
          activeLegacyCatIds.add(legacyCatId);
        });

        // Ensure Global Outcomes map to their behavior category instead of the first stage
        const dispExistsStmt = db.prepare(
          "SELECT id, code FROM dispositions WHERE id = ?"
        );
        const codeExistsStmt = db.prepare(
          "SELECT id FROM dispositions WHERE code = ? AND id != ?"
        );
        const insertDispStmt = db.prepare(
          `INSERT INTO dispositions
           (id, name, code, category, color, score, requires_callback, is_active, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
        );
        const updateDispStmt = db.prepare(
          `UPDATE dispositions
           SET name = ?, category = ?, color = ?, score = ?, requires_callback = ?, is_active = 1, display_order = ?
           WHERE id = ?`
        );
        const updateOutcomeLegacyStmt = db.prepare(
          "UPDATE flow_outcomes SET legacy_disposition_id = ? WHERE id = ?"
        );

        const activeLegacyDispIds = new Set<string>();

        flow.outcomes.forEach((oc, idx) => {
          const categoryId = oc.stage_id
            ? stageToLegacyCat.get(oc.stage_id) || BEHAVIOR_META[oc.behavior].legacy
            : BEHAVIOR_META[oc.behavior].legacy;
          const requiresCallback =
            oc.follow_up_preset !== "none" ? 1 : 0;

          let legacyDispId = oc.legacy_disposition_id || null;
          const exists = legacyDispId ? dispExistsStmt.get(legacyDispId) : null;

          if (exists && legacyDispId) {
            updateDispStmt.run(
              oc.name,
              categoryId,
              oc.color || BEHAVIOR_META[oc.behavior].color,
              Number(oc.score_delta || 0),
              requiresCallback,
              idx + 1,
              legacyDispId
            );
          } else {
            legacyDispId = `disp_${slugCode(oc.name).toLowerCase()}_${oc.id.slice(-4)}`;
            let code = slugCode(oc.name);
            if (codeExistsStmt.get(code, legacyDispId)) {
              code = slugCode(oc.name, oc.id.slice(-4).toUpperCase());
            }
            let guard = 0;
            while (codeExistsStmt.get(code, legacyDispId) && guard < 5) {
              guard += 1;
              code = slugCode(oc.name, Math.random().toString(36).slice(2, 6).toUpperCase());
            }
            insertDispStmt.run(
              legacyDispId,
              oc.name,
              code,
              categoryId,
              oc.color || BEHAVIOR_META[oc.behavior].color,
              Number(oc.score_delta || 0),
              requiresCallback,
              idx + 1
            );
            updateOutcomeLegacyStmt.run(legacyDispId, oc.id);
          }

          activeLegacyDispIds.add(legacyDispId);

          // Sync sub_dispositions chips safely
          const existingSubs = db
            .prepare("SELECT id, name FROM sub_dispositions WHERE disposition_id = ?")
            .all(legacyDispId) as Array<{ id: string; name: string }>;
          const existingByName = new Map(
            existingSubs.map((s) => [s.name.trim().toLowerCase(), s.id])
          );
          const keepIds = new Set<string>();

          oc.sub_dispositions.forEach((chip, sIdx) => {
            const norm = chip.trim().toLowerCase();
            if (!norm) return;
            const existingSubId = existingByName.get(norm);
            if (existingSubId) {
              db.prepare(
                "UPDATE sub_dispositions SET name = ?, display_order = ?, is_active = 1 WHERE id = ?"
              ).run(chip.trim(), sIdx + 1, existingSubId);
              keepIds.add(existingSubId);
            } else {
              const subId = `sub_${slugCode(chip).toLowerCase().slice(0, 20)}_${Math.random().toString(36).slice(2, 6)}`;
              db.prepare(
                `INSERT INTO sub_dispositions (id, disposition_id, name, code, score, display_order, is_active)
                 VALUES (?, ?, ?, ?, 0, ?, 1)`
              ).run(subId, legacyDispId, chip.trim(), slugCode(chip), sIdx + 1);
              keepIds.add(subId);
            }
          });

          for (const s of existingSubs) {
            if (!keepIds.has(s.id)) {
              db.prepare(
                "UPDATE sub_dispositions SET is_active = 0 WHERE id = ?"
              ).run(s.id);
            }
          }
        });

        // Soft-deactivate legacy dispositions no longer in default flow (never delete!)
        if (activeLegacyDispIds.size > 0) {
          const allLegacyDisps = db
            .prepare("SELECT id FROM dispositions WHERE is_active = 1")
            .all() as Array<{ id: string }>;
          const deactivateStmt = db.prepare(
            "UPDATE dispositions SET is_active = 0 WHERE id = ?"
          );
          for (const d of allLegacyDisps) {
            if (!activeLegacyDispIds.has(d.id)) {
              deactivateStmt.run(d.id);
            }
          }
        }

        // Soft-deactivate legacy stage categories no longer in default flow (never delete!)
        if (activeLegacyCatIds.size > 0) {
          const activeCats = db
            .prepare("SELECT id FROM disposition_categories WHERE is_funnel_stage = 1")
            .all() as Array<{ id: string }>;
          const deactivateCatStmt = db.prepare(
            "UPDATE disposition_categories SET is_funnel_stage = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
          );
          for (const c of activeCats) {
            if (!activeLegacyCatIds.has(c.id)) {
              deactivateCatStmt.run(c.id);
            }
          }
        }

        // Sync campaign_funnel_stages for linked campaigns and clear unlinked ones
        const deleteCfsStmt = db.prepare(
          "DELETE FROM campaign_funnel_stages WHERE campaign_id = ?"
        );
        for (const campaignId of removedCampaignIds) {
          deleteCfsStmt.run(campaignId);
        }
        for (const campaignId of flow.campaign_ids) {
          deleteCfsStmt.run(campaignId);
          const insertCfs = db.prepare(
            "INSERT INTO campaign_funnel_stages (campaign_id, stage_id, display_order) VALUES (?, ?, ?)"
          );
          flow.stages.forEach((st, idx) => {
            const legacyCatId = stageToLegacyCat.get(st.id);
            if (legacyCatId) {
              insertCfs.run(campaignId, legacyCatId, idx);
            }
          });
        }
      });
      tx();
    });
  }
}
