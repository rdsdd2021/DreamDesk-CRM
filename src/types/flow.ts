export type FlowBehaviorCategory =
  | "positive"
  | "follow_up"
  | "retry"
  | "closed_lost";

export type FollowUpPreset =
  | "none"
  | "2h"
  | "tomorrow_10am"
  | "2d"
  | "ask_caller";

export type LeadTemperature = "hot" | "warm" | "cool" | "cold";

export interface FlowTemperatureThresholds {
  hot: number;
  warm: number;
  cool: number;
}

export interface FlowStage {
  id: string;
  flow_id: string;
  name: string;
  subtitle: string;
  color: string;
  icon: string;
  is_won: boolean;
  is_terminal: boolean;
  display_order: number;
  legacy_category_id?: string | null;
}

export interface FlowOutcome {
  id: string;
  flow_id: string;
  /** null means Global Outcome (stays in current stage, shown across all stages) */
  stage_id: string | null;
  name: string;
  behavior: FlowBehaviorCategory;
  color: string;
  /** null means stay in current stage; otherwise auto-advance lead to target stage id */
  next_stage_id: string | null;
  score_delta: number;
  follow_up_preset: FollowUpPreset;
  require_note: boolean;
  suppress_acquisition: boolean;
  whatsapp_intent: boolean;
  sub_dispositions: string[];
  display_order: number;
  legacy_disposition_id?: string | null;
}

export interface FlowBlueprint {
  id: string;
  name: string;
  description: string;
  template_id: string | null;
  is_default: boolean;
  temperature_thresholds: FlowTemperatureThresholds;
  campaign_ids: string[];
  stages: FlowStage[];
  outcomes: FlowOutcome[];
  created_at: string;
  updated_at: string;
}

export interface FlowSummary {
  id: string;
  name: string;
  description: string;
  template_id: string | null;
  is_default: boolean;
  stage_count: number;
  outcome_count: number;
  campaign_ids: string[];
  updated_at: string;
}

export interface FlowTemplateStageInput {
  key: string;
  name: string;
  subtitle: string;
  color: string;
  icon: string;
  is_won?: boolean;
  is_terminal?: boolean;
}

export interface FlowTemplateOutcomeInput {
  stage_key: string | null;
  name: string;
  behavior: FlowBehaviorCategory;
  color: string;
  next_stage_key?: string | null;
  score_delta: number;
  follow_up_preset: FollowUpPreset;
  require_note?: boolean;
  suppress_acquisition?: boolean;
  whatsapp_intent?: boolean;
  sub_dispositions?: string[];
}

export interface FlowStarterTemplate {
  id: string;
  name: string;
  industry: string;
  description: string;
  accent: string;
  temperature_thresholds: FlowTemperatureThresholds;
  stages: FlowTemplateStageInput[];
  outcomes: FlowTemplateOutcomeInput[];
}

export const DEFAULT_TEMPERATURE_THRESHOLDS: FlowTemperatureThresholds = {
  hot: 70,
  warm: 40,
  cool: 15,
};

export const BEHAVIOR_META: Record<
  FlowBehaviorCategory,
  {
    label: string;
    shortLabel: string;
    legacy: "positive" | "neutral" | "unreachable" | "negative";
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    dotClass: string;
  }
> = {
  positive: {
    label: "Positive",
    shortLabel: "Positive",
    legacy: "positive",
    color: "#10b981",
    bgClass: "bg-emerald-500/10",
    textClass: "text-emerald-700 dark:text-emerald-300",
    borderClass: "border-emerald-500/30",
    dotClass: "bg-emerald-500",
  },
  follow_up: {
    label: "Follow-up",
    shortLabel: "Follow-up",
    legacy: "neutral",
    color: "#f59e0b",
    bgClass: "bg-amber-500/10",
    textClass: "text-amber-700 dark:text-amber-300",
    borderClass: "border-amber-500/30",
    dotClass: "bg-amber-500",
  },
  retry: {
    label: "Retry / Unreachable",
    shortLabel: "Retry",
    legacy: "unreachable",
    color: "#3b82f6",
    bgClass: "bg-blue-500/10",
    textClass: "text-blue-700 dark:text-blue-300",
    borderClass: "border-blue-500/30",
    dotClass: "bg-blue-500",
  },
  closed_lost: {
    label: "Closed / Lost",
    shortLabel: "Lost",
    legacy: "negative",
    color: "#f43f5e",
    bgClass: "bg-rose-500/10",
    textClass: "text-rose-700 dark:text-rose-300",
    borderClass: "border-rose-500/30",
    dotClass: "bg-rose-500",
  },
};

export const FOLLOW_UP_PRESET_OPTIONS: Array<{
  value: FollowUpPreset;
  label: string;
  shortLabel: string;
}> = [
  { value: "none", label: "None", shortLabel: "No timer" },
  { value: "2h", label: "+2 hours", shortLabel: "+2h" },
  { value: "tomorrow_10am", label: "Tomorrow 10:00 AM", shortLabel: "Tmrw 10am" },
  { value: "2d", label: "+2 days", shortLabel: "+2d" },
  { value: "ask_caller", label: "Ask caller", shortLabel: "Ask caller" },
];

export function computeTemperature(
  score: number,
  thresholds: FlowTemperatureThresholds = DEFAULT_TEMPERATURE_THRESHOLDS
): LeadTemperature {
  if (score >= thresholds.hot) return "hot";
  if (score >= thresholds.warm) return "warm";
  if (score >= thresholds.cool) return "cool";
  return "cold";
}

export function legacyBehaviorToFlow(
  legacy?: string | null
): FlowBehaviorCategory {
  switch (legacy) {
    case "positive":
      return "positive";
    case "unreachable":
      return "retry";
    case "negative":
      return "closed_lost";
    case "neutral":
    default:
      return "follow_up";
  }
}
