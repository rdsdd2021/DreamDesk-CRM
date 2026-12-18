"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  BackgroundJob,
  Campaign,
  HealthPillarConfig,
  HealthPillarId,
  Lead,
  LeadScoringPolicyConfig,
  SchemaMeta,
  ScoreBreakdown,
  ScoringRule,
  ScoringRuleOperator,
  ScoringRuleSource,
} from "@/types/crm";
import { appToast } from "@/components/ui/FeedbackProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  StopCircle,
  Trash2,
  X,
} from "lucide-react";

interface CampaignOverrideSummary {
  campaign_id: string;
  campaign_name: string | null;
  config: LeadScoringPolicyConfig;
  updated_at: string;
}

export interface ScoringEnginePanelProps {
  campaigns?: Campaign[];
  onConfigSaved?: (
    config: LeadScoringPolicyConfig,
    meta?: { campaignId: string | null; recalculated?: boolean; affectedCount?: number }
  ) => void;
  onToast?: (message: string, type?: "success" | "error") => void;
}

const DEFAULT_HEALTH_PILLARS: HealthPillarConfig[] = [
  { id: "profile_fit", label: "Profile Baseline", enabled: true },
  { id: "outcomes", label: "Outcomes", enabled: true },
  { id: "engagement", label: "Engagement", enabled: true },
  { id: "reachability", label: "Reachability", enabled: true },
  { id: "custom_rules", label: "Custom Rules", enabled: false },
];

function mergeHealthPillars(incoming?: HealthPillarConfig[] | null): HealthPillarConfig[] {
  const byId = new Map<HealthPillarId, HealthPillarConfig>();
  if (Array.isArray(incoming)) {
    for (const item of incoming) {
      if (item && item.id) {
        byId.set(item.id, item);
      }
    }
  }
  return DEFAULT_HEALTH_PILLARS.map((def) => {
    const saved = byId.get(def.id);
    if (!saved) return { ...def };
    return {
      id: def.id,
      label: typeof saved.label === "string" && saved.label.trim() ? saved.label : def.label,
      enabled: typeof saved.enabled === "boolean" ? saved.enabled : def.enabled,
    };
  });
}

const DEFAULT_CONFIG: LeadScoringPolicyConfig = {
  academic_weight: 40,
  disposition_weight: 60,
  attempt_penalty: 5,
  high_intent_threshold: 70,
  auto_recalculate_on_call: true,
  baseline_fields: [],
  default_baseline: 50,
  points_per_connected_call: 4,
  max_connected_call_points: 16,
  points_per_talk_minute: 2,
  max_talk_duration_points: 14,
  points_per_inbound_callback: 6,
  points_per_whatsapp_reply: 5,
  points_per_vb_answered: 3,
  points_per_vb_dtmf: 8,
  penalty_per_not_received: 3,
  rules: [],
  health_pillars: DEFAULT_HEALTH_PILLARS,
  auto_hide_zero_weight: true,
};

const RULE_SOURCE_OPTIONS: Array<{ value: ScoringRuleSource; label: string }> = [
  { value: "schema", label: "Schema Field" },
  { value: "disposition", label: "Disposition" },
  { value: "status", label: "Lead Status" },
  { value: "call_sync", label: "Call Sync" },
];

const RULE_OPERATOR_OPTIONS: Array<{ value: ScoringRuleOperator; label: string }> = [
  { value: "equals", label: "Equals" },
  { value: "not_equals", label: "Not Equals" },
  { value: "contains", label: "Contains" },
  { value: "in", label: "In (comma list)" },
  { value: "gte", label: ">= (gte)" },
  { value: "lte", label: "<= (lte)" },
  { value: "gt", label: "> (gt)" },
  { value: "lt", label: "< (lt)" },
  { value: "exists", label: "Is Set" },
];

const FIELD_SUGGESTIONS: Record<ScoringRuleSource, string[]> = {
  schema: [],
  disposition: ["disposition_id", "category", "code", "sub_disposition_id"],
  status: ["status"],
  call_sync: [
    "connected_calls",
    "not_received_calls",
    "short_drop_calls",
    "inbound_connected",
    "total_duration_sec",
    "total_calls",
    "whatsapp_replies",
  ],
};

interface RuleOptionsPayload {
  schemaFields: Array<{ key: string; label: string }>;
  schemaValues: Record<string, string[]>;
  dispositions: Array<{ id: string; name: string; code: string; category: string }>;
  categories: Array<{ id: string; label: string }>;
  subDispositions: Array<{ id: string; name: string }>;
  statuses: string[];
}

