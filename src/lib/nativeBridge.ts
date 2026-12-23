"use client";

import { useCallback, useEffect, useState } from "react";

export interface NativeCallSyncStatus {
  enabled?: boolean;
  configured?: boolean;
  hasPermissions?: boolean;
  permissionsGranted?: boolean;
  batteryExempt?: boolean;
  workSimLabel?: string | null;
  workSimSlot?: number | null;
  pendingCalls?: number;
  pendingRecordings?: number;
  pendingCount?: number;
  lastSyncAt?: string | number | null;
  isSyncing?: boolean;
  recordingEnabled?: boolean;
  serverUrl?: string | null;
  [key: string]: unknown;
}

export interface NativeAuthUser {
  id: string;
  name: string;
  email?: string;
  role: string;
}

export type NativeAuthSyncSource = "login" | "session_check";

export type NativeBridgeMessage =
  | { type: "AUTH_SYNC"; sessionId: string; user: NativeAuthUser; source?: NativeAuthSyncSource }
  | { type: "AUTH_LOGOUT" }
  | { type: "OPEN_CALLSYNC_SETUP" }
  | { type: "SYNC_NOW" }
  | { type: "GET_CALLSYNC_STATUS" }
  | { type: "THEME_CHANGE"; theme: "dark" | "light" }
  | { type: "BACK_RESULT"; outcome: "HANDLED" | "ROOT" };

export interface NativeDeepLinkPayload {
  leadId?: string | number | null;
  lead_id?: string | number | null;
  view?: string | null;
  tab?: string | null;
}

declare global {
  interface Window {
    DreamDeskNativeApp?: boolean;
    DreamDeskNativePlatform?: string;
    DreamDeskNativeVersion?: string;
    __DREAMDESK_NATIVE_STATUS__?: NativeCallSyncStatus | null;
    ReactNativeWebView?: {
      postMessage: (data: string) => void;
    };
    handleAndroidHardwareBack?: () => "HANDLED" | "ROOT";
    handleNativeDeepLink?: (payload: NativeDeepLinkPayload) => void;
  }
}

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  if (window.DreamDeskNativeApp === true) return true;
  if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function") {
    return true;
  }
  if (typeof navigator !== "undefined" && navigator.userAgent.includes("DreamDeskMobile/")) {
    return true;
  }
  return false;
}

