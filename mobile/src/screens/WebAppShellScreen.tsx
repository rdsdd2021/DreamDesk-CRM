import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  BackHandler,
  Keyboard,
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { WebView, type WebViewProps } from "react-native-webview";
import type {
  ShouldStartLoadRequest,
  WebViewMessageEvent,
  WebViewNavigation,
} from "react-native-webview/lib/WebViewTypes";
import { RefreshCw, Radio, Server, WifiOff } from "lucide-react-native";
import { useTheme } from "../context/ThemeContext";
import { DEFAULT_SERVER_URL, MobileApiClient } from "../api/mobileApiClient";
import { NativeCallSync, NativeLatestCall } from "../services/nativeCallSync";
import {
  registerForPushNotifications,
  unregisterPushNotifications,
  syncLocalNotificationsFallback,
} from "../services/notifications";
import { getSetupState } from "../services/setupState";
import type { RootStackParamList } from "../navigation/RootNavigator";

export const SERVER_PRESETS = [
  { label: "Production", url: "https://dreamdesk.assistt.in" },
  { label: "Tunnel (Dev)", url: "https://anytime-eternal-suggested-premises.trycloudflare.com" },
] as const;

interface WebViewHandle {
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stopLoading: () => void;
  injectJavaScript: (script: string) => void;
  postMessage: (data: string) => void;
  clearCache: (includeDiskFiles: boolean) => void;
  clearHistory: () => void;
}

const WebViewComponent = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewHandle> }
>;

interface NativeStatusPayload {
  available: boolean;
  enabled: boolean;
  workSimSlot: number;
  workSimLabel: string;
  recordingEnabled: boolean;
  recordingFolderConfigured: boolean;
  recordingFolderName: string;
  batteryExempt: boolean;
  hasPermissions: boolean;
  pendingCalls: number;
  pendingRecordings: number;
  pendingCallsCount: number;
  pendingRecordingsCount: number;
  lastSyncAt: number;
  lastSyncAtMs: number;
  lastCallAtMs: number;
  lastError: string;
  skippedSimCount: number;
  lastSkippedAccountId: string;
  serverUrl: string;
}

interface DeepLinkPayload {
  leadId?: string;
  view?: string;
  tab?: string;
}

interface WebBridgeMessage {
  type?: string;
  sessionId?: string;
  sessionCookie?: string;
  source?: "login" | "session_check";
  user?: Record<string, unknown>;
  theme?: string;
  outcome?: string;
}

function buildNativeStatusPayload(serverUrl: string): NativeStatusPayload {
  const available = NativeCallSync.isAvailable();
  const health = available ? NativeCallSync.checkPermissionsAndHealth() : null;
  const pendingCalls = health?.pendingCallsCount ?? 0;
  const pendingRecordings = health?.pendingRecordingsCount ?? 0;
  const lastSyncAt = health?.lastSyncAtMs ?? 0;

  return {
    available,
    enabled: Boolean(health?.enabled),
    workSimSlot: health?.workSimSlot ?? -1,
    workSimLabel: health?.workSimLabel ?? "",
    recordingEnabled: Boolean(health?.recordingEnabled),
    recordingFolderConfigured: Boolean(health?.recordingTreeUri),
    recordingFolderName: health?.recordingFolderName ?? "",
    batteryExempt: Boolean(health?.batteryExempt),
    hasPermissions: Boolean(health?.hasCallLogPermission && health?.hasPhoneStatePermission),
    pendingCalls,
    pendingRecordings,
    pendingCallsCount: pendingCalls,
    pendingRecordingsCount: pendingRecordings,
    lastSyncAt,
    lastSyncAtMs: lastSyncAt,
    lastCallAtMs: health?.lastCallAtMs ?? 0,
    lastError: health?.lastError ?? "",
    skippedSimCount: health?.skippedSimCount ?? 0,
    lastSkippedAccountId: health?.lastSkippedAccountId ?? "",
    serverUrl,
  };
}

function buildStatusInjectScript(status: NativeStatusPayload): string {
  const serialized = JSON.stringify(status);
  return `
    (function() {
      try {
        var status = ${serialized};
        window.DreamDeskNativeApp = true;
        window.DreamDeskNativePlatform = ${JSON.stringify(Platform.OS)};
        window.DreamDeskNativeVersion = ${JSON.stringify(Constants.expoConfig?.version || "2.0.0")};
        window.__DREAMDESK_NATIVE_STATUS__ = status;
        window.dispatchEvent(new CustomEvent("dreamdesk:native-status", { detail: status }));
      } catch (e) {}
    })();
    true;
  `;
}