export function ScoringEnginePanel({
  campaigns: propCampaigns,
  onConfigSaved,
  onToast,
}: ScoringEnginePanelProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [config, setConfig] = useState<LeadScoringPolicyConfig>(DEFAULT_CONFIG);
  const [isOverride, setIsOverride] = useState(false);
  const [campaignOverrides, setCampaignOverrides] = useState<CampaignOverrideSummary[]>([]);

  const [campaigns, setCampaigns] = useState<Campaign[]>(propCampaigns || []);
  const [schemaFields, setSchemaFields] = useState<SchemaMeta[]>([]);
  const [sampleLeads, setSampleLeads] = useState<Lead[]>([]);
  const [ruleOptions, setRuleOptions] = useState<RuleOptionsPayload | null>(null);
  const [manualFieldIds, setManualFieldIds] = useState<Set<string>>(new Set());
  const [manualValueIds, setManualValueIds] = useState<Set<string>>(new Set());

  const [loadingConfig, setLoadingConfig] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [activeRerankJob, setActiveRerankJob] = useState<BackgroundJob | null>(null);
  const [cancellingJob, setCancellingJob] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [customBaselineInput, setCustomBaselineInput] = useState("");
  const [previewLeadIdInput, setPreviewLeadIdInput] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<ScoreBreakdown | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const notify = useCallback(
    (text: string, type: "success" | "error" = "success") => {
      setStatusBanner({ type, text });
      if (onToast) {
        onToast(text, type);
      } else if (type === "error") {
        appToast.error(text);
      }
      setTimeout(() => setStatusBanner(null), 5000);
    },
    [onToast]
  );

  // Sync prop campaigns if provided
  useEffect(() => {
    if (propCampaigns && propCampaigns.length > 0) {
      setCampaigns(propCampaigns);
    }
  }, [propCampaigns]);

  // Fetch metadata (campaigns if needed, schema fields, sample leads)
  useEffect(() => {
    let active = true;
    const loadMeta = async () => {
      try {
        const requests: Promise<any>[] = [
          fetch("/api/schema").then((r) => r.json()).catch(() => []),
          fetch("/api/leads?limit=5&include_facets=0").then((r) => r.json()).catch(() => null),
        ];
        if (!propCampaigns || propCampaigns.length === 0) {
          requests.push(fetch("/api/campaigns").then((r) => r.json()).catch(() => []));
        }

        const [schemaRes, leadsRes, campsRes] = await Promise.all(requests);
        if (!active) return;

        if (Array.isArray(schemaRes)) setSchemaFields(schemaRes);
        if (leadsRes && Array.isArray(leadsRes.leads)) {
          setSampleLeads(leadsRes.leads);
          if (leadsRes.leads.length > 0 && !previewLeadIdInput) {
            setPreviewLeadIdInput(String(leadsRes.leads[0].id));
          }
        }
        if (Array.isArray(campsRes)) setCampaigns(campsRes);
      } catch (err) {
        console.error("Failed to load scoring panel metadata:", err);
      }
    };
    loadMeta();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch scoring config for current scope
  const fetchScoringConfig = useCallback(async (campaignId: string) => {
    setLoadingConfig(true);
    setPreviewResult(null);
    setPreviewError(null);
    try {
      const url = campaignId
        ? `/api/dispositions/scoring-config?include_options=1&campaign_id=${encodeURIComponent(campaignId)}`
        : "/api/dispositions/scoring-config?include_options=1";
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load scoring config");

      if (data.ruleOptions) {
        setRuleOptions(data.ruleOptions);
      }

      if (data.config) {
        setConfig({
          ...DEFAULT_CONFIG,
          ...data.config,
          baseline_fields: Array.isArray(data.config.baseline_fields)
            ? data.config.baseline_fields
            : DEFAULT_CONFIG.baseline_fields,
          default_baseline: data.config.default_baseline ?? 50,
          rules: Array.isArray(data.config.rules) ? data.config.rules : [],
          health_pillars: mergeHealthPillars(data.config.health_pillars),
          auto_hide_zero_weight: data.config.auto_hide_zero_weight !== false,
        });
      }
      setIsOverride(Boolean(data.isOverride));
      if (Array.isArray(data.campaignOverrides)) {
        setCampaignOverrides(data.campaignOverrides);
      }
    } catch (err: any) {
      console.error("Failed to fetch scoring config:", err);
      notify(err.message || "Failed to load scoring config", "error");
    } finally {
      setLoadingConfig(false);
    }
  }, [notify]);

  useEffect(() => {
    fetchScoringConfig(selectedCampaignId);
  }, [selectedCampaignId, fetchScoringConfig]);

  // Coupled weight handlers
  const handleAcademicWeightChange = (raw: number) => {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(raw) ? raw : 0));
    setConfig((prev) => ({
      ...prev,
      academic_weight: clamped,
      disposition_weight: 100 - clamped,
    }));
  };

  const handleDispositionWeightChange = (raw: number) => {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(raw) ? raw : 0));
    setConfig((prev) => ({
      ...prev,
      disposition_weight: clamped,
      academic_weight: 100 - clamped,
    }));
  };

  // Baseline fields management
  const baselineFields = config.baseline_fields || [];

  const toggleBaselineField = (keyName: string) => {
    setConfig((prev) => {
      const current = prev.baseline_fields || [];
      if (current.includes(keyName)) {
        return { ...prev, baseline_fields: current.filter((k) => k !== keyName) };
      }
      return { ...prev, baseline_fields: [...current, keyName] };
    });
  };

  const moveBaselineField = (index: number, direction: -1 | 1) => {
    setConfig((prev) => {
      const arr = [...(prev.baseline_fields || [])];
      const target = index + direction;
      if (target < 0 || target >= arr.length) return prev;
      [arr[index], arr[target]] = [arr[target], arr[index]];
      return { ...prev, baseline_fields: arr };
    });
  };

  const handleAddCustomBaselineField = () => {
    const trimmed = customBaselineInput.trim();
    if (!trimmed) return;
    setConfig((prev) => {
      const current = prev.baseline_fields || [];
      if (current.includes(trimmed)) return prev;
      return { ...prev, baseline_fields: [...current, trimmed] };
    });
    setCustomBaselineInput("");
  };

  // Custom Point Rules Builder
  const rules = config.rules || [];

  const handleAddRule = () => {
    const defaultField = schemaFields[0]?.key_name || "stream";
    const newRule: ScoringRule = {
      id: `rule_${Date.now()}`,
      label: "New Scoring Rule",
      enabled: true,
      source: "schema",
      field: defaultField,
      operator: "equals",
      value: "",
      points: 10,
    };
    setConfig((prev) => ({
      ...prev,
      rules: [...(prev.rules || []), newRule],
    }));
  };

  const handleUpdateRule = (ruleId: string, patch: Partial<ScoringRule>) => {
    setConfig((prev) => ({
      ...prev,
      rules: (prev.rules || []).map((r) => {
        if (r.id !== ruleId) return r;
        const next = { ...r, ...patch };
        if (patch.source && patch.source !== r.source) {
          const suggestions =
            patch.source === "schema"
              ? schemaFields.map((s) => s.key_name)
              : FIELD_SUGGESTIONS[patch.source];
          if (suggestions.length > 0 && !suggestions.includes(next.field)) {
            next.field = suggestions[0];
          }
        }
        return next;
      }),
    }));
  };

  const handleDeleteRule = (ruleId: string) => {
    setConfig((prev) => ({
      ...prev,
      rules: (prev.rules || []).filter((r) => r.id !== ruleId),
    }));
  };

  // Save / Re-rank / Reset
  const handleSave = async (recalculateAll = false) => {
    if (recalculateAll) setRecalculating(true);
    else setSaving(true);
    setStatusBanner(null);

    try {
      const res = await fetch("/api/dispositions/scoring-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaign_id: selectedCampaignId || null,
          config,
          recalculateAll,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save scoring policy");

      if (data.config) setConfig(data.config);
      setIsOverride(Boolean(data.isOverride));
      if (Array.isArray(data.campaignOverrides)) {
        setCampaignOverrides(data.campaignOverrides);
      }

      if (recalculateAll && data.job) {
        setActiveRerankJob(data.job);
        setRecalculating(false);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("dreamdesk-job-started", { detail: data.job }));
          window.dispatchEvent(new CustomEvent("background-job-queued", { detail: data.job }));
        }
        onConfigSaved?.(data.config || config, {
          campaignId: selectedCampaignId || null,
          recalculated: false,
        });
      } else if (recalculateAll && data.batchResult) {
        notify(
          `Re-ranked ${data.batchResult.affectedCount.toLocaleString()} leads (Mean: ${data.batchResult.avgScore} pts).`,
          "success"
        );
        onConfigSaved?.(data.config || config, {
          campaignId: selectedCampaignId || null,
          recalculated: recalculateAll,
          affectedCount: data.batchResult?.affectedCount,
        });
      } else {
        notify(
          selectedCampaignId
            ? "Campaign scoring override saved!"
            : "Global scoring policy saved!",
          "success"
        );
        onConfigSaved?.(data.config || config, {
          campaignId: selectedCampaignId || null,
          recalculated: recalculateAll,
          affectedCount: data.batchResult?.affectedCount,
        });
      }
    } catch (err: any) {
      notify(err.message || "Failed to save scoring policy", "error");
    } finally {
      setSaving(false);
      setRecalculating(false);
    }
  };

  const handleResetToGlobal = async () => {
    if (!selectedCampaignId) return;
    setResetting(true);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/dispositions/scoring-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaign_id: selectedCampaignId,
          resetToGlobal: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset campaign override");

      if (data.config) setConfig(data.config);
      setIsOverride(Boolean(data.isOverride));
      if (Array.isArray(data.campaignOverrides)) {
        setCampaignOverrides(data.campaignOverrides);
      }
      notify("Campaign reset to inherit Global Default policy.", "success");
      onConfigSaved?.(data.config || config, { campaignId: selectedCampaignId });
    } catch (err: any) {
      notify(err.message || "Failed to reset campaign override", "error");
    } finally {
      setResetting(false);
    }
  };

  // Live Score Preview (dry-run)
  const handlePreviewLead = async (explicitLeadId?: string) => {
    const rawId = (explicitLeadId ?? previewLeadIdInput).trim();
    const numericId = Number(rawId);
    if (!rawId || isNaN(numericId) || numericId <= 0) {
      setPreviewError("Enter a valid numeric Lead ID (e.g. 101).");
      setPreviewResult(null);
      return;
    }

    setPreviewing(true);
    setPreviewError(null);
    try {
      const res = await fetch("/api/dispositions/scoring-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          previewLeadId: numericId,
          campaign_id: selectedCampaignId || null,
          config,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to preview lead score");
      setPreviewResult(data.preview || null);
    } catch (err: any) {
      setPreviewResult(null);
      setPreviewError(err.message || "Preview failed");
    } finally {
      setPreviewing(false);
    }
  };

  const rerankCallbacksRef = useRef({
    handlePreviewLead,
    notify,
    onConfigSaved,
    config,
    selectedCampaignId,
    previewLeadIdInput,
  });
  rerankCallbacksRef.current = {
    handlePreviewLead,
    notify,
    onConfigSaved,
    config,
    selectedCampaignId,
    previewLeadIdInput,
  };

  const activeRerankJobId = activeRerankJob?.id ?? null;
  const isActiveRerankJobRunning =
    activeRerankJob?.status === "queued" || activeRerankJob?.status === "running";

  useEffect(() => {
    if (!activeRerankJobId || !isActiveRerankJobRunning) return;

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/jobs?id=${encodeURIComponent(activeRerankJobId)}`);
        if (!res.ok) return;
        const data = await res.json();
        const latest: BackgroundJob | undefined =
          data.job ||
          (Array.isArray(data.jobs)
            ? data.jobs.find((j: BackgroundJob) => j.id === activeRerankJobId)
            : undefined);
        if (!latest || cancelled) return;

        setActiveRerankJob(latest);

        const statusStr = latest.status as string;
        if (statusStr === "completed") {
          const affectedCount =
            latest.result_summary?.affectedCount ??
            latest.success_count ??
            latest.processed_items ??
            0;
          const avgScore = latest.result_summary?.avgScore;
          const msg =
            avgScore !== undefined
              ? `Re-ranked ${Number(affectedCount).toLocaleString()} leads (Mean: ${avgScore} pts).`
              : `Re-ranked ${Number(affectedCount).toLocaleString()} leads.`;
          rerankCallbacksRef.current.notify(msg, "success");
          if (rerankCallbacksRef.current.previewLeadIdInput.trim()) {
            rerankCallbacksRef.current.handlePreviewLead();
          }
          rerankCallbacksRef.current.onConfigSaved?.(rerankCallbacksRef.current.config, {
            campaignId: rerankCallbacksRef.current.selectedCampaignId || null,
            recalculated: true,
            affectedCount: Number(affectedCount),
          });
        } else if (statusStr === "failed" || statusStr === "cancelled") {
          rerankCallbacksRef.current.notify(
            latest.error_message || `Lead re-ranking ${statusStr}.`,
            "error"
          );
        }
      } catch {
        // Ignore transient polling errors
      }
    };

    const timer = setInterval(poll, 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeRerankJobId, isActiveRerankJobRunning]);

  const handleCancelRerankJob = async () => {
    if (!activeRerankJob || cancellingJob) return;
    setCancellingJob(true);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(activeRerankJob.id)}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel job");
      if (data.job) {
        setActiveRerankJob(data.job);
      }
    } catch (err: any) {
      notify(err.message || "Failed to cancel job", "error");
    } finally {
      setCancellingJob(false);
    }
  };

  const overrideCampaignIds = new Set(campaignOverrides.map((o) => o.campaign_id));

  return (
    <div className="space-y-3 text-xs">
      {/* Scope Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-border bg-card shadow-none">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
            Policy Scope
          </span>
          <select
            value={selectedCampaignId}
            onChange={(e) => setSelectedCampaignId(e.target.value)}
            className="h-7 rounded-md border border-border bg-background px-2 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">Global Default</option>
            {campaigns.map((camp) => (
              <option key={camp.id} value={camp.id}>
                {camp.name} {overrideCampaignIds.has(camp.id) ? "• (Override)" : ""}
              </option>
            ))}
          </select>

          {selectedCampaignId ? (
            isOverride ? (
              <Badge
                variant="outline"
                className="text-[10px] font-semibold border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              >
                Override Active
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-[10px] font-semibold border-border bg-muted/40 text-muted-foreground"
              >
                Inherits Global
              </Badge>
            )
          ) : (
            <Badge
              variant="outline"
              className="text-[10px] font-semibold border-primary/30 bg-primary/5 text-primary"
            >
              Default Baseline Policy
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {selectedCampaignId && isOverride && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={resetting || saving || recalculating}
              onClick={handleResetToGlobal}
              className="h-7 text-[11px] font-semibold gap-1 border-amber-500/30 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300 cursor-pointer"
            >
              <RotateCcw className={`w-3 h-3 ${resetting ? "animate-spin" : ""}`} />
              <span>{resetting ? "Resetting..." : "Reset to Global"}</span>
            </Button>
          )}
          {loadingConfig && (
            <span className="text-[11px] text-muted-foreground flex items-center gap-1">
              <RefreshCw className="w-3 h-3 animate-spin" />
              Loading...
            </span>
          )}
        </div>
      </div>

      {/* Inline Status Banner */}
      {statusBanner && (
        <div
          className={`px-3 py-2 rounded-lg text-xs flex items-center gap-2 ${
            statusBanner.type === "success"
              ? "bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:text-emerald-300"
              : "bg-rose-500/10 text-rose-700 border border-rose-500/20 dark:text-rose-300"
          }`}
        >
          {statusBanner.type === "success" ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Coupled Weights & Thresholds */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="p-2.5 rounded-lg border border-border bg-muted/20 shadow-none space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground">Profile Baseline Weight</span>
            <span className="font-mono text-xs font-bold text-primary tabular-nums">{config.academic_weight}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={config.academic_weight}
            onChange={(e) => handleAcademicWeightChange(Number(e.target.value))}
            className="w-full accent-primary h-1.5 bg-muted rounded-lg cursor-pointer"
          />
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Weights selected lead schema fields</span>
            <span className="font-mono tabular-nums">Sum = 100%</span>
          </div>
        </div>

        <div className="p-2.5 rounded-lg border border-border bg-muted/20 shadow-none space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground">Call Outcome Weight</span>
            <span className="font-mono text-xs font-bold text-emerald-600 tabular-nums">{config.disposition_weight}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={config.disposition_weight}
            onChange={(e) => handleDispositionWeightChange(Number(e.target.value))}
            className="w-full accent-emerald-500 h-1.5 bg-muted rounded-lg cursor-pointer"
          />
          <div className="text-[10px] text-muted-foreground">
            Weights disposition &amp; sub-disp scores
          </div>
        </div>

        <div className="p-2.5 rounded-lg border border-border bg-muted/20 shadow-none space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground">Default Baseline</span>
            <span className="font-mono text-xs font-bold text-foreground tabular-nums">{config.default_baseline ?? 50}</span>
          </div>
          <Input
            type="number"
            min={0}
            max={100}
            value={config.default_baseline ?? 50}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                default_baseline: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
              }))
            }
            className="h-7 text-xs font-mono font-bold rounded-md border-border bg-background tabular-nums"
          />
          <div className="text-[10px] text-muted-foreground">Fallback when no field matches</div>
        </div>

        <div className="p-2.5 rounded-lg border border-border bg-muted/20 shadow-none space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground">Attempt Penalty</span>
            <span className="font-mono text-xs font-bold text-rose-600 tabular-nums">-{config.attempt_penalty} pts</span>
          </div>
          <Input
            type="number"
            min={0}
            max={50}
            value={config.attempt_penalty}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                attempt_penalty: Math.max(0, Number(e.target.value) || 0),
              }))
            }
            className="h-7 text-xs font-mono font-bold rounded-md border-border bg-background tabular-nums"
          />
          <div className="text-[10px] text-muted-foreground">Deducted per failed dial attempt</div>
        </div>

        <div className="p-2.5 rounded-lg border border-border bg-muted/20 shadow-none space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground flex items-center gap-1">
              <Flame className="w-3 h-3 text-amber-500" />
              High-Intent Cutoff
            </span>
            <span className="font-mono text-xs font-bold text-amber-600 tabular-nums">&ge; {config.high_intent_threshold}</span>
          </div>
          <Input
            type="number"
            min={0}
            max={100}
            value={config.high_intent_threshold}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                high_intent_threshold: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
              }))
            }
            className="h-7 text-xs font-mono font-bold rounded-md border-border bg-background tabular-nums"
          />
          <label className="flex items-center gap-1.5 pt-0.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.auto_recalculate_on_call}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, auto_recalculate_on_call: e.target.checked }))
              }
              className="rounded border-input accent-primary h-3.5 w-3.5"
            />
            <span className="text-[10px] font-medium text-muted-foreground">Auto-recalculate on call</span>
          </label>
        </div>
      </div>

      {/* Activity & CallSync Signals */}
      <div className="p-2.5 rounded-lg border border-border bg-card shadow-none space-y-2">
        <div>
          <span className="text-[11px] font-bold text-foreground">
            Activity &amp; CallSync Signals (Auto-Applied on Call Log / Reply)
          </span>
          <p className="text-[10px] text-muted-foreground">
            Adjusts score automatically from CallSync connected calls (&ge;5s), talk minutes, inbound callbacks, WhatsApp replies, Voice Broadcast answered/DTMF, and unreceived calls.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground block">Connected Call (+pts)</label>
            <Input
              type="number"
              min={0}
              max={30}
              value={config.points_per_connected_call ?? 4}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, points_per_connected_call: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="h-7 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground block">Talk Minute (+pts)</label>
            <Input
              type="number"
              min={0}
              max={20}
              value={config.points_per_talk_minute ?? 2}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, points_per_talk_minute: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="h-7 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground block">Inbound Call (+pts)</label>
            <Input
              type="number"
              min={0}
              max={30}
              value={config.points_per_inbound_callback ?? 6}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, points_per_inbound_callback: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="h-7 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground block">WA Reply (+pts)</label>
            <Input
              type="number"
              min={0}
              max={30}
              value={config.points_per_whatsapp_reply ?? 5}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, points_per_whatsapp_reply: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="h-7 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground block">VB Answered (+pts)</label>
            <Input
              type="number"
              min={0}
              max={30}
              value={config.points_per_vb_answered ?? 3}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, points_per_vb_answered: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="h-7 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground block">VB DTMF (+pts)</label>
            <Input
              type="number"
              min={0}
              max={30}
              value={config.points_per_vb_dtmf ?? 8}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, points_per_vb_dtmf: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="h-7 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-muted-foreground block">Not Received (-pts)</label>
            <Input
              type="number"
              min={0}
              max={20}
              value={config.penalty_per_not_received ?? 3}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, penalty_per_not_received: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="h-7 text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* Baseline Schema Field Picker */}
      <div className="p-2.5 rounded-lg border border-border bg-card shadow-none space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-foreground">
              Baseline Schema Fields (Priority Order)
            </span>
            <p className="text-[10px] text-muted-foreground">
              First non-empty numeric field in priority order supplies the 0–100 baseline score.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              value={customBaselineInput}
              onChange={(e) => setCustomBaselineInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomBaselineField();
                }
              }}
              placeholder="Add custom key..."
              className="h-7 w-36 text-[11px] font-mono"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddCustomBaselineField}
              className="h-7 px-2 text-[11px] font-semibold"
            >
              <Plus className="w-3 h-3 mr-1" />
              Add
            </Button>
          </div>
        </div>

        {/* Ordered active baseline fields */}
        {baselineFields.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {baselineFields.map((fieldKey, idx) => {
              const meta = schemaFields.find((s) => s.key_name === fieldKey);
              return (
                <div
                  key={fieldKey}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-primary/30 bg-primary/5 text-[11px]"
                >
                  <span className="font-mono text-[10px] font-bold text-primary">#{idx + 1}</span>
                  <span className="font-semibold text-foreground">
                    {meta ? meta.display_label : fieldKey}
                  </span>
                  {meta && (
                    <span className="font-mono text-[10px] text-muted-foreground">({fieldKey})</span>
                  )}
                  <button
                    type="button"
                    onClick={() => moveBaselineField(idx, -1)}
                    disabled={idx === 0}
                    className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                    title="Move up in priority"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBaselineField(idx, 1)}
                    disabled={idx === baselineFields.length - 1}
                    className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                    title="Move down in priority"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBaselineField(fieldKey)}
                    className="p-0.5 text-muted-foreground hover:text-rose-600 cursor-pointer"
                    title="Remove field"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Live schema field toggle chips */}
        {schemaFields.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border/50">
            <span className="text-[10px] font-medium text-muted-foreground mr-1">Schema:</span>
            {schemaFields.map((sf) => {
              const active = baselineFields.includes(sf.key_name);
              return (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => toggleBaselineField(sf.key_name)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border bg-muted/30 text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                  title={`Key: ${sf.key_name} (${sf.data_type})`}
                >
                  {active ? "✓ " : "+ "}
                  {sf.display_label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Point Rules Builder */}
      <div className="p-2.5 rounded-lg border border-border bg-card shadow-none space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-foreground">
              Custom Point Rules ({rules.length})
            </span>
            <p className="text-[10px] text-muted-foreground">
              Award or deduct bonus points based on schema attributes, disposition, status, or call sync stats.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleAddRule}
            className="h-7 text-[11px] font-semibold gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add Rule
          </Button>
        </div>

        {rules.length === 0 ? (
          <div className="py-3 text-center text-[11px] text-muted-foreground border border-dashed border-border/70 rounded-md">
            No custom point rules configured. Click &ldquo;Add Rule&rdquo; to boost or penalize leads dynamically.
          </div>
        ) : (
          <div className="space-y-1.5">
            {rules.map((rule) => {
              const fieldOptions: Array<{ value: string; label: string }> =
                rule.source === "schema"
                  ? (ruleOptions?.schemaFields || schemaFields.map((f) => ({ key: f.key_name, label: f.display_label }))).map((f) => ({
                      value: f.key,
                      label: `${f.label} (${f.key})`,
                    }))
                  : FIELD_SUGGESTIONS[rule.source].map((k) => ({ value: k, label: k }));

              const valueOptions: Array<{ value: string; label: string }> = (() => {
                if (rule.source === "schema") {
                  const vals = ruleOptions?.schemaValues?.[rule.field] || [];
                  return vals.map((v) => ({ value: v, label: v }));
                }
                if (rule.source === "status") {
                  return (ruleOptions?.statuses?.length ? ruleOptions.statuses : ["New"]).map((s) => ({
                    value: s,
                    label: s,
                  }));
                }
                if (rule.source === "disposition") {
                  if (rule.field === "category") {
                    return (ruleOptions?.categories || []).map((c) => ({ value: c.id, label: `${c.label} (${c.id})` }));
                  }
                  if (rule.field === "code") {
                    return (ruleOptions?.dispositions || []).map((d) => ({ value: d.code, label: `${d.name} (${d.code})` }));
                  }
                  if (rule.field === "sub_disposition_id") {
                    return (ruleOptions?.subDispositions || []).map((s) => ({ value: s.id, label: s.name }));
                  }
                  return (ruleOptions?.dispositions || []).map((d) => ({ value: d.id, label: d.name }));
                }
                return [];
              })();

              const hideValue = rule.operator === "exists";
              const isManualField =
                manualFieldIds.has(rule.id) ||
                (Boolean(rule.field) && !fieldOptions.some((o) => o.value === rule.field));
              const isManualValue =
                manualValueIds.has(rule.id) ||
                valueOptions.length === 0 ||
                (Boolean(rule.value) && !valueOptions.some((o) => o.value === String(rule.value)));

              return (
                <div
                  key={rule.id}
                  className={`grid grid-cols-1 md:grid-cols-12 gap-1.5 items-center p-1.5 rounded-md border ${
                    rule.enabled
                      ? "border-border/70 bg-muted/15"
                      : "border-border/40 bg-muted/5 opacity-60"
                  }`}
                >
                  <div className="md:col-span-3 flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => handleUpdateRule(rule.id, { enabled: e.target.checked })}
                      title="Enable / disable rule"
                      className="rounded border-input accent-primary h-3.5 w-3.5 shrink-0 cursor-pointer"
                    />
                    <Input
                      value={rule.label}
                      onChange={(e) => handleUpdateRule(rule.id, { label: e.target.value })}
                      placeholder="Rule label"
                      className="h-7 text-[11px]"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={rule.source}
                      onChange={(e) => {
                        const nextSrc = e.target.value as ScoringRuleSource;
                        const nextField =
                          nextSrc === "schema"
                            ? (ruleOptions?.schemaFields?.[0]?.key || schemaFields[0]?.key_name || "")
                            : FIELD_SUGGESTIONS[nextSrc][0] || "";
                        handleUpdateRule(rule.id, { source: nextSrc, field: nextField, value: "" });
                      }}
                      className="w-full h-7 rounded-md border border-border bg-background px-1.5 text-[11px]"
                    >
                      {RULE_SOURCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 flex items-center gap-1">
                    {isManualField ? (
                      <>
                        <Input
                          value={rule.field}
                          onChange={(e) => handleUpdateRule(rule.id, { field: e.target.value })}
                          placeholder="Custom field key"
                          className="h-7 text-[11px] font-mono"
                        />
                        {fieldOptions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setManualFieldIds((prev) => {
                                const next = new Set(prev);
                                next.delete(rule.id);
                                return next;
                              });
                              handleUpdateRule(rule.id, { field: fieldOptions[0].value, value: "" });
                            }}
                            title="Switch to field dropdown"
                            className="h-7 px-1.5 rounded-md border border-border bg-background text-[10px] text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                          >
                            ▾
                          </button>
                        )}
                      </>
                    ) : (
                      <select
                        value={rule.field}
                        onChange={(e) => {
                          if (e.target.value === "__custom__") {
                            setManualFieldIds((prev) => new Set(prev).add(rule.id));
                            handleUpdateRule(rule.id, { field: "", value: "" });
                          } else {
                            handleUpdateRule(rule.id, { field: e.target.value, value: "" });
                          }
                        }}
                        className="w-full h-7 rounded-md border border-border bg-background px-1.5 text-[11px] font-mono"
                      >
                        <option value="">Select field...</option>
                        {fieldOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                        <option value="__custom__">✎ Custom field key...</option>
                      </select>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={rule.operator}
                      onChange={(e) =>
                        handleUpdateRule(rule.id, { operator: e.target.value as ScoringRuleOperator })
                      }
                      className="w-full h-7 rounded-md border border-border bg-background px-1.5 text-[11px]"
                    >
                      {RULE_OPERATOR_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 flex items-center gap-1">
                    {hideValue ? (
                      <Input disabled value="" placeholder="N/A" className="h-7 text-[11px]" />
                    ) : isManualValue ? (
                      <>
                        <Input
                          value={String(rule.value ?? "")}
                          onChange={(e) => handleUpdateRule(rule.id, { value: e.target.value })}
                          placeholder="Enter value..."
                          className="h-7 text-[11px]"
                        />
                        {valueOptions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setManualValueIds((prev) => {
                                const next = new Set(prev);
                                next.delete(rule.id);
                                return next;
                              });
                              handleUpdateRule(rule.id, { value: valueOptions[0].value });
                            }}
                            title="Switch to value dropdown"
                            className="h-7 px-1.5 rounded-md border border-border bg-background text-[10px] text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                          >
                            ▾
                          </button>
                        )}
                      </>
                    ) : (
                      <select
                        value={String(rule.value ?? "")}
                        onChange={(e) => {
                          if (e.target.value === "__custom__") {
                            setManualValueIds((prev) => new Set(prev).add(rule.id));
                            handleUpdateRule(rule.id, { value: "" });
                          } else {
                            handleUpdateRule(rule.id, { value: e.target.value });
                          }
                        }}
                        className="w-full h-7 rounded-md border border-border bg-background px-1.5 text-[11px]"
                      >
                        <option value="">Select value...</option>
                        {valueOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                        <option value="__custom__">✎ Custom value...</option>
                      </select>
                    )}
                  </div>

                  <div className="md:col-span-1 flex items-center justify-end gap-1">
                    <Input
                      type="number"
                      value={rule.points}
                      onChange={(e) =>
                        handleUpdateRule(rule.id, { points: Number(e.target.value) || 0 })
                      }
                      title="Points (+/-)"
                      className="h-7 w-14 text-[11px] font-mono font-bold text-center px-1"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      className="p-1 text-muted-foreground hover:text-rose-600 cursor-pointer shrink-0"
                      title="Delete rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Profile Health Card Pillars */}
      <div className="p-2.5 rounded-lg border border-border bg-card shadow-none space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-foreground">
              Profile Health Card Pillars
            </span>
            <p className="text-[10px] text-muted-foreground">
              Choose which scoring pillars appear in the lead drawer and customize labels for your domain.
            </p>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.auto_hide_zero_weight !== false}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  auto_hide_zero_weight: e.target.checked,
                }))
              }
              className="rounded border-input accent-primary h-3.5 w-3.5"
            />
            <span className="text-[10px] font-medium text-muted-foreground">
              Auto-hide zero-weight pillars
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {mergeHealthPillars(config.health_pillars).map((pillar) => {
            const defLabel =
              DEFAULT_HEALTH_PILLARS.find((d) => d.id === pillar.id)?.label ||
              pillar.id;
            return (
              <div
                key={pillar.id}
                className="p-2 rounded-md border border-border/80 bg-muted/20 space-y-1.5"
              >
                <label className="flex items-center justify-between gap-1.5 cursor-pointer select-none">
                  <span className="text-[10px] font-mono text-muted-foreground truncate">
                    {pillar.id}
                  </span>
                  <input
                    type="checkbox"
                    checked={pillar.enabled}
                    onChange={(e) => {
                      const nextEnabled = e.target.checked;
                      setConfig((prev) => ({
                        ...prev,
                        health_pillars: mergeHealthPillars(prev.health_pillars).map(
                          (item) =>
                            item.id === pillar.id
                              ? { ...item, enabled: nextEnabled }
                              : item
                        ),
                      }));
                    }}
                    className="rounded border-input accent-primary h-3.5 w-3.5 shrink-0"
                  />
                </label>
                <Input
                  type="text"
                  value={pillar.label}
                  placeholder={defLabel}
                  onChange={(e) => {
                    const nextLabel = e.target.value;
                    setConfig((prev) => ({
                      ...prev,
                      health_pillars: mergeHealthPillars(prev.health_pillars).map(
                        (item) =>
                          item.id === pillar.id
                            ? { ...item, label: nextLabel }
                            : item
                      ),
                    }));
                  }}
                  className="h-7 text-xs bg-background"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Lead Score Preview */}
      <div className="p-2.5 rounded-lg border border-border bg-muted/15 shadow-none space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-primary" />
            <span className="text-[11px] font-bold text-foreground">Live Lead Score Preview</span>
            <span className="text-[10px] text-muted-foreground">(Dry-run with draft policy)</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {sampleLeads.length > 0 && (
              <select
                value={sampleLeads.some((l) => String(l.id) === previewLeadIdInput) ? previewLeadIdInput : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    setPreviewLeadIdInput(val);
                    handlePreviewLead(val);
                  }
                }}
                className="h-7 rounded-md border border-input bg-background px-2 text-[11px] max-w-[200px]"
              >
                <option value="">Pick recent lead...</option>
                {sampleLeads.map((l) => (
                  <option key={l.id} value={String(l.id)}>
                    #{l.id} · {l.name || l.lead_code}
                  </option>
                ))}
              </select>
            )}

            <Input
              type="number"
              min={1}
              value={previewLeadIdInput}
              onChange={(e) => setPreviewLeadIdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handlePreviewLead();
                }
              }}
              placeholder="Lead ID..."
              className="h-7 w-24 text-[11px] font-mono bg-background"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={previewing}
              onClick={() => handlePreviewLead()}
              className="h-7 text-[11px] font-semibold gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${previewing ? "animate-spin" : ""}`} />
              <span>{previewing ? "Testing..." : "Preview"}</span>
            </Button>
          </div>
        </div>

        {previewError && (
          <div className="text-[11px] text-rose-600 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{previewError}</span>
          </div>
        )}

        {previewResult && (
          <div className="p-2 rounded-md border border-border/70 bg-card space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <div className="px-2 py-0.5 rounded bg-primary/10 text-primary font-mono font-semibold">
                Baseline: {previewResult.academic_part.toFixed(1)}
                <span className="text-[10px] opacity-75 ml-1">
                  ({previewResult.baseline_source || "default"}={previewResult.baseline_value})
                </span>
              </div>
              <span className="text-muted-foreground">+</span>
              <div className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                Outcome: {previewResult.disposition_part.toFixed(1)}
              </div>
              <span className="text-muted-foreground">+</span>
              <div className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-mono font-semibold">
                Rules: {previewResult.rules_part >= 0 ? `+${previewResult.rules_part}` : previewResult.rules_part}
              </div>
              {typeof previewResult.activity_part === "number" && (
                <>
                  <span className="text-muted-foreground">+</span>
                  <div className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 font-mono font-semibold">
                    Activity: {previewResult.activity_part >= 0 ? `+${previewResult.activity_part}` : previewResult.activity_part}
                    {previewResult.activity_details && (
                      <span className="text-[10px] opacity-75 ml-1">
                        ({previewResult.activity_details.connected_calls} conn · {previewResult.activity_details.talk_minutes}m · {previewResult.activity_details.not_received_calls} missed)
                      </span>
                    )}
                  </div>
                </>
              )}
              <span className="text-muted-foreground">-</span>
              <div className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-300 font-mono font-semibold">
                Penalty: {previewResult.attempt_penalty}
                <span className="text-[10px] opacity-75 ml-1">({previewResult.attempt_count}x)</span>
              </div>
              <span className="text-muted-foreground">=</span>
              <div className="px-2.5 py-0.5 rounded bg-foreground text-background font-mono font-bold">
                Final: {previewResult.final_score} / 100
              </div>
              {previewResult.final_score >= config.high_intent_threshold && (
                <Badge className="text-[10px] bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300">
                  High Intent
                </Badge>
              )}
            </div>

            {previewResult.matched_rules.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border/50">
                <span className="text-[10px] text-muted-foreground">Matched rules:</span>
                {previewResult.matched_rules.map((mr) => (
                  <Badge key={mr.id} variant="outline" className="text-[10px] font-mono">
                    {mr.label} ({mr.points >= 0 ? `+${mr.points}` : mr.points})
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline Background Re-rank Progress */}
      {activeRerankJob && (() => {
        const isRunning = activeRerankJob.status === "queued" || activeRerankJob.status === "running";
        const processed = activeRerankJob.processed_items ?? 0;
        const total = activeRerankJob.total_items ?? 0;
        const percent =
          total > 0
            ? Math.min(100, Math.round((processed / total) * 100))
            : activeRerankJob.status === "completed"
              ? 100
              : 0;
        const statusStr = activeRerankJob.status as string;
        const badgeVariant =
          statusStr === "completed"
            ? "default"
            : statusStr === "failed" || statusStr === "cancelled"
              ? "destructive"
              : "secondary";

        return (
          <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                ) : statusStr === "completed" ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-destructive shrink-0" />
                )}
                <span className="text-xs font-medium truncate">
                  {activeRerankJob.title || "Re-ranking Leads"}
                </span>
                <Badge variant={badgeVariant} className="text-[10px] capitalize shrink-0">
                  {statusStr}
                </Badge>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono text-muted-foreground">
                  {processed.toLocaleString()} / {total.toLocaleString()} leads ({percent}%)
                </span>
                {isRunning ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={cancellingJob}
                    onClick={handleCancelRerankJob}
                    className="h-6 px-2 text-[11px] gap-1 text-destructive hover:text-destructive cursor-pointer"
                  >
                    <StopCircle className="w-3 h-3" />
                    <span>{cancellingJob ? "Cancelling..." : "Cancel"}</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setActiveRerankJob(null)}
                    aria-label="Dismiss progress"
                    className="h-6 w-6 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>
            <Progress value={percent} className="w-full" />
          </div>
        );
      })()}

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-muted-foreground">
          {selectedCampaignId
            ? "Saving creates/updates a campaign-specific override; Re-ranking updates leads in this campaign."
            : "Saving updates the global fallback policy; Re-ranking updates all matching leads."}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving || recalculating || resetting}
            onClick={() => handleSave(false)}
            className="h-8 text-xs font-semibold gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save Policy"}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || recalculating || resetting}
            onClick={() => handleSave(true)}
            className="h-8 text-xs font-semibold gap-1.5 rounded-md bg-primary text-primary-foreground shadow-none cursor-pointer"
          >
            <Sparkles className={`w-3.5 h-3.5 ${recalculating ? "animate-spin" : ""}`} />
            <span>{recalculating ? "Re-ranking..." : "Save & Re-rank Leads"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
