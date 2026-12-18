"use client";

import { useState, useCallback, useMemo } from "react";

export type CallSource = "callsync" | "other_phone";
export type CallDurationTier = "unanswered" | "short_drop" | "connected";

export const CALL_MATCH_WINDOW_MS = 20 * 60 * 1000;
const UNMATCHED_CACHE_TTL_MS = 15_000;
const unmatchedCache = new Map<string, { calls: any[]; ts: number }>();

export function clearUnmatchedCallCache() {
  unmatchedCache.clear();
}

export function formatCallDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

export function formatCallTimeAgo(isoString?: string | null): string {
  if (!isoString) return "—";
  try {
    const date = new Date(isoString);
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return `${Math.max(0, diffSec)}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  } catch {
    return "—";
  }
}

export function isCallInbound(c: any): boolean {
  const ct = String(c?.call_type || "").trim().toLowerCase();
  return (
    ct === "incoming" ||
    ct === "inbound" ||
    ct === "in" ||
    ct.includes("incoming") ||
    ct.includes("inbound")
  );
}

export function getCallDurationTier(c: any): CallDurationTier {
  if (
    c?.duration_tier === "unanswered" ||
    c?.duration_tier === "short_drop" ||
    c?.duration_tier === "connected"
  ) {
    return c.duration_tier;
  }
  const sec = Number(c?.duration_sec || 0);
  if (sec <= 0) return "unanswered";
  if (sec < 5) return "short_drop";
  return "connected";
}

export interface FetchLeadCallsOptions {
  leadId: number;
  assignedTo?: string | null;
  signal?: AbortSignal;
  forceUnmatched?: boolean;
  useUnmatchedCache?: boolean;
  isActive?: (leadId: number) => boolean;
  onCallsLoaded?: (leadId: number, calls: any[]) => void;
}

export interface ResetOutcomeFormOptions {
  clearCalls?: boolean;
}

export function useCallOutcomeLogger() {
  const [recentCalls, setRecentCalls] = useState<any[]>([]);
  const [unlinkedCalls, setUnlinkedCalls] = useState<any[]>([]);
  const [loadingCalls, setLoadingCalls] = useState(false);
  const [callSource, setCallSource] = useState<CallSource>("callsync");
  const [selectedCallLogId, setSelectedCallLogId] = useState<string>("auto");
  const [selectedUnlinkedCallId, setSelectedUnlinkedCallId] = useState<string>("");
  const [showCallSwitcher, setShowCallSwitcher] = useState(false);
  const [selectedSubDispId, setSelectedSubDispId] = useState<string>("");
  const [callbackDate, setCallbackDate] = useState<string>("");
  const [callNotes, setCallNotes] = useState<string>("");

  const resetOutcomeForm = useCallback((options?: ResetOutcomeFormOptions) => {
    if (options?.clearCalls) {
      setRecentCalls([]);
      setUnlinkedCalls([]);
      setSelectedUnlinkedCallId("");
    }
    setCallSource("callsync");
    setSelectedCallLogId("auto");
    setShowCallSwitcher(false);
    setSelectedSubDispId("");
    setCallbackDate("");
    setCallNotes("");
  }, []);

  const fetchLeadCalls = useCallback(async (options: FetchLeadCallsOptions) => {
    const {
      leadId,
      assignedTo,
      signal,
      forceUnmatched = false,
      useUnmatchedCache = false,
      isActive,
      onCallsLoaded,
    } = options;
    if (!leadId) return;

    const stillActive = () => !signal?.aborted && (!isActive || isActive(leadId));

    setLoadingCalls(true);
    try {
      const targetUserKey = assignedTo || "__all__";
      const targetUserParam = assignedTo
        ? `&userId=${encodeURIComponent(assignedTo)}`
        : "";
      const cachedUnmatched =
        useUnmatchedCache && !forceUnmatched ? unmatchedCache.get(targetUserKey) : undefined;
      const useCached =
        Boolean(cachedUnmatched && Date.now() - cachedUnmatched.ts < UNMATCHED_CACHE_TTL_MS);

      const [res, unlinkedRes] = await Promise.all([
        fetch(`/api/leads/${leadId}/calls`, { signal }),
        useCached
          ? Promise.resolve(null)
          : fetch(`/api/callsync/unmatched?scope=mine_24h${targetUserParam}`, { signal }),
      ]);
      if (!stillActive()) return;

      if (res.ok) {
        const data = await res.json();
        if (!stillActive()) return;
        const calls = Array.isArray(data.calls) ? data.calls : [];
        setRecentCalls(calls);
        onCallsLoaded?.(leadId, calls);
      }

      const applyUnmatched = (uCalls: any[]) => {
        if (!stillActive()) return;
        setUnlinkedCalls(uCalls);
        if (uCalls.length === 0) {
          setCallSource("callsync");
          setSelectedUnlinkedCallId("");
        } else {
          setSelectedUnlinkedCallId((prev) =>
            prev && uCalls.some((c: any) => String(c.id) === prev) ? prev : String(uCalls[0].id)
          );
        }
      };

      if (useCached && cachedUnmatched) {
        applyUnmatched(cachedUnmatched.calls);
      } else if (unlinkedRes && unlinkedRes.ok) {
        const uData = await unlinkedRes.json();
        const uCalls = Array.isArray(uData.calls) ? uData.calls : [];
        if (useUnmatchedCache) {
          unmatchedCache.set(targetUserKey, { calls: uCalls, ts: Date.now() });
        }
        applyUnmatched(uCalls);
      }
    } catch {
      // non-blocking (includes AbortError)
    } finally {
      if (stillActive()) {
        setLoadingCalls(false);
      }
    }
  }, []);

  const unloggedRecentCallsWithin20m = useMemo(() => {
    const now = Date.now();
    return recentCalls
      .filter((c) => {
        if (c.is_already_logged || !c.call_timestamp) return false;
        const ms = new Date(c.call_timestamp).getTime();
        return Number.isFinite(ms) && now - ms <= CALL_MATCH_WINDOW_MS;
      })
      .sort((a, b) => new Date(b.call_timestamp).getTime() - new Date(a.call_timestamp).getTime());
  }, [recentCalls]);

  // Prefer >=5s connected unlogged calls in a burst; otherwise latest unlogged call within 20m
  const autoSelectedCall = useMemo(
    () =>
      unloggedRecentCallsWithin20m.find((c) => Number(c.duration_sec || 0) >= 5) ||
      unloggedRecentCallsWithin20m[0] ||
      null,
    [unloggedRecentCallsWithin20m]
  );

  const effectiveLinkedCall = useMemo(
    () =>
      callSource !== "callsync" || selectedCallLogId === "none"
        ? null
        : selectedCallLogId === "auto"
        ? autoSelectedCall
        : recentCalls.find((c) => String(c.id) === selectedCallLogId) || null,
    [callSource, selectedCallLogId, autoSelectedCall, recentCalls]
  );

  const effectiveDurationTier = useMemo(
    () => (effectiveLinkedCall ? getCallDurationTier(effectiveLinkedCall) : null),
    [effectiveLinkedCall]
  );

  const otherConnectedUnloggedCall = useMemo(
    () =>
      recentCalls.find(
        (c) =>
          !c.is_already_logged &&
          Number(c.duration_sec || 0) >= 5 &&
          (!effectiveLinkedCall || String(c.id) !== String(effectiveLinkedCall.id))
      ) || null,
    [recentCalls, effectiveLinkedCall]
  );

  const explicitOrAutoCallId = useMemo(
    () =>
      callSource === "other_phone" || selectedCallLogId === "none"
        ? undefined
        : selectedCallLogId !== "auto"
        ? Number(selectedCallLogId)
        : autoSelectedCall
        ? Number(autoSelectedCall.id)
        : undefined,
    [callSource, selectedCallLogId, autoSelectedCall]
  );

  return {
    recentCalls,
    setRecentCalls,
    unlinkedCalls,
    setUnlinkedCalls,
    loadingCalls,
    setLoadingCalls,
    callSource,
    setCallSource,
    selectedCallLogId,
    setSelectedCallLogId,
    selectedUnlinkedCallId,
    setSelectedUnlinkedCallId,
    showCallSwitcher,
    setShowCallSwitcher,
    selectedSubDispId,
    setSelectedSubDispId,
    callbackDate,
    setCallbackDate,
    callNotes,
    setCallNotes,
    resetOutcomeForm,
    fetchLeadCalls,
    unloggedRecentCallsWithin20m,
    autoSelectedCall,
    effectiveLinkedCall,
    effectiveDurationTier,
    otherConnectedUnloggedCall,
    explicitOrAutoCallId,
  };
}
