import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Alert,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { useCallTracker } from "../hooks/useCallTracker";
import { RapidLoggerModal } from "../components/RapidLoggerModal";
import {
  PhoneCall,
  Play,
  CheckCircle2,
  Clock,
  BellRing,
  Sparkles,
  ChevronRight,
  Sun,
} from "lucide-react-native";

interface DueCallback {
  id: number;
  lead_id: number;
  lead_name?: string;
  lead_code?: string;
  lead_phone?: string;
  title: string;
  due_date: string;
  priority: string;
}

export function HomeScreen({ navigation }: any) {
  const { colors } = useTheme();
  const { currentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [checkedIn, setCheckedIn] = useState<boolean>(true);
  const [checkingIn, setCheckingIn] = useState(false);

  const [todayStats, setTodayStats] = useState({
    calls: 0,
    connected: 0,
    durationSec: 0,
    dueCallbacks: 0,
    uncalledToday: 0,
  });

  const [callbacks, setCallbacks] = useState<DueCallback[]>([]);
  const [broadcasts, setBroadcasts] = useState<any[]>([]);
  const [respondingId, setRespondingId] = useState<number | null>(null);
  const [dispositions, setDispositions] = useState<any[]>([]);

  const [activeCallLead, setActiveCallLead] = useState<{ id: number; name: string } | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [isRapidLoggerOpen, setIsRapidLoggerOpen] = useState(false);

  const { startCall } = useCallTracker((leadId, leadName, durationSec) => {
    setActiveCallLead({ id: leadId, name: leadName });
    setCallDuration(durationSec);
    setIsRapidLoggerOpen(true);
  });

  const formatDuration = (secs: number) => {
    if (!secs) return "0m";
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  };

  const loadToday = useCallback(async (isPull = false) => {
    try {
      if (!isPull) setLoading(true);
      const [checkinRes, reportRes, tasksRes, uncalledRes, bcastRes, dispRes] = await Promise.all([
        MobileApiClient.fetchJson<{ checked_in?: boolean; checkin?: any }>("/api/daily-ops/checkin"),
        MobileApiClient.fetchJson<any>("/api/analytics/report?preset=today"),
        MobileApiClient.fetchJson<{ tasks: DueCallback[] }>("/api/tasks?status=pending"),
        MobileApiClient.fetchJson<{ totalCount?: number; leads?: any[] }>(
          "/api/leads?calling_recency=uncalled_today&limit=1"
        ),
        MobileApiClient.fetchJson<{ alerts?: any[] }>("/api/broadcasts"),
        MobileApiClient.fetchJson<any[]>("/api/dispositions"),
      ]);

      if (checkinRes.data) {
        setCheckedIn(Boolean(checkinRes.data.checked_in ?? checkinRes.data.checkin));
      }

      const cs = reportRes.data?.callSync;
      const myRow = (reportRes.data?.counselorBreakdown || []).find(
        (c: any) => c.counselor_id === currentUser?.id
      );

      const pendingTasks = tasksRes.data?.tasks || [];
      setCallbacks(pendingTasks.slice(0, 6));

      setTodayStats({
        calls: myRow?.totalCalls ?? cs?.totalCalls ?? 0,
        connected: myRow?.connectedCalls ?? cs?.connectedCalls ?? 0,
        durationSec: myRow?.totalDurationSec ?? cs?.totalDurationSec ?? 0,
        dueCallbacks: pendingTasks.length,
        uncalledToday: uncalledRes.data?.totalCount ?? uncalledRes.data?.leads?.length ?? 0,
      });

      if (bcastRes.data?.alerts) {
        setBroadcasts(bcastRes.data.alerts);
      }
      if (Array.isArray(dispRes.data)) {
        setDispositions(dispRes.data);
      }
    } catch {
      // keep existing state on transient offline
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  const handleCheckIn = async () => {
    setCheckingIn(true);
    try {
      const { error } = await MobileApiClient.fetchJson("/api/daily-ops/checkin", {
        method: "POST",
        body: JSON.stringify({ status: "present" }),
      });
      if (error) {
        Alert.alert("Check-in Failed", error.message);
      } else {
        setCheckedIn(true);
      }
    } finally {
      setCheckingIn(false);
    }
  };

  const handleAckBroadcast = async (id: number) => {
    setRespondingId(id);
    try {
      await MobileApiClient.fetchJson(`/api/broadcasts/${id}/respond`, {
        method: "POST",
        body: JSON.stringify({ action_id: "ack" }),
      });
      setBroadcasts((prev) => prev.filter((b) => b.id !== id));
    } finally {
      setRespondingId(null);
    }
  };

  const handleCallCallback = (item: DueCallback) => {
    if (!item.lead_phone) {
      Alert.alert("No Phone", "This lead does not have a phone number.");
      return;
    }
    startCall(item.lead_id, item.lead_name || "Lead");
    Linking.openURL(`tel:${item.lead_phone}`);
  };

  const firstName = (currentUser?.name || "Counselor").split(" ")[0];

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading your day...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadToday(true);
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Greeting Header */}
        <View style={styles.greetingRow}>
          <View>
            <Text style={[styles.greetingTitle, { color: colors.textPrimary }]}>
              Hi, {firstName}
            </Text>
            <Text style={[styles.greetingSub, { color: colors.textMuted }]}>
              {new Date().toLocaleDateString(undefined, {
                weekday: "long",
                month: "short",
                day: "numeric",
              })}
            </Text>
          </View>
          {checkedIn && (
            <View style={[styles.checkedBadge, { backgroundColor: colors.successMuted }]}>
              <CheckCircle2 size={16} color={colors.success} />
              <Text style={[styles.checkedText, { color: colors.success }]}>Checked In</Text>
            </View>
          )}
        </View>

        {/* Morning Check-in Gate */}
        {!checkedIn && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.primary }]}>
            <View style={styles.cardHeaderRow}>
              <Sun size={22} color={colors.warning} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  Start Your Shift
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                  Tap below to mark your daily check-in before calling.
                </Text>
              </View>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={checkingIn}
              onPress={handleCheckIn}
              style={[styles.primaryCta, { backgroundColor: colors.primary }]}
            >
              {checkingIn ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={[styles.primaryCtaText, { color: colors.white }]}>Check In Now</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* 1-Tap Speed Dialer Hero CTA */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => navigation.navigate("SpeedDialer")}
          style={[styles.heroCta, { backgroundColor: colors.primary }]}
        >
          <View style={styles.heroLeft}>
            <View style={styles.heroIconWrap}>
              <Play size={22} color="#ffffff" fill="#ffffff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Start Calling Queue</Text>
              <Text style={styles.heroSub}>
                {todayStats.uncalledToday > 0
                  ? `${todayStats.uncalledToday} uncalled leads ready for speed dial`
                  : "Open focus dialer for your assigned leads"}
              </Text>
            </View>
          </View>
          <ChevronRight size={22} color="#ffffff" />
        </TouchableOpacity>

        {/* Today's Progress Stats */}
        <View style={styles.statsGrid}>
          <View style={[styles.statBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statValue, { color: colors.textPrimary }]}>
              {todayStats.calls}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Calls Today</Text>
          </View>
          <View style={[styles.statBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statValue, { color: colors.success }]}>
              {todayStats.connected}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Connected</Text>
          </View>
          <View style={[styles.statBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statValue, { color: colors.primaryLight }]}>
              {formatDuration(todayStats.durationSec)}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Talk Time</Text>
          </View>
        </View>

        {/* Broadcast Alerts */}
        {broadcasts.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>
              Team Alerts ({broadcasts.length})
            </Text>
            {broadcasts.map((b) => (
              <View
                key={b.id}
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.warning }]}
              >
                <View style={styles.cardHeaderRow}>
                  <BellRing size={20} color={colors.warning} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>{b.title}</Text>
                    {b.message ? (
                      <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                        {b.message}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => handleAckBroadcast(b.id)}
                  disabled={respondingId === b.id}
                  style={[styles.secondaryCta, { backgroundColor: colors.warningMuted }]}
                >
                  <Text style={[styles.secondaryCtaText, { color: colors.warning }]}>
                    {respondingId === b.id ? "Acknowledging..." : "Acknowledge"}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* Due Callbacks */}
        <View style={styles.section}>
          <View style={styles.sectionRow}>
            <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>
              Due Callbacks ({todayStats.dueCallbacks})
            </Text>
            <TouchableOpacity onPress={() => navigation.navigate("Tasks")}>
              <Text style={[styles.linkText, { color: colors.primaryLight }]}>View All</Text>
            </TouchableOpacity>
          </View>

          {callbacks.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Sparkles size={22} color={colors.success} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                All caught up on scheduled callbacks!
              </Text>
            </View>
          ) : (
            callbacks.map((item) => (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.75}
                onPress={() => navigation.navigate("LeadDetail", { leadId: item.lead_id })}
                style={[styles.callbackRow, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.callbackName, { color: colors.textPrimary }]} numberOfLines={1}>
                    {item.lead_name || `Lead #${item.lead_id}`}
                  </Text>
                  <Text style={[styles.callbackTitle, { color: colors.textSecondary }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <View style={styles.dueRow}>
                    <Clock size={14} color={colors.textMuted} />
                    <Text style={[styles.dueText, { color: colors.textMuted }]}>
                      {new Date(item.due_date).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => handleCallCallback(item)}
                  style={[styles.callCircleBtn, { backgroundColor: colors.primary }]}
                  hitSlop={Touch.hitSlop}
                >
                  <PhoneCall size={20} color="#ffffff" />
                </TouchableOpacity>
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>

      {activeCallLead && (
        <RapidLoggerModal
          visible={isRapidLoggerOpen}
          leadId={activeCallLead.id}
          studentName={activeCallLead.name}
          dispositions={dispositions}
          initialDurationSeconds={callDuration}
          onClose={() => setIsRapidLoggerOpen(false)}
          onSuccess={() => loadToday(true)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12 },
  loadingText: { fontSize: Typography.body, fontWeight: "500" },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: 36 },
  greetingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  greetingTitle: { fontSize: Typography.h1, fontWeight: "800" },
  greetingSub: { fontSize: Typography.label, marginTop: 2 },
  checkedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  checkedText: { fontSize: Typography.caption, fontWeight: "700" },
  heroCta: {
    borderRadius: 16,
    padding: Spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 74,
  },
  heroLeft: { flexDirection: "row", alignItems: "center", gap: 14, flex: 1 },
  heroIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.22)",
    justifyContent: "center",
    alignItems: "center",
  },
  heroTitle: { color: "#ffffff", fontSize: Typography.h2, fontWeight: "800" },
  heroSub: { color: "rgba(255,255,255,0.88)", fontSize: Typography.caption, marginTop: 2 },
  statsGrid: { flexDirection: "row", gap: Spacing.sm },
  statBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    alignItems: "center",
    gap: 4,
  },
  statValue: { fontSize: Typography.h2, fontWeight: "800" },
  statLabel: { fontSize: Typography.caption, fontWeight: "600" },
  section: { gap: Spacing.sm },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionHeading: { fontSize: Typography.title, fontWeight: "700" },
  linkText: { fontSize: Typography.label, fontWeight: "700" },
  card: { borderRadius: 14, borderWidth: 1, padding: Spacing.lg, gap: Spacing.md },
  cardHeaderRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  cardTitle: { fontSize: Typography.title, fontWeight: "700" },
  cardSub: { fontSize: Typography.label, marginTop: 2, lineHeight: 20 },
  primaryCta: {
    height: Touch.ctaHeight,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryCtaText: { fontSize: Typography.body, fontWeight: "700" },
  secondaryCta: {
    height: Touch.minHeight,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  secondaryCtaText: { fontSize: Typography.label, fontWeight: "700" },
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: Spacing.xl,
    alignItems: "center",
    gap: 8,
  },
  emptyText: { fontSize: Typography.body, fontWeight: "500", textAlign: "center" },
  callbackRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 76,
  },
  callbackName: { fontSize: Typography.title, fontWeight: "700" },
  callbackTitle: { fontSize: Typography.label },
  dueRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dueText: { fontSize: Typography.caption, fontWeight: "500" },
  callCircleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
  },
});
