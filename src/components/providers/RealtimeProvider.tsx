"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import type { SyncEvent, SyncEventType } from "@/types/sync";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type RealtimeStatus = "connected" | "connecting" | "offline";

export interface RealtimeContextValue {
  tabId: string;
  status: RealtimeStatus;
  lastSyncTime: number;
  eventCount: number;
  subscribe: (
    types: SyncEventType | SyncEventType[] | "*",
    listener: (event: SyncEvent) => void
  ) => () => void;
  emitLocal: (
    type: SyncEventType,
    action?: string,
    details?: { entityId?: string | number; userId?: string; data?: unknown }
  ) => SyncEvent;
  refetchMissed: () => Promise<void>;
}

const ALL_SYNC_EVENT_TYPES: readonly SyncEventType[] = [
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

const BROADCAST_CHANNEL_NAME = "dreamdesk-realtime";
const MAX_SEEN_EVENT_IDS = 500;

function isSkippedRealtimeRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/download" ||
    pathname.startsWith("/download/")
  );
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

const NOOP_FALLBACK_CONTEXT: RealtimeContextValue = {
  tabId: "",
  status: "offline",
  lastSyncTime: 0,
  eventCount: 0,
  subscribe: () => () => {},
  emitLocal: (type, action = "local", details) => ({
    id: `local-noop-${Date.now()}`,
    type,
    action,
    entityId: details?.entityId,
    userId: details?.userId,
    timestamp: Date.now(),
    data: details?.data,
  }),
  refetchMissed: async () => {},
};

export function useOptionalRealtimeContext(): RealtimeContextValue | null {
  return useContext(RealtimeContext);
}

