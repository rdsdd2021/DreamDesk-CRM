import { User } from "@/types/crm";
import { StatusDotTone } from "@/components/ui/StatusDotBadge";

export interface VoiceBroadcastPanelProps {
  currentUser: User | null;
  onShowToast?: (text: string, type: "success" | "error") => void;
}

export interface VoiceBroadcastSettings {
  is_enabled: boolean;
  has_token?: boolean;
  has_api_key?: boolean;
  smartflo_token_masked?: string | null;
  smartflo_api_key_masked?: string | null;
  active_dids?: string[] | string | null;
  single_did?: string | null;
  trunk_capacity: number;
  customer_ring_timeout: number;
  call_timeout: number;
}

export interface IvrItem {
  id: string | number;
  name: string;
  description?: string | null;
  recording?: string | null;
  timeout?: number | null;
  has_api_key?: boolean;
  default_api_key_masked?: string | null;
}

export interface ChannelSlot {
  channel?: number;
  slot?: number;
  status?: string;
  phone?: string;
  lead_name?: string;
  name?: string;
  did?: string;
  did_used?: string;
  started_at?: string | number;
  duration_sec?: number;
  campaign_id?: string | number;
  campaign_name?: string;
  call_id?: string;
}

export interface TrunkStatus {
  total_capacity: number;
  active_channels: number;
  available_channels: number;
  running_campaigns_count: number;
  slotsByCampaign: Record<string, ChannelSlot[]>;
}

export interface VbCampaign {
  id: number | string;
  name: string;
  ivr_id: string;
  ivr_name?: string | null;
  did_mode?: "rotate" | "single" | string;
  single_did?: string | null;
  concurrency: number;
  inter_call_delay?: number;
  dedup_intra_campaign?: boolean | number;
  dedup_cross_active?: boolean | number;
  enable_cooldown?: boolean | number;
  status: string;
  total_leads?: number;
  pending_count?: number;
  dialing_count?: number;
  answered_count?: number;
  missed_count?: number;
  failed_count?: number;
  dtmf_count?: number;
  dtmf_breakdown?: Record<string, number> | null;
  created_at?: string;
  started_at?: string | null;
  completed_at?: string | null;
}

export interface VbCampaignLead {
  id: number | string;
  campaign_id?: number | string;
  lead_id?: number | string | null;
  name?: string | null;
  phone: string;
  status: string;
  dtmf_digit?: string | null;
  dtmf?: string | null;
  duration_sec?: number | null;
  duration?: number | null;
  hangup_cause?: string | null;
  did_used?: string | null;
  attempts?: number;
  updated_at?: string | null;
}

export interface EnrollSummary {
  total_candidates: number;
  enqueued_count: number;
  skipped_count: number;
  linked_crm_count: number;
  reasons?: Record<string, number> | string[] | null;
}

export const CAMPAIGN_STATUS_TONE: Record<string, StatusDotTone> = {
  running: "positive",
  paused: "warning",
  draft: "neutral",
  stopped: "danger",
  completed: "info",
};

export const LEAD_STATUS_TONE: Record<string, StatusDotTone> = {
  answered: "positive",
  completed: "positive",
  connected: "positive",
  dialing: "info",
  ringing: "info",
  pending: "neutral",
  queued: "neutral",
  missed: "warning",
  no_answer: "warning",
  busy: "warning",
  quick_hangup: "warning",
  rejected: "danger",
  failed: "danger",
  cancelled: "neutral",
};

export function parseDidsList(dids: string[] | string | null | undefined): string[] {
  if (!dids) return [];
  if (Array.isArray(dids)) return dids.map((d) => String(d).trim()).filter(Boolean);
  return String(dids)
    .split(/[\n,]+/)
    .map((d) => d.trim())
    .filter(Boolean);
}

export function formatDuration(sec?: number | null): string {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return "—";
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem.toString().padStart(2, "0")}s`;
}

export function formatStatusLabel(status?: string | null): string {
  if (!status) return "Unknown";
  return status.replace(/_/g, " ");
}
