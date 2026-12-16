import {
  claimNextPendingLead,
  getVbCampaign,
  getVbSettings,
  listVbCampaigns,
  resetMissedVbLeads,
  resetStuckVbLeads,
  syncVbCampaignCounters,
  updateVbCampaign,
  updateVbCampaignStatus,
  updateVbLead,
} from "./schema";
import { SmartfloClient, type SmartfloCdrRecord } from "./smartfloClient";
import type {
  ChannelSlot,
  TrunkStatus,
  VbCallStatus,
  VbCampaign,
  VbCampaignStatus,
  VoiceBroadcastAdapter,
  VoiceBroadcastDb,
} from "./types";

const DEFAULT_TRUNK_CAPACITY = 15;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyCdrOutcome(cdr: SmartfloCdrRecord | null): {
  status: VbCallStatus;
  duration: number;
  dtmf: string | null;
  callId: string | null;
  recordingUrl: string | null;
  hangupCause: string | null;
  errorMessage: string | null;
} {
  if (!cdr) {
    return {
      status: "no_answer",
      duration: 0,
      dtmf: null,
      callId: null,
      recordingUrl: null,
      hangupCause: null,
      errorMessage: "No CDR returned / Unanswered",
    };
  }

  const callId = cdr.call_id || null;
  const dtmf = cdr.dtmf;
  const answeredSec = Number(cdr.answered_seconds || 0);
  const rawDuration = Number(cdr.duration || 0);
  const totalDur = Number(cdr.total_call_duration || rawDuration);
  const rawStatus = (cdr.status || "").toLowerCase();
  const description = (cdr.description || "").toLowerCase();
  const detailedDesc = (cdr.detailed_description || "").toLowerCase();
  const hangupCause = String(cdr.hangup_cause || "");
  const hangupLower = hangupCause.toLowerCase();

  let isAnswered = false;
  if (dtmf !== null) {
    isAnswered = true;
  } else if (answeredSec > 0) {
    isAnswered = true;
  } else if (rawStatus.includes("answer") || rawStatus.includes("connected")) {
    isAnswered = true;
  } else if (
    !rawStatus.includes("missed") &&
    !rawStatus.includes("fail") &&
    rawDuration >= 3 &&
    !description.includes("missed") &&
    !["no answer", "call rejected", "user busy"].includes(hangupLower)
  ) {
    // Only fall back to call_duration when Smartflo did not mark the CDR as missed/failed
    isAnswered = true;
  }

  if (isAnswered) {
    const duration = answeredSec > 0 ? answeredSec : rawDuration > 0 ? rawDuration : totalDur;
    return {
      status: "completed",
      duration,
      dtmf,
      callId,
      recordingUrl: cdr.recording_url,
      hangupCause: hangupCause || null,
      errorMessage: null,
    };
  }

  let status: VbCallStatus = "no_answer";
  if (hangupLower.includes("no answer") || hangupLower.includes("no user response")) {
    status = "no_answer";
  } else if (hangupLower.includes("rejected")) {
    status = "rejected";
  } else if (hangupLower.includes("busy")) {
    status = "busy";
  } else if (
    hangupLower.includes("unallocated") ||
    hangupLower.includes("interworking") ||
    hangupLower.includes("out of service")
  ) {
    status = "unreachable";
  } else if (hangupLower.includes("invalid")) {
    status = "invalid_number";
  } else if (hangupLower.includes("normal clearing")) {
    status = "quick_hangup";
  }

  return {
    status,
    duration: 0,
    dtmf,
    callId,
    recordingUrl: cdr.recording_url,
    hangupCause: hangupCause || null,
    errorMessage: hangupCause ? `Hangup: ${hangupCause}` : "Unanswered",
  };
}

export class CampaignRunner {
  public readonly campaignId: string;
  public campaignData: VbCampaign;
  public concurrency: number;
  public status: VbCampaignStatus;
  public channelSlots: ChannelSlot[];