export function useRealtimeContext(): RealtimeContextValue {
  return useContext(RealtimeContext) ?? NOOP_FALLBACK_CONTEXT;
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const skipConnection = isSkippedRealtimeRoute(pathname);

  const [tabId] = useState<string>(
    () => `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );
  const clientIdRef = useRef<string>(tabId);
  useEffect(() => {
    clientIdRef.current = tabId;
  }, [tabId]);

  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const effectiveStatus: RealtimeStatus = skipConnection ? "offline" : status;
  const [lastSyncTime, setLastSyncTime] = useState<number>(0);
  const [eventCount, setEventCount] = useState<number>(0);

  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Server-anchored timestamp cursor (never initialized from browser Date.now())
  const lastTimestampRef = useRef<number>(0);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const attemptRef = useRef<number>(0);
  const authHaltedRef = useRef<boolean>(false);

  // Map<eventType | "*", Set<listener>>
  const listenersRef = useRef<
    Map<SyncEventType | "*", Set<(event: SyncEvent) => void>>
  >(new Map());

  const markSeenAndCheckNew = useCallback((id: string): boolean => {
    if (!id) return true;
    const seen = seenEventIdsRef.current;
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > MAX_SEEN_EVENT_IDS) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) {
        seen.delete(oldest);
      }
    }
    return true;
  }, []);

  const dispatchEvent = useCallback(
    (event: SyncEvent) => {
      if (!event || typeof event.type !== "string") return;
      if (typeof event.id === "string" && !markSeenAndCheckNew(event.id)) {
        return;
      }

      if (typeof event.timestamp === "number" && Number.isFinite(event.timestamp)) {
        // Advance server cursor only for server-originated events (no sourceTabId)
        if (!event.sourceTabId) {
          lastTimestampRef.current = Math.max(
            lastTimestampRef.current,
            event.timestamp
          );
        }
        setLastSyncTime(event.timestamp);
      }

      setEventCount((prev) => prev + 1);

      const typeListeners = listenersRef.current.get(event.type);
      if (typeListeners) {
        typeListeners.forEach((listener) => {
          try {
            listener(event);
          } catch (err) {
            console.warn("[RealtimeProvider] Subscriber error:", err);
          }
        });
      }

      const wildcardListeners = listenersRef.current.get("*");
      if (wildcardListeners) {
        wildcardListeners.forEach((listener) => {
          try {
            listener(event);
          } catch (err) {
            console.warn("[RealtimeProvider] Wildcard subscriber error:", err);
          }
        });
      }

      // Single-source legacy window bridges for existing listeners
      if (typeof window !== "undefined") {
        if (event.type === "notification") {
          window.dispatchEvent(
            new CustomEvent("dreamdesk-notification-sync", { detail: event })
          );
        } else if (event.type === "voice_broadcast") {
          window.dispatchEvent(
            new CustomEvent("dreamdesk-vb-sync", { detail: event })
          );
        }
      }
    },
    [markSeenAndCheckNew]
  );

  // Reset auth-halt state on pathname change so navigating /login -> / resumes SSE cleanly
  useEffect(() => {
    authHaltedRef.current = false;
    attemptRef.current = 0;
  }, [pathname]);

  // Cross-tab BroadcastChannel setup
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channelRef.current = bc;

      bc.onmessage = (msgEvent: MessageEvent) => {
        const msg = msgEvent.data as {
          sourceClientId?: string;
          event?: SyncEvent;
        } | null;

        if (!msg || msg.sourceClientId === clientIdRef.current) {
          return;
        }
        const incoming = msg.event;
        if (
          !incoming ||
          typeof incoming.id !== "string" ||
          typeof incoming.type !== "string"
        ) {
          return;
        }
        dispatchEvent(incoming);
      };
    } catch {
      channelRef.current = null;
    }

    return () => {
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore close errors
        }
      }
      if (channelRef.current === bc) {
        channelRef.current = null;
      }
    };
  }, [dispatchEvent]);

  const fetchMissedEvents = useCallback(async (): Promise<boolean> => {
    if (typeof window === "undefined" || skipConnection || authHaltedRef.current) {
      return false;
    }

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
        setStatus("offline");
        return false;
      }

      if (!res.ok) return false;

      const data = await res.json();
      const events: SyncEvent[] = Array.isArray(data?.events) ? data.events : [];
      let maxEventTs = 0;
      for (const evt of events) {
        if (typeof evt?.timestamp === "number" && Number.isFinite(evt.timestamp)) {
          maxEventTs = Math.max(maxEventTs, evt.timestamp);
        }
        dispatchEvent(evt);
      }

      const serverVersion = Number(data?.version || 0);
      const serverTime = Number(data?.serverTime || 0);
      const nextCursor = Math.max(
        lastTimestampRef.current,
        Number.isFinite(serverVersion) ? serverVersion : 0,
        Number.isFinite(serverTime) ? serverTime : 0,
        maxEventTs
      );
      lastTimestampRef.current = nextCursor;

      if (events.length === 0 && Number.isFinite(serverTime) && serverTime > 0) {
        setLastSyncTime((prev) => (prev === 0 ? serverTime : prev));
      }

      return true;
    } catch {
      return false;
    }
  }, [dispatchEvent, skipConnection]);

  // Ref to allow manual/visibility reconnection to invoke the current SSE connector
  const connectRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (skipConnection) {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      connectRef.current = null;
      return;
    }

    let isMounted = true;

    const clearReconnectTimer = () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
    };

    const connectSSE = () => {
      if (!isMounted || authHaltedRef.current) return;

      clearReconnectTimer();

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }

      try {
        setStatus("connecting");
        const es = new EventSource("/api/sync/events");
        eventSourceRef.current = es;

        es.onopen = () => {
          if (!isMounted) return;
          attemptRef.current = 0;
          setStatus("connected");
          void fetchMissedEvents();
        };

        es.addEventListener("connected", (e: MessageEvent) => {
          if (!isMounted) return;
          attemptRef.current = 0;
          setStatus("connected");
          try {
            const payload = JSON.parse(e.data);
            const serverTs = Number(payload?.version || payload?.timestamp || 0);
            if (Number.isFinite(serverTs) && serverTs > 0) {
              lastTimestampRef.current = Math.max(
                lastTimestampRef.current,
                serverTs
              );
            }
            const displayTs = Number(payload?.timestamp || payload?.version || 0);
            if (Number.isFinite(displayTs) && displayTs > 0) {
              setLastSyncTime(displayTs);
            }
          } catch {
            // ignore malformed handshake payload
          }
        });

        es.addEventListener("ping", (e: MessageEvent) => {
          if (!isMounted) return;
          try {
            const payload = JSON.parse(e.data);
            const pingTime = Number(payload?.time || 0);
            if (Number.isFinite(pingTime) && pingTime > 0) {
              setLastSyncTime(pingTime);
              return;
            }
          } catch {
            // ignore
          }
          setLastSyncTime(Date.now());
        });

        for (const eventType of ALL_SYNC_EVENT_TYPES) {
          es.addEventListener(eventType, (e: MessageEvent) => {
            if (!isMounted) return;
            try {
              const payload: SyncEvent = JSON.parse(e.data);
              dispatchEvent(payload);
            } catch {
              // ignore malformed event JSON
            }
          });
        }

        es.onerror = () => {
          if (!isMounted) return;
          es.close();
          if (eventSourceRef.current === es) {
            eventSourceRef.current = null;
          }

          const currentAttempt = attemptRef.current;
          attemptRef.current = currentAttempt + 1;

          const isOffline =
            typeof navigator !== "undefined" && !navigator.onLine;
          if (isOffline || attemptRef.current >= 3) {
            setStatus("offline");
          } else {
            setStatus("connecting");
          }

          const scheduleRetry = () => {
            if (!isMounted || authHaltedRef.current) return;
            const delay =
              Math.min(30000, 1000 * Math.pow(2, currentAttempt)) +
              Math.floor(Math.random() * 500);
            clearReconnectTimer();
            reconnectTimeoutRef.current = setTimeout(() => {
              if (isMounted && !authHaltedRef.current) {
                connectSSE();
              }
            }, delay);
          };

          if (isOffline) {
            scheduleRetry();
            return;
          }

          // Probe poll endpoint to detect 401 session expiry and catch up missed events
          void fetchMissedEvents().then(() => {
            scheduleRetry();
          });
        };
      } catch {
        setStatus("offline");
      }
    };

    connectRef.current = connectSSE;
    connectSSE();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !authHaltedRef.current) {
        void fetchMissedEvents();
        if (
          !eventSourceRef.current ||
          eventSourceRef.current.readyState === EventSource.CLOSED
        ) {
          attemptRef.current = 0;
          connectSSE();
        }
      }
    };

    const handleOnline = () => {
      if (authHaltedRef.current) return;
      setStatus("connecting");
      attemptRef.current = 0;
      connectSSE();
      void fetchMissedEvents();
    };

    const handleOffline = () => {
      setStatus("offline");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      isMounted = false;
      connectRef.current = null;
      clearReconnectTimer();
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [dispatchEvent, fetchMissedEvents, skipConnection]);

  const subscribe = useCallback(
    (
      types: SyncEventType | SyncEventType[] | "*",
      listener: (event: SyncEvent) => void
    ) => {
      const targetTypes: (SyncEventType | "*")[] =
        types === "*" ? ["*"] : Array.isArray(types) ? types : [types];

      for (const t of targetTypes) {
        let set = listenersRef.current.get(t);
        if (!set) {
          set = new Set();
          listenersRef.current.set(t, set);
        }
        set.add(listener);
      }

      return () => {
        for (const t of targetTypes) {
          const set = listenersRef.current.get(t);
          if (set) {
            set.delete(listener);
            if (set.size === 0) {
              listenersRef.current.delete(t);
            }
          }
        }
      };
    },
    []
  );

  const emitLocal = useCallback(
    (
      type: SyncEventType,
      action = "local",
      details?: { entityId?: string | number; userId?: string; data?: unknown }
    ): SyncEvent => {
      const senderId = clientIdRef.current;
      const evt: SyncEvent = {
        id: `local-${senderId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        action,
        entityId: details?.entityId,
        userId: details?.userId,
        timestamp: Date.now(),
        sourceTabId: senderId,
        data: details?.data,
      };

      dispatchEvent(evt);

      if (channelRef.current) {
        try {
          channelRef.current.postMessage({
            sourceClientId: senderId,
            event: evt,
          });
        } catch {
          // Ignore BroadcastChannel post failures
        }
      }

      return evt;
    },
    [dispatchEvent]
  );

  const refetchMissed = useCallback(async () => {
    if (skipConnection) return;
    await fetchMissedEvents();
    if (
      !authHaltedRef.current &&
      (!eventSourceRef.current ||
        eventSourceRef.current.readyState === EventSource.CLOSED)
    ) {
      attemptRef.current = 0;
      connectRef.current?.();
    }
  }, [fetchMissedEvents, skipConnection]);

  const contextValue = useMemo<RealtimeContextValue>(
    () => ({
      tabId,
      status: effectiveStatus,
      lastSyncTime,
      eventCount,
      subscribe,
      emitLocal,
      refetchMissed,
    }),
    [tabId, effectiveStatus, lastSyncTime, eventCount, subscribe, emitLocal, refetchMissed]
  );

  return (
    <RealtimeContext.Provider value={contextValue}>
      {children}
    </RealtimeContext.Provider>
  );
}

