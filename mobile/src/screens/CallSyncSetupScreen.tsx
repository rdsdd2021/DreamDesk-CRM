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
} from "react-native";
import { useNavigation } from "@react-navigation/native";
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
import { OnboardingGraphic, OnboardingStepKey } from "../components/OnboardingGraphic";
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
} from "lucide-react-native";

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
    eyebrow: "STEP 1 · ACCESS",
    titleLine1: "Allow Call &",
    titleLine2: "Alert Access",
    lead: "One tap grants call log, SIM, alerts, and ",
    highlight: "always-awake background sync.",
  },
  {
    key: "sim",
    eyebrow: "STEP 2 · AUTO-PILOT",
    titleLine1: "Pick Your",
    titleLine2: "Work SIM",
    lead: "Tap your office SIM to turn live sync ON. ",
    highlight: "Personal calls stay private on-device.",
  },
  {
    key: "recording",
    eyebrow: "STEP 3 · EXTRAS",
    titleLine1: "Recordings,",
    titleLine2: "Popup & History",
    lead: "Optionally link call recordings, Caller ID popup, or ",
    highlight: "import older call logs.",
    optional: true,
  },
];

function extractHost(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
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

export function CallSyncSetupScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const isNative = NativeCallSync.isAvailable();

  const [stepIndex, setStepIndex] = useState(0);
  const [health, setHealth] = useState<NativeSyncHealth | null>(null);
  const [brandInfo, setBrandInfo] = useState<NativeDeviceBrandInfo | null>(null);
  const [sims, setSims] = useState<NativeSimInfo[]>([]);
  const [recentAccountIds, setRecentAccountIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [savedServerUrl, setSavedServerUrl] = useState(DEFAULT_SERVER_URL);
  const [savingServer, setSavingServer] = useState(false);
  const [serverExpanded, setServerExpanded] = useState(false);
  const [backfillState, setBackfillState] = useState<NativeBackfillProgress | null>(null);
  const [backfilling, setBackfilling] = useState(false);

  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const refreshState = useCallback(() => {
    if (!isNative) return;
    setBrandInfo(NativeCallSync.getDeviceBrandInfo());
    setHealth(NativeCallSync.checkPermissionsAndHealth());
    const simData = NativeCallSync.getAvailableSims();
    setSims(simData.sims);
    setRecentAccountIds(simData.recentAccountIds);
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

  const animateToStep = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= WIZARD_STEPS.length || nextIndex === stepIndex) return;
    const dir = nextIndex > stepIndex ? 1 : -1;
    slideAnim.setValue(dir * 28);
    fadeAnim.setValue(0);
    setStepIndex(nextIndex);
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

  const handleOpenServerSwitcher = () => {
    setServerExpanded(true);
    if (stepIndex !== 2) {
      animateToStep(2);
    }
  };

  const handleSaveServerUrl = async (targetUrl?: string) => {
    const raw = (targetUrl ?? serverUrl).trim().replace(/\/+$/, "");
    if (!raw) {
      Alert.alert("Invalid URL", "Please enter a valid DreamDesk server URL.");
      return;
    }
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setSavingServer(true);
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
        `Connected to:\n${normalized}\n\nTap Done or Go Back to load this server.`
      );
    } finally {
      setSavingServer(false);
    }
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

  const stepCompleted: Record<string, boolean> = {
    permissions: allCorePermsGranted && batteryExempt,
    sim: workSimSelected && syncEnabled,
    recording: folderSelected || overlayGranted,
  };

  const handleRequestPermissions = async () => {
    if (Platform.OS !== "android") return;
    try {
      const perms: any[] = [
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
      const updated = NativeCallSync.checkPermissionsAndHealth();
      if (updated && !updated.batteryExempt) {
        NativeCallSync.requestBatteryOptimizationExemption();
        setTimeout(refreshState, 1500);
      }
      refreshState();
    } catch (err: any) {
      Alert.alert("Permission Error", err?.message || "Could not request permissions.");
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
    if (next) setHealth(next);
    if (hasAuth) {
      void NativeCallSync.syncNow().then((synced) => {
        if (synced) setHealth(synced);
        setTimeout(refreshState, 1200);
      });
    }
  };

  const handleCalibrateAccountId = (accountId: string) => {
    const next = NativeCallSync.configureSync({ workSimAccountId: accountId });
    if (next) setHealth(next);
    Alert.alert("SIM Calibrated", `Locked exact CallLog Account ID: ${accountId}`);
  };

  const openRecordingFolderPicker = async () => {
    try {
      const picked = await NativeCallSync.pickRecordingFolder();
      if (picked) {
        NativeCallSync.configureSync({ recordingEnabled: true });
        refreshState();
        Alert.alert("Folder Selected", `Recordings will be matched from: ${picked.displayName}`);
      }
    } catch (err: any) {
      Alert.alert("Folder Error", err?.message || "Could not open recording folder picker.");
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
        } else if ((next.skippedSimCount ?? 0) > 0 && next.lastSkippedAccountId) {
          Alert.alert(
            "SIM Filter Notice",
            `${next.skippedSimCount} recent call(s) were skipped because their SIM account ID didn't match your Work SIM.\n\nUse "Calibrate to this SIM" below if that was your Work SIM.`
          );
        } else {
          Alert.alert(
            "Live Sync Complete",
            `Queue: ${next.pendingCallsCount} call(s) · Last call: ${
              next.lastCallAtMs && next.lastCallAtMs > 0
                ? new Date(next.lastCallAtMs).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "None yet"
            }`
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
        "Pick your Work SIM in Step 2 so Personal SIM history is never uploaded."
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

  const bfStatus = backfillState?.backfillStatus ?? health?.backfillStatus ?? "idle";
  const bfTotal = backfillState?.backfillTotal ?? health?.backfillTotal ?? 0;
  const bfDone = backfillState?.backfillDone ?? health?.backfillDone ?? 0;
  const bfOldestMs = backfillState?.backfillOldestMs ?? health?.backfillOldestMs ?? 0;
  const bfActive = backfilling || bfStatus === "scanning" || bfStatus === "syncing";
  const bfPct = bfTotal > 0 ? Math.min(100, Math.round((bfDone / bfTotal) * 100)) : bfActive ? 10 : 0;

  const currentStep = WIZARD_STEPS[stepIndex];
  const isCurrentDone = Boolean(stepCompleted[currentStep.key]);
  const lastSyncText =
    health?.lastSyncAtMs && health.lastSyncAtMs > 0
      ? new Date(health.lastSyncAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "Never";
  const lastCallText =
    health?.lastCallAtMs && health.lastCallAtMs > 0
      ? new Date(health.lastCallAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "None";
  const skippedSimCount = health?.skippedSimCount ?? 0;
  const lastSkippedAccountId = health?.lastSkippedAccountId ?? "";
  const canCalibrateSkipped =
    skippedSimCount > 0 &&
    Boolean(lastSkippedAccountId) &&
    !lastSkippedAccountId.startsWith("<");
  const progressPct = ((stepIndex + 1) / WIZARD_STEPS.length) * 100;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Layer: Hairline Progress + Quick Server Jump */}
      <View style={[styles.topHeader, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.topRow}>
          <Text style={[styles.eyebrowText, { color: colors.textMuted }]}>
            {currentStep.eyebrow} · {stepIndex + 1}/{WIZARD_STEPS.length}
          </Text>

          <TouchableOpacity
            onPress={handleOpenServerSwitcher}
            activeOpacity={0.8}
            style={[
              styles.quickServerBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Server size={12} color={colors.primary} />
            <Text style={[styles.quickServerText, { color: colors.textPrimary }]}>
              Server
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.hairlineTrack, { backgroundColor: colors.border }]}>
          <View
            style={[
              styles.hairlineFill,
              {
                width: `${progressPct}%`,
                backgroundColor: isCurrentDone ? colors.success : colors.primary,
              },
            ]}
          />
        </View>
      </View>

      {/* Main Animated Stage */}
      <ScrollView
        style={styles.stageScroll}
        contentContainerStyle={styles.stageContent}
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
          {/* Layered Floating Micro-UI Graphic */}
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

          {!isNative && (
            <View
              style={[
                styles.inlineNotice,
                { backgroundColor: colors.warningMuted, borderColor: colors.warning + "44" },
              ]}
            >
              <AlertTriangle size={14} color={colors.warning} />
              <Text style={[styles.inlineNoticeText, { color: colors.textSecondary }]}>
                Native CallSync requires the Android APK. Server switching works everywhere.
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
            {currentStep.key === "permissions" && (
              <>
                <View style={styles.permGrid}>
                  {[
                    { label: "Call Logs", ok: Boolean(health?.hasCallLogPermission) },
                    { label: "Phone State", ok: Boolean(health?.hasPhoneStatePermission) },
                    { label: "SIM Info", ok: Boolean(health?.hasPhoneNumbersPermission) },
                    { label: "Alerts", ok: Boolean(health?.hasNotificationsPermission) },
                    { label: "Always Awake", ok: batteryExempt },
                  ].map((item) => (
                    <View
                      key={item.label}
                      style={[
                        styles.permItem,
                        item.label === "Always Awake" ? { width: "100%" } : null,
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
                        {item.ok ? <Check size={10} color="#ffffff" /> : null}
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
                  onPress={handleRequestPermissions}
                  activeOpacity={0.85}
                  style={[
                    styles.cardBtn,
                    {
                      backgroundColor:
                        allCorePermsGranted && batteryExempt
                          ? colors.successMuted
                          : colors.primaryMuted,
                      borderColor:
                        allCorePermsGranted && batteryExempt
                          ? colors.success + "55"
                          : colors.primary + "44",
                    },
                  ]}
                >
                  {allCorePermsGranted && batteryExempt ? (
                    <CheckCircle2 size={16} color={colors.success} />
                  ) : null}
                  <Text
                    style={[
                      styles.cardBtnText,
                      {
                        color:
                          allCorePermsGranted && batteryExempt ? colors.success : colors.primary,
                      },
                    ]}
                  >
                    {allCorePermsGranted && batteryExempt
                      ? "All Permissions & Battery Ready"
                      : allCorePermsGranted
                      ? "Allow Always-Awake Battery"
                      : "Grant All Access (1 Tap)"}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {currentStep.key === "sim" && (
              <>
                {sims.length === 0 ? (
                  <Text style={[styles.emptyCopy, { color: colors.textMuted }]}>
                    Grant Permissions in Step 1 first so we can detect your SIM slots.
                  </Text>
                ) : (
                  <View style={{ gap: 8 }}>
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
                              backgroundColor: selected ? colors.primaryMuted : colors.background,
                              borderColor: selected ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.simTitle, { color: colors.textPrimary }]}>
                              SIM {sim.slotIndex + 1} · {sim.carrierName}
                            </Text>
                            <Text style={[styles.simSub, { color: colors.textMuted }]}>
                              {sim.number || `Subscription ID ${sim.subscriptionId}`}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.simTag,
                              {
                                backgroundColor: selected ? colors.primary : colors.cardMuted,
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
                  <View
                    style={[
                      styles.autoPilotBanner,
                      {
                        backgroundColor: colors.successMuted,
                        borderColor: colors.success + "44",
                      },
                    ]}
                  >
                    <CheckCircle2 size={15} color={colors.success} />
                    <Text style={[styles.autoPilotText, { color: colors.success }]}>
                      Live sync is ON — calls upload instantly after hanging up.
                    </Text>
                  </View>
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

                {workSimSelected && recentAccountIds.length > 0 && (
                  <View style={{ gap: 6, marginTop: 2 }}>
                    <Text style={[styles.microHeading, { color: colors.textMuted }]}>
                      Optional OEM Calibration
                    </Text>
                    <View style={styles.chipWrap}>
                      {recentAccountIds.slice(0, 4).map((aid) => {
                        const active = health?.workSimAccountId === aid;
                        return (
                          <TouchableOpacity
                            key={aid}
                            onPress={() => handleCalibrateAccountId(aid)}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? colors.primaryMuted : colors.background,
                                borderColor: active ? colors.primary : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: "600",
                                color: active ? colors.primary : colors.textSecondary,
                              }}
                              numberOfLines={1}
                            >
                              {aid.length > 16 ? `${aid.slice(0, 14)}…` : aid}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
              </>
            )}

            {currentStep.key === "recording" && (
              <>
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

                {/* Call Recordings Folder Section */}
                <View style={styles.sectionBlock}>
                  <View style={styles.toggleRow}>
                    <View style={styles.rowTitleWrap}>
                      <FolderOpen size={15} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.toggleTitle, { color: colors.textPrimary }]}>
                          Call Recordings Folder
                        </Text>
                        <Text style={[styles.toggleSub, { color: colors.textMuted }]}>
                          {brandGuide.brandLabel}
                          {brandInfo?.isGoogleDialer ? " · Google Phone" : ""}
                        </Text>
                      </View>
                    </View>
                    <Switch
                      value={Boolean(health?.recordingEnabled)}
                      onValueChange={handleToggleRecording}
                      disabled={!isNative}
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                      thumbColor="#fff"
                    />
                  </View>

                  <View
                    style={[
                      styles.hintPanel,
                      { backgroundColor: colors.background, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.hintBody, { color: colors.textSecondary }]}>
                      {brandGuide.steps}
                    </Text>
                    <Text style={[styles.hintPath, { color: colors.primary }]}>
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
                          minHeight: 40,
                          backgroundColor: colors.warningMuted,
                          borderColor: colors.warning + "44",
                        },
                      ]}
                    >
                      <ExternalLink size={14} color={colors.warning} />
                      <Text style={[styles.cardBtnText, { fontSize: 12.5, color: colors.warning }]}>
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
                        minHeight: 42,
                        backgroundColor: folderSelected ? colors.successMuted : colors.primaryMuted,
                        borderColor: folderSelected
                          ? colors.success + "55"
                          : colors.primary + "44",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.cardBtnText,
                        {
                          fontSize: 13,
                          color: folderSelected ? colors.success : colors.primary,
                        },
                      ]}
                    >
                      {folderSelected
                        ? `${health?.recordingFolderName || "Folder Selected"} (Change)`
                        : brandGuide.tier === 2
                        ? "Select Custom Folder"
                        : "Select Recording Folder"}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.sectionDivider, { backgroundColor: colors.border }]} />

                {/* Caller ID Popup Section */}
                <View style={styles.sectionBlock}>
                  <View style={styles.toggleRow}>
                    <View style={styles.rowTitleWrap}>
                      <PhoneIncoming size={15} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.toggleTitle, { color: colors.textPrimary }]}>
                          Caller ID Popup
                        </Text>
                        <Text style={[styles.toggleSub, { color: colors.textMuted }]}>
                          {overlayGranted
                            ? "Overlay permission granted"
                            : "Show lead stage before you answer"}
                        </Text>
                      </View>
                    </View>
                    <Switch
                      value={health?.callerIdOverlayEnabled ?? true}
                      onValueChange={handleToggleOverlay}
                      disabled={!isNative}
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                      thumbColor="#fff"
                    />
                  </View>

                  {!overlayGranted && (
                    <TouchableOpacity
                      disabled={!isNative}
                      onPress={handleRequestOverlay}
                      activeOpacity={0.85}
                      style={[
                        styles.cardBtn,
                        {
                          minHeight: 40,
                          backgroundColor: colors.background,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.cardBtnText, { fontSize: 12.5, color: colors.primary }]}>
                        Allow Display Over Other Apps
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {isNative && (
                  <>
                    <View style={[styles.sectionDivider, { backgroundColor: colors.border }]} />

                    {/* Full History Backfill + Sync Now */}
                    <View style={styles.sectionBlock}>
                      <View style={styles.toggleRow}>
                        <View style={styles.rowTitleWrap}>
                          <History size={15} color={colors.primary} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.toggleTitle, { color: colors.textPrimary }]}>
                              Full Call History
                            </Text>
                            <Text style={[styles.toggleSub, { color: colors.textMuted }]}>
                              Sync: {lastSyncText} · Last call: {lastCallText} · Queue: {health?.pendingCallsCount ?? 0}
                            </Text>
                          </View>
                        </View>
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "700",
                            color: bfStatus === "done" ? colors.success : colors.primary,
                          }}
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

                      {skippedSimCount > 0 && (
                        <View
                          style={[
                            styles.hintPanel,
                            {
                              backgroundColor: colors.warningMuted,
                              borderColor: colors.warning + "44",
                            },
                          ]}
                        >
                          <Text style={[styles.hintBody, { color: colors.warning, fontWeight: "700" }]}>
                            {skippedSimCount} call(s) skipped by Dual-SIM filter
                            {lastSkippedAccountId ? ` (ID: ${lastSkippedAccountId})` : ""}
                          </Text>
                          <Text style={[styles.hintBody, { color: colors.textSecondary }]}>
                            Normal for Personal SIM calls. If a Work SIM call was skipped, tap below to calibrate.
                          </Text>
                          {canCalibrateSkipped && (
                            <TouchableOpacity
                              onPress={() => handleCalibrateAccountId(lastSkippedAccountId)}
                              activeOpacity={0.85}
                              style={[
                                styles.cardBtn,
                                {
                                  minHeight: 36,
                                  marginTop: 4,
                                  backgroundColor: colors.background,
                                  borderColor: colors.warning + "55",
                                },
                              ]}
                            >
                              <Text style={[styles.cardBtnText, { fontSize: 12, color: colors.warning }]}>
                                Calibrate Work SIM to this ID
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}

                      {(bfActive || bfTotal > 0) && (
                        <View
                          style={{
                            height: 6,
                            width: "100%",
                            borderRadius: 99,
                            backgroundColor: colors.cardMuted,
                            overflow: "hidden",
                          }}
                        >
                          <View
                            style={{
                              height: "100%",
                              width: `${bfStatus === "done" ? 100 : bfPct}%`,
                              borderRadius: 99,
                              backgroundColor: bfStatus === "done" ? colors.success : colors.primary,
                            }}
                          />
                        </View>
                      )}

                      <Text style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 16 }}>
                        {bfOldestMs > 0
                          ? `Synced back to ${formatBackfillSpan(bfOldestMs)}`
                          : "Imports all Work-SIM call logs available on this phone (3–4+ months if retained) with full metadata."}
                      </Text>

                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <TouchableOpacity
                          disabled={bfActive}
                          onPress={() => void handleStartFullBackfill()}
                          activeOpacity={0.85}
                          style={[
                            styles.cardBtn,
                            {
                              flex: 1,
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

                        <TouchableOpacity
                          disabled={syncing}
                          onPress={handleSyncNow}
                          style={[
                            styles.iconSquareBtn,
                            {
                              width: 40,
                              height: 40,
                              backgroundColor: colors.background,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          {syncing ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : (
                            <RefreshCw size={15} color={colors.primary} />
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  </>
                )}

                <View style={[styles.sectionDivider, { backgroundColor: colors.border }]} />

                {/* Collapsible Server URL Switcher */}
                <TouchableOpacity
                  onPress={() => setServerExpanded((v) => !v)}
                  activeOpacity={0.8}
                  style={styles.collapseHeader}
                >
                  <View style={styles.rowTitleWrap}>
                    <Server size={14} color={colors.textMuted} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.toggleTitle, { fontSize: 13, color: colors.textPrimary }]}>
                        Server URL
                      </Text>
                      <Text
                        style={[styles.toggleSub, { fontSize: 11, color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {extractHost(savedServerUrl)}
                      </Text>
                    </View>
                  </View>
                  {serverExpanded ? (
                    <ChevronUp size={16} color={colors.textMuted} />
                  ) : (
                    <ChevronDown size={16} color={colors.textMuted} />
                  )}
                </TouchableOpacity>

                {serverExpanded && (
                  <View style={{ gap: 8 }}>
                    <View style={styles.presetRow}>
                      {SERVER_PRESETS.map((preset) => {
                        const active = savedServerUrl === preset.url;
                        return (
                          <TouchableOpacity
                            key={preset.url}
                            onPress={() => void handleSaveServerUrl(preset.url)}
                            activeOpacity={0.85}
                            style={[
                              styles.presetChip,
                              {
                                backgroundColor: active ? colors.primaryMuted : colors.background,
                                borderColor: active ? colors.primary : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.presetText,
                                { color: active ? colors.primary : colors.textSecondary },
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
                      placeholder="https://dreamdesk.assistt.in"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="url"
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
                          backgroundColor: colors.primaryMuted,
                          borderColor: colors.primary + "44",
                        },
                      ]}
                    >
                      <Text style={[styles.cardBtnText, { fontSize: 13, color: colors.primary }]}>
                        {savingServer ? "Saving..." : "Save & Connect"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </View>
        </Animated.View>
      </ScrollView>

      {/* Bottom Dock */}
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
            const done = Boolean(stepCompleted[s.key]);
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
                      width: active ? 22 : 7,
                      backgroundColor: active
                        ? colors.primary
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
              if (stepIndex < WIZARD_STEPS.length - 1) {
                animateToStep(stepIndex + 1);
              } else {
                navigation.goBack();
              }
            }}
            activeOpacity={0.9}
            style={[styles.primaryPillCta, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.primaryPillText}>
              {stepIndex < WIZARD_STEPS.length - 1
                ? isCurrentDone
                  ? "Continue"
                  : currentStep.optional
                  ? "Skip for now"
                  : "Next Step"
                : "Done — Back to CRM"}
            </Text>
            <ArrowRight size={17} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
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
    minHeight: 32,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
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
    paddingTop: 10,
    paddingBottom: 20,
    flexGrow: 1,
    justifyContent: "center",
  },
  copyBlock: {
    alignItems: "center",
    gap: 8,
    marginTop: 6,
    marginBottom: 16,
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
    maxWidth: 320,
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
    paddingVertical: 10,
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
  iconSquareBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCopy: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    paddingVertical: 6,
  },
  simOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 15,
    borderWidth: 1.4,
    paddingHorizontal: 13,
    paddingVertical: 12,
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
    paddingVertical: 9,
  },
  autoPilotText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 16,
  },
  microHeading: { fontSize: 11, fontWeight: "700" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  miniChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionDivider: {
    height: 1,
    width: "100%",
  },
  rowTitleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  toggleTitle: { fontSize: 14, fontWeight: "700" },
  toggleSub: { fontSize: 11.5, marginTop: 1 },
  collapseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  hintPanel: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
    gap: 5,
  },
  hintBody: { fontSize: 11.5, lineHeight: 16 },
  hintPath: { fontSize: 11.5, fontWeight: "700" },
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
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    fontSize: 13,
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
