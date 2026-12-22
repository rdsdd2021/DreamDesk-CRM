export type SyncEventType =
  | "lead_updated"
  | "leads_bulk_updated"
  | "task_updated"
  | "whatsapp_updated"
  | "notification"
  | "campaign"
  | "campaign_updated"
  | "flow_updated"
  | "disposition_updated"
  | "schema_updated"
  | "user_updated"
  | "settings_updated"
  | "voice_broadcast"
  | "system";

export interface SyncEvent {
  id: string;
  type: SyncEventType;
  action: string;
  entityId?: string | number;
  userId?: string;
  timestamp: number;
  sourceTabId?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
}
