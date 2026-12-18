import type {
  AnalyticsReportParams,
  CallFilterRule,
  CustomCallingRecency,
  UserScope,
} from "@/types/crm";

/**
 * Shared Call Sync & IST (+05:30) date/direction helpers used across
 * CallSyncService, LeadsService, and DailyOpsService.
 */

export const MIN_CONNECTED_SEC = 5;
export const IST_OFFSET_MS = 5.5 * 3600 * 1000;

export type CallDirection = "outbound" | "inbound" | "missed" | "rejected";

export interface IstTodayBounds {
  dateStr: string;
  startUtcIso: string;
  endUtcIso: string;
}

export interface IstDateRange {
  startUtcIso: string | null;
  endUtcIso: string | null;
  startIstDate: string | null;
  endIstDate: string | null;
}

/**
 * Mutually exclusive SQL CASE expression classifying callsync_logs (alias `cs`)
 * into 'rejected' | 'missed' | 'inbound' | 'outbound' with zero overlap.
 */
export const SQL_CALL_DIRECTION_CASE = `CASE
  WHEN LOWER(TRIM(COALESCE(cs.call_type, 'outgoing'))) IN ('rejected', 'declined', 'blocked')
    OR LOWER(TRIM(COALESCE(cs.call_type, 'outgoing'))) LIKE '%reject%' THEN 'rejected'
  WHEN LOWER(TRIM(COALESCE(cs.call_type, 'outgoing'))) IN ('missed')
    OR LOWER(TRIM(COALESCE(cs.call_type, 'outgoing'))) LIKE '%miss%' THEN 'missed'
  WHEN LOWER(TRIM(COALESCE(cs.call_type, 'outgoing'))) IN ('incoming', 'inbound', 'in')
    OR LOWER(TRIM(COALESCE(cs.call_type, 'outgoing'))) LIKE '%incoming%'
    OR LOWER(TRIM(COALESCE(cs.call_type, 'outgoing'))) LIKE '%inbound%' THEN 'inbound'
  ELSE 'outbound'
END`;

/**
 * TypeScript counterpart of SQL_CALL_DIRECTION_CASE for in-memory classification.
 */
export function classifyCallDirection(callType?: string | null): CallDirection {
  const ct = String(callType ?? "outgoing").trim().toLowerCase();
  if (ct === "rejected" || ct === "declined" || ct === "blocked" || ct.includes("reject")) {
    return "rejected";
  }
  if (ct === "missed" || ct.includes("miss")) {
    return "missed";
  }
  if (ct === "incoming" || ct === "inbound" || ct === "in" || ct.includes("incoming") || ct.includes("inbound")) {
    return "inbound";
  }
  return "outbound";
}

/**
 * Masks an API key or secret token for safe display in settings responses.
 */
export function maskKey(val?: string | null): string {
  const s = val ? String(val).trim() : "";
  if (!s) return "";
  if (s.length <= 8) return "••••••••";
  return `${s.slice(0, 4)}••••••••${s.slice(-4)}`;
}

export function getIstDateString(offsetDays = 0): string {
  const now = new Date(Date.now() + IST_OFFSET_MS + offsetDays * 86400 * 1000);
  return now.toISOString().slice(0, 10);
}

