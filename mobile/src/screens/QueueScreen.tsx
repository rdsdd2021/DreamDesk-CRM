import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Alert,
  RefreshControl,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { MobileLead } from "../components/LeadCard";
import { RapidLoggerModal } from "../components/RapidLoggerModal";
import { WhatsAppChatModal } from "../components/WhatsAppChatModal";
import { useCallTracker } from "../hooks/useCallTracker";
import { MobileCache } from "../utils/cache";
import {
  PhoneCall,
  Sparkles,
  CheckCircle2,
  ChevronRight,
  MessageSquare,
  Eye,
  FileCheck2,
} from "lucide-react-native";

export function QueueScreen({ navigation, route }: any) {
  const { colors } = useTheme();
  const { dispositions: wsDispositions } = useWorkspace();
  const customFilterQuery: string | undefined = route?.params?.filterQuery;
  const [queueLeads, setQueueLeads] = useState<MobileLead[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dispositions, setDispositions] = useState<any[]>(wsDispositions);

  const [isRapidLoggerOpen, setIsRapidLoggerOpen] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [callVerified, setCallVerified] = useState(false);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);

  const { startCall } = useCallTracker((_leadId, _leadName, durationSec, meta) => {
    setCallDuration(durationSec);
    setCallVerified(Boolean(meta?.verifiedFromCallLog));
    setIsRapidLoggerOpen(true);
  });

  useEffect(() => {
    if (wsDispositions.length > 0) setDispositions(wsDispositions);
  }, [wsDispositions]);

  const loadQueue = useCallback(async (isPull = false) => {
    try {
      if (!isPull && queueLeads.length === 0) setLoading(true);
      const endpoint = customFilterQuery
        ? `/api/leads?${customFilterQuery}&limit=50`
        : "/api/leads?calling_recency=uncalled_today&limit=50";
      const leadsRes = await MobileApiClient.fetchJson<{ leads: MobileLead[] }>(endpoint);

      if (leadsRes.data?.leads) {
        setQueueLeads(leadsRes.data.leads);
        setCurrentIndex(0);
        if (!customFilterQuery) MobileCache.set("queue_leads", leadsRes.data.leads);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [customFilterQuery]);

  useEffect(() => {
    MobileCache.get<MobileLead[]>("queue_leads").then((cached) => {
      if (cached && cached.length > 0) {
        setQueueLeads(cached);
        setLoading(false);
      }
    });
    loadQueue();
  }, [loadQueue]);

  const currentLead = queueLeads[currentIndex];

  const handleNextLead = (logged = false) => {
    if (logged) setCompletedCount((c) => c + 1);
    if (currentIndex < queueLeads.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      Alert.alert("Queue Finished", "You have reviewed all uncalled leads in today's queue!");
      setCurrentIndex(queueLeads.length);
    }
  };

  if (loading && queueLeads.length === 0) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Loading calling queue...
        </Text>
      </View>
    );
  }

  if (!currentLead) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: colors.background }]}>
        <View style={[styles.emptyIconCircle, { backgroundColor: colors.successMuted }]}>
          <CheckCircle2 size={46} color={colors.success} />
        </View>
        <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
          Calling Queue Complete!
        </Text>
        <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
          You have contacted all uncalled leads in today&apos;s queue.
        </Text>
        <TouchableOpacity
          onPress={() => loadQueue()}
          style={[styles.reloadBtn, { backgroundColor: colors.primary }]}
        >
          <Text style={styles.reloadBtnText}>Check for More Leads</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const remainingCount = Math.max(0, queueLeads.length - currentIndex);
  const rawAttrs = Object.entries(currentLead.raw_attributes || {})
    .filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== "")
    .slice(0, 6);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadQueue(true);
          }}
          tintColor={colors.primary}
        />
      }
    >
      {/* KPI Summary Strip */}
      <View style={styles.kpiRow}>
        <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>{remainingCount}</Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>REMAINING</Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.kpiValue, { color: colors.success }]}>{completedCount}</Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>LOGGED</Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.kpiValue, { color: colors.primaryLight }]}>{queueLeads.length}</Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>IN QUEUE</Text>
        </View>
      </View>

      {/* Queue Progress */}
      <View style={styles.progressHeader}>
        <View style={styles.badgeRow}>
          <View style={[styles.queueBadge, { backgroundColor: colors.primaryMuted }]}>
            <Sparkles size={14} color={colors.primaryLight} />
            <Text style={[styles.queueBadgeText, { color: colors.primaryLight }]}>
              SPEED DIALER
            </Text>
          </View>
          <Text style={[styles.progressCounter, { color: colors.textMuted }]}>
            Lead {currentIndex + 1} of {queueLeads.length}
          </Text>
        </View>

        <View style={[styles.progressBarBg, { backgroundColor: colors.cardMuted }]}>
          <View
            style={[
              styles.progressBarFill,
              {
                backgroundColor: colors.primary,
                width: `${((currentIndex + 1) / queueLeads.length) * 100}%`,
              },
            ]}
          />
        </View>
      </View>

      {/* Hero Lead Card */}
      <View style={[styles.heroCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.heroTop}>
          <View style={[styles.avatar, { backgroundColor: colors.primaryMuted }]}>
            <Text style={[styles.avatarText, { color: colors.primaryLight }]}>
              {(currentLead.name || "L").charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.heroNameBlock}>
            <Text style={[styles.leadName, { color: colors.textPrimary }]} numberOfLines={1}>
              {currentLead.name || "Unnamed Lead"}
            </Text>
            <Text style={[styles.leadCode, { color: colors.textMuted }]}>
              {currentLead.lead_code}
              {currentLead.campaign_name ? ` · ${currentLead.campaign_name}` : ""}
            </Text>
          </View>
          <View style={[styles.stagePill, { backgroundColor: colors.primaryMuted }]}>
            <Text style={[styles.stageText, { color: colors.primaryLight }]}>
              {currentLead.status}
            </Text>
          </View>
        </View>

        {/* Dynamic Key Details */}
        {rawAttrs.length > 0 && (
          <View style={[styles.detailsBox, { backgroundColor: colors.cardMuted }]}>
            {rawAttrs.map(([key, val]) => (
              <View key={key} style={styles.detailChip}>
                <Text style={[styles.detailKey, { color: colors.textMuted }]}>
                  {key.replace(/_/g, " ")}
                </Text>
                <Text style={[styles.detailVal, { color: colors.textPrimary }]} numberOfLines={1}>
                  {String(val)}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Primary Call + WhatsApp */}
        {currentLead.phone ? (
          <View style={styles.primaryActionsRow}>
            <TouchableOpacity
              onPress={() => startCall(currentLead.id, currentLead.name, currentLead.phone)}
              style={[styles.bigCallBtn, { backgroundColor: colors.success }]}
              activeOpacity={0.8}
            >
              <PhoneCall size={20} color="#ffffff" />
              <Text style={styles.bigCallBtnText}>Call {currentLead.phone}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setIsWhatsAppOpen(true)}
              style={[
                styles.waBtn,
                {
                  backgroundColor: colors.successMuted,
                  borderColor: colors.success + "44",
                },
              ]}
              activeOpacity={0.8}
            >
              <MessageSquare size={22} color={colors.success} />
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={[styles.noPhoneText, { color: colors.textMuted }]}>
            No phone number on this lead.
          </Text>
        )}

        {/* Secondary Actions: Log Outcome / Open Profile / Skip */}
        <View style={styles.secondaryRow}>
          <TouchableOpacity
            onPress={() => {
              setCallDuration(0);
              setIsRapidLoggerOpen(true);
            }}
            style={[
              styles.secondaryBtn,
              { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" },
            ]}
          >
            <FileCheck2 size={18} color={colors.primaryLight} />
            <Text style={[styles.secondaryBtnText, { color: colors.primaryLight }]}>
              Log Outcome
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate("LeadDetail", { leadId: currentLead.id })}
            style={[
              styles.secondaryBtn,
              { backgroundColor: colors.cardMuted, borderColor: colors.border },
            ]}
          >
            <Eye size={18} color={colors.textPrimary} />
            <Text style={[styles.secondaryBtnText, { color: colors.textPrimary }]}>Profile</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => handleNextLead(false)}
            style={[
              styles.secondaryBtn,
              { backgroundColor: colors.cardMuted, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>Skip</Text>
            <ChevronRight size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      <RapidLoggerModal
        visible={isRapidLoggerOpen}
        leadId={currentLead.id}
        studentName={currentLead.name}
        dispositions={dispositions}
        initialDurationSeconds={callDuration}
        onClose={() => setIsRapidLoggerOpen(false)}
        onSuccess={() => handleNextLead(true)}
      />

      <WhatsAppChatModal
        visible={isWhatsAppOpen}
        leadId={currentLead.id}
        leadName={currentLead.name}
        onClose={() => setIsWhatsAppOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: 40 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12 },
  loadingText: { fontSize: Typography.body },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  emptyIconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyTitle: { fontSize: Typography.h1, fontWeight: "800", textAlign: "center" },
  emptySubtitle: { fontSize: Typography.body, textAlign: "center", lineHeight: 24 },
  reloadBtn: {
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.xl,
    height: Touch.ctaHeight,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  reloadBtnText: { color: "#ffffff", fontSize: Typography.body, fontWeight: "700" },
  kpiRow: { flexDirection: "row", gap: Spacing.sm },
  kpiCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: Spacing.md,
    alignItems: "center",
    gap: 4,
  },
  kpiValue: { fontSize: Typography.h2, fontWeight: "800" },
  kpiLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  progressHeader: { gap: 8 },
  badgeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  queueBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  queueBadgeText: { fontSize: Typography.caption, fontWeight: "800" },
  progressCounter: { fontSize: Typography.label, fontWeight: "600" },
  progressBarBg: { height: 8, borderRadius: 4, overflow: "hidden" },
  progressBarFill: { height: "100%", borderRadius: 4 },
  heroCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  heroTop: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: { fontSize: Typography.h2, fontWeight: "800" },
  heroNameBlock: { flex: 1, gap: 2 },
  leadName: { fontSize: Typography.h2, fontWeight: "800" },
  leadCode: { fontSize: Typography.caption, fontWeight: "500" },
  stagePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  stageText: { fontSize: Typography.caption, fontWeight: "700" },
  detailsBox: {
    borderRadius: 12,
    padding: Spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.md,
  },
  detailChip: { width: "46%", gap: 2 },
  detailKey: { fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  detailVal: { fontSize: Typography.label, fontWeight: "600" },
  primaryActionsRow: { flexDirection: "row", gap: 10 },
  bigCallBtn: {
    flex: 1,
    height: Touch.ctaHeight,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  bigCallBtnText: { color: "#ffffff", fontSize: Typography.body, fontWeight: "800" },
  waBtn: {
    width: Touch.ctaHeight,
    height: Touch.ctaHeight,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  noPhoneText: { fontSize: Typography.body, textAlign: "center", paddingVertical: 8 },
  secondaryRow: { flexDirection: "row", gap: 8 },
  secondaryBtn: {
    flex: 1,
    height: Touch.minHeight,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secondaryBtnText: { fontSize: Typography.label, fontWeight: "700" },
});