  private didIndex = 0;
  private isPaused = false;
  private pauseWaiters: Array<() => void> = [];
  private workerPromises: Map<number, Promise<void>> = new Map();
  private poolRunning = false;
  private stopRequested = false;

  constructor(
    private readonly engine: MultiCampaignEngine,
    private readonly db: VoiceBroadcastDb,
    private readonly adapter: VoiceBroadcastAdapter,
    private readonly smartflo: SmartfloClient,
    campaignData: VbCampaign
  ) {
    this.campaignId = campaignData.id;
    this.campaignData = campaignData;
    const cap = this.engine.getTrunkCapacity();
    this.concurrency = Math.min(cap, Math.max(1, campaignData.concurrency || 5));
    this.status = campaignData.status || "idle";
    this.channelSlots = Array.from({ length: this.concurrency }, (_, idx) =>
      this.createEmptySlot(idx + 1)
    );
  }

  private createEmptySlot(channelId: number): ChannelSlot {
    return {
      channel_id: channelId,
      state: "idle",
      phone_number: null,
      name: null,
      did: null,
      duration: 0,
      dtmf: null,
      started_at: null,
    };
  }

  public getNextDid(): string {
    if (this.campaignData.did_mode === "single" && this.campaignData.single_did) {
      return this.campaignData.single_did;
    }
    const settings = getVbSettings(this.db);
    const dids = settings.active_dids;
    if (dids.length === 0) {
      return this.campaignData.single_did || settings.single_did || "";
    }
    const did = dids[this.didIndex % dids.length];
    this.didIndex += 1;
    return did;
  }

  public setConcurrency(newConcurrency: number): void {
    const cap = this.engine.getTrunkCapacity();
    const target = Math.min(cap, Math.max(1, Math.floor(newConcurrency)));
    this.concurrency = target;
    const existing = new Map(this.channelSlots.map((s) => [s.channel_id, s]));
    const nextSlots: ChannelSlot[] = [];
    for (let i = 1; i <= target; i++) {
      nextSlots.push(existing.get(i) ?? this.createEmptySlot(i));
    }
    this.channelSlots = nextSlots;
    this.campaignData =
      updateVbCampaign(this.db, this.campaignId, { concurrency: target }) ?? this.campaignData;

    if (this.status === "running" && this.poolRunning) {
      this.ensureWorkers();
    }
  }

  public getSlots(): ChannelSlot[] {
    const nowSec = Date.now() / 1000;
    for (const slot of this.channelSlots) {
      if (
        (slot.state === "dialing" || slot.state === "ringing" || slot.state === "connected") &&
        slot.started_at
      ) {
        slot.duration = Math.max(0, Math.floor(nowSec - slot.started_at));
      }
    }
    return this.channelSlots;
  }

  private resetSlots(): void {
    this.channelSlots = this.channelSlots.map((s) => ({
      ...this.createEmptySlot(s.channel_id),
      last_status: s.last_status,
      last_phone: s.last_phone,
      last_duration: s.last_duration,
    }));
  }

  private async waitIfPaused(): Promise<void> {
    if (!this.isPaused) return;
    await new Promise<void>((resolve) => {
      this.pauseWaiters.push(resolve);
    });
  }

  private wakePausedWaiters(): void {
    const waiters = this.pauseWaiters.splice(0);
    for (const w of waiters) w();
  }

  public start(): void {
    const latest = getVbCampaign(this.db, this.campaignId);
    if (latest) this.campaignData = latest;

    if (this.poolRunning && this.status === "running") {
      return;
    }
    if (this.poolRunning && this.status === "paused") {
      this.resume();
      return;
    }

    this.stopRequested = false;
    this.isPaused = false;
    this.status = "running";
    updateVbCampaignStatus(this.db, this.campaignId, "running");
    this.wakePausedWaiters();

    if (!this.poolRunning) {
      this.poolRunning = true;
      void this.runPool();
    }
  }