function formatSyncTimestamp(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return "Awaiting sync";
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "Just now";
  }
}

export function RealtimeStatusPill({ className }: { className?: string }) {
  const { status, lastSyncTime, eventCount, refetchMissed } = useRealtimeContext();

  const label =
    status === "connected"
      ? "Live"
      : status === "connecting"
        ? "Reconnecting..."
        : "Offline";

  const tooltipText =
    status === "connected"
      ? `Synced ${formatSyncTimestamp(lastSyncTime)} · ${eventCount} ${
          eventCount === 1 ? "event" : "events"
        }`
      : status === "connecting"
        ? "Reconnecting to real-time event stream..."
        : "Real-time sync offline — click to reconnect";

  const pillClasses = cn(
    "inline-flex items-center gap-1.5 h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg border text-[11px] font-semibold transition-colors select-none shrink-0",
    status === "connected" &&
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
    status === "connecting" &&
      "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
    status === "offline" &&
      "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/20 cursor-pointer",
    className
  );

  const dotClasses = cn(
    "w-1.5 h-1.5 rounded-full shrink-0",
    status === "connected" && "bg-emerald-500",
    status === "connecting" && "bg-amber-500 animate-pulse",
    status === "offline" && "bg-rose-500"
  );

  const triggerElement =
    status === "offline" ? (
      <button
        type="button"
        onClick={() => {
          void refetchMissed();
        }}
        className={pillClasses}
        aria-label="Real-time sync offline, click to reconnect"
      >
        <span className={dotClasses} />
        <span className="hidden xs:inline sm:inline">{label}</span>
      </button>
    ) : (
      <span
        className={pillClasses}
        aria-label={`Real-time sync status: ${label}`}
      >
        <span className={dotClasses} />
        <span className="hidden xs:inline sm:inline">{label}</span>
      </span>
    );

  return (
    <Tooltip>
      <TooltipTrigger render={triggerElement} />
      <TooltipContent side="bottom">{tooltipText}</TooltipContent>
    </Tooltip>
  );
}