function extractDeepLink(data: Record<string, unknown> | undefined | null): DeepLinkPayload | null {
  if (!data || typeof data !== "object") return null;

  const rawLeadId = data.leadId ?? data.lead_id;
  const leadId =
    rawLeadId !== undefined && rawLeadId !== null && String(rawLeadId).trim() !== ""
      ? String(rawLeadId).trim()
      : undefined;

  let view: string | undefined;
  const rawView = typeof data.view === "string" ? data.view.trim().toLowerCase() : "";
  const rawScreen = typeof data.screen === "string" ? data.screen.trim().toLowerCase() : "";
  const rawType = typeof data.type === "string" ? data.type.trim().toLowerCase() : "";

  if (rawView) {
    view = rawView;
  } else if (rawScreen === "tasks" || rawType === "broadcast") {
    view = "tasks";
  } else if (rawScreen === "whatsapp" || rawScreen === "whatsappinbox") {
    view = "whatsapp";
  } else if (rawScreen === "leads") {
    view = "leads";
  }

  const tab =
    typeof data.tab === "string" && data.tab.trim() !== ""
      ? data.tab.trim().toLowerCase()
      : undefined;

  if (!leadId && !view && !tab) return null;
  return { leadId, view, tab };
}

function buildDeepLinkUrl(baseUrl: string, link: DeepLinkPayload): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const params: string[] = [];
  if (link.leadId) params.push(`leadId=${encodeURIComponent(link.leadId)}`);
  if (link.view) params.push(`view=${encodeURIComponent(link.view)}`);
  if (link.tab) params.push(`tab=${encodeURIComponent(link.tab)}`);
  return params.length > 0 ? `${cleanBase}/?${params.join("&")}` : cleanBase;
}

