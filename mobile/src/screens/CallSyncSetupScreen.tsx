import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  PermissionsAndroid,
  Platform,
  ActivityIndicator,
  TextInput,
  Animated,
  Easing,
  Linking,
  Keyboard,
  KeyboardAvoidingView,
} from "react-native";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../context/ThemeContext";
import { DEFAULT_SERVER_URL, MobileApiClient } from "../api/mobileApiClient";
import { SERVER_PRESETS } from "./WebAppShellScreen";
import {
  NativeBackfillProgress,
  NativeCallSync,
  NativeDeviceBrandInfo,
  NativeSimInfo,
  NativeSyncHealth,
  getBrandGuide,
} from "../services/nativeCallSync";
import { markSetupCompleted, markSetupDismissed } from "../services/setupState";
import { OnboardingGraphic, OnboardingStepKey } from "../components/OnboardingGraphic";
import type { RootStackParamList } from "../navigation/RootNavigator";
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Server,
  Check,
  FolderOpen,
  PhoneIncoming,
  History,
  BatteryCharging,
  ShieldCheck,
  Signal,
  RotateCcw,
  X,
} from "lucide-react-native";

interface RecentAccountRow {
  accountId: string;
  component: string;
  sampleNumber: string;
  lastCallMs: number;
  callCount: number;
}

interface WizardStepMeta {
  key: OnboardingStepKey;
  eyebrow: string;
  titleLine1: string;
  titleLine2: string;
  lead: string;
  highlight: string;
  optional?: boolean;
}

const WIZARD_STEPS: WizardStepMeta[] = [
  {
    key: "permissions",
    eyebrow: "ACCESS",
    titleLine1: "Allow Call &",
    titleLine2: "Alert Access",
    lead: "One tap enables call logs, phone state, SIM info, and ",
    highlight: "live alerts.",
  },
  {
    key: "sim",
    eyebrow: "WORK SIM",
    titleLine1: "Pick Your",
    titleLine2: "Work SIM",
    lead: "Tap your office SIM to turn live sync ON. ",
    highlight: "Personal calls stay private.",
  },
  {
    key: "recording",
    eyebrow: "RECORDINGS",
    titleLine1: "Link Call",
    titleLine2: "Recordings",
    lead: "Automatically attach call audio from your device to ",
    highlight: "matched leads.",
    optional: true,
  },
  {
    key: "overlay",
    eyebrow: "CALLER ID",
    titleLine1: "Caller ID",
    titleLine2: "Lead Popup",
    lead: "See lead name, stage, and last note ",
    highlight: "before you answer.",
    optional: true,
  },
  {
    key: "battery",
    eyebrow: "RELIABILITY",
    titleLine1: "Keep Sync",
    titleLine2: "Always Awake",
    lead: "Exempt DreamDesk from battery saver so ",
    highlight: "calls sync 24/7.",
    optional: true,
  },
  {
    key: "server",
    eyebrow: "SERVER & SYNC",
    titleLine1: "Connect &",
    titleLine2: "Backfill",
    lead: "Switch servers, check sync health, or ",
    highlight: "import recent history.",
    optional: true,
  },
];

const FALLBACK_PRESETS = [{ label: "Production", url: DEFAULT_SERVER_URL }];

function extractHost(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
}

