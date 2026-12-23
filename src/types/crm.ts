export type UserRole = 'admin' | 'team_lead' | 'senior_counselor' | 'counselor' | 'telecaller';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: 'active' | 'inactive';
  avatar_color: string;
  assigned_count?: number;
  last_login_at?: string | null;
  last_login_ip?: string | null;
  last_login_location?: string | null;
  deactivated_at?: string | null;
  deactivated_by?: string | null;
  team_lead_id?: string | null;
  team_lead_name?: string | null;
  max_leads_cap?: number;
  permissions_override?: Record<string, boolean> | null;
  created_at: string;
}

export interface AuthSession {
  user: User;
  sessionId: string;
  expiresAt: string;
  permissions: {
    canViewAllLeads: boolean;
    canExportLeads: boolean;
    canDeleteLeads: boolean;
    canManageSchema: boolean;
    canManageCampaigns: boolean;
    canManageDispositions: boolean;
    canManageTeam: boolean;
    canImportLeads: boolean;
    canViewAuditLogs: boolean;
    canAssignLeads: boolean;
    canManagePolicies?: boolean;
    allowedViews: string[];
  };
}

export interface UserScope {
  userId: string;
  role: UserRole;
  canViewAllLeads: boolean;
  name?: string;
}

export interface SchemaMeta {
  id: string;
  key_name: string;
  display_label: string;
  data_type: 'string' | 'number' | 'date' | 'boolean';
  is_filterable: number; // 1 or 0
  filter_type: 'faceted' | 'range' | 'search';
  is_visible: number; // 1 or 0
  display_order: number;
  icon?: string | null;
  lead_count?: number;
  created_at?: string;
}

export interface SubDisposition {
  id: string;
  disposition_id: string;
  name: string;
  code: string;
  score: number;
  display_order: number;
  is_active: number; // 1 or 0
  created_at?: string;
}

export interface Disposition {
  id: string;
  name: string;
  code: string;
  category: string;
  category_label?: string;
  category_behavior?: DispositionCategoryBehavior;
  category_color?: string;
  category_order?: number;
  color: string;
  score: number;
  requires_callback: number; // 1 or 0
  is_active: number; // 1 or 0
  display_order: number;
  linked_campaign_ids?: string[];
  sub_dispositions?: SubDisposition[];
  created_at?: string;
}

export interface Campaign {
  id: string;
  name: string;
  description?: string;
  channel: string;
  target_audience?: string;
  status: 'active' | 'completed' | 'paused';
  total_leads?: number;
  converted_leads?: number;
  disposition_counts?: Record<string, number>;
  linked_disposition_ids?: string[];
  created_at: string;
}

export type WhatsAppNumberStatus = 'unknown' | 'valid' | 'invalid';

export interface LeadAlternateContact {
  id: string;
  phone: string;
  label: string;
  is_whatsapp?: boolean;
  whatsapp_status?: WhatsAppNumberStatus;
  added_by_name?: string;
  added_at: string;
}