function istBoundaryToUtcIso(raw: string, endOfDay: boolean): string | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const suffix = endOfDay ? "T23:59:59.999+05:30" : "T00:00:00.000+05:30";
    return new Date(`${s}${suffix}`).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {
    const normalized = s.replace(" ", "T");
    return new Date(`${normalized}+05:30`).toISOString();
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Returns the current IST (+05:30) calendar date and its UTC ISO start/end bounds.
 */
export function getIstTodayBounds(): IstTodayBounds {
  const dateStr = getIstDateString(0);
  return {
    dateStr,
    startUtcIso: new Date(`${dateStr}T00:00:00.000+05:30`).toISOString(),
    endUtcIso: new Date(`${dateStr}T23:59:59.999+05:30`).toISOString(),
  };
}

/**
 * Resolves analytics date presets ('today', 'yesterday', '7days', '30days',
 * 'this_month', 'last_month', 'custom', 'all') into IST-aligned UTC ISO bounds.
 */
export function resolveIstDateRange(
  datePreset?: string | null,
  dateFrom?: string | null,
  dateTo?: string | null
): IstDateRange {
  const preset = String(datePreset || "all").trim().toLowerCase();
  const todayStr = getIstDateString(0);

  if (preset === "today") {
    return {
      startIstDate: todayStr,
      endIstDate: todayStr,
      startUtcIso: istBoundaryToUtcIso(todayStr, false),
      endUtcIso: istBoundaryToUtcIso(todayStr, true),
    };
  }

  if (preset === "yesterday") {
    const yestStr = getIstDateString(-1);
    return {
      startIstDate: yestStr,
      endIstDate: yestStr,
      startUtcIso: istBoundaryToUtcIso(yestStr, false),
      endUtcIso: istBoundaryToUtcIso(yestStr, true),
    };
  }

  if (preset === "7days") {
    const fromStr = getIstDateString(-6);
    return {
      startIstDate: fromStr,
      endIstDate: todayStr,
      startUtcIso: istBoundaryToUtcIso(fromStr, false),
      endUtcIso: istBoundaryToUtcIso(todayStr, true),
    };
  }

  if (preset === "30days") {
    const fromStr = getIstDateString(-29);
    return {
      startIstDate: fromStr,
      endIstDate: todayStr,
      startUtcIso: istBoundaryToUtcIso(fromStr, false),
      endUtcIso: istBoundaryToUtcIso(todayStr, true),
    };
  }

  if (preset === "this_month") {
    const fromStr = `${todayStr.slice(0, 7)}-01`;
    return {
      startIstDate: fromStr,
      endIstDate: todayStr,
      startUtcIso: istBoundaryToUtcIso(fromStr, false),
      endUtcIso: istBoundaryToUtcIso(todayStr, true),
    };
  }

  if (preset === "last_month") {
    const [y, m] = todayStr.split("-").map(Number);
    const prevYear = m === 1 ? y - 1 : y;
    const prevMonth = m === 1 ? 12 : m - 1;
    const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
    const mm = String(prevMonth).padStart(2, "0");
    const fromStr = `${prevYear}-${mm}-01`;
    const toStr = `${prevYear}-${mm}-${String(lastDay).padStart(2, "0")}`;
    return {
      startIstDate: fromStr,
      endIstDate: toStr,
      startUtcIso: istBoundaryToUtcIso(fromStr, false),
      endUtcIso: istBoundaryToUtcIso(toStr, true),
    };
  }

  if (preset === "custom" || ((dateFrom || dateTo) && preset !== "all")) {
    const startIstDate = dateFrom ? String(dateFrom).trim().slice(0, 10) : null;
    const endIstDate = dateTo ? String(dateTo).trim().slice(0, 10) : null;
    return {
      startIstDate,
      endIstDate,
      startUtcIso: dateFrom ? istBoundaryToUtcIso(dateFrom, false) : null,
      endUtcIso: dateTo ? istBoundaryToUtcIso(dateTo, true) : null,
    };
  }

  return {
    startUtcIso: null,
    endUtcIso: null,
    startIstDate: null,
    endIstDate: null,
  };
}

/**
 * Parses URLSearchParams into AnalyticsReportParams, normalizing multi-select
 * facet_* parameters and custom call/recency rules.
 */
export function parseAnalyticsSearchParams(
  searchParams: URLSearchParams,
  userScope: UserScope
): AnalyticsReportParams {
  const splitCsv = (raw: string | null | undefined): string[] =>
    raw ? raw.split(",").map((v) => v.trim()).filter(Boolean) : [];

  const facets: Record<string, string[]> = {};
  const callingRecencySet = new Set<string>(splitCsv(searchParams.get("calling_recency")));
  const callVolumeSet = new Set<string>(splitCsv(searchParams.get("call_volume")));
  const statusSet = new Set<string>(splitCsv(searchParams.get("status")));
  const campaignSet = new Set<string>(splitCsv(searchParams.get("campaign_id")));
  const dispositionSet = new Set<string>(splitCsv(searchParams.get("disposition_id")));
  const assignedSet = new Set<string>(splitCsv(searchParams.get("assigned_to")));

  for (const [key, value] of searchParams.entries()) {
    if (!key.startsWith("facet_") || !value) continue;
    const fieldName = key.slice("facet_".length).replace(/[^a-zA-Z0-9_]/g, "");
    const vals = splitCsv(value);
    if (!fieldName || vals.length === 0) continue;

    if (fieldName === "calling_recency") {
      vals.forEach((v) => callingRecencySet.add(v));
    } else if (fieldName === "call_volume") {
      vals.forEach((v) => callVolumeSet.add(v));
    } else if (fieldName === "status") {
      vals.forEach((v) => statusSet.add(v));
    } else if (fieldName === "campaign_id") {
      vals.forEach((v) => campaignSet.add(v));
    } else if (fieldName === "disposition_id") {
      vals.forEach((v) => dispositionSet.add(v));
    } else if (fieldName === "assigned_to") {
      vals.forEach((v) => assignedSet.add(v));
    } else {
      facets[fieldName] = facets[fieldName] ? [...facets[fieldName], ...vals] : vals;
    }
  }

  let custom_recency: CustomCallingRecency | undefined;
  const rawCustomRecency = searchParams.get("custom_recency");
  if (rawCustomRecency) {
    try {
      const parsed = JSON.parse(rawCustomRecency);
      if (parsed && typeof parsed === "object" && parsed.mode) {
        custom_recency = parsed as CustomCallingRecency;
      }
    } catch {
      // ignore invalid JSON
    }
  }

  let call_rules: CallFilterRule[] | undefined;
  const rawCallRules = searchParams.get("call_rules");
  if (rawCallRules) {
    try {
      const parsed = JSON.parse(rawCallRules);
      if (Array.isArray(parsed) && parsed.length > 0) {
        call_rules = parsed as CallFilterRule[];
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const assigned_to = !userScope.canViewAllLeads
    ? userScope.userId
    : assignedSet.size > 0
      ? Array.from(assignedSet).join(",")
      : undefined;

  const minScoreRaw = searchParams.get("min_score");
  const dateModeRaw = searchParams.get("date_mode");

  return {
    date_preset: searchParams.get("date_preset") || undefined,
    date_from: searchParams.get("date_from") || undefined,
    date_to: searchParams.get("date_to") || undefined,
    date_mode: dateModeRaw === "created" ? "created" : "activity",
    assigned_to,
    campaign_id: campaignSet.size > 0 ? Array.from(campaignSet).join(",") : undefined,
    status: statusSet.size > 0 ? Array.from(statusSet).join(",") : undefined,
    stream: searchParams.get("stream") || undefined,
    disposition_id: dispositionSet.size > 0 ? Array.from(dispositionSet).join(",") : undefined,
    min_score: minScoreRaw ? parseInt(minScoreRaw, 10) : undefined,
    calling_recency: callingRecencySet.size > 0 ? Array.from(callingRecencySet) : undefined,
    call_volume: callVolumeSet.size > 0 ? Array.from(callVolumeSet) : undefined,
    custom_recency,
    call_rules,
    facets: Object.keys(facets).length > 0 ? facets : undefined,
  };
}
