import { getCachedIvrs, upsertCachedIvrs } from "./schema";
import type { VbCachedIvr, VbSettings, VoiceBroadcastDb } from "./types";

const SMARTFLO_BASE_URL = "https://api-smartflo.tatateleservices.com";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export interface SmartfloInitiateResult {
  statusCode: number;
  success: boolean;
  message: string;
  refId: string;
  didUsed: string;
}

export interface SmartfloCdrRecord {
  call_id: string;
  ref_id: string | null;
  status: string;
  description: string;
  detailed_description: string;
  dtmf: string | null;
  duration: number;
  answered_seconds: number;
  total_call_duration: number;
  hangup_cause: string;
  date_time: string;
  timestamp_ms: number | null;
  uuid: string | null;
  did_number: string | null;
  recording_url: string | null;
  call_flow: unknown[];
}

/**
 * Strips leading '+' and non-digit characters for Smartflo /v1/click_to_call_support compatibility.
 */
export function stripPlusForSmartflo(phone: string): string {
  return String(phone || "").replace(/[^0-9]/g, "");
}

function formatIstDateTime(epochMs: number): string {
  const ist = new Date(epochMs + IST_OFFSET_MS);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mi = String(ist.getUTCMinutes()).padStart(2, "0");
  const ss = String(ist.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

function parseIstDateTimeMs(dateStr?: unknown, timeStr?: unknown): number | null {
  const d = String(dateStr || "").trim();
  const t = String(timeStr || "").trim();
  if (!d || !t) return null;
  const isoCandidate = `${d}T${t}+05:30`;
  const parsed = Date.parse(isoCandidate);
  return Number.isFinite(parsed) ? parsed : null;
}

export class SmartfloClient {
  private cachedCdrs: Record<string, unknown>[] = [];
  private lastCdrFetchMs = 0;
  private pendingCdrFetch: Promise<Record<string, unknown>[]> | null = null;
  private lastIvrSyncMs = 0;
  private lastIvrSyncError: string | null = null;

  private getHeaders(token: string): Record<string, string> {
    return {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    };
  }

  async initiateCall(
    settings: Pick<VbSettings, "smartflo_token" | "smartflo_api_key" | "single_did" | "customer_ring_timeout" | "call_timeout">,
    params: {
      customerNumber: string;
      callerId?: string;
      apiKey?: string;
      callTimeout?: number;
    }
  ): Promise<SmartfloInitiateResult> {
    const selectedDid = stripPlusForSmartflo(params.callerId || settings.single_did);
    const selectedApiKey = (params.apiKey || settings.smartflo_api_key || "").trim();
    const actualCallTimeout = params.callTimeout || settings.call_timeout || 1800;
    const customerDigits = stripPlusForSmartflo(params.customerNumber);

    if (!settings.smartflo_token) {
      return {
        statusCode: 400,
        success: false,
        message: "Smartflo API token is not configured",
        refId: "",
        didUsed: selectedDid,
      };
    }

    if (!selectedApiKey) {
      return {
        statusCode: 400,
        success: false,
        message: "Smartflo IVR API key is not configured",
        refId: "",
        didUsed: selectedDid,
      };
    }

    const url = `${SMARTFLO_BASE_URL}/v1/click_to_call_support`;
    const payload = {
      customer_number: customerDigits,
      api_key: selectedApiKey,
      caller_id: selectedDid,
      async: 1,
      customer_ring_timeout: settings.customer_ring_timeout || 30,
      call_timeout: actualCallTimeout,
    };

    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(settings.smartflo_token),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });

      const rawText = await resp.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        data = { message: rawText.slice(0, 200) || `HTTP ${resp.status}` };
      }

      const success = resp.status === 200 && Boolean(data.success);
      const message = String(data.message || rawText.slice(0, 200) || `HTTP ${resp.status}`);
      return {
        statusCode: resp.status,
        success,
        message,
        refId: String(data.ref_id || ""),
        didUsed: selectedDid,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        statusCode: 500,
        success: false,
        message: msg,
        refId: "",
        didUsed: selectedDid,
      };
    }
  }

  /**
   * Fetches recent CDRs with a 1.2s shared in-memory cache + in-flight coalescing.
   * Serves stale cache gracefully on HTTP 429.
   */
  private async getRecentCdrs(token: string): Promise<Record<string, unknown>[]> {
    if (!token) return [];
    const now = Date.now();
    if (this.cachedCdrs.length > 0 && now - this.lastCdrFetchMs < 1200) {
      return this.cachedCdrs;
    }

    if (this.pendingCdrFetch) {
      return this.pendingCdrFetch;
    }

    this.pendingCdrFetch = (async () => {
      try {
        const currentMs = Date.now();
        const fromDate = formatIstDateTime(currentMs - 45 * 60 * 1000);
        const toDate = formatIstDateTime(currentMs + 60 * 60 * 1000);
        const qs = new URLSearchParams({
          from_date: fromDate,
          to_date: toDate,
          limit: "100",
        });
        const url = `${SMARTFLO_BASE_URL}/v1/call/records?${qs.toString()}`;

        const resp = await fetch(url, {
          method: "GET",
          headers: this.getHeaders(token),
          signal: AbortSignal.timeout(10000),
        });

        if (resp.status === 200) {
          const json = (await resp.json()) as { results?: Record<string, unknown>[] };
          if (Array.isArray(json.results)) {
            this.cachedCdrs = json.results;
            this.lastCdrFetchMs = Date.now();
          }
        } else if (resp.status === 429) {
          // Rate limited: serve stale cache gracefully
        }
      } catch (err) {
        console.warn("[SmartfloClient] CDR fetch error:", err);
      } finally {
        this.pendingCdrFetch = null;
      }
      return this.cachedCdrs;
    })();

    return this.pendingCdrFetch;
  }

  async fetchLatestCdrForNumber(
    token: string,
    customerNumber: string,
    refId?: string | null,
    dialedAtMs?: number | null
  ): Promise<SmartfloCdrRecord | null> {
    const results = await this.getRecentCdrs(token);
    if (!results || results.length === 0) return null;

    // 1. Exact ref_id matching (highest precision)
    const targetRef = refId ? String(refId).trim() : "";
    if (targetRef) {
      for (const call of results) {
        const callRef = String(call.ref_id || "").trim();
        if (callRef && callRef === targetRef) {
          return this.formatCdr(call);
        }
      }
    }

    // 2. Timestamp-guarded 10-digit fallback (>= dialedAtMs - 10000)
    const digits = stripPlusForSmartflo(customerNumber);
    const cleanTarget = digits.slice(-10);
    if (!cleanTarget || cleanTarget.length < 10) return null;

    for (const call of results) {
      const clientNum = stripPlusForSmartflo(String(call.client_number || ""));
      if (!clientNum.includes(cleanTarget)) continue;

      if (dialedAtMs && Number.isFinite(dialedAtMs)) {
        const cdrTs = parseIstDateTimeMs(call.date, call.time);
        if (cdrTs !== null && cdrTs < dialedAtMs - 10000) {
          continue;
        }
      }
      return this.formatCdr(call);
    }

    return null;
  }

  private formatCdr(call: Record<string, unknown>): SmartfloCdrRecord {
    const rawRecording =
      call.recording_url ??
      call.aws_call_recording_identifier ??
      call.recording ??
      null;
    const recordingUrl =
      typeof rawRecording === "string" && rawRecording.trim().startsWith("http")
        ? rawRecording.trim()
        : null;

    const rawDtmf = call.dtmf_input;
    const dtmf =
      rawDtmf !== null &&
      rawDtmf !== undefined &&
      String(rawDtmf).trim() !== "" &&
      String(rawDtmf).trim().toLowerCase() !== "none"
        ? String(rawDtmf).trim()
        : null;

    return {
      call_id: String(call.call_id || ""),
      ref_id: call.ref_id ? String(call.ref_id) : null,
      status: String(call.status || ""),
      description: String(call.description || ""),
      detailed_description: String(call.detailed_description || ""),
      dtmf,
      duration: Number(call.call_duration || 0),
      answered_seconds: Number(call.answered_seconds || 0),
      total_call_duration: Number(call.total_call_duration || call.call_duration || 0),
      hangup_cause: String(call.hangup_cause || ""),
      date_time: `${String(call.date || "")} ${String(call.time || "")}`.trim(),
      timestamp_ms: parseIstDateTimeMs(call.date, call.time),
      uuid: call.uuid ? String(call.uuid) : null,
      did_number: call.did_number ? String(call.did_number) : null,
      recording_url: recordingUrl,
      call_flow: Array.isArray(call.call_flow) ? call.call_flow : [],
    };
  }

  getLastIvrSyncError(): string | null {
    return this.lastIvrSyncError;
  }

  async fetchIvrs(
    db: VoiceBroadcastDb,
    token: string,
    force = false
  ): Promise<{ ivrs: VbCachedIvr[]; synced: boolean; error: string | null }> {
    const now = Date.now();
    if (!force && now - this.lastIvrSyncMs < 60_000) {
      return { ivrs: getCachedIvrs(db), synced: false, error: this.lastIvrSyncError };
    }

    if (!token) {
      this.lastIvrSyncError = "Smartflo API token is not configured";
      return { ivrs: getCachedIvrs(db), synced: false, error: this.lastIvrSyncError };
    }

    this.lastIvrSyncMs = now;
    try {
      const resp = await fetch(`${SMARTFLO_BASE_URL}/v1/ivrs`, {
        method: "GET",
        headers: this.getHeaders(token),
        signal: AbortSignal.timeout(10000),
      });

      if (resp.status === 200) {
        const json = (await resp.json()) as {
          ivrs?: Array<{
            id: number | string;
            name?: string;
            description?: string;
            recording?: string;
            timeout?: number;
            default_api_key?: string;
          }>;
        };
        const ivrs = Array.isArray(json.ivrs) ? json.ivrs : [];
        this.lastIvrSyncError = null;
        if (ivrs.length > 0) {
          const cached = upsertCachedIvrs(db, ivrs);
          return { ivrs: cached, synced: true, error: null };
        }
        return { ivrs: getCachedIvrs(db), synced: true, error: null };
      }

      const txt = await resp.text();
      this.lastIvrSyncError = `Smartflo API HTTP ${resp.status}: ${txt.slice(0, 120)}`;
    } catch (err) {
      this.lastIvrSyncError = err instanceof Error ? err.message : String(err);
    }

    return { ivrs: getCachedIvrs(db), synced: false, error: this.lastIvrSyncError };
  }
}