function safeHostname(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function parseDreamDeskLeadUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.trim().match(/^dreamdesk:\/\/lead\/([^/?#]+)/i);
  if (!match || !match[1]) return null;
  try {
    const leadId = decodeURIComponent(match[1]).trim();
    return leadId || null;
  } catch {
    return null;
  }
}

export function WebAppShellScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors, setMode } = useTheme();

  const webViewRef = useRef<WebViewHandle | null>(null);
  const canGoBackRef = useRef(false);
  const isWebReadyRef = useRef(false);
  const hasErrorRef = useRef(false);
  const lastBackPressRef = useRef(0);
  const pendingDialRef = useRef<{ startedAt: number; url: string } | null>(null);
  const appStateRef = useRef<string>(AppState.currentState || "active");
  const pendingDeepLinkRef = useRef<DeepLinkPayload | null>(null);
  const handledNotifIdsRef = useRef<Set<string>>(new Set());
  const pushRegisteredCookieRef = useRef<string | null>(null);
  const autoSetupPromptedRef = useRef(false);
  const launchedFromDeepLinkRef = useRef(false);
  const setupCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const androidKbHeightRef = useRef(0);
  const currentServerUrlRef = useRef<string>(DEFAULT_SERVER_URL);

  const insets = useSafeAreaInsets();
  const [booted, setBooted] = useState(false);
  const [serverUrl, setServerUrl] = useState<string>(DEFAULT_SERVER_URL);
  const [initialUri, setInitialUri] = useState<string>(DEFAULT_SERVER_URL);
  const [webViewKey, setWebViewKey] = useState(1);
  const [initialLoading, setInitialLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [customServerInput, setCustomServerInput] = useState<string>(DEFAULT_SERVER_URL);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isOnLoginPage, setIsOnLoginPage] = useState(false);
  const [showSlowServerPill, setShowSlowServerPill] = useState(false);

  // If the server hangs on initial load > 2.5s, reveal the Server pill so the user is never stuck
  useEffect(() => {
    if (!initialLoading) {
      setShowSlowServerPill(false);
      return;
    }
    const timer = setTimeout(() => setShowSlowServerPill(true), 2500);
    return () => clearTimeout(timer);
  }, [initialLoading, webViewKey]);

  hasErrorRef.current = hasError;
  currentServerUrlRef.current = serverUrl;

  const pushNativeStatusToWeb = useCallback((overrideServerUrl?: string) => {
    const targetUrl = overrideServerUrl || currentServerUrlRef.current;
    const status = buildNativeStatusPayload(targetUrl);
    webViewRef.current?.injectJavaScript(buildStatusInjectScript(status));
  }, []);

  const clearSetupCheckTimer = useCallback(() => {
    if (setupCheckTimerRef.current) {
      clearTimeout(setupCheckTimerRef.current);
      setupCheckTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearSetupCheckTimer();
    };
  }, [clearSetupCheckTimer]);

  const emitKeyboardHeightToWeb = useCallback((height: number) => {
    const safeHeight = Math.max(0, Math.round(height));
    webViewRef.current?.injectJavaScript(`
      (function() {
        try {
          window.dispatchEvent(new CustomEvent("dreamdesk:keyboard", {
            detail: { height: ${safeHeight} }
          }));
        } catch (e) {}
      })();
      true;
    `);
  }, []);

  // Android keyboard listener: dispatch height to WebView without double-padding SafeAreaView
  useEffect(() => {
    if (Platform.OS !== "android") return undefined;

    const showSub = Keyboard.addListener("keyboardDidShow", (event) => {
      const height = Math.max(0, Math.round(event.endCoordinates?.height ?? 0));
      androidKbHeightRef.current = height;
      emitKeyboardHeightToWeb(height);
    });

    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      androidKbHeightRef.current = 0;
      emitKeyboardHeightToWeb(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [emitKeyboardHeightToWeb]);

  const navigateToDeepLink = useCallback(
    (link: DeepLinkPayload) => {
      clearSetupCheckTimer();
      // Pop CallSyncSetup modal if user tapped a push notification while in settings
      if (navigation.canGoBack()) {
        navigation.popToTop();
      }

      if (!isWebReadyRef.current || !webViewRef.current) {
        pendingDeepLinkRef.current = link;
        return;
      }

      const targetUrl = buildDeepLinkUrl(currentServerUrlRef.current, link);
      const payloadJson = JSON.stringify(link);
      const fallbackUrlJson = JSON.stringify(targetUrl);

      webViewRef.current.injectJavaScript(`
        (function() {
          try {
            if (typeof window.handleNativeDeepLink === "function") {
              window.handleNativeDeepLink(${payloadJson});
              return;
            }
          } catch (e) {}
          window.location.href = ${fallbackUrlJson};
        })();
        true;
      `);
    },
    [clearSetupCheckTimer, navigation]
  );

  const handleNotificationResponse = useCallback(
    async (response: Notifications.NotificationResponse | null, isColdStart = false) => {
      if (!response) return;
      const notifId = response.notification.request.identifier;
      if (handledNotifIdsRef.current.has(notifId)) return;
      handledNotifIdsRef.current.add(notifId);

      const data = response.notification.request.content.data as Record<string, unknown> | undefined;
      const actionId = response.actionIdentifier;

      // Handle broadcast quick-action notification buttons
      if (
        actionId &&
        actionId !== Notifications.DEFAULT_ACTION_IDENTIFIER &&
        data?.broadcast_id
      ) {
        const broadcastId = String(data.broadcast_id);
        const { error } = await MobileApiClient.fetchJson(
          `/api/broadcasts/${encodeURIComponent(broadcastId)}/respond`,
          {
            method: "POST",
            body: JSON.stringify({ action_id: actionId }),
          }
        );

        if (error && webViewRef.current) {
          webViewRef.current.injectJavaScript(`
            (function() {
              try {
                fetch('/api/broadcasts/' + ${JSON.stringify(broadcastId)} + '/respond', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action_id: ${JSON.stringify(String(actionId))} })
                }).catch(function() {});
              } catch (e) {}
            })();
            true;
          `);
        }

        try {
          await Notifications.dismissNotificationAsync(notifId);
        } catch {
          // ignore
        }
        return;
      }

      const link = extractDeepLink(data);
      if (!link) return;

      if (isColdStart) {
        pendingDeepLinkRef.current = link;
      } else {
        navigateToDeepLink(link);
      }
    },
    [navigateToDeepLink]
  );

  // Cold boot: load saved serverUrl + check if launched from a push notification or dreamdesk:// deep link
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [savedUrl, savedCookie, lastResponse, initialAppUrl] = await Promise.all([
        MobileApiClient.getServerUrl(),
        MobileApiClient.getSessionCookie(),
        Notifications.getLastNotificationResponseAsync().catch(() => null),
        Linking.getInitialURL().catch(() => null),
      ]);
      if (cancelled) return;

      const resolvedUrl = (savedUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
      setServerUrl(resolvedUrl);
      setCustomServerInput(resolvedUrl);
      currentServerUrlRef.current = resolvedUrl;

      if (savedCookie) {
        pushRegisteredCookieRef.current = savedCookie;
        setIsAuthenticated(true);
        NativeCallSync.syncAuthToNative({
          serverUrl: resolvedUrl,
          sessionCookie: savedCookie,
        });
        void registerForPushNotifications();
        if (!NativeCallSync.isAvailable()) {
          void syncLocalNotificationsFallback();
        }
      }

      let startUri = resolvedUrl;
      const initialLeadId = parseDreamDeskLeadUrl(initialAppUrl);
      if (initialLeadId) {
        launchedFromDeepLinkRef.current = true;
        startUri = buildDeepLinkUrl(resolvedUrl, { leadId: initialLeadId, view: "leads" });
      } else if (lastResponse) {
        const data = lastResponse.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        const actionId = lastResponse.actionIdentifier;
        if (
          actionId &&
          actionId !== Notifications.DEFAULT_ACTION_IDENTIFIER &&
          data?.broadcast_id
        ) {
          void handleNotificationResponse(lastResponse, true);
        } else {
          const coldLink = extractDeepLink(data);
          if (coldLink) {
            launchedFromDeepLinkRef.current = true;
            handledNotifIdsRef.current.add(lastResponse.notification.request.identifier);
            startUri = buildDeepLinkUrl(resolvedUrl, coldLink);
          }
        }
      }

      setInitialUri(startUri);
      setBooted(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [handleNotificationResponse]);

  // Warm/background deep link listener (e.g., dreamdesk://lead/<id> from Caller ID overlay)
  useEffect(() => {
    const sub = Linking.addEventListener("url", ({ url }) => {
      const leadId = parseDreamDeskLeadUrl(url);
      if (leadId) {
        navigateToDeepLink({ leadId, view: "leads" });
      }
    });
    return () => sub.remove();
  }, [navigateToDeepLink]);

  // Warm/background notification tap listener
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleNotificationResponse(response, false);
    });
    return () => sub.remove();
  }, [handleNotificationResponse]);

  // Reload if serverUrl changed in CallSyncSetupScreen, and always push fresh native status on focus
  useFocusEffect(
    useCallback(() => {
      let active = true;
      MobileApiClient.getServerUrl()
        .then((latestUrl) => {
          if (!active) return;
          const clean = (latestUrl || DEFAULT_SERVER_URL).replace(/\/+$/, "");
          if (booted && clean !== currentServerUrlRef.current) {
            currentServerUrlRef.current = clean;
            setServerUrl(clean);
            setCustomServerInput(clean);
            setInitialUri(clean);
            setHasError(false);
            setErrorDetail("");
            setInitialLoading(true);
            isWebReadyRef.current = false;
            setWebViewKey((k) => k + 1);
          } else if (isWebReadyRef.current) {
            pushNativeStatusToWeb(clean);
          }
        })
        .catch(() => {});

      return () => {
        active = false;
      };
    }, [booted, pushNativeStatusToWeb])
  );

  // Double-back-to-exit helper for ROOT state
  const handleRootBack = useCallback(() => {
    const now = Date.now();
    if (now - lastBackPressRef.current < 2000) {
      BackHandler.exitApp();
      return;
    }
    lastBackPressRef.current = now;
    if (Platform.OS === "android") {
      ToastAndroid.show("Press back again to exit", ToastAndroid.SHORT);
    }
  }, []);

  // Android hardware back button (ONLY active when WebAppShellScreen is focused)
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;

      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (hasErrorRef.current || !isWebReadyRef.current || !webViewRef.current) {
          if (!hasErrorRef.current && canGoBackRef.current && webViewRef.current) {
            webViewRef.current.goBack();
            return true;
          }
          handleRootBack();
          return true;
        }

        webViewRef.current.injectJavaScript(`
          (function() {
            try {
              var out = typeof window.handleAndroidHardwareBack === "function"
                ? window.handleAndroidHardwareBack()
                : null;
              if (!out) {
                out = window.history.length > 1 ? "WEB_BACK" : "ROOT";
              }
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  type: "BACK_RESULT",
                  outcome: out
                }));
              }
            } catch (e) {
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  type: "BACK_RESULT",
                  outcome: "ROOT"
                }));
              }
            }
          })();
          true;
        `);
        return true;
      });

      return () => sub.remove();
    }, [handleRootBack])
  );

  // AppState listener: trigger CallSync after returning from tel: dialer & refresh native status
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (
        (prevState === "background" || prevState === "inactive") &&
        nextState === "active"
      ) {
        if (pendingDialRef.current) {
          const dial = pendingDialRef.current;
          pendingDialRef.current = null;
          const elapsedSec = Math.max(1, Math.round((Date.now() - dial.startedAt) / 1000));
          const initialLastCallMs = NativeCallSync.isAvailable()
            ? NativeCallSync.checkPermissionsAndHealth()?.lastCallAtMs ?? 0
            : 0;

          const runPostDialSyncPass = (attemptMs: number, shouldStopIfFound: boolean) => {
            setTimeout(() => {
              const latestCall: NativeLatestCall | null = NativeCallSync.isAvailable()
                ? NativeCallSync.getLatestWorkSimCall(dial.startedAt - 5000)
                : null;

              const emitReturned = () => {
                if (!webViewRef.current) return;
                const callDetail = JSON.stringify({
                  latestCall,
                  elapsedSec,
                  dialUrl: dial.url,
                  attemptMs,
                });
                webViewRef.current.injectJavaScript(`
                  (function() {
                    try {
                      window.dispatchEvent(new CustomEvent("dreamdesk:call-returned", {
                        detail: ${callDetail}
                      }));
                    } catch (e) {}
                  })();
                  true;
                `);
              };

              if (NativeCallSync.isAvailable()) {
                void NativeCallSync.syncNow().then((afterHealth) => {
                  pushNativeStatusToWeb();
                  const advanced = (afterHealth?.lastCallAtMs ?? 0) > initialLastCallMs;
                  if (advanced || !shouldStopIfFound || latestCall) {
                    emitReturned();
                  }
                });
              } else {
                emitReturned();
              }
            }, attemptMs);
          };

          // Multi-step retry burst covers Android CallLog flush delay (0.5s - 4s)
          runPostDialSyncPass(1000, false);
          runPostDialSyncPass(3000, true);
          runPostDialSyncPass(6500, true);
        } else if (isWebReadyRef.current) {
          pushNativeStatusToWeb();
          if (NativeCallSync.isAvailable()) {
            setTimeout(() => {
              void NativeCallSync.syncNow().then(() => {
                pushNativeStatusToWeb();
              });
            }, 1200);
          }
        }

        if (pushRegisteredCookieRef.current && !NativeCallSync.isAvailable()) {
          void syncLocalNotificationsFallback();
        }
      }
    });

    return () => sub.remove();
  }, [pushNativeStatusToWeb]);

  // Lightweight foreground notification poll while authenticated in WebView shell (fallback when native module unavailable)
  useEffect(() => {
    if (!isAuthenticated || NativeCallSync.isAvailable()) return;
    const interval = setInterval(() => {
      if (appStateRef.current === "active" && pushRegisteredCookieRef.current) {
        void syncLocalNotificationsFallback();
      }
    }, 25000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  const bootstrapScript = useMemo(() => {
    return buildStatusInjectScript(buildNativeStatusPayload(serverUrl));
  }, [serverUrl, webViewKey]);

  const handleWebMessage = useCallback(
    async (event: WebViewMessageEvent) => {
      let msg: WebBridgeMessage;
      try {
        msg = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== "string") return;

      switch (msg.type) {
        case "AUTH_SYNC": {
          const rawCookie =
            typeof msg.sessionCookie === "string" && msg.sessionCookie.trim()
              ? msg.sessionCookie.trim()
              : typeof msg.sessionId === "string" && msg.sessionId.trim()
              ? `dreamdesk_session=${msg.sessionId.trim()}`
              : null;

          if (rawCookie) {
            await MobileApiClient.setSessionCookie(rawCookie);
            NativeCallSync.syncAuthToNative({
              serverUrl: currentServerUrlRef.current,
              sessionCookie: rawCookie,
            });
            setIsAuthenticated(true);

            if (pushRegisteredCookieRef.current !== rawCookie) {
              pushRegisteredCookieRef.current = rawCookie;
              void registerForPushNotifications();
              if (!NativeCallSync.isAvailable()) {
                void syncLocalNotificationsFallback();
              }
            }

            if (NativeCallSync.isAvailable()) {
              const h = NativeCallSync.checkPermissionsAndHealth();
              if (
                h &&
                h.workSimSlot >= 0 &&
                !h.enabled &&
                h.hasCallLogPermission &&
                h.hasPhoneStatePermission
              ) {
                NativeCallSync.configureSync({
                  serverUrl: currentServerUrlRef.current,
                  sessionCookie: rawCookie,
                  enabled: true,
                });
                void NativeCallSync.syncNow().then(() => pushNativeStatusToWeb());
              } else if (
                msg.source !== "login" &&
                !autoSetupPromptedRef.current &&
                !launchedFromDeepLinkRef.current &&
                h
              ) {
                clearSetupCheckTimer();
                setupCheckTimerRef.current = setTimeout(() => {
                  setupCheckTimerRef.current = null;
                  if (
                    autoSetupPromptedRef.current ||
                    launchedFromDeepLinkRef.current ||
                    !NativeCallSync.isAvailable() ||
                    !navigation.isFocused()
                  ) {
                    return;
                  }
                  const freshHealth = NativeCallSync.checkPermissionsAndHealth();
                  if (!freshHealth) return;
                  const setupIncomplete =
                    !freshHealth.hasCallLogPermission ||
                    !freshHealth.hasPhoneStatePermission ||
                    freshHealth.workSimSlot < 0;
                  if (!setupIncomplete) return;

                  void getSetupState().then((state) => {
                    if (
                      autoSetupPromptedRef.current ||
                      launchedFromDeepLinkRef.current ||
                      !navigation.isFocused()
                    ) {
                      return;
                    }
                    const snoozeExpired = !state.snoozeUntil || Date.now() > state.snoozeUntil;
                    const needsPrompt =
                      !state.completedAt ||
                      !freshHealth.hasCallLogPermission ||
                      !freshHealth.hasPhoneStatePermission;
                    if (snoozeExpired && needsPrompt) {
                      autoSetupPromptedRef.current = true;
                      navigation.navigate("CallSyncSetup", { fromLogin: true });
                    }
                  });
                }, 250);
              }
            }
          }
          pushNativeStatusToWeb();
          break;
        }

        case "AUTH_LOGOUT": {
          clearSetupCheckTimer();
          pushRegisteredCookieRef.current = null;
          autoSetupPromptedRef.current = false;
          setIsAuthenticated(false);
          NativeCallSync.stopNativeSyncOnLogout();
          await unregisterPushNotifications();
          await MobileApiClient.setSessionCookie(null);
          pushNativeStatusToWeb();
          break;
        }

        case "OPEN_CALLSYNC_SETUP": {
          navigation.navigate("CallSyncSetup");
          break;
        }

        case "SYNC_NOW": {
          await NativeCallSync.syncNow();
          pushNativeStatusToWeb();
          setTimeout(() => pushNativeStatusToWeb(), 1500);
          break;
        }

        case "GET_CALLSYNC_STATUS": {
          pushNativeStatusToWeb();
          break;
        }

        case "REGISTER_PUSH": {
          void registerForPushNotifications();
          break;
        }

        case "THEME_CHANGE": {
          if (msg.theme === "dark" || msg.theme === "light") {
            setMode(msg.theme);
          }
          break;
        }

        case "BACK_RESULT": {
          if (msg.outcome === "HANDLED") {
            return;
          }
          if (msg.outcome === "WEB_BACK" && canGoBackRef.current && webViewRef.current) {
            webViewRef.current.goBack();
            return;
          }
          handleRootBack();
          break;
        }

        default:
          break;
      }
    },
    [clearSetupCheckTimer, handleRootBack, navigation, pushNativeStatusToWeb, setMode]
  );

  const handleShouldStartLoadWithRequest = useCallback(
    (request: ShouldStartLoadRequest): boolean => {
      const url = request?.url || "";
      if (!url) return false;

      const lower = url.toLowerCase();

      // Always allow internal browser/blob/data URLs
      if (
        lower.startsWith("about:") ||
        lower.startsWith("blob:") ||
        lower.startsWith("data:")
      ) {
        return true;
      }

      // Intercept phone, mail, SMS, WhatsApp, and Android intents (NO canOpenURL gate for Android 11+)
      const isExternalScheme =
        lower.startsWith("tel:") ||
        lower.startsWith("mailto:") ||
        lower.startsWith("sms:") ||
        lower.startsWith("whatsapp:") ||
        lower.startsWith("intent:") ||
        lower.startsWith("https://wa.me") ||
        lower.startsWith("http://wa.me") ||
        lower.startsWith("https://api.whatsapp.com") ||
        lower.startsWith("http://api.whatsapp.com");

      if (isExternalScheme) {
        if (lower.startsWith("tel:")) {
          pendingDialRef.current = { startedAt: Date.now(), url };
        }
        Linking.openURL(url).catch(() => {
          if (lower.startsWith("tel:")) {
            pendingDialRef.current = null;
          }
        });
        return false;
      }

      // Allow same-host (and subdomain) navigation inside WebView
      const currentHost = safeHostname(currentServerUrlRef.current);
      const targetHost = safeHostname(url);
      if (
        currentHost &&
        targetHost &&
        targetHost !== currentHost &&
        !targetHost.endsWith(`.${currentHost}`)
      ) {
        Linking.openURL(url).catch(() => {});
        return false;
      }

      return true;
    },
    []
  );

  const handleNavigationStateChange = useCallback(
    (navState: WebViewNavigation) => {
      canGoBackRef.current = Boolean(navState.canGoBack);
      const urlStr = String(navState.url || "").toLowerCase();
      const onLogin = urlStr.includes("/login");
      setIsOnLoginPage(onLogin);
      if (onLogin) {
        clearSetupCheckTimer();
        autoSetupPromptedRef.current = false;
        pushRegisteredCookieRef.current = null;
        setIsAuthenticated(false);
      }
    },
    [clearSetupCheckTimer]
  );

  const handleSwitchServer = useCallback(async (nextUrl: string) => {
    const trimmed = nextUrl.trim().replace(/\/+$/, "");
    if (!trimmed) return;
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

    await MobileApiClient.setServerUrl(normalized);
    currentServerUrlRef.current = normalized;
    setServerUrl(normalized);
    setCustomServerInput(normalized);
    setInitialUri(normalized);
    setHasError(false);
    setErrorDetail("");
    setInitialLoading(true);
    isWebReadyRef.current = false;
    setWebViewKey((k) => k + 1);
  }, []);

  const handleRetry = useCallback(() => {
    setHasError(false);
    setErrorDetail("");
    setInitialLoading(true);
    isWebReadyRef.current = false;
    setWebViewKey((k) => k + 1);
  }, []);

  if (!booted) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
        edges={["top", "bottom"]}
      >
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top", "bottom"]}
    >
      <WebViewComponent
        key={webViewKey}
        ref={webViewRef}
        source={{ uri: initialUri }}
        style={[styles.webview, { backgroundColor: colors.background }]}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        cacheEnabled
        allowFileAccess
        setSupportMultipleWindows={false}
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        overScrollMode="never"
        bounces={false}
        allowsBackForwardNavigationGestures={false}
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        applicationNameForUserAgent={`DreamDeskMobile/${Constants.expoConfig?.version || "2.0.0"}`}
        injectedJavaScriptBeforeContentLoaded={bootstrapScript}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onMessage={handleWebMessage}
        onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
        onNavigationStateChange={handleNavigationStateChange}
        onLoadEnd={() => {
          setInitialLoading(false);
          if (!hasErrorRef.current) {
            isWebReadyRef.current = true;
            pushNativeStatusToWeb();
            if (pendingDeepLinkRef.current) {
              const nextLink = pendingDeepLinkRef.current;
              pendingDeepLinkRef.current = null;
              navigateToDeepLink(nextLink);
            }
          }
        }}
        onError={(syntheticEvent) => {
          const { description } = syntheticEvent.nativeEvent;
          setInitialLoading(false);
          setHasError(true);
          isWebReadyRef.current = false;
          setErrorDetail(description || "Could not reach the DreamDesk server.");
        }}
        onHttpError={(syntheticEvent) => {
          const { statusCode } = syntheticEvent.nativeEvent;
          if (statusCode >= 502) {
            setInitialLoading(false);
            setHasError(true);
            isWebReadyRef.current = false;
            setErrorDetail(`Server returned HTTP ${statusCode}.`);
          }
        }}
        onRenderProcessGone={() => {
          isWebReadyRef.current = false;
          setInitialLoading(true);
          setWebViewKey((k) => k + 1);
        }}
      />

      {(!isAuthenticated || isOnLoginPage || showSlowServerPill) && !hasError && (
        <TouchableOpacity
          onPress={() => navigation.navigate("CallSyncSetup", { initialStep: "server" })}
          activeOpacity={0.85}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={[
            styles.preLoginServerPill,
            {
              top: Math.max(insets.top, Platform.OS === "android" ? StatusBar.currentHeight || 28 : 12) + 10,
              backgroundColor: colors.card,
              borderColor: colors.borderStrong,
            },
          ]}
        >
          <Server size={13} color={colors.primary} />
          <Text style={[styles.preLoginServerPillText, { color: colors.textPrimary }]}>
            Server
          </Text>
        </TouchableOpacity>
      )}

      {initialLoading && !hasError && (
        <View style={[styles.overlay, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textMuted }]}>
            Loading DreamDesk CRM...
          </Text>
        </View>
      )}

      {hasError && (
        <View style={[styles.overlay, { backgroundColor: colors.background }]}>
          <View style={[styles.errorCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.errorIconWrap, { backgroundColor: colors.dangerMuted }]}>
              <WifiOff size={24} color={colors.danger} />
            </View>
            <Text style={[styles.errorTitle, { color: colors.textPrimary }]}>
              Unable to Connect
            </Text>
            <Text style={[styles.errorSubtitle, { color: colors.textSecondary }]}>
              {errorDetail || "Check your internet connection or switch server URL below."}
            </Text>
            <Text style={[styles.currentHostText, { color: colors.textMuted }]} numberOfLines={1}>
              {serverUrl}
            </Text>

            <TouchableOpacity
              onPress={handleRetry}
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              activeOpacity={0.85}
            >
              <RefreshCw size={16} color="#ffffff" />
              <Text style={styles.primaryBtnText}>Retry Connection</Text>
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={styles.serverHeaderRow}>
              <Server size={14} color={colors.primaryLight} />
              <Text style={[styles.serverSectionLabel, { color: colors.textSecondary }]}>
                Switch Server URL
              </Text>
            </View>

            <View style={styles.presetRow}>
              {SERVER_PRESETS.map((preset) => {
                const active = serverUrl === preset.url;
                return (
                  <TouchableOpacity
                    key={preset.url}
                    onPress={() => void handleSwitchServer(preset.url)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.cardMuted,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        { color: active ? colors.primaryLight : colors.textSecondary },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.customUrlRow}>
              <TextInput
                value={customServerInput}
                onChangeText={setCustomServerInput}
                placeholder="https://dreamdesk.assistt.in"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={[
                  styles.customUrlInput,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TouchableOpacity
                onPress={() => void handleSwitchServer(customServerInput)}
                style={[styles.connectBtn, { backgroundColor: colors.cardMuted, borderColor: colors.border }]}
              >
                <Text style={[styles.connectBtnText, { color: colors.textPrimary }]}>Go</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => navigation.navigate("CallSyncSetup")}
              style={[
                styles.callSyncLinkBtn,
                { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" },
              ]}
            >
              <Radio size={15} color={colors.primaryLight} />
              <Text style={[styles.callSyncLinkText, { color: colors.primaryLight }]}>
                Open Call Sync &amp; Work SIM Settings
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  webview: {
    flex: 1,
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  loadingText: {
    marginTop: 14,
    fontSize: 14,
    fontWeight: "600",
  },
  errorCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  errorIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  errorSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  currentHostText: {
    fontSize: 12,
    textAlign: "center",
    fontFamily: Platform.OS === "android" ? "monospace" : undefined,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  divider: {
    height: 1,
    marginVertical: 2,
  },
  serverHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  serverSectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  presetRow: {
    flexDirection: "row",
    gap: 8,
  },
  presetChip: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  presetChipText: {
    fontSize: 13,
    fontWeight: "700",
  },
  customUrlRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  customUrlInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  connectBtn: {
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  connectBtnText: {
    fontSize: 13,
    fontWeight: "700",
  },
  callSyncLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  callSyncLinkText: {
    fontSize: 13,
    fontWeight: "700",
  },
  preLoginServerPill: {
    position: "absolute",
    left: 14,
    zIndex: 30,
    elevation: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  preLoginServerPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
});
