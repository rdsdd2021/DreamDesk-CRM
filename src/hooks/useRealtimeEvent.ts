"use client";

import { useEffect, useRef } from "react";
import type { SyncEvent, SyncEventType } from "@/types/sync";
import { useRealtimeContext } from "@/components/providers/RealtimeProvider";

export { useRealtimeContext as useRealtime };

export interface UseRealtimeEventOptions {
  debounceMs?: number;
  enabled?: boolean;
}

export function useRealtimeEvent(
  types: SyncEventType | SyncEventType[] | "*",
  handler: (event: SyncEvent) => void,
  options?: UseRealtimeEventOptions
): void {
  const { subscribe } = useRealtimeContext();
  const debounceMs = options?.debounceMs ?? 0;
  const enabled = options?.enabled ?? true;

  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });

  const typesKey = Array.isArray(types) ? types.join(",") : types;

  useEffect(() => {
    if (!enabled || !typesKey) return;

    const targetTypes: SyncEventType | SyncEventType[] | "*" =
      typesKey === "*"
        ? "*"
        : typesKey.includes(",")
          ? (typesKey.split(",") as SyncEventType[])
          : (typesKey as SyncEventType);

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let latestEvent: SyncEvent | null = null;

    const unsubscribe = subscribe(targetTypes, (event) => {
      if (debounceMs > 0) {
        latestEvent = event;
        if (timerId !== null) {
          clearTimeout(timerId);
        }
        timerId = setTimeout(() => {
          timerId = null;
          const evtToDispatch = latestEvent;
          latestEvent = null;
          if (evtToDispatch) {
            handlerRef.current(evtToDispatch);
          }
        }, debounceMs);
      } else {
        handlerRef.current(event);
      }
    });

    return () => {
      unsubscribe();
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      latestEvent = null;
    };
  }, [subscribe, typesKey, debounceMs, enabled]);
}
