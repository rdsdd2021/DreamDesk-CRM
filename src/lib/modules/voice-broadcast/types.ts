import type Database from "better-sqlite3";

export type VoiceBroadcastDb = Database.Database;

export type VbCampaignStatus = "idle" | "running" | "paused" | "stopped" | "completed";

export type VbCallStatus =
  | "pending"
  | "dialing"
  | "ringing"
  | "connected"
  | "completed"
  | "answered"
  | "no_answer"
  | "rejected"
  | "busy"
  | "unreachable"
  | "invalid_number"
  | "quick_hangup"
  | "failed";

export type VbDidMode = "round_robin" | "single";

export type ChannelState = "idle" | "dialing" | "ringing" | "connected";

export interface ChannelSlot {
  channel_id: number;
  state: ChannelState;
  phone_number: string | null;
  name: string | null;
  did: string | null;
  duration: number;
  dtmf: string | null;
  started_at: number | null;
  last_status?: VbCallStatus | null;
  last_phone?: string | null;
  last_duration?: number | null;
}

export interface VbSettings {
  id: number;
  is_enabled: boolean;
  smartflo_token: string;
  smartflo_api_key: string;
  active_dids: string[];
  single_did: string;
  trunk_capacity: number;
  customer_ring_timeout: number;
  call_timeout: number;
  updated_at: string;
}

export interface VbSettingsPatch {
  is_enabled?: boolean;
  smartflo_token?: string;
  smartflo_api_key?: string;
  active_dids?: string[];
  single_did?: string;
  trunk_capacity?: number;
  customer_ring_timeout?: number;
  call_timeout?: number;
}

export interface UpsertIvrInput {
  id: number;
  name: string;
  description?: string | null;
  default_api_key?: string | null;
  recording?: string | null;
  timeout?: number | null;
}

export interface VbCachedIvr {
  id: number;
  name: string;
  description: string;
  recording: string;
  timeout: number;
  default_api_key: string;
  updated_at: string;
}

export interface VbCampaign {
  id: string;
  name: string;
  status: VbCampaignStatus;
  concurrency: number;
  ivr_id: string;
  ivr_name: string;
  api_key: string;
  did_mode: VbDidMode;
  single_did: string;
  inter_call_delay: number;
  dedup_intra_campaign: boolean;
  dedup_cross_active: boolean;
  enable_cooldown: boolean;
  cooldown_answered_hours: number;
  cooldown_missed_hours: number;
  total_leads: number;
  completed_leads: number;
  answered_leads: number;
  missed_leads: number;
  dtmf_leads: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateCampaignInput {
  name: string;
  concurrency?: number;
  ivr_id?: string;
  ivr_name?: string;
  api_key?: string;
  did_mode?: VbDidMode;
  single_did?: string;
  inter_call_delay?: number;
  dedup_intra_campaign?: boolean;
  dedup_cross_active?: boolean;
  enable_cooldown?: boolean;
  cooldown_answered_hours?: number;
  cooldown_missed_hours?: number;
  created_by?: string | null;
}

export interface UpdateCampaignInput {
  name?: string;
  concurrency?: number;
  ivr_id?: string;
  ivr_name?: string;
  api_key?: string;
  did_mode?: VbDidMode;
  single_did?: string;
  inter_call_delay?: number;
  dedup_intra_campaign?: boolean;
  dedup_cross_active?: boolean;
  enable_cooldown?: boolean;
  cooldown_answered_hours?: number;
  cooldown_missed_hours?: number;
}

export interface VbCampaignLead {
  id: string;
  campaign_id: string;
  crm_lead_id: number | null;
  phone_number: string;
  name: string;
  status: VbCallStatus;
  dtmf: string | null;
  duration: number;
  call_id: string | null;
  ref_id: string | null;
  did_used: string | null;
  recording_url: string | null;
  hangup_cause: string | null;
  error_message: string | null;
  dialed_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface ListLeadsQuery {
  page?: number;
  limit?: number;
  status?: string;
  dtmf?: string;
  search?: string;
}

export interface ListLeadsResult {
  leads: VbCampaignLead[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TrunkStatus {
  total_capacity: number;
  active_channels: number;
  available_channels: number;
  running_campaigns_count: number;
  campaigns: VbCampaign[];
  slots_by_campaign: Record<string, ChannelSlot[]>;
}

export interface CrmLeadFilter {
  leadIds?: number[];
  campaignId?: string;
  status?: string;
  search?: string;
  limit?: number;
  filterParams?: Record<string, unknown>;
}

export interface ResolvedCrmLead {
  crmLeadId: number;
  name: string;
  phone: string;
}

export interface CallActivityEntry {
  crmLeadId: number;
  campaignId: string;
  campaignName: string;
  ivrName: string;
  status: VbCallStatus;
  durationSec: number;
  dtmf: string | null;
  didUsed: string | null;
  callId: string | null;
  refId: string | null;
  recordingUrl: string | null;
  hangupCause: string | null;
  phoneNumber: string;
  dialedAt: string | null;
  completedAt: string;
}

export interface VoiceBroadcastAdapter {
  resolveCrmLeads(filtersOrIds: CrmLeadFilter): ResolvedCrmLead[] | Promise<ResolvedCrmLead[]>;
  resolveLeadByPhone(phone: string): { crmLeadId: number; name: string } | null | Promise<{ crmLeadId: number; name: string } | null>;
  recordCallActivity(entry: CallActivityEntry): void | Promise<void>;
  publishRealtimeEvent(action: string, data: Record<string, unknown>): void;
}

export interface EnrollManualEntry {
  phone_number: string;
  name?: string;
  crm_lead_id?: number | null;
}

export interface EnrollOptions {
  source: "crm" | "manual";
  filtersOrIds?: CrmLeadFilter;
  entries?: EnrollManualEntry[];
  rawText?: string;
  forceOverride?: boolean;
}

export interface EnrollResult {
  total_received: number;
  enrolled: number;
  skipped: number;
  linked_crm_count: number;
  skipped_reasons: {
    invalid: number;
    intra_dedup: number;
    cross_active: number;
    cooldown: number;
  };
}
