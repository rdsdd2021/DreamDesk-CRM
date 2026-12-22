"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SyncEvent, SyncEventType } from "@/types/sync";
import { useOptionalRealtimeContext } from "@/components/providers/RealtimeProvider";

export type SyncEventPayload = SyncEvent;

interface UseRealtimeSyncOptions {
  onLeadChange?: (event: SyncEventPayload) => void;
  onTaskChange?: (event: SyncEventPayload) => void;
  onWhatsAppChange?: (event: SyncEventPayload) => void;
  onNotification?: (event: SyncEventPayload) => void;
  onVoiceBroadcast?: (event: SyncEventPayload) => void;
  onSync?: (event: SyncEventPayload) => void;
  enabled?: boolean;
}

const STANDALONE_EVENT_TYPES: readonly SyncEventType[] = [
  "lead_updated",
  "leads_bulk_updated",
  "task_updated",
  "whatsapp_updated",
  "notification",
  "campaign",
  "campaign_updated",
  "flow_updated",
  "disposition_updated",
  "schema_updated",
  "user_updated",
  "settings_updated",
  "voice_broadcast",
  "system",
];

const MAX_SEEN_EVENT_IDS = 500;

export function useRealtimeSync(options: UseRealtimeSyncOptions = {}) {
  const { enabled = true } = options;
  const realtimeCtx = useOptionalRealtimeContext();

  const [standaloneStatus, setStandaloneStatus] = useState<
    "connected" | "connecting" | "offline"
  >("connecting");
  const [standaloneLastSyncTime, setStandaloneLastSyncTime] = useState<number>(0);
  const [standaloneEventCount, setStandaloneEventCount] = useState<number>(0);

  const eventSourceRef = useRef<EventSource | null>(null);
  const lastTimestampRef = useRef<number>(0);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const attemptRef = useRef<number>(0);
  const authHaltedRef = useRef<boolean>(false);

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const dispatchToCallbacks = useCallback((event: SyncEventPayload) => {
    if (
      (event.type === "lead_updated" || event.type === "leads_bulk_updated") &&
      optionsRef.current.onLeadChange
    ) {
      optionsRef.current.onLeadChange(event);
    }

    if (event.type === "task_updated" && optionsRef.current.onTaskChange) {
      optionsRef.current.onTaskChange(event);
    }

    if (event.type === "whatsapp_updated" && optionsRef.current.onWhatsAppChange) {
      optionsRef.current.onWhatsAppChange(event);
    }

    if (event.type === "notification" && optionsRef.current.onNotification) {
      optionsRef.current.onNotification(event);
    }

    if (event.type === "voice_broadcast" && optionsRef.current.onVoiceBroadcast) {
      optionsRef.current.onVoiceBroadcast(event);
    }

    if (optionsRef.current.onSync) {
      optionsRef.current.onSync(event);
    }
  }, []);

  // Delegated subscription when mounted inside <RealtimeProvider>
  useEffect(() => {
    if (!enabled || !realtimeCtx) return;
    return realtimeCtx.subscribe("*", dispatchToCallbacks);
  }, [enabled, realtimeCtx, dispatchToCallbacks]);

  const handleStandaloneIncomingEvent = useCallback(
    (event: SyncEventPayload) => {
      if (typeof event.id === "string" && event.id) {
        const seen = seenEventIdsRef.current;
        if (seen.has(event.id)) return;
        seen.add(event.id);
        if (seen.size > MAX_SEEN_EVENT_IDS) {
          const oldest = seen.values().next().value;
          if (oldest !== undefined) seen.delete(oldest);
        }
      }

      if (typeof event.timestamp === "number" && Number.isFinite(event.timestamp)) {
        lastTimestampRef.current = Math.max(
          lastTimestampRef.current,
          event.timestamp
        );
        setStandaloneLastSyncTime(event.timestamp);
      }
      setStandaloneEventCount((prev) => prev + 1);
      dispatchToCallbacks(event);
    },
    [dispatchToCallbacks]
  );

  const fetchMissedStandalone = useCallback(async () => {
    if (authHaltedRef.current) return;
    try {
      const res = await fetch(
        `/api/sync/events?mode=poll&since=${lastTimestampRef.current}`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        authHaltedRef.current = true;
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }
        if (eventSourceRef.current) {
          eventSourceRef.current.close();
          eventSourceRef.current = null;
        }
        setStandaloneStatus("offline");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      const events: SyncEventPayload[] = Array.isArray(data?.events)
        ? data.events
        : [];
      let maxEventTs = 0;
      for (const evt of events) {
        if (typeof evt?.timestamp === "number" && Number.isFinite(evt.timestamp)) {
          maxEventTs = Math.max(maxEventTs, evt.timestamp);
        }
        handleStandaloneIncomingEvent(evt);
      }
      const serverVersion = Number(data?.version || 0);
      const serverTime = Number(data?.serverTime || 0);
      lastTimestampRef.current = Math.max(
        lastTimestampRef.current,
        Number.isFinite(serverVersion) ? serverVersion : 0,
        Number.isFinite(serverTime) ? serverTime : 0,
        maxEventTs
      );
    } catch {
      // Ignore background fetch error
    }
  }, [handleStandaloneIncomingEvent]);

  // Standalone SSE fallback only when rendered outside <RealtimeProvider>
  useEffect(() => {
    if (realtimeCtx || !enabled || typeof window === "undefined") return;

    let isMounted = true;

    function connectSSE() {
      if (!isMounted || authHaltedRef.current) return;

      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      try {
        setStandaloneStatus("connecting");
        const es = new EventSource("/api/sync/events");
        eventSourceRef.current = es;

        es.onopen = () => {
          if (!isMounted) return;
          attemptRef.current = 0;
          setStandaloneStatus("connected");
          void fetchMissedStandalone();
        };

        es.addEventListener("connected", (e: MessageEvent) => {
          if (!isMounted) return;
          attemptRef.current = 0;
          setStandaloneStatus("connected");
          try {
            const payload = JSON.parse(e.data);
            const serverTs = Number(payload?.version || payload?.timestamp || 0);
            if (Number.isFinite(serverTs) && serverTs > 0) {
              lastTimestampRef.current = Math.max(
                lastTimestampRef.current,
                serverTs
              );
              setStandaloneLastSyncTime(serverTs);
            }
          } catch {
            // ignore
          }
        });

        for (const eventType of STANDALONE_EVENT_TYPES) {
          es.addEventListener(eventType, (e: MessageEvent) => {
            try {
              const data: SyncEventPayload = JSON.parse(e.data);
              handleStandaloneIncomingEvent(data);
            } catch {
              // ignore
            }
          });
        }

        es.addEventListener("ping", (e: MessageEvent) => {
          try {
            const payload = JSON.parse(e.data);
            const pingTime = Number(payload?.time || 0);
            if (Number.isFinite(pingTime) && pingTime > 0) {
              setStandaloneLastSyncTime(pingTime);
              return;
            }
          } catch {
            // ignore
          }
          setStandaloneLastSyncTime(Date.now());
        });

        es.onerror = () => {
          if (!isMounted) return;
          es.close();
          if (eventSourceRef.current === es) {
            eventSourceRef.current = null;
          }

          const currentAttempt = attemptRef.current;
          attemptRef.current = currentAttempt + 1;
          setStandaloneStatus(
            typeof navigator !== "undefined" && !navigator.onLine ||
              attemptRef.current >= 3
              ? "offline"
              : "connecting"
          );

          void fetchMissedStandalone().then(() => {
            if (!isMounted || authHaltedRef.current) return;
            const delay =
              Math.min(30000, 1000 * Math.pow(2, currentAttempt)) +
              Math.floor(Math.random() * 500);
            reconnectTimeoutRef.current = setTimeout(() => {
              if (isMounted && !authHaltedRef.current) connectSSE();
            }, delay);
          });
        };
      } catch {
        setStandaloneStatus("offline");
      }
    }

    connectSSE();

    function handleVisibilityChange() {
      if (document.visibilityState === "visible" && !authHaltedRef.current) {
        void fetchMissedStandalone();
        if (
          !eventSourceRef.current ||
          eventSourceRef.current.readyState === EventSource.CLOSED
        ) {
          attemptRef.current = 0;
          connectSSE();
        }
      }
    }

    function handleOnline() {
      if (authHaltedRef.current) return;
      setStandaloneStatus("connecting");
      attemptRef.current = 0;
      connectSSE();
      void fetchMissedStandalone();
    }

    function handleOffline() {
      setStandaloneStatus("offline");
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      isMounted = false;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [realtimeCtx, enabled, fetchMissedStandalone, handleStandaloneIncomingEvent]);

  if (realtimeCtx) {
    return {
      status: realtimeCtx.status,
      lastSyncTime: realtimeCtx.lastSyncTime,
      eventCount: realtimeCtx.eventCount,
      refetchMissed: realtimeCtx.refetchMissed,
    };
  }

  return {
    status: standaloneStatus,
    lastSyncTime: standaloneLastSyncTime,
    eventCount: standaloneEventCount,
    refetchMissed: fetchMissedStandalone,
  };
}
