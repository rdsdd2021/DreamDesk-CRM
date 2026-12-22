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

export type FlowInputFieldType =
  | "text"
  | "number"
  | "currency"
  | "date"
  | "email"
  | "dropdown"
  | "checkbox"
  | "file";

export type FlowFileAcceptPreset =
  | "pdf"
  | "image"
  | "spreadsheet"
  | "document"
  | "any";

export interface FlowInputRequirement {
  id: string;
  label: string;
  type: FlowInputFieldType;
  required: boolean;
  placeholder?: string;
  /** Used when type === "dropdown" */
  options?: string[];
  /** Used when type === "file" */
  accept?: FlowFileAcceptPreset;
  max_size_mb?: number;
}

export interface FlowLinkedActions {
  /** Move lead to another campaign (and its linked Flow) */
  change_campaign_id?: string | null;
  /** Reassign lead to a specific user ID */
  assign_to_user_id?: string | null;
  /** Add tags automatically */
  add_tags?: string[];
  /** Remove tags automatically */
  remove_tags?: string[];
  /** Send/queue a specific WhatsApp template name */
  whatsapp_template_name?: string | null;
}

export interface FlowSubDispositionConfig {
  id: string;
  name: string;
  /** Undefined/null fields inherit automatically from parent FlowOutcome */
  next_stage_id?: string | null;
  score_delta?: number | null;
  follow_up_preset?: FollowUpPreset | null;
  require_note?: boolean | null;
  suppress_acquisition?: boolean | null;
  whatsapp_intent?: boolean | null;
  /** Optional linked action overrides (use "__none__" to cancel a parent action) */
  actions?: FlowLinkedActions;
  /** Additional inputs/files required specifically when this sub-disposition is picked */
  inputs?: FlowInputRequirement[];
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
  /** Optional linked actions executed when this outcome is logged */
  actions?: FlowLinkedActions;
  /** Optional rich inputs & file uploads required when this outcome is logged */
  inputs?: FlowInputRequirement[];
  /** Optional per-sub-disposition overrides inheriting from parent outcome */
  sub_disposition_configs?: FlowSubDispositionConfig[];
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

export const FILE_ACCEPT_META: Record<
  FlowFileAcceptPreset,
  { label: string; acceptAttr: string; extensions: string[] }
> = {
  pdf: {
    label: "PDF",
    acceptAttr: ".pdf,application/pdf",
    extensions: [".pdf"],
  },
  image: {
    label: "Image (PNG/JPG/WEBP)",
    acceptAttr: "image/*,.png,.jpg,.jpeg,.webp",
    extensions: [".png", ".jpg", ".jpeg", ".webp", ".gif"],
  },
  spreadsheet: {
    label: "Excel / CSV",
    acceptAttr: ".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: [".csv", ".xlsx", ".xls"],
  },
  document: {
    label: "Document (PDF/DOC/Image)",
    acceptAttr: ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp",
    extensions: [".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg", ".webp"],
  },
  any: {
    label: "Any file",
    acceptAttr: "*/*",
    extensions: [],
  },
};

export const INPUT_FIELD_TYPE_OPTIONS: Array<{
  value: FlowInputFieldType;
  label: string;
}> = [
  { value: "file", label: "File Upload" },
  { value: "text", label: "Short Text" },
  { value: "number", label: "Number" },
  { value: "currency", label: "Amount / Currency" },
  { value: "date", label: "Date" },
  { value: "email", label: "Email" },
  { value: "dropdown", label: "Dropdown" },
  { value: "checkbox", label: "Checkbox" },
];

export const FLOW_INPUT_RECIPES: Array<{
  key: string;
  label: string;
  input: Omit<FlowInputRequirement, "id">;
}> = [
  {
    key: "application_form",
    label: "Application Form",
    input: { label: "Application Form", type: "file", accept: "pdf", required: true, max_size_mb: 15 },
  },
  {
    key: "payment_proof",
    label: "Payment Proof",
    input: { label: "Payment Proof", type: "file", accept: "document", required: true, max_size_mb: 10 },
  },
  {
    key: "id_proof",
    label: "ID Proof",
    input: { label: "ID Proof", type: "file", accept: "document", required: true, max_size_mb: 10 },
  },
  {
    key: "order_list",
    label: "Order List",
    input: { label: "Order List", type: "file", accept: "spreadsheet", required: true, max_size_mb: 15 },
  },
  {
    key: "budget_amount",
    label: "Budget / Amount",
    input: { label: "Budget / Amount", type: "currency", required: true, placeholder: "e.g. 25000" },
  },
  {
    key: "preferred_date",
    label: "Preferred Date",
    input: { label: "Preferred Date", type: "date", required: true },
  },
  {
    key: "contact_email",
    label: "Contact Email",
    input: { label: "Contact Email", type: "email", required: false, placeholder: "name@example.com" },
  },
];

export interface EffectiveOutcomeAction {
  next_stage_id: string | null;
  score_delta: number;
  follow_up_preset: FollowUpPreset;
  require_note: boolean;
  suppress_acquisition: boolean;
  whatsapp_intent: boolean;
  actions: FlowLinkedActions;
  inputs: FlowInputRequirement[];
  subConfig: FlowSubDispositionConfig | null;
  hasOverrides: boolean;
}

function mergeSingleAction(
  subVal: string | null | undefined,
  parentVal: string | null | undefined
): string | null {
  if (subVal === "__none__") return null;
  if (subVal !== undefined && subVal !== null && subVal !== "") return subVal;
  if (parentVal && parentVal !== "__none__") return parentVal;
  return null;
}

export function resolveEffectiveOutcomeAction(
  outcome: Pick<
    FlowOutcome,
    | "next_stage_id"
    | "score_delta"
    | "follow_up_preset"
    | "require_note"
    | "suppress_acquisition"
    | "whatsapp_intent"
    | "actions"
    | "inputs"
    | "sub_disposition_configs"
  >,
  subNameOrId?: string | null
): EffectiveOutcomeAction {
  const configs = outcome.sub_disposition_configs || [];
  const subConfig = subNameOrId
    ? configs.find((c) => c.id === subNameOrId || c.name === subNameOrId) || null
    : null;

  const parentInputs = Array.isArray(outcome.inputs) ? outcome.inputs : [];
  const subInputs = subConfig && Array.isArray(subConfig.inputs) ? subConfig.inputs : [];
  const mergedMap = new Map<string, FlowInputRequirement>();
  for (const inp of parentInputs) mergedMap.set(inp.id, inp);
  for (const inp of subInputs) mergedMap.set(inp.id, inp);

  const pAct = outcome.actions || {};
  const sAct = subConfig?.actions || {};
  const addTags = Array.from(
    new Set([...(pAct.add_tags || []), ...(sAct.add_tags || [])])
  );
  const removeTags = Array.from(
    new Set([...(pAct.remove_tags || []), ...(sAct.remove_tags || [])])
  );
  const mergedActions: FlowLinkedActions = {
    change_campaign_id: mergeSingleAction(sAct.change_campaign_id, pAct.change_campaign_id),
    assign_to_user_id: mergeSingleAction(sAct.assign_to_user_id, pAct.assign_to_user_id),
    whatsapp_template_name: mergeSingleAction(
      sAct.whatsapp_template_name,
      pAct.whatsapp_template_name
    ),
    add_tags: addTags,
    remove_tags: removeTags,
  };

  const hasSubActionOverride = Boolean(
    (sAct.change_campaign_id !== undefined && sAct.change_campaign_id !== null && sAct.change_campaign_id !== "") ||
      (sAct.assign_to_user_id !== undefined && sAct.assign_to_user_id !== null && sAct.assign_to_user_id !== "") ||
      (sAct.whatsapp_template_name !== undefined &&
        sAct.whatsapp_template_name !== null &&
        sAct.whatsapp_template_name !== "") ||
      (sAct.add_tags && sAct.add_tags.length > 0) ||
      (sAct.remove_tags && sAct.remove_tags.length > 0)
  );

  const hasOverrides = Boolean(
    subConfig &&
      ((subConfig.next_stage_id !== undefined && subConfig.next_stage_id !== null) ||
        (subConfig.score_delta !== undefined && subConfig.score_delta !== null) ||
        (subConfig.follow_up_preset !== undefined && subConfig.follow_up_preset !== null) ||
        (subConfig.require_note !== undefined && subConfig.require_note !== null) ||
        (subConfig.suppress_acquisition !== undefined && subConfig.suppress_acquisition !== null) ||
        (subConfig.whatsapp_intent !== undefined && subConfig.whatsapp_intent !== null) ||
        hasSubActionOverride ||
        subInputs.length > 0)
  );

  return {
    next_stage_id:
      subConfig?.next_stage_id !== undefined && subConfig.next_stage_id !== null
        ? subConfig.next_stage_id === "__stay__"
          ? null
          : subConfig.next_stage_id
        : outcome.next_stage_id ?? null,
    score_delta:
      subConfig?.score_delta !== undefined && subConfig.score_delta !== null
        ? Number(subConfig.score_delta)
        : Number(outcome.score_delta ?? 0),
    follow_up_preset:
      subConfig?.follow_up_preset !== undefined && subConfig.follow_up_preset !== null
        ? subConfig.follow_up_preset
        : outcome.follow_up_preset || "none",
    require_note:
      subConfig?.require_note !== undefined && subConfig.require_note !== null
        ? Boolean(subConfig.require_note)
        : Boolean(outcome.require_note),
    suppress_acquisition:
      subConfig?.suppress_acquisition !== undefined && subConfig.suppress_acquisition !== null
        ? Boolean(subConfig.suppress_acquisition)
        : Boolean(outcome.suppress_acquisition),
    whatsapp_intent:
      subConfig?.whatsapp_intent !== undefined && subConfig.whatsapp_intent !== null
        ? Boolean(subConfig.whatsapp_intent)
        : Boolean(outcome.whatsapp_intent),
    actions: mergedActions,
    inputs: Array.from(mergedMap.values()),
    subConfig,
    hasOverrides,
  };
}