export function postToNative(message: NativeBridgeMessage): boolean {
  if (typeof window === "undefined") return false;
  const bridge = window.ReactNativeWebView;
  if (!bridge || typeof bridge.postMessage !== "function") return false;
  try {
    bridge.postMessage(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

export function syncAuthToNative(
  sessionId: string | undefined | null,
  user: NativeAuthUser | undefined | null,
  source?: NativeAuthSyncSource
): boolean {
  if (!sessionId || !user?.id || !isNativeApp()) return false;
  return postToNative({
    type: "AUTH_SYNC",
    sessionId,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    ...(source ? { source } : {}),
  });
}

export function notifyNativeLogout(): boolean {
  if (!isNativeApp()) return false;
  return postToNative({ type: "AUTH_LOGOUT" });
}

export function notifyNativeTheme(isDark: boolean): boolean {
  if (!isNativeApp()) return false;
  return postToNative({
    type: "THEME_CHANGE",
    theme: isDark ? "dark" : "light",
  });
}

export function openNativeCallSyncSetup(): boolean {
  if (!isNativeApp()) return false;
  return postToNative({ type: "OPEN_CALLSYNC_SETUP" });
}

export function triggerNativeSyncNow(): boolean {
  if (!isNativeApp()) return false;
  return postToNative({ type: "SYNC_NOW" });
}

export function requestNativeCallSyncStatus(): boolean {
  if (!isNativeApp()) return false;
  return postToNative({ type: "GET_CALLSYNC_STATUS" });
}

/**
 * Validates that a `?next=` redirect target is a safe same-origin relative path.
 */
export function getSafeNextUrl(rawNext: string | null | undefined): string | null {
  if (!rawNext) return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/")) return null;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
  if (trimmed.startsWith("/login")) return null;
  return trimmed;
}

export function getNativePendingCount(status: NativeCallSyncStatus | null): number {
  if (!status) return 0;
  if (typeof status.pendingCount === "number" && status.pendingCount >= 0) {
    return status.pendingCount;
  }
  const calls = typeof status.pendingCalls === "number" ? Math.max(0, status.pendingCalls) : 0;
  const recs = typeof status.pendingRecordings === "number" ? Math.max(0, status.pendingRecordings) : 0;
  return calls + recs;
}

export function getNativeSyncHealthTone(status: NativeCallSyncStatus | null): "emerald" | "amber" | "rose" {
  if (!status) return "amber";
  const permsOk =
    status.hasPermissions !== undefined
      ? Boolean(status.hasPermissions)
      : status.permissionsGranted !== undefined
      ? Boolean(status.permissionsGranted)
      : true;
  const enabled = status.enabled !== false && status.configured !== false;
  if (!enabled || !permsOk) return "rose";
  const pending = getNativePendingCount(status);
  if (pending > 0 || status.batteryExempt === false) return "amber";
  return "emerald";
}

export function getNativeShortSimLabel(status: NativeCallSyncStatus | null): string {
  if (!status) return "Sync";
  if (status.workSimLabel && String(status.workSimLabel).trim()) {
    const raw = String(status.workSimLabel).trim();
    return raw.length > 8 ? raw.slice(0, 8) : raw;
  }
  if (typeof status.workSimSlot === "number" && status.workSimSlot >= 0) {
    return `SIM ${status.workSimSlot + 1}`;
  }
  return "SIM";
}

export function formatNativeSyncSubtitle(status: NativeCallSyncStatus | null): string {
  if (!status) return "Tap to configure Work SIM & Recordings";
  const permsOk =
    status.hasPermissions !== undefined
      ? Boolean(status.hasPermissions)
      : status.permissionsGranted !== undefined
      ? Boolean(status.permissionsGranted)
      : true;
  if (!permsOk) return "Permissions needed · Tap to fix";
  if (status.enabled === false) return "Paused · Tap to enable Call Sync";

  const parts: string[] = [];
  if (status.workSimLabel && String(status.workSimLabel).trim()) {
    parts.push(String(status.workSimLabel).trim());
  } else if (typeof status.workSimSlot === "number" && status.workSimSlot >= 0) {
    parts.push(`SIM ${status.workSimSlot + 1}`);
  } else {
    parts.push("Active");
  }

  const pending = getNativePendingCount(status);
  if (pending > 0) {
    parts.push(`${pending} pending`);
  } else if (status.lastSyncAt) {
    const ts =
      typeof status.lastSyncAt === "number"
        ? status.lastSyncAt
        : Date.parse(String(status.lastSyncAt));
    if (Number.isFinite(ts) && ts > 0) {
      const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
      if (diffMin < 1) parts.push("Synced just now");
      else if (diffMin < 60) parts.push(`${diffMin}m ago`);
      else parts.push(`${Math.floor(diffMin / 60)}h ago`);
    }
  } else {
    parts.push("Ready");
  }

  return parts.join(" · ");
}

export function useNativeAppStatus() {
  const [isNative, setIsNative] = useState(false);
  const [status, setStatus] = useState<NativeCallSyncStatus | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const hydrate = () => {
      const detected = isNativeApp();
      setIsNative(detected);
      if (window.__DREAMDESK_NATIVE_STATUS__) {
        setStatus(window.__DREAMDESK_NATIVE_STATUS__);
      }
      if (detected) {
        requestNativeCallSyncStatus();
      }
    };

    hydrate();

    const onStatusEvent = (event: Event) => {
      setIsNative(true);
      const detail = (event as CustomEvent<NativeCallSyncStatus | null>).detail;
      if (detail && typeof detail === "object") {
        window.__DREAMDESK_NATIVE_STATUS__ = detail;
        setStatus(detail);
      } else if (window.__DREAMDESK_NATIVE_STATUS__) {
        setStatus(window.__DREAMDESK_NATIVE_STATUS__);
      }
    };

    const onReadyEvent = () => {
      hydrate();
    };

    window.addEventListener("dreamdesk:native-status", onStatusEvent);
    window.addEventListener("dreamdesk:native-ready", onReadyEvent);

    return () => {
      window.removeEventListener("dreamdesk:native-status", onStatusEvent);
      window.removeEventListener("dreamdesk:native-ready", onReadyEvent);
    };
  }, []);

  const openCallSyncSetup = useCallback(() => {
    openNativeCallSyncSetup();
  }, []);

  const triggerSyncNow = useCallback(() => {
    triggerNativeSyncNow();
  }, []);

  const requestStatus = useCallback(() => {
    requestNativeCallSyncStatus();
  }, []);

  return {
    isNative,
    status,
    openCallSyncSetup,
    triggerSyncNow,
    requestStatus,
  };
}
