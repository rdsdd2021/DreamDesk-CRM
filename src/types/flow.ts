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

export type CallLogDirectionOption = "outbound" | "inbound" | "missed" | "rejected";
export type CallLogDurationOp = "any" | "eq_zero" | "lt" | "lte" | "gt" | "gte" | "between";
export type CallLogEnforcementMode = "block" | "warn";

export interface FlowCallLogRule {
  enabled: boolean;
  /** If true, a synced/linked call log MUST exist to log this disposition */
  require_call_log: boolean;
  /** Allowed call types (empty = any call type allowed) */
  allowed_directions: CallLogDirectionOption[];
  /** Duration rule */
  duration_op: CallLogDurationOp;
  duration_min_sec: number;
  duration_max_sec: number;
  /** Optional ring time bounds (in seconds) */
  ring_min_sec?: number | null;
  ring_max_sec?: number | null;
  /** "block" prevents saving; "warn" allows saving with a warning flag */
  enforcement: CallLogEnforcementMode;
  /** Allow Admin / Team Lead to bypass a hard block */
  allow_supervisor_override: boolean;
  /** Optional: allow "Other Phone" / "WhatsApp" / "In-Person" sources to bypass CallSync check */
  allow_non_callsync_sources?: boolean;
  /** Optional custom message shown to caller when blocked/warned */
  custom_message?: string;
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
  /** Optional call-log eligibility gate override (null/undefined inherits parent) */
  call_log_rule?: FlowCallLogRule | null;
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
  /** Optional call-log eligibility rule restricting when this disposition is allowed */
  call_log_rule?: FlowCallLogRule | null;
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
  call_log_rule: FlowCallLogRule | null;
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
    | "call_log_rule"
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
        (subConfig.call_log_rule !== undefined && subConfig.call_log_rule !== null) ||
        hasSubActionOverride ||
        subInputs.length > 0)
  );

  const effectiveCallLogRule: FlowCallLogRule | null =
    subConfig?.call_log_rule !== undefined && subConfig.call_log_rule !== null
      ? subConfig.call_log_rule
      : outcome.call_log_rule ?? null;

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
    call_log_rule: effectiveCallLogRule,
    actions: mergedActions,
    inputs: Array.from(mergedMap.values()),
    subConfig,
    hasOverrides,
  };
}

export const CALL_LOG_DIRECTION_OPTIONS: Array<{
  value: CallLogDirectionOption;
  label: string;
  shortLabel: string;
}> = [
  { value: "outbound", label: "Outbound", shortLabel: "Out" },
  { value: "inbound", label: "Inbound", shortLabel: "In" },
  { value: "missed", label: "Missed", shortLabel: "Missed" },
  { value: "rejected", label: "Rejected", shortLabel: "Rej" },
];

export const CALL_LOG_DURATION_OP_OPTIONS: Array<{
  value: CallLogDurationOp;
  label: string;
}> = [
  { value: "any", label: "Any duration" },
  { value: "eq_zero", label: "= 0s (Unanswered)" },
  { value: "lt", label: "Less than (<)" },
  { value: "lte", label: "At most (≤)" },
  { value: "gt", label: "More than (>)" },
  { value: "gte", label: "At least (≥)" },
  { value: "between", label: "Between" },
];

