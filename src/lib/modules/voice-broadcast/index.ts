import { getDatabase } from "@/lib/db/database";
import { CrmDirectAdapter } from "./crmAdapter";
import { getOrCreateVoiceBroadcastEngine, MultiCampaignEngine, CampaignRunner } from "./engine";
import { enrollLeads, parsePhoneInput } from "./ingestion";
import {
  createVbCampaign,
  deleteVbCachedIvr,
  deleteVbCampaign,
  getCachedIvrs,
  getVbCachedIvr,
  getVbCampaign,
  getVbCampaignLeadsForExport,
  getVbSettings,
  initVoiceBroadcastSchema,
  listVbCampaignLeads,
  listVbCampaigns,
  syncVbCampaignCounters,
  updateVbCampaign,
  updateVbSettings,
  upsertVbCachedIvr,
} from "./schema";
import { SmartfloClient, stripPlusForSmartflo } from "./smartfloClient";
import type {
  CreateCampaignInput,
  EnrollOptions,
  EnrollResult,
  ListLeadsQuery,
  ListLeadsResult,
  UpdateCampaignInput,
  UpsertIvrInput,
  VbCachedIvr,
  VbCampaign,
  VbCampaignLead,
  VbSettings,
  VbSettingsPatch,
} from "./types";

export * from "./types";
export {
  initVoiceBroadcastSchema,
  MultiCampaignEngine,
  CampaignRunner,
  SmartfloClient,
  stripPlusForSmartflo,
  CrmDirectAdapter,
  parsePhoneInput,
  enrollLeads,
};

const globalClients = globalThis as unknown as {
  __vbSmartfloClient?: SmartfloClient;
  __vbCrmAdapter?: CrmDirectAdapter;
};

export function getSmartfloClient(): SmartfloClient {
  if (!globalClients.__vbSmartfloClient) {
    globalClients.__vbSmartfloClient = new SmartfloClient();
  }
  return globalClients.__vbSmartfloClient;
}

export function getCrmAdapter(): CrmDirectAdapter {
  if (!globalClients.__vbCrmAdapter) {
    globalClients.__vbCrmAdapter = new CrmDirectAdapter();
  }
  return globalClients.__vbCrmAdapter;
}

export function getVoiceBroadcastEngine(): MultiCampaignEngine {
  const db = getDatabase();
  return getOrCreateVoiceBroadcastEngine(db, getCrmAdapter(), getSmartfloClient());
}

export function getVoiceBroadcastSettings(): VbSettings {
  return getVbSettings(getDatabase());
}

export function updateVoiceBroadcastSettings(patch: VbSettingsPatch): VbSettings {
  return updateVbSettings(getDatabase(), patch);
}

export function listVoiceBroadcastCampaigns(): VbCampaign[] {
  return listVbCampaigns(getDatabase());
}

export function getVoiceBroadcastCampaign(campaignId: string): VbCampaign | null {
  return getVbCampaign(getDatabase(), campaignId);
}

export function createVoiceBroadcastCampaign(input: CreateCampaignInput): VbCampaign {
  return createVbCampaign(getDatabase(), input);
}

export function updateVoiceBroadcastCampaign(
  campaignId: string,
  patch: UpdateCampaignInput
): VbCampaign | null {
  const updated = updateVbCampaign(getDatabase(), campaignId, patch);
  const engine = getVoiceBroadcastEngine();
  const runner = engine.runners.get(campaignId);
  if (runner && updated) {
    runner.campaignData = updated;
    if (patch.concurrency !== undefined) {
      runner.setConcurrency(updated.concurrency);
    }
  }
  return updated;
}

export function deleteVoiceBroadcastCampaign(campaignId: string): boolean {
  getVoiceBroadcastEngine().removeRunner(campaignId);
  return deleteVbCampaign(getDatabase(), campaignId);
}

export function listVoiceBroadcastCampaignLeads(
  campaignId: string,
  query: ListLeadsQuery = {}
): ListLeadsResult {
  return listVbCampaignLeads(getDatabase(), campaignId, query);
}

export function exportVoiceBroadcastCampaignLeads(
  campaignId: string,
  status?: string
): VbCampaignLead[] {
  return getVbCampaignLeadsForExport(getDatabase(), campaignId, status);
}

export function syncVoiceBroadcastCampaignCounters(campaignId: string): VbCampaign | null {
  return syncVbCampaignCounters(getDatabase(), campaignId);
}

export function getCachedVoiceBroadcastIvrs(): VbCachedIvr[] {
  return getCachedIvrs(getDatabase());
}

export function getVoiceBroadcastIvr(id: number): VbCachedIvr | null {
  return getVbCachedIvr(getDatabase(), id);
}

export function upsertVoiceBroadcastIvr(input: UpsertIvrInput): VbCachedIvr {
  return upsertVbCachedIvr(getDatabase(), input);
}

export function deleteVoiceBroadcastIvr(id: number): boolean {
  return deleteVbCachedIvr(getDatabase(), id);
}

export async function syncVoiceBroadcastIvrs(
  force = false
): Promise<{ ivrs: VbCachedIvr[]; synced: boolean; error: string | null }> {
  const db = getDatabase();
  const settings = getVbSettings(db);
  return getSmartfloClient().fetchIvrs(db, settings.smartflo_token, force);
}

export async function enrollVoiceBroadcastLeads(
  campaignId: string,
  options: EnrollOptions
): Promise<EnrollResult> {
  return enrollLeads(getDatabase(), getCrmAdapter(), campaignId, options);
}