function formatStepNumber(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatShortTime(ms?: number): string {
  if (!ms || ms <= 0) return "—";
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatBackfillSpan(oldestMs?: number): string {
  if (!oldestMs || oldestMs <= 0) return "";
  const dateStr = new Date(oldestMs).toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const diffDays = Math.max(0, Math.floor((Date.now() - oldestMs) / (86400 * 1000)));
  if (diffDays >= 60) {
    const months = Math.floor(diffDays / 30);
    return `${dateStr} (${months} month${months === 1 ? "" : "s"} ago)`;
  }
  if (diffDays >= 1) {
    return `${dateStr} (${diffDays} day${diffDays === 1 ? "" : "s"} ago)`;
  }
  return `${dateStr} (today)`;
}

function getStepIndexForKey(key?: OnboardingStepKey): number {
  if (!key) return 0;
  const idx = WIZARD_STEPS.findIndex((s) => s.key === key);
  return idx >= 0 ? idx : 0;
}

export function CallSyncSetupScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "CallSyncSetup">>();
  const insets = useSafeAreaInsets();
  const isNative = NativeCallSync.isAvailable();

  const initialIdx = getStepIndexForKey(route.params?.initialStep);
  const [stepIndex, setStepIndex] = useState(initialIdx);
  const [health, setHealth] = useState<NativeSyncHealth | null>(null);
  const [brandInfo, setBrandInfo] = useState<NativeDeviceBrandInfo | null>(null);
  const [sims, setSims] = useState<NativeSimInfo[]>([]);
  const [recentAccounts, setRecentAccounts] = useState<RecentAccountRow[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [savedServerUrl, setSavedServerUrl] = useState(DEFAULT_SERVER_URL);
  const [savingServer, setSavingServer] = useState(false);
  const [backfillState, setBackfillState] = useState<NativeBackfillProgress | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [troubleshootExpanded, setTroubleshootExpanded] = useState(false);
  const [kbHeight, setKbHeight] = useState(0);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const livePillScale = useRef(new Animated.Value(1)).current;
  const livePillOpacity = useRef(new Animated.Value(1)).current;
  const autoExpandedTroubleRef = useRef(false);

  const refreshState = useCallback(() => {
    if (!isNative) return;
    setBrandInfo(NativeCallSync.getDeviceBrandInfo());
    const nextHealth = NativeCallSync.checkPermissionsAndHealth();
    setHealth(nextHealth);
    const simData = NativeCallSync.getAvailableSims() as {
      sims: NativeSimInfo[];
      recentAccountIds: string[];
      recentAccounts?: RecentAccountRow[];
    };
    setSims(simData.sims ?? []);
    setRecentAccounts(simData.recentAccounts ?? []);
    if ((nextHealth?.skippedSimCount ?? 0) > 0 && !autoExpandedTroubleRef.current) {
      setTroubleshootExpanded(true);
      autoExpandedTroubleRef.current = true;
    }
  }, [isNative]);

  useEffect(() => {
    refreshState();
    MobileApiClient.getServerUrl()
      .then((url) => {
        setServerUrl(url);
        setSavedServerUrl(url);
      })
      .catch(() => {});

    if (!isNative) return;
    const sub = NativeCallSync.addBackfillProgressListener((ev) => {
      setBackfillState(ev);
      if (ev.backfillStatus === "scanning" || ev.backfillStatus === "syncing") {
        setBackfilling(true);
      } else {
        setBackfilling(false);
        refreshState();
      }
    });
    return () => sub.remove();
  }, [refreshState, isNative]);

  // Honor route.params.initialStep when navigating into an already-mounted modal
  useEffect(() => {
    if (route.params?.initialStep) {
      const targetIdx = getStepIndexForKey(route.params.initialStep);
      setStepIndex(targetIdx);
    }
  }, [route.params?.initialStep]);

  // Track Android keyboard height so bottom dock hides and server input stays visible
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const showSub = Keyboard.addListener("keyboardDidShow", (ev) => {
      setKbHeight(ev.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setKbHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const animateToStep = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= WIZARD_STEPS.length || nextIndex === stepIndex) return;
    Keyboard.dismiss();
    const dir = nextIndex > stepIndex ? 1 : -1;
    slideAnim.setValue(dir * 28);
    fadeAnim.setValue(0);
    setStepIndex(nextIndex);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const triggerLiveSyncPop = () => {
    livePillScale.setValue(0.92);
    livePillOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(livePillScale, {
        toValue: 1,
        friction: 6,
        tension: 120,
        useNativeDriver: true,
      }),
      Animated.timing(livePillOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const brandGuide = getBrandGuide(
    brandInfo?.manufacturer,
    brandInfo?.brand,
    brandInfo?.isGoogleDialer
  );

  const allCorePermsGranted = Boolean(
    health?.hasCallLogPermission && health?.hasPhoneStatePermission
  );
  const workSimSelected = (health?.workSimSlot ?? -1) >= 0;
  const folderSelected = Boolean(health?.recordingTreeUri);
  const overlayGranted = Boolean(health?.canDrawOverlays);
  const batteryExempt = Boolean(health?.batteryExempt);
  const syncEnabled = Boolean(health?.enabled);
  const setupIncomplete = !allCorePermsGranted || !workSimSelected;

  const stepCompleted: Record<OnboardingStepKey, boolean> = {
    permissions: allCorePermsGranted,
    sim: workSimSelected && syncEnabled,
    recording: folderSelected,
    overlay: overlayGranted,
    battery: batteryExempt,
    server: syncEnabled && !health?.lastError,
  };

  const handleClose = async () => {
    Keyboard.dismiss();
    if (setupIncomplete) {
      await markSetupDismissed(24);
    }
    navigation.goBack();
  };

  const handleFinish = async () => {
    Keyboard.dismiss();
    await markSetupCompleted();
    navigation.goBack();
  };

  const handleSaveServerUrl = async (targetUrl?: string) => {
    const raw = (targetUrl ?? serverUrl).trim().replace(/\/+$/, "");
    if (!raw) {
      Alert.alert("Invalid URL", "Please enter a valid DreamDesk server URL.");
      return;
    }
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setSavingServer(true);
    Keyboard.dismiss();
    try {
      const hostChanged = extractHost(normalized) !== extractHost(savedServerUrl);
      if (hostChanged) {
        await MobileApiClient.setSessionCookie(null);
      }
      await MobileApiClient.setServerUrl(normalized);
      setServerUrl(normalized);
      setSavedServerUrl(normalized);
      Alert.alert(
        "Server Updated",
        `Connected to:\n${normalized}\n\nTap Enter DreamDesk to load this server.`
      );
    } finally {
      setSavingServer(false);
    }
  };

  const handleRequestPermissions = async () => {
    if (Platform.OS !== "android") return;
    try {
      const perms: Array<(typeof PermissionsAndroid.PERMISSIONS)[keyof typeof PermissionsAndroid.PERMISSIONS]> = [
        PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
        PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
      ];
      if (PermissionsAndroid.PERMISSIONS.READ_PHONE_NUMBERS) {
        perms.push(PermissionsAndroid.PERMISSIONS.READ_PHONE_NUMBERS);
      }
      if (PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS) {
        perms.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      await PermissionsAndroid.requestMultiple(perms);
      refreshState();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not request permissions.";
      Alert.alert("Permission Error", msg);
    }
  };

  const handleSelectWorkSim = async (sim: NativeSimInfo) => {
    const label = `SIM ${sim.slotIndex + 1} · ${sim.carrierName}`;
    const [url, sessionCookie] = await Promise.all([
      MobileApiClient.getServerUrl(),
      MobileApiClient.getSessionCookie(),
    ]);
    const hasAuth = Boolean(sessionCookie);
    const next = NativeCallSync.configureSync({
      workSimSlot: sim.slotIndex,
      workSimSubId: sim.subscriptionId,
      workSimIccId: sim.iccId,
      workSimLabel: label,
      workSimRawLabel: sim.displayName || sim.carrierName || "",
      workSimAccountId: "",
      serverUrl: url,
      sessionCookie: sessionCookie || "",
      enabled: hasAuth,
    });
    if (next) {
      setHealth(next);
      if (hasAuth && next.enabled) {
        triggerLiveSyncPop();
      }
    }
    if (hasAuth) {
      void NativeCallSync.syncNow().then((synced) => {
        if (synced) setHealth(synced);
        setTimeout(refreshState, 900);
      });
    }
  };

  const handleLockAccountId = (accountId: string) => {
    const next = NativeCallSync.configureSync({ workSimAccountId: accountId });
    if (next) setHealth(next);
    Alert.alert("Account ID Locked", `Work SIM locked to CallLog account ID: ${accountId}`);
    refreshState();
  };

  const handleResetAccountId = () => {
    const next = NativeCallSync.configureSync({ workSimAccountId: "" });
    if (next) setHealth(next);
    Alert.alert("Auto-Detect Restored", "Cleared manual SIM account lock and reset skip counter.");
    refreshState();
  };

  const openRecordingFolderPicker = async () => {
    try {
      const picked = await NativeCallSync.pickRecordingFolder();
      if (picked) {
        NativeCallSync.configureSync({ recordingEnabled: true });
        refreshState();
        Alert.alert("Folder Selected", `Recordings will be matched from: ${picked.displayName}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not open recording folder picker.";
      Alert.alert("Folder Error", msg);
    }
  };

  const handlePickRecordingFolder = () => {
    if (brandGuide.tier === 2 && !folderSelected) {
      Alert.alert(
        "Stock Google Dialer Limitation",
        `${brandGuide.brandLabel} uses stock Google Phone, which hides its own recordings from all apps.\n\nIf you use a 3rd-party call recorder (e.g. Cube ACR or ACR Phone) that saves audio files to shared storage, tap "Choose Folder Anyway" to select that folder.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Choose Folder Anyway", onPress: () => void openRecordingFolderPicker() },
        ]
      );
      return;
    }
    void openRecordingFolderPicker();
  };

  const handleToggleRecording = (val: boolean) => {
    if (val && !folderSelected) {
      handlePickRecordingFolder();
      return;
    }
    const next = NativeCallSync.configureSync({ recordingEnabled: val });
    if (next) setHealth(next);
  };

  const handleRequestOverlay = () => {
    NativeCallSync.requestOverlayPermission();
    setTimeout(refreshState, 1500);
  };

  const handleToggleOverlay = (val: boolean) => {
    const next = NativeCallSync.configureSync({ callerIdOverlayEnabled: val });
    if (next) setHealth(next);
  };

  const handleRequestBattery = () => {
    NativeCallSync.requestBatteryOptimizationExemption();
    setTimeout(refreshState, 1500);
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const [url, sessionCookie] = await Promise.all([
        MobileApiClient.getServerUrl(),
        MobileApiClient.getSessionCookie(),
      ]);
      if (sessionCookie && (health?.workSimSlot ?? -1) >= 0 && !health?.enabled) {
        NativeCallSync.configureSync({
          serverUrl: url,
          sessionCookie,
          enabled: true,
        });
      }
      const next = await NativeCallSync.syncNow();
      if (next) {
        setHealth(next);
        if (next.lastError) {
          Alert.alert("Sync Issue", next.lastError);
        } else if ((next.skippedSimCount ?? 0) > 0) {
          setTroubleshootExpanded(true);
          Alert.alert(
            "SIM Filter Notice",
            `${next.skippedSimCount} recent call(s) were skipped by the Dual-SIM filter. Open SIM Troubleshooting below to review account IDs.`
          );
        } else {
          Alert.alert(
            "Live Sync Complete",
            `Queue: ${next.pendingCallsCount} call(s) · Last call: ${formatShortTime(next.lastCallAtMs)}`
          );
        }
      }
      setTimeout(() => {
        refreshState();
        setSyncing(false);
      }, 600);
    } catch {
      setSyncing(false);
    }
  };

  const handleStartFullBackfill = async () => {
    if (sims.length >= 2 && (health?.workSimSlot ?? -1) < 0) {
      Alert.alert(
        "Select Work SIM First",
        "Pick your Work SIM in Step 02 so Personal SIM history is never uploaded."
      );
      animateToStep(1);
      return;
    }
    setBackfilling(true);
    try {
      const next = await NativeCallSync.startFullBackfill();
      if (next) {
        setHealth(next);
        setBackfillState({
          backfillStatus: next.backfillStatus || "done",
          backfillTotal: next.backfillTotal || 0,
          backfillDone: next.backfillDone || 0,
          backfillInserted: next.backfillInserted || 0,
          backfillMatched: next.backfillMatched || 0,
          backfillOldestMs: next.backfillOldestMs || 0,
          backfillNewestMs: next.backfillNewestMs || 0,
          backfillCompleted: Boolean(next.backfillCompleted),
          backfillCompletedAtMs: next.backfillCompletedAtMs || 0,
        });
      }
    } catch {
      // status persisted inside SyncPrefs
    } finally {
      setBackfilling(false);
      refreshState();
    }
  };

  const presets = SERVER_PRESETS.length > 0 ? SERVER_PRESETS : FALLBACK_PRESETS;
  const bfStatus = backfillState?.backfillStatus ?? health?.backfillStatus ?? "idle";
  const bfTotal = backfillState?.backfillTotal ?? health?.backfillTotal ?? 0;
  const bfDone = backfillState?.backfillDone ?? health?.backfillDone ?? 0;
  const bfOldestMs = backfillState?.backfillOldestMs ?? health?.backfillOldestMs ?? 0;
  const bfActive = backfilling || bfStatus === "scanning" || bfStatus === "syncing";
  const bfPct = bfTotal > 0 ? Math.min(100, Math.round((bfDone / bfTotal) * 100)) : bfActive ? 10 : 0;

  const currentStep = WIZARD_STEPS[stepIndex];
  const isCurrentDone = stepCompleted[currentStep.key];
  const isLastStep = stepIndex === WIZARD_STEPS.length - 1;
  const lastSyncText = health?.lastSyncAtMs && health.lastSyncAtMs > 0 ? formatShortTime(health.lastSyncAtMs) : "Never";
  const lastCallText = health?.lastCallAtMs && health.lastCallAtMs > 0 ? formatShortTime(health.lastCallAtMs) : "None";
  const skippedSimCount = health?.skippedSimCount ?? 0;
  const lockedAccountId = health?.workSimAccountId ?? "";
  const progressPct = ((stepIndex + 1) / WIZARD_STEPS.length) * 100;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Single Sleek Custom Header */}
      <View style={[styles.topHeader, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.topRow}>
          <Text style={[styles.eyebrowText, { color: colors.textMuted }]}>
            {currentStep.eyebrow} · {formatStepNumber(stepIndex + 1)} / {formatStepNumber(WIZARD_STEPS.length)}
          </Text>

          <View style={styles.headerActions}>
            {!isLastStep && (
              <TouchableOpacity
                onPress={() => animateToStep(WIZARD_STEPS.length - 1)}
                activeOpacity={0.8}
                style={[
                  styles.quickServerBtn,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Server size={12} color={colors.brand} />
                <Text style={[styles.quickServerText, { color: colors.textPrimary }]}>
                  Server
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => void handleClose()}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Close setup"
              style={[
                styles.closeCircle,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <X size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.hairlineTrack, { backgroundColor: colors.border }]}>
          <View
            style={[
              styles.hairlineFill,
              {
                width: `${progressPct}%`,
                backgroundColor: isCurrentDone ? colors.success : colors.brand,
              },
            ]}
          />
        </View>
      </View>

      {/* Main Animated Stage */}
      <ScrollView
        ref={scrollRef}
        style={styles.stageScroll}
        contentContainerStyle={[
          styles.stageContent,
          { paddingBottom: kbHeight > 0 ? kbHeight + 24 : 20 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={{
            opacity: fadeAnim,
            transform: [{ translateX: slideAnim }],
            alignItems: "center",
            width: "100%",
          }}
        >
          {/* Floating Micro-UI Illustration */}
          <OnboardingGraphic
            step={currentStep.key}
            completed={isCurrentDone}
            isGoogleDialer={brandInfo?.isGoogleDialer}
            hostLabel={savedServerUrl}
          />

          {/* Bold 2-Line Headline + Concise Lead */}
          <View style={styles.copyBlock}>
            <Text style={[styles.displayTitle, { color: colors.textPrimary }]}>
              {currentStep.titleLine1}
              {"\n"}
              {currentStep.titleLine2}
            </Text>
            <Text style={[styles.leadText, { color: colors.textMuted }]}>
              {currentStep.lead}
              <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>
                {currentStep.highlight}
              </Text>
            </Text>
          </View>

          {!isNative && currentStep.key !== "server" && (
            <View
              style={[
                styles.inlineNotice,
                { backgroundColor: colors.warningMuted, borderColor: colors.warning + "44" },
              ]}
            >
              <AlertTriangle size={14} color={colors.warning} />
              <Text style={[styles.inlineNoticeText, { color: colors.textSecondary }]}>
                Native call sync requires the Android APK. Server switching works on all devices.
              </Text>
            </View>
          )}

          {/* Action Surface */}
          <View
            style={[
              styles.actionSurface,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            {/* PAGE 1: PERMISSIONS */}
            {currentStep.key === "permissions" && (
              <>
                <View style={styles.permGrid}>
                  {[
                    { label: "Call Logs", ok: Boolean(health?.hasCallLogPermission) },
                    { label: "Phone State", ok: Boolean(health?.hasPhoneStatePermission) },
                    { label: "SIM Info", ok: Boolean(health?.hasPhoneNumbersPermission) },
                    { label: "Alerts", ok: Boolean(health?.hasNotificationsPermission) },
                  ].map((item) => (
                    <View
                      key={item.label}
                      style={[
                        styles.permItem,
                        {
                          backgroundColor: item.ok ? colors.successMuted : colors.background,
                          borderColor: item.ok ? colors.success + "44" : colors.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.permCheckDot,
                          { backgroundColor: item.ok ? colors.success : colors.borderStrong },
                        ]}
                      >
                        {item.ok ? <Check size={10} color="#ffffff" strokeWidth={3} /> : null}
                      </View>
                      <Text
                        style={[
                          styles.permLabel,
                          { color: item.ok ? colors.success : colors.textSecondary },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </View>
                  ))}
                </View>

                <TouchableOpacity
                  disabled={!isNative}
                  onPress={() => void handleRequestPermissions()}
                  activeOpacity={0.85}
                  style={[
                    styles.cardBtn,
                    {
                      backgroundColor: allCorePermsGranted ? colors.successMuted : colors.brandMuted,
                      borderColor: allCorePermsGranted ? colors.success + "55" : colors.brand + "44",
                    },
                  ]}
                >
                  {allCorePermsGranted ? (
                    <CheckCircle2 size={16} color={colors.success} />
                  ) : (
                    <ShieldCheck size={16} color={colors.brand} />
                  )}
                  <Text
                    style={[
                      styles.cardBtnText,
                      { color: allCorePermsGranted ? colors.success : colors.brand },
                    ]}
                  >
                    {allCorePermsGranted ? "Core Access Granted" : "Grant Access"}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {/* PAGE 2: DUAL-SIM PICKER */}
            {currentStep.key === "sim" && (
              <>
                {sims.length === 0 ? (
                  <Text style={[styles.emptyCopy, { color: colors.textMuted }]}>
                    Grant Access on step 01 first so DreamDesk can detect your SIM cards.
                  </Text>
                ) : (
                  <View style={{ gap: 10 }}>
                    {sims.map((sim) => {
                      const selected = health?.workSimSlot === sim.slotIndex;
                      return (
                        <TouchableOpacity
                          key={`${sim.slotIndex}-${sim.subscriptionId}`}
                          onPress={() => void handleSelectWorkSim(sim)}
                          activeOpacity={0.85}
                          style={[
                            styles.simOption,
                            {
                              backgroundColor: selected ? colors.brandMuted : colors.background,
                              borderColor: selected ? colors.brand : colors.border,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.simIconBox,
                              {
                                backgroundColor: selected ? colors.brand : colors.cardMuted,
                              },
                            ]}
                          >
                            <Signal size={16} color={selected ? "#ffffff" : colors.textSecondary} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.simTitle, { color: colors.textPrimary }]}>
                              SIM {sim.slotIndex + 1} · {sim.carrierName}
                            </Text>
                            <Text style={[styles.simSub, { color: colors.textMuted }]}>
                              {sim.number || `Slot ${sim.slotIndex + 1} · Subscription ${sim.subscriptionId}`}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.simTag,
                              {
                                backgroundColor: selected ? colors.brand : colors.cardMuted,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.simTagText,
                                { color: selected ? "#ffffff" : colors.textSecondary },
                              ]}
                            >
                              {selected ? "WORK" : "Select"}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {workSimSelected && syncEnabled ? (
                  <Animated.View
                    style={[
                      styles.autoPilotBanner,
                      {
                        backgroundColor: colors.successMuted,
                        borderColor: colors.success + "44",
                        opacity: livePillOpacity,
                        transform: [{ scale: livePillScale }],
                      },
                    ]}
                  >
                    <CheckCircle2 size={15} color={colors.success} />
                    <Text style={[styles.autoPilotText, { color: colors.success }]}>
                      Live Sync ON — calls upload instantly
                    </Text>
                  </Animated.View>
                ) : workSimSelected && !syncEnabled ? (
                  <View
                    style={[
                      styles.autoPilotBanner,
                      {
                        backgroundColor: colors.warningMuted,
                        borderColor: colors.warning + "44",
                      },
                    ]}
                  >
                    <AlertTriangle size={14} color={colors.warning} />
                    <Text style={[styles.autoPilotText, { color: colors.warning }]}>
                      Work SIM saved. Log in to DreamDesk to start automatic uploads.
                    </Text>
                  </View>
                ) : null}
              </>
            )}

            {/* PAGE 3: CALL RECORDINGS */}
            {currentStep.key === "recording" && (
              <>
                <View style={styles.toggleRow}>
                  <View style={styles.rowTitleWrap}>
                    <View style={[styles.rowIconBadge, { backgroundColor: colors.brandMuted }]}>
                      <FolderOpen size={15} color={colors.brand} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.toggleTitle, { color: colors.textPrimary }]}>
                        Auto-Match Recordings
                      </Text>
                      <View style={styles.oemBadgeRow}>
                        <View
                          style={[
                            styles.oemBadge,
                            {
                              backgroundColor: brandInfo?.isGoogleDialer
                                ? colors.warningMuted
                                : colors.primaryMuted,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.oemBadgeText,
                              {
                                color: brandInfo?.isGoogleDialer
                                  ? colors.warning
                                  : colors.primary,
                              },
                            ]}
                          >
                            {brandGuide.brandLabel}
                            {brandInfo?.isGoogleDialer ? " · Google Phone" : ""}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                  <Switch
                    value={Boolean(health?.recordingEnabled)}
                    onValueChange={handleToggleRecording}
                    disabled={!isNative}
                    trackColor={{ false: colors.borderStrong, true: colors.brand }}
                    thumbColor="#ffffff"
                  />
                </View>

                <View
                  style={[
                    styles.hintPanel,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.hintPath, { color: colors.textSecondary }]} numberOfLines={1}>
                    Folder: {brandGuide.folderHint}
                  </Text>
                </View>

                {brandGuide.playStoreUrl && brandGuide.playStoreLabel ? (
                  <TouchableOpacity
                    onPress={() => void Linking.openURL(brandGuide.playStoreUrl!)}
                    activeOpacity={0.85}
                    style={[
                      styles.cardBtn,
                      {
                        minHeight: 42,
                        backgroundColor: colors.warningMuted,
                        borderColor: colors.warning + "44",
                      },
                    ]}
                  >
                    <ExternalLink size={14} color={colors.warning} />
                    <Text style={[styles.cardBtnText, { fontSize: 13, color: colors.warning }]}>
                      {brandGuide.playStoreLabel}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  disabled={!isNative}
                  onPress={handlePickRecordingFolder}
                  activeOpacity={0.85}
                  style={[
                    styles.cardBtn,
                    {
                      backgroundColor: folderSelected ? colors.successMuted : colors.brandMuted,
                      borderColor: folderSelected ? colors.success + "55" : colors.brand + "44",
                    },
                  ]}
                >
                  {folderSelected ? <CheckCircle2 size={15} color={colors.success} /> : null}
                  <Text
                    style={[
                      styles.cardBtnText,
                      { color: folderSelected ? colors.success : colors.brand },
                    ]}
                    numberOfLines={1}
                  >
                    {folderSelected
                      ? `${health?.recordingFolderName || "Folder Selected"} (Change)`
                      : brandGuide.tier === 2
                      ? "Select Custom Folder"
                      : "Select Recording Folder"}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {/* PAGE 4: CALLER ID OVERLAY */}
            {currentStep.key === "overlay" && (
              <>
                <View style={styles.toggleRow}>
                  <View style={styles.rowTitleWrap}>
                    <View style={[styles.rowIconBadge, { backgroundColor: colors.brandMuted }]}>
                      <PhoneIncoming size={15} color={colors.brand} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.toggleTitle, { color: colors.textPrimary }]}>
                        Caller ID Popup
                      </Text>
                      <Text style={[styles.toggleSub, { color: colors.textMuted }]}>
                        {overlayGranted
                          ? "Ready to display lead details on ring"
                          : "Permission needed to float over calls"}
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={health?.callerIdOverlayEnabled ?? true}
                    onValueChange={handleToggleOverlay}
                    disabled={!isNative}
                    trackColor={{ false: colors.borderStrong, true: colors.brand }}
                    thumbColor="#ffffff"
                  />
                </View>

                <TouchableOpacity
                  disabled={!isNative}
                  onPress={handleRequestOverlay}
                  activeOpacity={0.85}
                  style={[
                    styles.cardBtn,
                    {
                      backgroundColor: overlayGranted ? colors.successMuted : colors.brandMuted,
                      borderColor: overlayGranted ? colors.success + "55" : colors.brand + "44",
                    },
                  ]}
                >
                  {overlayGranted ? <CheckCircle2 size={16} color={colors.success} /> : null}
                  <Text
                    style={[
                      styles.cardBtnText,
                      { color: overlayGranted ? colors.success : colors.brand },
                    ]}
                  >
                    {overlayGranted
                      ? "Display Over Other Apps Allowed"
                      : "Allow Display Over Other Apps"}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {/* PAGE 5: BATTERY OPTIMIZATION */}
            {currentStep.key === "battery" && (
              <>
                <View
                  style={[
                    styles.statusPillWide,
                    {
                      backgroundColor: batteryExempt ? colors.successMuted : colors.warningMuted,
                      borderColor: batteryExempt ? colors.success + "44" : colors.warning + "44",
                    },
                  ]}
                >
                  <BatteryCharging
                    size={16}
                    color={batteryExempt ? colors.success : colors.warning}
                  />
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: batteryExempt ? colors.success : colors.warning },
                    ]}
                  >
                    {batteryExempt
                      ? "Unrestricted — background sync active 24/7"
                      : "Optimized — Android may delay call uploads"}
                  </Text>
                </View>

                <TouchableOpacity
                  disabled={!isNative}
                  onPress={handleRequestBattery}
                  activeOpacity={0.85}
                  style={[
                    styles.cardBtn,
                    {
                      backgroundColor: batteryExempt ? colors.successMuted : colors.brandMuted,
                      borderColor: batteryExempt ? colors.success + "55" : colors.brand + "44",
                    },
                  ]}
                >
                  {batteryExempt ? <CheckCircle2 size={16} color={colors.success} /> : null}
                  <Text
                    style={[
                      styles.cardBtnText,
                      { color: batteryExempt ? colors.success : colors.brand },
                    ]}
                  >
                    {batteryExempt
                      ? "Battery Optimization Disabled"
                      : "Disable Battery Optimization"}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {/* PAGE 6: SERVER, HEALTH, BACKFILL & SIM TROUBLESHOOTING */}
            {currentStep.key === "server" && (
              <>
                {/* Server URL Switcher */}
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeaderRow}>
                    <Server size={14} color={colors.brand} />
                    <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                      Active Server
                    </Text>
                    <Text
                      style={[styles.sectionMeta, { color: colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {extractHost(savedServerUrl)}
                    </Text>
                  </View>

                  <View style={styles.presetRow}>
                    {presets.map((preset) => {
                      const active = savedServerUrl === preset.url;
                      return (
                        <TouchableOpacity
                          key={preset.url}
                          onPress={() => void handleSaveServerUrl(preset.url)}
                          activeOpacity={0.85}
                          style={[
                            styles.presetChip,
                            {
                              backgroundColor: active ? colors.brandMuted : colors.background,
                              borderColor: active ? colors.brand : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.presetText,
                              { color: active ? colors.brand : colors.textSecondary },
                            ]}
                          >
                            {preset.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <TextInput
                    value={serverUrl}
                    onChangeText={setServerUrl}
                    onFocus={() => {
                      setTimeout(() => {
                        scrollRef.current?.scrollToEnd({ animated: true });
                      }, 140);
                    }}
                    placeholder="https://dreamdesk.assistt.in"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    returnKeyType="done"
                    onSubmitEditing={() => void handleSaveServerUrl()}
                    style={[
                      styles.urlInput,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                        color: colors.textPrimary,
                      },
                    ]}
                  />

                  <TouchableOpacity
                    disabled={savingServer}
                    onPress={() => void handleSaveServerUrl()}
                    activeOpacity={0.85}
                    style={[
                      styles.cardBtn,
                      {
                        minHeight: 42,
                        backgroundColor: colors.brandMuted,
                        borderColor: colors.brand + "44",
                      },
                    ]}
                  >
                    <Text style={[styles.cardBtnText, { fontSize: 13, color: colors.brand }]}>
                      {savingServer ? "Saving..." : "Save & Connect"}
                    </Text>
                  </TouchableOpacity>
                </View>

                {isNative && (
                  <>
                    <View style={[styles.sectionDivider, { backgroundColor: colors.border }]} />

                    {/* Live Sync Health Strip */}
                    <View style={styles.healthStripRow}>
                      <View
                        style={[
                          styles.healthStrip,
                          { backgroundColor: colors.background, borderColor: colors.border },
                        ]}
                      >
                        <View style={styles.healthCell}>
                          <Text style={[styles.healthLabel, { color: colors.textMuted }]}>Sync</Text>
                          <Text style={[styles.healthValue, { color: colors.textPrimary }]}>
                            {lastSyncText}
                          </Text>
                        </View>
                        <View style={[styles.healthDivider, { backgroundColor: colors.border }]} />
                        <View style={styles.healthCell}>
                          <Text style={[styles.healthLabel, { color: colors.textMuted }]}>
                            Last call
                          </Text>
                          <Text style={[styles.healthValue, { color: colors.textPrimary }]}>
                            {lastCallText}
                          </Text>
                        </View>
                        <View style={[styles.healthDivider, { backgroundColor: colors.border }]} />
                        <View style={styles.healthCell}>
                          <Text style={[styles.healthLabel, { color: colors.textMuted }]}>Queue</Text>
                          <Text
                            style={[
                              styles.healthValue,
                              {
                                color:
                                  (health?.pendingCallsCount ?? 0) > 0
                                    ? colors.warning
                                    : colors.success,
                              },
                            ]}
                          >
                            {health?.pendingCallsCount ?? 0}
                          </Text>
                        </View>
                      </View>

                      <TouchableOpacity
                        disabled={syncing}
                        onPress={() => void handleSyncNow()}
                        activeOpacity={0.85}
                        accessibilityLabel="Sync now"
                        style={[
                          styles.iconSquareBtn,
                          { backgroundColor: colors.background, borderColor: colors.border },
                        ]}
                      >
                        {syncing ? (
                          <ActivityIndicator size="small" color={colors.brand} />
                        ) : (
                          <RefreshCw size={15} color={colors.brand} />
                        )}
                      </TouchableOpacity>
                    </View>

                    {health?.lastError ? (
                      <View
                        style={[
                          styles.inlineNotice,
                          {
                            backgroundColor: colors.dangerMuted,
                            borderColor: colors.danger + "44",
                            marginBottom: 0,
                          },
                        ]}
                      >
                        <AlertTriangle size={14} color={colors.danger} />
                        <Text style={{ flex: 1, fontSize: 11.5, color: colors.danger }}>
                          {health.lastError}
                        </Text>
                      </View>
                    ) : null}

                    {/* Full History Backfill */}
                    <View
                      style={[
                        styles.backfillCard,
                        { backgroundColor: colors.background, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.sectionHeaderRow}>
                        <History size={14} color={colors.primary} />
                        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                          Full History Backfill
                        </Text>
                        <Text
                          style={[
                            styles.sectionMeta,
                            {
                              fontWeight: "700",
                              color: bfStatus === "done" ? colors.success : colors.primary,
                            },
                          ]}
                        >
                          {bfStatus === "scanning"
                            ? "Scanning…"
                            : bfStatus === "syncing"
                            ? `${bfPct}% (${bfDone}/${bfTotal})`
                            : bfStatus === "done"
                            ? `${bfTotal} calls`
                            : "Ready"}
                        </Text>
                      </View>

                      {(bfActive || bfTotal > 0) && (
                        <View
                          style={[
                            styles.progressTrack,
                            { backgroundColor: colors.cardMuted },
                          ]}
                        >
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${bfStatus === "done" ? 100 : bfPct}%`,
                                backgroundColor:
                                  bfStatus === "done" ? colors.success : colors.primary,
                              },
                            ]}
                          />
                        </View>
                      )}

                      <Text style={[styles.backfillNote, { color: colors.textMuted }]}>
                        {bfOldestMs > 0
                          ? `Synced back to ${formatBackfillSpan(bfOldestMs)}. `
                          : ""}
                        Imports all Work-SIM calls your phone still keeps (many Android phones keep
                        ~500 recent calls). Live sync stores unlimited history on DreamDesk going
                        forward.
                      </Text>

                      <TouchableOpacity
                        disabled={bfActive}
                        onPress={() => void handleStartFullBackfill()}
                        activeOpacity={0.85}
                        style={[
                          styles.cardBtn,
                          {
                            minHeight: 40,
                            backgroundColor:
                              bfStatus === "done" ? colors.successMuted : colors.primaryMuted,
                            borderColor:
                              bfStatus === "done"
                                ? colors.success + "55"
                                : colors.primary + "44",
                          },
                        ]}
                      >
                        {bfActive ? <ActivityIndicator size="small" color={colors.primary} /> : null}
                        <Text
                          style={[
                            styles.cardBtnText,
                            {
                              fontSize: 12.5,
                              color: bfStatus === "done" ? colors.success : colors.primary,
                            },
                          ]}
                        >
                          {bfActive
                            ? "Syncing History…"
                            : bfStatus === "done"
                            ? "Re-Sync Full History"
                            : "Sync Full History"}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Collapsible SIM Troubleshooting */}
                    <View
                      style={[
                        styles.troubleCard,
                        { backgroundColor: colors.background, borderColor: colors.border },
                      ]}
                    >
                      <TouchableOpacity
                        onPress={() => setTroubleshootExpanded((v) => !v)}
                        activeOpacity={0.8}
                        style={styles.collapseHeader}
                      >
                        <View style={styles.rowTitleWrap}>
                          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                            SIM Troubleshooting
                          </Text>
                          {skippedSimCount > 0 ? (
                            <View
                              style={[
                                styles.skipBadge,
                                { backgroundColor: colors.warningMuted },
                              ]}
                            >
                              <Text style={[styles.skipBadgeText, { color: colors.warning }]}>
                                {skippedSimCount} skipped
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        {troubleshootExpanded ? (
                          <ChevronUp size={16} color={colors.textMuted} />
                        ) : (
                          <ChevronDown size={16} color={colors.textMuted} />
                        )}
                      </TouchableOpacity>

                      {troubleshootExpanded && (
                        <View style={{ gap: 8, marginTop: 8 }}>
                          {skippedSimCount > 0 ? (
                            <Text style={[styles.troubleHint, { color: colors.warning }]}>
                              {skippedSimCount} call(s) were skipped by the Dual-SIM filter. Check
                              which account ID below matches your Work SIM calls.
                            </Text>
                          ) : (
                            <Text style={[styles.troubleHint, { color: colors.textMuted }]}>
                              Recent cellular SIM accounts seen in your call log. Only change this
                              if Work-SIM calls are being skipped.
                            </Text>
                          )}

                          {recentAccounts.length === 0 ? (
                            <Text style={[styles.troubleHint, { color: colors.textMuted }]}>
                              No recent cellular account IDs detected yet.
                            </Text>
                          ) : (
                            recentAccounts.map((acc) => {
                              const isLocked = lockedAccountId === acc.accountId;
                              return (
                                <View
                                  key={`${acc.accountId}-${acc.component}`}
                                  style={[
                                    styles.accountRow,
                                    {
                                      backgroundColor: isLocked
                                        ? colors.primaryMuted
                                        : colors.card,
                                      borderColor: isLocked ? colors.primary : colors.border,
                                    },
                                  ]}
                                >
                                  <View style={{ flex: 1 }}>
                                    <Text
                                      style={[styles.accountPrimary, { color: colors.textPrimary }]}
                                      numberOfLines={1}
                                    >
                                      {`ID ${acc.accountId} · Last call ${formatShortTime(acc.lastCallMs)} · ${acc.callCount} call${acc.callCount === 1 ? "" : "s"}`}
                                    </Text>
                                    {acc.sampleNumber ? (
                                      <Text
                                        style={[styles.accountSub, { color: colors.textMuted }]}
                                        numberOfLines={1}
                                      >
                                        Sample: {acc.sampleNumber}
                                      </Text>
                                    ) : null}
                                  </View>
                                  <TouchableOpacity
                                    onPress={() => handleLockAccountId(acc.accountId)}
                                    style={[
                                      styles.accountBtn,
                                      {
                                        backgroundColor: isLocked
                                          ? colors.primary
                                          : colors.cardMuted,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 10.5,
                                        fontWeight: "700",
                                        color: isLocked ? "#ffffff" : colors.textSecondary,
                                      }}
                                    >
                                      {isLocked ? "Locked" : "Use"}
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              );
                            })
                          )}

                          {lockedAccountId ? (
                            <TouchableOpacity
                              onPress={handleResetAccountId}
                              activeOpacity={0.85}
                              style={[
                                styles.cardBtn,
                                {
                                  minHeight: 38,
                                  backgroundColor: colors.card,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <RotateCcw size={13} color={colors.textSecondary} />
                              <Text
                                style={[
                                  styles.cardBtnText,
                                  { fontSize: 12, color: colors.textSecondary },
                                ]}
                              >
                                Reset to auto-detect
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      )}
                    </View>
                  </>
                )}
              </>
            )}
          </View>
        </Animated.View>
      </ScrollView>

      {/* Bottom Dock — Hidden while Android keyboard is open */}
      {kbHeight === 0 && (
        <View
          style={[
            styles.bottomDock,
            {
              backgroundColor: colors.background,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.dotsRow}>
            {WIZARD_STEPS.map((s, idx) => {
              const active = idx === stepIndex;
              const done = stepCompleted[s.key];
              return (
                <TouchableOpacity
                  key={s.key}
                  onPress={() => animateToStep(idx)}
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                >
                  <View
                    style={[
                      styles.dot,
                      {
                        width: active ? 24 : 7,
                        backgroundColor: active
                          ? colors.brand
                          : done
                          ? colors.success
                          : colors.borderStrong,
                      },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.ctaRow}>
            {stepIndex > 0 ? (
              <TouchableOpacity
                onPress={() => animateToStep(stepIndex - 1)}
                activeOpacity={0.85}
                style={[
                  styles.backCircle,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <ChevronLeft size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={() => {
                if (!isLastStep) {
                  animateToStep(stepIndex + 1);
                } else {
                  void handleFinish();
                }
              }}
              activeOpacity={0.9}
              style={[styles.primaryPillCta, { backgroundColor: colors.brand }]}
            >
              <Text style={styles.primaryPillText}>
                {!isLastStep
                  ? isCurrentDone
                    ? "Continue"
                    : currentStep.optional
                    ? "Skip for now"
                    : "Next Step"
                  : "Enter DreamDesk"}
              </Text>
              <ArrowRight size={17} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topHeader: {
    paddingHorizontal: 20,
    gap: 10,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 34,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.0,
    fontVariant: ["tabular-nums"],
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  quickServerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  quickServerText: {
    fontSize: 12,
    fontWeight: "700",
  },
  closeCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  hairlineTrack: {
    width: "100%",
    height: 3,
    borderRadius: 99,
    overflow: "hidden",
  },
  hairlineFill: {
    height: "100%",
    borderRadius: 99,
  },
  stageScroll: { flex: 1 },
  stageContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    flexGrow: 1,
    justifyContent: "center",
  },
  copyBlock: {
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    marginBottom: 18,
    paddingHorizontal: 6,
  },
  displayTitle: {
    fontSize: 28,
    lineHeight: 33,
    fontWeight: "800",
    letterSpacing: -0.7,
    textAlign: "center",
  },
  leadText: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: "center",
    maxWidth: 318,
  },
  inlineNotice: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  inlineNoticeText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  actionSurface: {
    width: "100%",
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  permGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  permItem: {
    width: "48.6%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 11,
  },
  permCheckDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  permLabel: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  cardBtn: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  cardBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  emptyCopy: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    paddingVertical: 8,
  },
  simOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  simIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  simTitle: { fontSize: 14, fontWeight: "700" },
  simSub: { fontSize: 11.5, marginTop: 2 },
  simTag: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  simTagText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.4 },
  autoPilotBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  autoPilotText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "700",
    lineHeight: 16,
  },
  rowTitleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rowIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  toggleTitle: { fontSize: 14.5, fontWeight: "700" },
  toggleSub: { fontSize: 11.5, marginTop: 2 },
  oemBadgeRow: {
    flexDirection: "row",
    marginTop: 4,
  },
  oemBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  oemBadgeText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  hintPanel: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  hintPath: { fontSize: 12, fontWeight: "600" },
  statusPillWide: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  statusPillText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "700",
    lineHeight: 17,
  },
  sectionBlock: { gap: 9 },
  sectionDivider: { height: 1, width: "100%" },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  sectionTitle: { fontSize: 13.5, fontWeight: "700" },
  sectionMeta: {
    marginLeft: "auto",
    fontSize: 11,
    fontWeight: "600",
  },
  presetRow: { flexDirection: "row", gap: 8 },
  presetChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  presetText: { fontSize: 12.5, fontWeight: "700" },
  urlInput: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    fontSize: 13,
  },
  healthStripRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  healthStrip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
  },
  healthCell: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  healthDivider: {
    width: 1,
    height: 24,
  },
  healthLabel: {
    fontSize: 10,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  healthValue: {
    fontSize: 12.5,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  iconSquareBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backfillCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 9,
  },
  progressTrack: {
    height: 6,
    width: "100%",
    borderRadius: 99,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 99,
  },
  backfillNote: {
    fontSize: 11.5,
    lineHeight: 16.5,
  },
  troubleCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
  },
  collapseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  skipBadge: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  skipBadgeText: {
    fontSize: 10,
    fontWeight: "800",
  },
  troubleHint: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  accountPrimary: {
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  accountSub: {
    fontSize: 11,
    marginTop: 1,
  },
  accountBtn: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  bottomDock: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 14,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  dot: {
    height: 7,
    borderRadius: 99,
  },
  ctaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryPillCta: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryPillText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
});