export const CALL_LOG_RULE_PRESETS: Array<{
  key: string;
  label: string;
  rule: FlowCallLogRule;
}> = [
  {
    key: "connected_15",
    label: "Connected ≥ 15s",
    rule: {
      enabled: true,
      require_call_log: true,
      allowed_directions: ["outbound", "inbound"],
      duration_op: "gte",
      duration_min_sec: 15,
      duration_max_sec: 0,
      enforcement: "block",
      allow_supervisor_override: true,
      allow_non_callsync_sources: false,
    },
  },
  {
    key: "meaningful_30",
    label: "Meaningful ≥ 30s",
    rule: {
      enabled: true,
      require_call_log: true,
      allowed_directions: ["outbound", "inbound"],
      duration_op: "gte",
      duration_min_sec: 30,
      duration_max_sec: 0,
      enforcement: "block",
      allow_supervisor_override: true,
      allow_non_callsync_sources: false,
    },
  },
  {
    key: "rnr_zero",
    label: "RNR (Outbound 0s)",
    rule: {
      enabled: true,
      require_call_log: true,
      allowed_directions: ["outbound"],
      duration_op: "eq_zero",
      duration_min_sec: 0,
      duration_max_sec: 0,
      enforcement: "block",
      allow_supervisor_override: true,
      allow_non_callsync_sources: false,
    },
  },
  {
    key: "short_drop",
    label: "Short Drop (1–14s)",
    rule: {
      enabled: true,
      require_call_log: true,
      allowed_directions: ["outbound", "inbound"],
      duration_op: "between",
      duration_min_sec: 1,
      duration_max_sec: 14,
      enforcement: "warn",
      allow_supervisor_override: true,
      allow_non_callsync_sources: false,
    },
  },
  {
    key: "missed_only",
    label: "Missed / Rejected",
    rule: {
      enabled: true,
      require_call_log: true,
      allowed_directions: ["missed", "rejected"],
      duration_op: "any",
      duration_min_sec: 0,
      duration_max_sec: 0,
      enforcement: "block",
      allow_supervisor_override: true,
      allow_non_callsync_sources: false,
    },
  },
  {
    key: "no_log_needed",
    label: "No Log Needed",
    rule: {
      enabled: true,
      require_call_log: false,
      allowed_directions: [],
      duration_op: "any",
      duration_min_sec: 0,
      duration_max_sec: 0,
      enforcement: "warn",
      allow_supervisor_override: true,
      allow_non_callsync_sources: true,
    },
  },
];

export function normalizeCallLogDirection(
  raw?: string | null
): CallLogDirectionOption | null {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return null;
  if (s === "outgoing" || s === "outbound" || s === "dialled" || s === "dialed" || s === "2") {
    return "outbound";
  }
  if (s === "incoming" || s === "inbound" || s === "1") {
    return "inbound";
  }
  if (s === "missed" || s === "3") {
    return "missed";
  }
  if (s === "rejected" || s === "declined" || s === "5") {
    return "rejected";
  }
  return null;
}

export function formatCallLogRuleSummary(rule?: FlowCallLogRule | null): string {
  if (!rule || !rule.enabled) return "";
  if (
    !rule.require_call_log &&
    (!rule.allowed_directions || rule.allowed_directions.length === 0) &&
    rule.duration_op === "any" &&
    rule.ring_min_sec == null &&
    rule.ring_max_sec == null
  ) {
    return "No call log required";
  }

  const parts: string[] = [];
  if (rule.allowed_directions && rule.allowed_directions.length > 0) {
    const labels = rule.allowed_directions.map(
      (d) => CALL_LOG_DIRECTION_OPTIONS.find((o) => o.value === d)?.label || d
    );
    parts.push(labels.join("/"));
  } else if (rule.require_call_log) {
    parts.push("Any call");
  }

  if (rule.duration_op === "eq_zero") parts.push("= 0s");
  else if (rule.duration_op === "lt") parts.push(`< ${rule.duration_max_sec || rule.duration_min_sec}s`);
  else if (rule.duration_op === "lte") parts.push(`≤ ${rule.duration_max_sec || rule.duration_min_sec}s`);
  else if (rule.duration_op === "gt") parts.push(`> ${rule.duration_min_sec}s`);
  else if (rule.duration_op === "gte") parts.push(`≥ ${rule.duration_min_sec}s`);
  else if (rule.duration_op === "between") parts.push(`${rule.duration_min_sec}–${rule.duration_max_sec}s`);

  if (rule.ring_min_sec != null || rule.ring_max_sec != null) {
    const rMin = rule.ring_min_sec ?? 0;
    const rMax = rule.ring_max_sec ?? "∞";
    parts.push(`ring ${rMin}–${rMax}s`);
  }

  const base = parts.join(" · ") || "Call log required";
  return rule.enforcement === "warn" ? `${base} (warn)` : base;
}

export interface CallLogRuleInput {
  call_type?: string | null;
  dir?: string | null;
  duration_sec?: number | null;
  ring_sec?: number | null;
}

export interface CallLogRuleEvalResult {
  allowed: boolean;
  mode: "ok" | "warn" | "block";
  reason: string | null;
  canOverride: boolean;
}