export interface Lead {
  id: number;
  lead_code: string;
  name: string | null;
  phone: string | null;
  phone_label?: string | null;
  whatsapp_phone?: string | null;
  whatsapp_status?: WhatsAppNumberStatus;
  alternate_contacts?: LeadAlternateContact[];
  pending_call_disposition?: {
    call_id: number;
    call_type: string;
    duration_sec: number;
    ring_sec?: number | null;
    call_timestamp: string;
    matched_label?: string | null;
    contact_number?: string | null;
  } | null;
  email: string | null;
  status: string;
  assigned_to: string | null;
  assigned_user_name?: string | null;
  assigned_user_color?: string | null;
  assigned_at: string | null;
  campaign_id?: string | null;
  campaign_name?: string | null;
  disposition_id?: string | null;
  disposition_name?: string | null;
  disposition_color?: string | null;
  sub_disposition_id?: string | null;
  sub_disposition_name?: string | null;
  priority_score?: number;
  callback_at?: string | null;
  attempt_count?: number;
  last_attempt_at?: string | null;
  cooldown_until?: string | null;
  call_outcome?: string | null;
  is_reassigned?: boolean;
  previous_counselor_name?: string | null;
  previous_disposition_name?: string | null;
  previous_notes?: string | null;
  reassigned_at?: string | null;
  tags?: string[];
  raw_attributes: Record<string, any>;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SavedView {
  id: string;
  name: string;
  filters: Record<string, string[]>;
  search?: string;
  search_query?: string;
  visible_columns?: string[];
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
  is_default?: number;
  created_at?: string;
}

export interface CallbackTask {
  lead_id: number;
  lead_code: string;
  name: string | null;
  phone: string | null;
  status: string;
  callback_at: string;
  assigned_to: string | null;
  assigned_user_name?: string | null;
  disposition_name?: string | null;
  sub_disposition_name?: string | null;
  notes: string | null;
}

export type TaskPriority = 'urgent' | 'high' | 'normal' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export interface CrmTask {
  id: number;
  lead_id: number;
  lead_code: string;
  lead_name: string | null;
  lead_phone: string | null;
  lead_status: string;
  assigned_to: string;
  assigned_user_name?: string | null;
  assigned_user_color?: string | null;
  title: string;
  description: string | null;
  priority: TaskPriority;
  due_date: string;
  status: TaskStatus;
  created_by: string;
  source_action: string;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type BroadcastActionVariant = 'primary' | 'secondary' | 'success' | 'warning' | 'danger';

export interface BroadcastActionButton {
  id: string;
  label: string;
  variant: BroadcastActionVariant;
}

export type BroadcastTargetType = 'all' | 'roles' | 'users';

export interface BroadcastRecord {
  id: number;
  title: string;
  message: string;
  priority: TaskPriority;
  target_type: BroadcastTargetType;
  target_values: string[];
  action_buttons: BroadcastActionButton[];
  require_ack: boolean;
  created_by: string;
  created_by_name: string;
  created_by_role: string;
  total_recipients: number;
  created_at: string;
  read_count?: number;
  responded_count?: number;
  action_breakdown?: Record<string, number>;
}

export interface BroadcastRecipientRecord {
  id: number;
  broadcast_id: number;
  user_id: string;
  user_name: string;
  user_email: string;
  user_role: string;
  notification_id: number | null;
  delivered_at: string;
  read_at: string | null;
  response_action_id: string | null;
  response_action_label: string | null;
  response_note: string | null;
  responded_at: string | null;
}

export interface UserNotification {
  id: number;
  user_id: string;
  title: string;
  message: string;
  type: 'task' | 'policy' | 'lead_assignment' | 'system' | 'broadcast';
  priority: TaskPriority;
  metadata?: any;
  is_read: boolean;
  created_at: string;
  broadcast_id?: number | null;
  action_buttons?: BroadcastActionButton[];
  require_ack?: boolean;
  response_action_id?: string | null;
  response_action_label?: string | null;
  responded_at?: string | null;
}

export interface BulkTaskConfig {
  create_task: boolean;
  title: string;
  description?: string;
  priority: TaskPriority;
  due_date?: string;
  due_in_hours?: number;
}

export type WorkTaskType = 'one_time' | 'recurring' | 'timed';
export type WorkTaskRecurrence = 'daily' | 'weekdays' | 'weekly' | 'monthly';
export type WorkTaskStatus = 'todo' | 'in_progress' | 'done';

export interface WorkTaskChecklistItem {
  id: number;
  task_id: number;
  label: string;
  is_done: boolean;
  sort_order: number;
}

export interface WorkTaskDependencySummary {
  id: number;
  title: string;
  status: WorkTaskStatus;
  assigned_to: string;
  assigned_user_name?: string | null;
}

export interface WorkTask {
  id: number;
  title: string;
  description: string | null;
  task_type: WorkTaskType;
  recurrence_rule: WorkTaskRecurrence | null;
  time_limit_minutes: number | null;
  started_at: string | null;
  due_at: string | null;
  status: WorkTaskStatus;
  progress_pct: number;
  priority: TaskPriority;
  assigned_to: string;
  assigned_user_name?: string | null;
  assigned_user_color?: string | null;
  created_by: string;
  created_by_name?: string | null;
  depends_on_task_id: number | null;
  depends_on?: WorkTaskDependencySummary | null;
  is_blocked?: boolean;
  last_completed_at: string | null;
  is_archived: boolean;
  checklist?: WorkTaskChecklistItem[];
  completion_count?: number;
  requires_proof?: boolean;
  requires_approval?: boolean;
  proof_notes?: string | null;
  approval_status?: 'none' | 'pending_review' | 'approved' | 'revision_requested';
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_feedback?: string | null;
  last_nudged_at?: string | null;
  nudge_count?: number;
  template_id?: number | null;
  created_at: string;
  updated_at: string;
}

export type PresenceStatus = 'available' | 'busy' | 'break' | 'wrap_up' | 'offline';

export interface DailyAutoStats {
  callsMade: number;
  connectedCalls: number;
  whatsappSent: number;
  tasksCompleted: number;
  conversions: number;
}

export interface DailyCheckin {
  id: number;
  user_id: string;
  checkin_date: string;
  presence_status: PresenceStatus;
  morning_focus: string | null;
  checked_in_at: string | null;
  eod_submitted_at: string | null;
  eod_notes: string | null;
  eod_blockers: string | null;
  eod_auto_stats?: DailyAutoStats | null;
  updated_at: string;
}

export interface DailyTarget {
  id?: number;
  user_id: string | null;
  calls_target: number;
  connected_target: number;
  whatsapp_target: number;
  tasks_target: number;
  conversions_target: number;
  is_override?: boolean;
}

export interface WorkTaskTemplate {
  id: number;
  title: string;
  description: string | null;
  task_type: WorkTaskType;
  recurrence_rule: WorkTaskRecurrence | null;
  time_limit_minutes: number | null;
  priority: TaskPriority;
  requires_proof: boolean;
  requires_approval: boolean;
  playbook_slot: 'morning' | 'midday' | 'evening' | 'custom';
  checklist: string[];
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface TeamFloorMember {
  user: User;
  checkin: DailyCheckin | null;
  autoStats: DailyAutoStats;
  target: DailyTarget;
  tasks: {
    todo: number;
    inProgress: number;
    overdue: number;
    pendingReview: number;
    completedToday: number;
    nudged: number;
  };
  freshLeadsRemaining: number;
  bottlenecks: string[];
}

export interface DispositionSopRule {
  id: number;
  disposition_id: string | null;
  disposition_name?: string | null;
  sub_disposition_id: string | null;
  sub_disposition_name?: string | null;
  target_role: 'lead_owner' | 'team_lead' | 'senior_counselor' | 'counselor' | 'telecaller' | 'admin';
  specific_user_id: string | null;
  specific_user_name?: string | null;
  task_mode: 'call_task' | 'daily_task' | 'both';
  template_id: number | null;
  template_title?: string | null;
  title: string;
  description: string | null;
  priority: TaskPriority;
  sla_hours: number;
  requires_proof: boolean;
  requires_approval: boolean;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface WorkTaskLog {
  id: number;
  task_id: number;
  task_title?: string;
  task_type?: WorkTaskType;
  user_id: string;
  user_name: string;
  action: string;
  cycle_date: string | null;
  progress_pct: number | null;
  duration_seconds: number | null;
  notes: string | null;
  created_at: string;
}

export interface FacetOption {
  value: string;
  label?: string;
  count: number;
}

export interface FacetGroup {
  key_name: string;
  display_label: string;
  options: FacetOption[];
}

export type CallFilterMetric =
  | "total_calls"
  | "dialled"
  | "connected"
  | "unanswered"
  | "talk_minutes";

export type CallFilterOperator = "gte" | "lte" | "eq" | "gt" | "lt";

export interface CallFilterRule {
  id: string;
  metric: CallFilterMetric;
  op: CallFilterOperator;
  value: number;
}

export type CustomRecencyMode =
  | "called_within_days"
  | "uncalled_for_days"
  | "called_between"
  | "uncalled_between";

export interface CustomCallingRecency {
  mode: CustomRecencyMode;
  days?: number;
  from?: string;
  to?: string;
}

export interface FilterParams {
  search?: string;
  status?: string[];
  assigned_to?: string[];
  campaign_id?: string[];
  disposition_id?: string[];
  tags?: string[];
  calling_recency?: 'uncalled_today' | 'never_called' | 'called_today' | 'called_7d' | 'uncalled_7d' | 'all';
  call_volume?: string[];
  custom_recency?: CustomCallingRecency;
  call_rules?: CallFilterRule[];
  reassigned_only?: boolean;
  facets?: Record<string, string[]>;
  date_from?: string;
  date_to?: string;
  date_preset?: string;
  page?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
}

export interface LeadSummaryStats {
  totalLeads: number;
  unassignedCount: number;
  assignedCount: number;
  statusBreakdown: Record<string, number>;
  isFiltered?: boolean;
}

export interface LeadsResponse {
  leads: Lead[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets: FacetGroup[];
  summary: LeadSummaryStats;
  globalSummary?: LeadSummaryStats;
}

export type WorkQueueId = "all" | "uncalled_today" | "callbacks" | "unassigned" | "high_intent" | "followups" | "unreached";


export interface BulkAssignRequest {
  mode: 'auto' | 'quota' | 'single';
  assignment_batch_id?: string;
  assignment_name?: string;
  lead_ids?: number[];
  apply_to_all_filtered?: boolean;
  filter_params?: FilterParams;
  total_to_assign?: number;
  single_user_id?: string;
  selected_user_ids?: string[];
  user_quotas?: Record<string, number>; // userId -> count
  override_policy?: boolean;
  campaign_id?: string | null;
  skip_other_campaigns?: boolean;
  task_config?: BulkTaskConfig;
}

export interface AssignmentReportStageColumn {
  key: string;
  label: string;
  color?: string;
  is_positive?: boolean;
}

export interface AssignmentBatchCallerStat {
  user_id: string;
  user_name: string;
  avatar_color?: string;
  assigned_count: number;
  initial_count: number;
  claimed_count: number;
  reassigned_out_count?: number;
  dialled_count: number;
  pending_new_count: number;
  followup_count: number;
  positive_count: number;
  admitted_count: number;
  conversion_rate: number;
  stage_counts: Record<string, number>;
}

export type BackgroundJobType =
  | 'import'
  | 'bulk_assign'
  | 'bulk_status'
  | 'bulk_campaign'
  | 'bulk_tags'
  | 'bulk_field'
  | 'bulk_delete'
  | 'auto_distribute'
  | 'recalculate_scores';

export type BackgroundJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface BackgroundJobLogEntry {
  ts: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface BackgroundJob {
  id: string;
  job_type: BackgroundJobType;
  title: string;
  status: BackgroundJobStatus;
  total_items: number;
  processed_items: number;
  success_count: number;
  skipped_count: number;
  error_message?: string | null;
  result_summary?: Record<string, any> | null;
  logs?: BackgroundJobLogEntry[];
  created_by?: string | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export interface AssignmentBatchSummary {
  id: string;
  name: string;
  filter_params: FilterParams;
  filter_summary: string;
  mode: string;
  campaign_id?: string | null;
  campaign_name?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  created_at: string;
  total_assigned: number;
  initial_assigned: number;
  claimed_assigned: number;
  remaining_unassigned_in_filter: number;
  stage_columns: AssignmentReportStageColumn[];
  callers: AssignmentBatchCallerStat[];
}

export interface ActivityLog {
  id: number;
  action_type: string;
  description: string;
  affected_count: number;
  metadata: string | null;
  performed_by: string;
  created_at: string;
}

export interface LeadActivity {
  id: number;
  lead_id: number;
  activity_type:
    | 'created'
    | 'assigned'
    | 'stage_change'
    | 'disposition'
    | 'callback_scheduled'
    | 'note'
    | 'field_update'
    | 'call'
    | 'whatsapp'
    | 'communication';
  title: string;
  description?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  metadata?: string | null;
  performed_by_id?: string | null;
  performed_by_name?: string | null;
  performed_by_role?: string | null;
  created_at: string;
}

export type WhatsAppTemplateStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | 'PAUSED' | 'DISABLED';
export type WhatsAppTemplateHeaderType = 'NONE' | 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT' | 'LOCATION';

export interface WhatsAppTemplateButton {
  type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER';
  text: string;
  url?: string;
  phone_number?: string;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  category: string;
  language?: string;
  parameter_format?: 'NAMED' | 'POSITIONAL';
  status?: WhatsAppTemplateStatus;
  header_type?: WhatsAppTemplateHeaderType;
  header_content?: string | null;
  template_body: string;
  footer_text?: string | null;
  buttons?: WhatsAppTemplateButton[];
  variables?: { name: string; example?: string }[];
  rejected_reason?: string | null;
  is_default?: number;
  synced_at?: string | null;
  created_at?: string;
}

export interface AssignmentRule {
  id: string;
  name: string;
  criteria_field: string;
  criteria_value: string;
  assigned_to: string;
  assigned_user_name?: string | null;
  is_active: number;
  priority: number;
  created_at?: string;
}

export interface DuplicateCluster {
  key: string;
  field: 'phone' | 'email';
  count: number;
  leads: Lead[];
}

export interface CounselorMetric {
  counselor_id: string;
  name: string;
  avatar_color: string;
  total_assigned: number;
  calls_today: number;
  connected_calls_today?: number;
  unreachable_calls_today?: number;
  duration_today_sec?: number;
  contact_rate: number;
  admissions_count: number;
  avg_score: number;
  totalCalls?: number;
  totalDialled?: number;
  totalInbound?: number;
  totalMissed?: number;
  connectedCalls?: number;
  shortDropCalls?: number;
  unansweredCalls?: number;
  uniqueNumbers?: number;
  uniqueConnected?: number;
  totalDurationSec?: number;
  avgConnectedDurationSec?: number;
  verifiedCount?: number;
  mismatchCount?: number;
}

export interface CallSyncSummaryMetrics {
  totalCalls: number;
  totalDialled: number;
  totalInbound: number;
  totalMissed: number;
  totalRejected: number;
  connectedCalls: number;
  shortDropCalls: number;
  unansweredCalls: number;
  outboundConnected: number;
  outboundShortDrop: number;
  outboundUnanswered: number;
  inboundConnected: number;
  neverAttendedCount: number;
  totalUniqueCalls: number;
  totalUniqueDialled: number;
  totalUniqueConnected: number;
  leadsDialled: number;
  totalDurationSec: number;
  connectedDurationSec: number;
  outboundDurationSec: number;
  inboundDurationSec: number;
  totalRingSec: number;
  avgRingSec: number;
  avgCallDurationSec: number;
  avgConnectedDurationSec: number;
  connectRate: number;
  uniqueConnectRate: number;
  matchedCallsCount: number;
  unmatchedCallsCount: number;
  verifiedDispositions: number;
  unverifiedDispositions: number;
  mismatchCount: number;
  unloggedConnectedCount: number;
}

export interface NumberCalledRow {
  phoneDigits: string;
  displayNumber: string;
  leadId: number | null;
  leadCode: string | null;
  leadName: string | null;
  leadStatus: string | null;
  campaignName: string | null;
  callerNames: string[];
  totalCalls: number;
  dialledCount: number;
  inboundCount: number;
  missedCount: number;
  connectedCount: number;
  shortDropCount: number;
  unansweredCount: number;
  totalDurationSec: number;
  avgDurationSec: number;
  totalRingSec: number;
  lastCallAt: string;
  lastCallType: string;
  lastDurationSec: number;
  lastDisposition: string | null;
}

export interface CallSyncTrendPoint {
  label: string;
  totalCalls: number;
  dialled: number;
  inbound: number;
  missed: number;
  connected: number;
  durationSec: number;
}

export interface FunnelStage {
  stage: string;
  count: number;
  percentage: number;
  drop_off: number;
}

export type DispositionCategoryBehavior = "positive" | "neutral" | "unreachable" | "negative";

export interface DispositionCategory {
  id: string;
  label: string;
  subtitle: string;
  behavior: DispositionCategoryBehavior;
  color: string;
  icon: string;
  display_order: number;
  is_funnel_stage: number; // 1 | 0
  is_won?: number; // 1 | 0
  target_status?: string | null;
  department?: string;
  recipe_count?: number;
  lead_count?: number;
}

export interface WorkspaceConfig {
  workspace_name: string;
  domain_preset: string; // 'general' | 'b2b_sales' | 'real_estate' | 'healthcare' | 'admissions'
  entity_singular: string;
  entity_plural: string;
  agent_singular: string;
  agent_plural: string;
  won_label: string;
  timezone: string;
  currency: string;
}

export type AnalyticsDrilldownType =
  | "all_calls"
  | "dialled_calls"
  | "duration_calls"
  | "connected_calls"
  | "short_drop_calls"
  | "missed_inbound"
  | "unmatched_calls"
  | "unique_numbers"
  | "unique_connected"
  | "duration_leads"
  | "won_leads"
  | "unlogged_leads"
  | "leads_dialled"
  | "verified_leads"
  | "disp_without_log"
  | "log_without_disp"
  | "mismatch_dials"
  | "disposition_dialled"
  | "funnel_moves"
  | "stage_won_moves";

export interface FunnelMovementCallerRow {
  callerId: string;
  callerName: string;
  avatarColor: string;
  totalMovedLeads: number;
  progressedCount: number;
  wonMovesCount: number;
  lostMovesCount: number;
  dispositionUpdatesCount: number;
}

export interface FunnelTransitionRow {
  fromStage: string;
  toStage: string;
  count: number;
  callers: { name: string; count: number }[];
}

export interface AnalyticsInsightItem {
  id: string;
  severity: "info" | "warning" | "success";
  title: string;
  detail: string;
  drilldownType: AnalyticsDrilldownType;
  callerId?: string;
}

export interface AnalyticsReportParams {
  date_preset?: string; // 'all' | 'today' | 'yesterday' | '7days' | '30days' | 'this_month' | 'last_month' | 'custom'
  date_from?: string;   // "YYYY-MM-DD" or "YYYY-MM-DD HH:MM:SS"
  date_to?: string;     // "YYYY-MM-DD" or "YYYY-MM-DD HH:MM:SS"
  date_mode?: "activity" | "created";
  assigned_to?: string;
  campaign_id?: string;
  status?: string;
  stream?: string;
  disposition_id?: string;
  min_score?: number;
  calling_recency?: string[];
  call_volume?: string[];
  custom_recency?: CustomCallingRecency;
  call_rules?: CallFilterRule[];
  facets?: Record<string, string[]>;
  numbers_search?: string;
  numbers_page?: number;
  numbers_page_size?: number;
  numbers_sort?: string;
  numbers_direction?: "all" | "outbound" | "inbound" | "missed";
  numbers_connected?: "all" | "connected" | "unconnected";
  breakdown_field?: string;
  breakdown_split?: string;
}

export interface AnalyticsReportData {
  filters: {
    date_preset: string;
    date_from: string | null;
    date_to: string | null;
    assigned_to: string | null;
    campaign_id: string | null;
    status: string | null;
    stream: string | null;
  };
  summary: {
    totalLeads: number;
    assignedCount: number;
    unassignedCount: number;
    contactedCount: number;
    interestedCount: number;
    admittedCount: number;
    positiveCount: number;
    conversionRate: string;
    callsLogged: number;
    connectedCalls?: number;
    unreachableCalls?: number;
    avgScore: number;
  };
  funnel: FunnelStage[];
  funnelCategories?: DispositionCategory[];
  unloggedLeads?: number;
  statusBreakdown: { name: string; value: number; color: string }[];
  streamBreakdown: {
    name: string;
    fullName: string;
    count: number;
    color: string;
    stackedCounts?: Record<string, number>;
  }[];
  breakdownFieldKey?: string;
  breakdownFieldLabel?: string;
  breakdownSplitKey?: string;
  breakdownSplitSeries?: { key: string; label: string; color: string }[];
  campaignBreakdown: {
    id: string;
    name: string;
    total: number;
    contacted: number;
    admitted: number;
    conversionRate: number;
  }[];
  dispositionBreakdown: {
    id?: string;
    name: string;
    fullName: string;
    count: number;
    color: string;
    category: string;
    callers?: { name: string; count: number }[];
    leadsDialled?: number;
    totalDials?: number;
    connectedCalls?: number;
    totalDurationSec?: number;
    wonCount?: number;
  }[];
  counselorBreakdown: {
    counselor_id: string;
    name: string;
    avatar_color: string;
    total_assigned: number;
    calls_in_period: number;
    connected_calls?: number;
    unreachable_calls?: number;
    contact_rate: number;
    admissions_count: number;
    conversion_rate: number;
    avg_score: number;
    totalCalls?: number;
    totalDialled?: number;
    totalInbound?: number;
    totalMissed?: number;
    connectedCalls?: number;
    shortDropCalls?: number;
    unansweredCalls?: number;
    uniqueNumbers?: number;
    uniqueConnected?: number;
    totalDurationSec?: number;
    avgConnectedDurationSec?: number;
    avgRingSec?: number;
    unmatchedCallsCount?: number;
    verifiedCount?: number;
    mismatchCount?: number;
    dispWithoutLogCount?: number;
    logWithoutDispCount?: number;
    leadsDialled?: number;
  }[];
  funnelMovement?: {
    totalMovedLeads: number;
    totalTransitions: number;
    byCaller: FunnelMovementCallerRow[];
    topTransitions: FunnelTransitionRow[];
  };
  insights?: AnalyticsInsightItem[];
  callSync?: CallSyncSummaryMetrics;
  numbersCalled?: {
    rows: NumberCalledRow[];
    total: number;
    page: number;
    pageSize: number;
  };
  callSyncTrend?: CallSyncTrendPoint[];
  dailyIntakeTrend: {
    date: string;
    leads: number;
    calls: number;
    connected?: number;
    unreachable?: number;
    admitted: number;
  }[];
  dailyCallingTrend?: {
    date: string;
    total_calls: number;
    connected_calls: number;
    unreachable_calls: number;
    admitted_count: number;
    time_label?: string;
  }[];
  sampleLeads: {
    id: number;
    lead_code: string;
    name: string;
    phone: string;
    status: string;
    school: string;
    stream: string;
    score: number;
    assigned_user_name: string | null;
    campaign_name: string | null;
    disposition_name: string | null;
    created_at: string;
  }[];
}

export type ScoringRuleSource = 'schema' | 'disposition' | 'status' | 'call_sync';

export type ScoringRuleOperator =
  | 'equals'
  | 'not_equals'
  | 'in'
  | 'contains'
  | 'gte'
  | 'lte'
  | 'gt'
  | 'lt'
  | 'exists';

export interface ScoringRule {
  id: string;
  label: string;
  enabled: boolean;
  source: ScoringRuleSource;
  field: string;
  operator: ScoringRuleOperator;
  value?: string | number | string[] | boolean | null;
  points: number;
}

export interface ScoreBreakdown {
  final_score: number;
  baseline_value: number;
  baseline_source: string | null;
  academic_part: number;
  disposition_raw: number;
  disposition_part: number;
  rules_part: number;
  activity_part?: number;
  activity_details?: {
    total_calls?: number;
    connected_calls: number;
    connected_pts: number;
    talk_minutes: number;
    duration_pts: number;
    inbound_connected: number;
    inbound_pts: number;
    whatsapp_replies: number;
    whatsapp_pts: number;
    not_received_calls: number;
    not_received_penalty: number;
    vb_answered?: number;
    vb_answered_pts?: number;
    vb_dtmf_count?: number;
    vb_dtmf_pts?: number;
  };
  matched_rules: Array<{
    id: string;
    label: string;
    points: number;
  }>;
  attempt_count: number;
  max_attempts?: number;
  attempt_penalty: number;
  campaign_id?: string | null;
  policy_source?: 'campaign' | 'global';
}

export type HealthPillarId =
  | 'profile_fit'
  | 'outcomes'
  | 'engagement'
  | 'reachability'
  | 'custom_rules';

export interface HealthPillarConfig {
  id: HealthPillarId;
  label: string;
  enabled: boolean;
}

export interface LeadScoringPolicyConfig {
  academic_weight: number;
  disposition_weight: number;
  attempt_penalty: number;
  high_intent_threshold: number;
  auto_recalculate_on_call: boolean;
  baseline_fields?: string[];
  default_baseline?: number;
  points_per_connected_call?: number;
  max_connected_call_points?: number;
  points_per_talk_minute?: number;
  max_talk_duration_points?: number;
  points_per_inbound_callback?: number;
  points_per_whatsapp_reply?: number;
  penalty_per_not_received?: number;
  points_per_vb_answered?: number;
  points_per_vb_dtmf?: number;
  rules?: ScoringRule[];
  health_pillars?: HealthPillarConfig[];
  auto_hide_zero_weight?: boolean;
}

export interface CrmPolicyConfig {
  lock_days?: number;
  exempt_roles?: UserRole[];
  activity_types?: string[];
  allow_unassign?: boolean;
  require_reason_for_override?: boolean;
  notification_message?: string;
  academic_weight?: number;
  disposition_weight?: number;
  attempt_penalty?: number;
  high_intent_threshold?: number;
  auto_recalculate_on_call?: boolean;
  [key: string]: any;
}

export interface CrmPolicy {
  id: string;
  name: string;
  description: string | null;
  policy_type: 'counselor_lock' | 'inactivity_reclaim' | 'max_leads_cap' | string;
  is_enabled: boolean | number;
  config: CrmPolicyConfig;
  created_at: string;
  updated_at: string;
}

export interface PolicyValidationResult {
  allowed: boolean;
  policy_id?: string;
  policy_name?: string;
  is_override?: boolean;
  reason?: string;
  message?: string;
  lead_id?: number;
  lead_code?: string;
  counselor_id?: string;
  counselor_name?: string;
  last_call_at?: string;
  days_since_call?: number;
  days_remaining?: number;
  lock_days?: number;
}

export type WhatsAppProvider = 'meta_direct' | 'evolution';

export interface WhatsAppSettings {
  provider?: WhatsAppProvider;
  phone_number_id?: string;
  business_account_id?: string;
  webhook_secret: string;
  display_phone_number: string;
  meta_access_token?: string;
  has_meta_token?: boolean;
  evolution_api_url?: string;
  evolution_api_key?: string;
  has_evolution_key?: boolean;
  evolution_instance?: string;
  is_connected: boolean;
  last_webhook_at?: string | null;
  last_webhook_event?: string | null;
  session_logging_enabled?: boolean;
  session_timeout_minutes?: number;
  ai_auto_summarize_on_end?: boolean;
  ai_auto_apply_disposition?: boolean;
  ai_recalculate_score?: boolean;
  updated_at?: string;
}

export interface WhatsAppSession {
  id: number;
  conversation_id: number;
  lead_id: number;
  status: 'active' | 'ended';
  started_at: string;
  last_message_at: string;
  ended_at?: string | null;
  message_count_out: number;
  message_count_in: number;
  activity_id?: number | null;
  ai_summary?: string | null;
  suggested_disposition_id?: string | null;
  applied_disposition_id?: string | null;
  score_delta?: number;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppConversation {
  id: number;
  external_conversation_id?: string | null;
  lead_id?: number | null;
  lead_code?: string | null;
  lead_name?: string | null;
  lead_status?: string | null;
  phone_number: string;
  phone_digits: string;
  contact_name?: string | null;
  assigned_to?: string | null;
  assigned_user_name?: string | null;
  status: 'open' | 'resolved';
  last_inbound_at?: string | null;
  unread_count: number;
  last_message_preview?: string | null;
  last_message_direction?: 'inbound' | 'outbound';
  last_message_at: string;
  updated_at: string;
}

export interface WhatsAppMessage {
  id: number;
  conversation_id: number;
  external_message_id?: string | null;
  lead_id?: number | null;
  direction: 'inbound' | 'outbound';
  message_type: 'text' | 'template' | 'image' | 'video' | 'document' | 'audio';
  body: string;
  template_name?: string | null;
  media_url?: string | null;
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  error_message?: string | null;
  sent_by?: string | null;
  sent_by_name?: string | null;
  created_at: string;
}

export interface AiSettings {
  provider: 'gemini';
  gemini_api_key: string;
  has_api_key?: boolean;
  model: string;
  tone: string;
  knowledge_base: string;
  guardrails: string;
  is_enabled: boolean;
  updated_at?: string;
}

export interface WhatsAppAiExtractedField {
  field: string;
  label: string;
  value: string;
  reason?: string;
}

export interface WhatsAppAiSuggestedTask {
  title: string;
  due_at: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  notes?: string;
}

export interface WhatsAppAiAssistResult {
  summary: string;
  intent: 'hot' | 'warm' | 'fee_inquiry' | 'callback_requested' | 'cold' | 'not_interested';
  replyDrafts: string[];
  recommendedTemplate?: {
    name: string;
    reason?: string;
    variables: Record<string, string>;
  } | null;
  extractedFields: WhatsAppAiExtractedField[];
  suggestedTask?: WhatsAppAiSuggestedTask | null;
}

export type AiActionType =
  | 'bulk_status'
  | 'bulk_assign'
  | 'bulk_tag'
  | 'bulk_create_tasks'
  | 'set_presence';

export interface AiProposedAction {
  type: AiActionType;
  title: string;
  summary: string;
  affectedCount: number;
  payload: Record<string, any>;
}

export interface AiWorkflowStepResult {
  stepIndex: number;
  title: string;
  success: boolean;
  message: string;
  affectedCount?: number;
}

export type AiUiBlock =
  | {
      type: 'table';
      title?: string;
      columns: string[];
      rows: (string | number)[][];
    }
  | {
      type: 'bars';
      title?: string;
      items: { label: string; value: number; badge?: string }[];
    }
  | {
      type: 'kpis';
      items: { label: string; value: string; tone?: 'default' | 'good' | 'warn' }[];
    }
  | {
      type: 'list';
      title?: string;
      items: { title: string; subtitle?: string; badge?: string }[];
    };

export interface AiCommandResponse {
  answer: string;
  highlights?: { label: string; value: string }[];
  blocks?: AiUiBlock[];
  applyFilters?: {
    search?: string;
    status?: string[];
    campaign?: string[];
    campaign_id?: string[];
    assigned_to?: string[];
    disposition_id?: string[];
    tags?: string[];
    calling_recency?: string;
    facets?: Record<string, string[]>;
    view?: string;
  } | null;
  proposedAction?: AiProposedAction | null;
  proposedWorkflow?: AiProposedAction[] | null;
}

export interface LeadAiBriefResult {
  summary: string;
  talkingPoints: string[];
  recommendedAction: string;
  riskOrObjection?: string | null;
}

export interface LeadAiParseNotesResult {
  disposition_id?: string | null;
  disposition_name?: string | null;
  sub_disposition_id?: string | null;
  sub_disposition_name?: string | null;
  callback_at?: string | null;
  clean_notes: string;
  extracted_fields: WhatsAppAiExtractedField[];
}

export interface CallSyncAutoDispositionRule {
  id: string;
  name: string;
  enabled: boolean;
  direction: "outbound" | "inbound" | "any";
  duration_op: "eq_zero" | "lt" | "gte" | "between";
  duration_min_sec: number;
  duration_max_sec: number;
  ring_min_sec?: number | null;
  ring_max_sec?: number | null;
  disposition_id: string;
  sub_disposition_id?: string | null;
  mark_unreachable: boolean;
  priority: number;
}

export type WaBroadcastCampaignStatus =
  | "draft"
  | "running"
  | "paused"
  | "completed"
  | "stopped";

export type WaBroadcastRecipientStatus =
  | "pending"
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "replied"
  | "failed"
  | "skipped";

export interface WaBroadcastCapabilities {
  configured: boolean;
  connected: boolean;
  provider: "meta_direct" | "evolution";
  supportsTemplates: boolean;
  supportsForms: boolean;
  supportsButtons: boolean;
  supportsMedia: boolean;
  supportsLocation: boolean;
}

export interface WaBroadcastCampaign {
  id: string;
  name: string;
  status: WaBroadcastCampaignStatus;
  provider: "meta_direct" | "evolution";
  template_id?: string | null;
  template_name?: string | null;
  template_language?: string | null;
  header_type?: string | null;
  header_payload_json?: string | null;
  body_preview?: string | null;
  variable_mapping_json?: string | null;
  button_params_json?: string | null;
  custom_message?: string | null;
  media_type?: string | null;
  media_url?: string | null;
  rate_per_minute: number;
  created_by_id?: string | null;
  created_by_name?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  stats?: {
    total: number;
    pending: number;
    sent: number;
    delivered: number;
    read: number;
    replied: number;
    failed: number;
  };
}

export interface WaBroadcastRecipient {
  id: number;
  campaign_id: string;
  lead_id?: number | null;
  phone: string;
  phone_normalized: string;
  lead_name?: string | null;
  status: WaBroadcastRecipientStatus;
  wa_message_id?: string | null;
  error_message?: string | null;
  reply_text?: string | null;
  reply_payload_json?: string | null;
  activity_id?: number | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  read_at?: string | null;
  replied_at?: string | null;
  created_at: string;
}