  public pause(): void {
    if (this.status === "running") {
      this.status = "paused";
      this.isPaused = true;
      updateVbCampaignStatus(this.db, this.campaignId, "paused");
    }
  }

  public resume(): void {
    if (this.poolRunning) {
      this.status = "running";
      this.isPaused = false;
      updateVbCampaignStatus(this.db, this.campaignId, "running");
      this.wakePausedWaiters();
    } else {
      this.start();
    }
  }

  public stop(): void {
    this.stopRequested = true;
    this.isPaused = false;
    this.status = "stopped";
    updateVbCampaignStatus(this.db, this.campaignId, "stopped");
    resetStuckVbLeads(this.db, this.campaignId);
    this.wakePausedWaiters();
    this.resetSlots();
  }

  private ensureWorkers(): void {
    for (let i = 1; i <= this.concurrency; i++) {
      if (!this.workerPromises.has(i)) {
        const p = this.runChannelWorker(i).finally(() => {
          this.workerPromises.delete(i);
        });
        this.workerPromises.set(i, p);
      }
    }
  }

  private isStopped(): boolean {
    return this.stopRequested || this.status === "stopped";
  }

  private async runPool(): Promise<void> {
    try {
      resetStuckVbLeads(this.db, this.campaignId);
      this.ensureWorkers();

      while (!this.isStopped() && (this.status === "running" || this.status === "paused")) {
        await this.waitIfPaused();
        if (this.isStopped()) break;

        this.ensureWorkers();

        // Check if all pending & in-flight work is finished
        const activeSlots = this.channelSlots.filter((s) => s.state !== "idle").length;
        if (activeSlots === 0) {
          const pendingRow = this.db
            .prepare(
              "SELECT id FROM vb_campaign_leads WHERE campaign_id = ? AND status = 'pending' LIMIT 1"
            )
            .get(this.campaignId);
          if (!pendingRow) {
            break;
          }
        }

        await sleep(500);
      }

      // Wait briefly for in-flight workers to wind down
      this.stopRequested = true;
      this.wakePausedWaiters();
      await Promise.allSettled(Array.from(this.workerPromises.values()));
    } finally {
      this.poolRunning = false;
      this.resetSlots();

      if (this.status !== "stopped") {
        this.status = "completed";
        updateVbCampaignStatus(this.db, this.campaignId, "completed");
        this.adapter.publishRealtimeEvent("campaign_completed", {
          campaign_id: this.campaignId,
        });
      }

      syncVbCampaignCounters(this.db, this.campaignId);
      this.engine.rebalanceChannels();
    }
  }