export function evaluateCallLogRule(
  rule: FlowCallLogRule | null | undefined,
  callLog: CallLogRuleInput | null | undefined,
  opts?: {
    userRole?: string | null;
    callSource?: string | null;
    overrideRequested?: boolean;
  }
): CallLogRuleEvalResult {
  if (!rule || !rule.enabled) {
    return { allowed: true, mode: "ok", reason: null, canOverride: false };
  }

  const isSupervisor =
    opts?.userRole === "admin" || opts?.userRole === "team_lead";
  const canOverride = Boolean(rule.allow_supervisor_override && isSupervisor);
  const src = String(opts?.callSource || "callsync").toLowerCase();
  const isNonCallSyncSource = src !== "" && src !== "callsync";

  if (rule.allow_non_callsync_sources && isNonCallSyncSource) {
    return { allowed: true, mode: "ok", reason: null, canOverride: false };
  }

  const fail = (defaultMsg: string): CallLogRuleEvalResult => {
    const reason = rule.custom_message?.trim() || defaultMsg;
    if (rule.enforcement === "warn") {
      return { allowed: true, mode: "warn", reason, canOverride };
    }
    if (opts?.overrideRequested && canOverride) {
      return { allowed: true, mode: "warn", reason: `Overridden: ${reason}`, canOverride };
    }
    return { allowed: false, mode: "block", reason, canOverride };
  };

  if (!callLog) {
    if (rule.require_call_log) {
      return fail(
        `Requires a synced call log (${formatCallLogRuleSummary({ ...rule, enforcement: "block" })}).`
      );
    }
    return { allowed: true, mode: "ok", reason: null, canOverride: false };
  }

  const dir = normalizeCallLogDirection(callLog.dir || callLog.call_type);
  const dur = Math.max(0, Number(callLog.duration_sec ?? 0));
  const ring =
    callLog.ring_sec !== null && callLog.ring_sec !== undefined
      ? Math.max(0, Number(callLog.ring_sec))
      : null;

  if (rule.allowed_directions && rule.allowed_directions.length > 0) {
    if (!dir || !rule.allowed_directions.includes(dir)) {
      const expected = rule.allowed_directions.join("/");
      return fail(
        `Call type must be ${expected} (this call is ${dir || "unknown"}).`
      );
    }
  }

  if (rule.duration_op === "eq_zero" && dur !== 0) {
    return fail(`Requires 0s unanswered call (this call was ${dur}s).`);
  }
  if (rule.duration_op === "lt") {
    const bound = rule.duration_max_sec > 0 ? rule.duration_max_sec : rule.duration_min_sec;
    if (!(dur < bound)) {
      return fail(`Call duration must be < ${bound}s (this call was ${dur}s).`);
    }
  }
  if (rule.duration_op === "lte") {
    const bound = rule.duration_max_sec > 0 ? rule.duration_max_sec : rule.duration_min_sec;
    if (!(dur <= bound)) {
      return fail(`Call duration must be ≤ ${bound}s (this call was ${dur}s).`);
    }
  }
  if (rule.duration_op === "gt" && !(dur > rule.duration_min_sec)) {
    return fail(`Call duration must be > ${rule.duration_min_sec}s (this call was ${dur}s).`);
  }
  if (rule.duration_op === "gte" && !(dur >= rule.duration_min_sec)) {
    return fail(`Call duration must be ≥ ${rule.duration_min_sec}s (this call was ${dur}s).`);
  }
  if (
    rule.duration_op === "between" &&
    !(dur >= rule.duration_min_sec && dur <= rule.duration_max_sec)
  ) {
    return fail(
      `Call duration must be between ${rule.duration_min_sec}s and ${rule.duration_max_sec}s (this call was ${dur}s).`
    );
  }

  if (rule.ring_min_sec != null && (ring === null || ring < rule.ring_min_sec)) {
    return fail(
      `Ring time must be ≥ ${rule.ring_min_sec}s (this call was ${ring ?? "unknown"}s).`
    );
  }
  if (rule.ring_max_sec != null && (ring === null || ring > rule.ring_max_sec)) {
    return fail(
      `Ring time must be ≤ ${rule.ring_max_sec}s (this call was ${ring ?? "unknown"}s).`
    );
  }

  return { allowed: true, mode: "ok", reason: null, canOverride: false };
}