  private async runChannelWorker(channelId: number): Promise<void> {
    while (!this.stopRequested && this.status !== "stopped") {
      await this.waitIfPaused();
      if (this.stopRequested || this.status !== "running") {
        await sleep(250);
        continue;
      }

      if (channelId > this.concurrency) {
        const s = this.channelSlots[channelId - 1];
        if (s) s.state = "idle";
        break;
      }

      const slot = this.channelSlots[channelId - 1];
      if (!slot) break;

      const did = this.getNextDid();
      const lead = claimNextPendingLead(this.db, this.campaignId, did);
      if (!lead) {
        await sleep(600);
        continue;
      }

      const phone = lead.phone_number;

      // Dial collision guard: if another channel is already dialing this phone, release lead back to pending
      if (this.engine.activeDialingPhones.has(phone)) {
        updateVbLead(this.db, lead.id, { status: "pending", dialed_at: null });
        await sleep(1000);
        continue;
      }

      this.engine.activeDialingPhones.add(phone);

      try {
        slot.state = "dialing";
        slot.phone_number = phone;
        slot.name = lead.name;
        slot.did = did;
        slot.duration = 0;
        slot.dtmf = null;
        slot.started_at = Date.now() / 1000;

        this.adapter.publishRealtimeEvent("slot_change", {
          campaign_id: this.campaignId,
          slot: { ...slot },
          lead_id: lead.id,
          status: "dialing",
        });

        const settings = getVbSettings(this.db);
        const campApiKey = this.campaignData.api_key || settings.smartflo_api_key;
        const maxAttempts = 3;
        let callRes = null;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          callRes = await this.engine.originateWithStagger(() =>
            this.smartflo.initiateCall(settings, {
              customerNumber: phone,
              callerId: did,
              apiKey: campApiKey,
              callTimeout: settings.call_timeout,
            })
          );

          if (callRes.success) break;

          const msgLower = (callRes.message || "").toLowerCase();
          const retryable =
            [429, 500, 502, 503, 504].includes(callRes.statusCode) ||
            msgLower.includes("too many requests") ||
            msgLower.includes("timeout") ||
            msgLower.includes("abort") ||
            msgLower.includes("network");

          if (retryable && attempt < maxAttempts && !this.stopRequested) {
            await sleep(attempt * 1500);
          } else {
            break;
          }
        }

        if (!callRes || !callRes.success) {
          const errMsg = callRes?.message || "Call originate rejected";
          const completedAt = new Date().toISOString();
          updateVbLead(this.db, lead.id, {
            status: "failed",
            error_message: errMsg,
            completed_at: completedAt,
          });
          syncVbCampaignCounters(this.db, this.campaignId);

          await this.recordOutcomeToCrm(lead.crm_lead_id, phone, {
            status: "failed",
            durationSec: 0,
            dtmf: null,
            didUsed: did,
            callId: null,
            refId: null,
            recordingUrl: null,
            hangupCause: errMsg,
            dialedAt: lead.dialed_at,
            completedAt,
          });

          slot.last_status = "failed";
          slot.last_phone = phone;
          slot.last_duration = 0;
          this.clearSlot(slot);

          this.adapter.publishRealtimeEvent("lead_completed", {
            campaign_id: this.campaignId,
            lead_id: lead.id,
            status: "failed",
            duration: 0,
            dtmf: null,
          });
        } else {
          const refId = callRes.refId;
          const dialedAtMs = Date.now();
          slot.state = "ringing";
          updateVbLead(this.db, lead.id, { ref_id: refId, status: "ringing" });

          this.adapter.publishRealtimeEvent("slot_change", {
            campaign_id: this.campaignId,
            slot: { ...slot },
            lead_id: lead.id,
            status: "ringing",
          });

          // Configurable CDR poll window (default bounded between 90s and 300s based on call_timeout)
          const pollWindowSec = Math.max(90, Math.min(settings.call_timeout || 1800, 300));
          const maxPolls = Math.ceil(pollWindowSec / 2);
          let cdrRecord: SmartfloCdrRecord | null = null;

          for (let p = 0; p < maxPolls; p++) {
            await sleep(2000);
            await this.waitIfPaused();
            if (this.isStopped()) break;

            if (slot.started_at) {
              slot.duration = Math.max(0, Math.floor(Date.now() / 1000 - slot.started_at));
              if (slot.duration >= 22 && slot.state === "ringing") {
                slot.state = "connected";
                updateVbLead(this.db, lead.id, { status: "connected" });
                this.adapter.publishRealtimeEvent("slot_change", {
                  campaign_id: this.campaignId,
                  slot: { ...slot },
                  lead_id: lead.id,
                  status: "connected",
                });
              } else {
                this.adapter.publishRealtimeEvent("slot_tick", {
                  campaign_id: this.campaignId,
                  channel_id: slot.channel_id,
                  duration: slot.duration,
                });
              }
            }

            const cdr = await this.smartflo.fetchLatestCdrForNumber(
              settings.smartflo_token,
              phone,
              refId,
              dialedAtMs
            );
            if (cdr && cdr.call_id) {
              cdrRecord = cdr;
              break;
            }
          }

          if (this.stopRequested && !cdrRecord) {
            // Interrupted during graceful drain: leave lead reset to pending by stop()
            this.clearSlot(slot);
            break;
          }

          const outcome = classifyCdrOutcome(cdrRecord);
          const completedAt = new Date().toISOString();

          updateVbLead(this.db, lead.id, {
            status: outcome.status,
            dtmf: outcome.dtmf,
            duration: outcome.duration,
            call_id: outcome.callId,
            did_used: did,
            recording_url: outcome.recordingUrl,
            hangup_cause: outcome.hangupCause,
            error_message: outcome.errorMessage,
            completed_at: completedAt,
          });
          syncVbCampaignCounters(this.db, this.campaignId);

          const resolvedCrmId = await this.recordOutcomeToCrm(lead.crm_lead_id, phone, {
            status: outcome.status,
            durationSec: outcome.duration,
            dtmf: outcome.dtmf,
            didUsed: did,
            callId: outcome.callId,
            refId,
            recordingUrl: outcome.recordingUrl,
            hangupCause: outcome.hangupCause,
            dialedAt: lead.dialed_at,
            completedAt,
          });
          if (resolvedCrmId !== null && lead.crm_lead_id === null) {
            updateVbLead(this.db, lead.id, { crm_lead_id: resolvedCrmId });
          }

          slot.last_status = outcome.status;
          slot.last_phone = phone;
          slot.last_duration = outcome.duration;
          this.clearSlot(slot);

          this.adapter.publishRealtimeEvent("lead_completed", {
            campaign_id: this.campaignId,
            lead_id: lead.id,
            status: outcome.status,
            duration: outcome.duration,
            dtmf: outcome.dtmf,
            call_id: outcome.callId,
            did,
          });
          this.adapter.publishRealtimeEvent("slot_change", {
            campaign_id: this.campaignId,
            slot: { ...slot },
          });
        }

        const pacing = Math.min(60, Math.max(0, this.campaignData.inter_call_delay || 0));
        if (pacing > 0 && !this.isStopped()) {
          const hasMore = this.db
            .prepare("SELECT id FROM vb_campaign_leads WHERE campaign_id = ? AND status = 'pending' LIMIT 1")
            .get(this.campaignId);
          if (hasMore) {
            const endAt = Date.now() + pacing * 1000;
            while (Date.now() < endAt && !this.isStopped()) {
              await sleep(Math.min(250, Math.max(0, endAt - Date.now())));
            }
          }
        }
      } catch (err) {
        console.error(`[CampaignRunner-${this.campaignId}] Worker-${channelId} error:`, err);
        this.clearSlot(slot);
        await sleep(1000);
      } finally {
        this.engine.activeDialingPhones.delete(phone);
      }
    }
  }

  private clearSlot(slot: ChannelSlot): void {
    slot.state = "idle";
    slot.phone_number = null;
    slot.name = null;
    slot.did = null;
    slot.duration = 0;
    slot.dtmf = null;
    slot.started_at = null;
  }

  private async recordOutcomeToCrm(
    existingCrmLeadId: number | null,
    phoneNumber: string,
    details: {
      status: VbCallStatus;
      durationSec: number;
      dtmf: string | null;
      didUsed: string | null;
      callId: string | null;
      refId: string | null;
      recordingUrl: string | null;
      hangupCause: string | null;
      dialedAt: string | null;
      completedAt: string;
    }
  ): Promise<number | null> {
    try {
      let crmLeadId = existingCrmLeadId;
      if (crmLeadId === null) {
        const resolved = await this.adapter.resolveLeadByPhone(phoneNumber);
        if (resolved) {
          crmLeadId = resolved.crmLeadId;
        }
      }
      if (crmLeadId === null) return null;

      await this.adapter.recordCallActivity({
        crmLeadId,
        campaignId: this.campaignId,
        campaignName: this.campaignData.name,
        ivrName: this.campaignData.ivr_name,
        phoneNumber,
        ...details,
      });
      return crmLeadId;
    } catch (err) {
      console.error("[VoiceBroadcast] Failed to record CRM call activity:", err);
      return existingCrmLeadId;
    }
  }
}

export class MultiCampaignEngine {
  public readonly runners: Map<string, CampaignRunner> = new Map();
  public readonly activeDialingPhones: Set<string> = new Set();

  private originateTail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly db: VoiceBroadcastDb,
    private readonly adapter: VoiceBroadcastAdapter,
    private readonly smartflo: SmartfloClient
  ) {
    this.recoverStaleRuns();
    this.registerSignalHooks();
  }

  public getTrunkCapacity(): number {
    return getVbSettings(this.db).trunk_capacity || DEFAULT_TRUNK_CAPACITY;
  }

  /**
   * Serializes Smartflo originate calls with a 250ms stagger across all channels.
   */
  public originateWithStagger<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.originateTail.then(async () => {
      try {
        return await fn();
      } finally {
        await sleep(250);
      }
    });
    this.originateTail = run.catch(() => undefined);
    return run;
  }

  private recoverStaleRuns(): void {
    const g = globalThis as unknown as { __vbRecovered?: boolean };
    if (g.__vbRecovered) return;
    g.__vbRecovered = true;

    try {
      resetStuckVbLeads(this.db);
      const stale = this.db
        .prepare("SELECT id FROM vb_campaigns WHERE status = 'running'")
        .all() as { id: string }[];
      for (const c of stale) {
        updateVbCampaignStatus(this.db, c.id, "paused");
        syncVbCampaignCounters(this.db, c.id);
      }
    } catch (err) {
      console.warn("[VoiceBroadcast] Boot stale-run recovery warning:", err);
    }
  }

  private registerSignalHooks(): void {
    const g = globalThis as unknown as { __vbSignalHooksRegistered?: boolean };
    if (g.__vbSignalHooksRegistered) return;
    g.__vbSignalHooksRegistered = true;

    const drain = () => {
      for (const runner of this.runners.values()) {
        if (runner.status === "running" || runner.status === "paused") {
          runner.stop();
        }
      }
    };

    try {
      process.once("SIGTERM", drain);
      process.once("SIGINT", drain);
    } catch {
      // Ignore in restricted runtimes
    }
  }

  public getRunner(campaignId: string): CampaignRunner {
    const existing = this.runners.get(campaignId);
    if (existing) return existing;

    const campData = getVbCampaign(this.db, campaignId);
    if (!campData) {
      throw new Error(`Campaign ${campaignId} not found`);
    }
    const runner = new CampaignRunner(this, this.db, this.adapter, this.smartflo, campData);
    this.runners.set(campaignId, runner);
    return runner;
  }

  public getTotalActiveChannels(): number {
    let total = 0;
    for (const r of this.runners.values()) {
      if (r.status === "running") total += r.concurrency;
    }
    return total;
  }

  public calculateFairAllocation(runningRunners: CampaignRunner[]): Record<string, number> {
    const cap = this.getTrunkCapacity();
    if (runningRunners.length === 0) return {};
    if (runningRunners.length === 1) {
      const r = runningRunners[0];
      const demanded = r.campaignData.concurrency || cap;
      return { [r.campaignId]: Math.min(cap, Math.max(1, demanded)) };
    }

    const demands: Record<string, number> = {};
    for (const r of runningRunners) {
      demands[r.campaignId] = Math.max(1, r.campaignData.concurrency || 5);
    }

    const allocation: Record<string, number> = {};
    for (const r of runningRunners) {
      allocation[r.campaignId] = 1;
    }
    let remaining = Math.max(0, cap - runningRunners.length);

    while (remaining > 0) {
      let eligible = runningRunners
        .map((r) => r.campaignId)
        .filter((cid) => allocation[cid] < demands[cid]);
      if (eligible.length === 0) {
        eligible = runningRunners
          .map((r) => r.campaignId)
          .filter((cid) => allocation[cid] < cap);
        if (eligible.length === 0) break;
      }
      for (const cid of eligible) {
        if (remaining <= 0) break;
        allocation[cid] += 1;
        remaining -= 1;
      }
    }
    return allocation;
  }

  public rebalanceChannels(): void {
    const running = Array.from(this.runners.values()).filter((r) => r.status === "running");
    if (running.length > 0) {
      const allocations = this.calculateFairAllocation(running);
      for (const r of running) {
        const target = allocations[r.campaignId] ?? r.concurrency;
        if (target !== r.concurrency) {
          r.setConcurrency(target);
        }
      }
    }
    this.adapter.publishRealtimeEvent("trunk_status", {
      trunk_status: this.getTrunkStatus(),
    });
  }

  public startCampaign(campaignId: string): {
    success: boolean;
    status: VbCampaignStatus;
    allocated_channels: number;
    message: string;
  } {
    const settings = getVbSettings(this.db);
    if (!settings.is_enabled) {
      throw new Error("Voice Broadcast is disabled in settings");
    }
    if (!settings.smartflo_token) {
      throw new Error("Smartflo API token is not configured");
    }

    const runner = this.getRunner(campaignId);
    runner.start();
    this.rebalanceChannels();

    return {
      success: true,
      status: runner.status,
      allocated_channels: runner.concurrency,
      message: `Campaign started with ${runner.concurrency} allocated channels.`,
    };
  }

  public pauseCampaign(campaignId: string): { success: boolean; status: VbCampaignStatus } {
    const runner = this.getRunner(campaignId);
    runner.pause();
    this.rebalanceChannels();
    return { success: true, status: runner.status };
  }

  public resumeCampaign(campaignId: string): {
    success: boolean;
    status: VbCampaignStatus;
    allocated_channels: number;
  } {
    const runner = this.getRunner(campaignId);
    runner.resume();
    this.rebalanceChannels();
    return {
      success: true,
      status: runner.status,
      allocated_channels: runner.concurrency,
    };
  }

  public stopCampaign(campaignId: string): { success: boolean; status: VbCampaignStatus } {
    const runner = this.getRunner(campaignId);
    runner.stop();
    this.rebalanceChannels();
    return { success: true, status: runner.status };
  }

  public retryMissed(campaignId: string): { success: boolean; reset_count: number } {
    const resetCount = resetMissedVbLeads(this.db, campaignId);
    if (resetCount > 0) {
      this.startCampaign(campaignId);
    }
    return { success: true, reset_count: resetCount };
  }

  public removeRunner(campaignId: string): void {
    const runner = this.runners.get(campaignId);
    if (runner) {
      runner.stop();
      this.runners.delete(campaignId);
      this.rebalanceChannels();
    }
  }

  public getTrunkStatus(): TrunkStatus {
    const totalCapacity = this.getTrunkCapacity();
    const activeChannels = this.getTotalActiveChannels();
    const campaigns = listVbCampaigns(this.db);
    const runningCount = Array.from(this.runners.values()).filter(
      (r) => r.status === "running"
    ).length;

    const slotsByCampaign: Record<string, ChannelSlot[]> = {};
    for (const [cid, runner] of this.runners.entries()) {
      if (runner.status === "running" || runner.status === "paused") {
        slotsByCampaign[cid] = runner.getSlots().map((s) => ({ ...s }));
      }
    }

    return {
      total_capacity: totalCapacity,
      active_channels: activeChannels,
      available_channels: Math.max(0, totalCapacity - activeChannels),
      running_campaigns_count: runningCount,
      campaigns,
      slots_by_campaign: slotsByCampaign,
    };
  }
}

export function getOrCreateVoiceBroadcastEngine(
  db: VoiceBroadcastDb,
  adapter: VoiceBroadcastAdapter,
  smartflo: SmartfloClient
): MultiCampaignEngine {
  const g = globalThis as unknown as {
    __dreamdeskVoiceBroadcast?: MultiCampaignEngine;
  };
  if (!g.__dreamdeskVoiceBroadcast) {
    g.__dreamdeskVoiceBroadcast = new MultiCampaignEngine(db, adapter, smartflo);
  }
  return g.__dreamdeskVoiceBroadcast;
}
