import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
  Linking,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { NativeCallSync, NativeSyncHealth } from "../services/nativeCallSync";
import { AudioPlayerCard } from "../components/AudioPlayerCard";
import { QuickCreateLeadModal } from "../components/QuickCreateLeadModal";
import { RapidLoggerModal } from "../components/RapidLoggerModal";
import {
  PhoneCall,
  PhoneMissed,
  RefreshCw,
  Settings,
  UserPlus,
  Link2,
  CheckCircle2,
  X,
  AlertTriangle,
  Radio,
} from "lucide-react-native";

type ReconTab = "unmatched" | "unlogged" | "unverified" | "missed";

const LINK_LABELS = ["Primary", "Guardian", "Father", "Mother", "Alternate"];

function formatSec(sec?: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

export function CallsReconciliationScreen({ navigation }: any) {
  const { colors } = useTheme();
  const { syncVersion, dispositions, workspaceConfig } = useWorkspace();

  const [activeTab, setActiveTab] = useState<ReconTab>("unmatched");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);

  const [syncHealth, setSyncHealth] = useState<NativeSyncHealth | null>(null);
  const [unmatched, setUnmatched] = useState<any[]>([]);
  const [unlogged, setUnlogged] = useState<any[]>([]);
  const [unverified, setUnverified] = useState<any[]>([]);
  const [mismatched, setMismatched] = useState<any[]>([]);
  const [missedInbound, setMissedInbound] = useState<any[]>([]);

  // Quick Create from unmatched
  const [createCall, setCreateCall] = useState<any | null>(null);

  // Link to existing lead modal
  const [linkCall, setLinkCall] = useState<any | null>(null);
  const [leadQuery, setLeadQuery] = useState("");
  const [leadResults, setLeadResults] = useState<any[]>([]);
  const [searchingLeads, setSearchingLeads] = useState(false);
  const [linkLabel, setLinkLabel] = useState("Guardian");

  // Rapid logger for unlogged call
  const [logTarget, setLogTarget] = useState<{ leadId: number; name: string; durationSec: number } | null>(null);

  const loadData = useCallback(async (isPull = false) => {
    try {
      if (!isPull) setLoading(true);
      setSyncHealth(NativeCallSync.checkPermissionsAndHealth());
      const { data } = await MobileApiClient.fetchJson<any>("/api/callsync/reconciliation");
      if (data) {
        setUnmatched(Array.isArray(data.unmatchedCalls) ? data.unmatchedCalls : []);
        setUnlogged(Array.isArray(data.unloggedCalls) ? data.unloggedCalls : []);
        setUnverified(Array.isArray(data.unverifiedDispositions) ? data.unverifiedDispositions : []);
        setMismatched(Array.isArray(data.mismatchedDispositions) ? data.mismatchedDispositions : []);
        setMissedInbound(Array.isArray(data.missedInboundCalls) ? data.missedInboundCalls : []);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, syncVersion]);

  const handleSyncNow = async () => {
    setSyncingNow(true);
    try {
      if (NativeCallSync.isAvailable()) {
        const next = await NativeCallSync.syncNow();
        if (next) setSyncHealth(next);
      } else {
        await MobileApiClient.fetchJson("/api/callsync/sync", { method: "POST", body: JSON.stringify({}) });
      }
      setTimeout(() => {
        loadData(true);
        setSyncingNow(false);
      }, 1200);
    } catch {
      setSyncingNow(false);
    }
  };

  const handleResolve = async (
    key: string,
    payload: { action: string; callLogId?: number; activityId?: number },
    okMsg: string
  ) => {
    setResolvingKey(key);
    try {
      const { error } = await MobileApiClient.fetchJson("/api/callsync/reconcile/resolve", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (error) {
        Alert.alert("Action Failed", error.message);
        return;
      }
      Alert.alert("Done", okMsg);
      loadData(true);
    } finally {
      setResolvingKey(null);
    }
  };

  const searchLeadsForLink = async (q: string) => {
    setLeadQuery(q);
    if (q.trim().length < 2) {
      setLeadResults([]);
      return;
    }
    setSearchingLeads(true);
    try {
      const { data } = await MobileApiClient.fetchJson<{ leads?: any[] }>(
        `/api/leads?search=${encodeURIComponent(q.trim())}&limit=10`
      );
      setLeadResults(Array.isArray(data?.leads) ? data.leads : []);
    } finally {
      setSearchingLeads(false);
    }
  };

  const handleLinkToLead = async (leadId: number) => {
    if (!linkCall) return;
    const { error } = await MobileApiClient.fetchJson("/api/callsync/unmatched", {
      method: "POST",
      body: JSON.stringify({ callId: linkCall.id, leadId, label: linkLabel }),
    });
    if (error) {
      Alert.alert("Link Failed", error.message);
      return;
    }
    setLinkCall(null);
    setLeadQuery("");
    setLeadResults([]);
    Alert.alert("Linked", "Call linked to lead.");
    loadData(true);
  };

  const unverifiedAll = [...mismatched, ...unverified];

  const tabs: { id: ReconTab; label: string; count: number }[] = [
    { id: "unmatched", label: "Unmatched", count: unmatched.length },
    { id: "unlogged", label: "Unlogged", count: unlogged.length },
    { id: "unverified", label: "Unverified", count: unverifiedAll.length },
    { id: "missed", label: "Missed", count: missedInbound.length },
  ];

  const lastSyncStr =
    syncHealth?.lastSyncAtMs && syncHealth.lastSyncAtMs > 0
      ? new Date(syncHealth.lastSyncAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Live Native Sync Strip */}
      <View style={[styles.syncStrip, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
          <Radio
            size={16}
            color={NativeCallSync.isAvailable() && syncHealth?.enabled ? colors.success : colors.textMuted}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.syncTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              {NativeCallSync.isAvailable() && syncHealth?.enabled
                ? `${syncHealth.workSimLabel || "Work SIM"} Active`
                : "Call Sync Setup"}
            </Text>
            <Text style={[styles.syncSub, { color: colors.textMuted }]} numberOfLines={1}>
              {NativeCallSync.isAvailable()
                ? `Q: ${syncHealth?.pendingCallsCount ?? 0}c/${syncHealth?.pendingRecordingsCount ?? 0}r${lastSyncStr ? ` · ${lastSyncStr}` : ""}`
                : "Tap gear to configure native Work-SIM sync"}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={handleSyncNow}
          disabled={syncingNow}
          style={[styles.stripBtn, { backgroundColor: colors.primaryMuted }]}
        >
          {syncingNow ? (
            <ActivityIndicator size="small" color={colors.primaryLight} />
          ) : (
            <RefreshCw size={16} color={colors.primaryLight} />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => navigation.navigate("CallSyncSetup")}
          style={[styles.stripBtn, { backgroundColor: colors.cardMuted }]}
        >
          <Settings size={16} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* 4 Reconciliation Sub-Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: 8 }}
      >
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              onPress={() => setActiveTab(t.id)}
              style={[
                styles.subTab,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: active ? "#fff" : colors.textSecondary }}>
                {t.label}
              </Text>
              <View
                style={[
                  styles.countPill,
                  { backgroundColor: active ? "rgba(255,255,255,0.22)" : colors.cardMuted },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: "800", color: active ? "#fff" : colors.textPrimary }}>
                  {t.count}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadData(true);
              }}
              tintColor={colors.primary}
            />
          }
        >
          {/* TAB 1: UNMATCHED */}
          {activeTab === "unmatched" &&
            (unmatched.length === 0 ? (
              <EmptyState label="No unmatched calls! Every synced number is linked." colors={colors} />
            ) : (
              unmatched.map((c) => (
                <View key={c.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={styles.cardTop}>
                    <PhoneCall size={17} color={colors.primaryLight} />
                    <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>{c.contact_number}</Text>
                    <Text style={[styles.durBadge, { color: colors.textSecondary, backgroundColor: colors.cardMuted }]}>
                      {formatSec(c.duration_sec)}
                    </Text>
                  </View>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>
                    {c.call_type} · {c.call_time_ist || c.call_timestamp}
                    {c.sim_label ? ` · ${c.sim_label}` : ""}
                  </Text>
                  {c.recording_url ? <AudioPlayerCard recordingUrl={c.recording_url} compact /> : null}
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      onPress={() => {
                        setLinkCall(c);
                        setLeadQuery("");
                        setLeadResults([]);
                      }}
                      style={[styles.actBtn, { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" }]}
                    >
                      <Link2 size={14} color={colors.primaryLight} />
                      <Text style={[styles.actText, { color: colors.primaryLight }]}>Link to Lead</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setCreateCall(c)}
                      style={[styles.actBtn, { backgroundColor: colors.successMuted, borderColor: colors.success + "44" }]}
                    >
                      <UserPlus size={14} color={colors.success} />
                      <Text style={[styles.actText, { color: colors.success }]}>
                        Create {workspaceConfig.entity_singular}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* TAB 2: UNLOGGED */}
          {activeTab === "unlogged" &&
            (unlogged.length === 0 ? (
              <EmptyState label="All matched calls have logged outcomes." colors={colors} />
            ) : (
              unlogged.map((c) => {
                const key = `unlog-${c.id}`;
                return (
                  <View key={c.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TouchableOpacity
                      onPress={() => c.lead_id && navigation.navigate("LeadDetail", { leadId: c.lead_id })}
                      style={styles.cardTop}
                    >
                      <PhoneCall size={17} color={colors.warning} />
                      <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                        {c.lead_name || c.contact_number}
                      </Text>
                      <Text style={[styles.durBadge, { color: colors.textSecondary, backgroundColor: colors.cardMuted }]}>
                        {formatSec(c.duration_sec)}
                      </Text>
                    </TouchableOpacity>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {c.contact_number} · {c.call_time_ist || c.call_timestamp}
                    </Text>
                    {c.recording_url ? <AudioPlayerCard recordingUrl={c.recording_url} compact /> : null}
                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        onPress={() =>
                          setLogTarget({
                            leadId: c.lead_id,
                            name: c.lead_name || c.contact_number,
                            durationSec: Number(c.duration_sec || 0),
                          })
                        }
                        style={[styles.actBtn, { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" }]}
                      >
                        <CheckCircle2 size={14} color={colors.primaryLight} />
                        <Text style={[styles.actText, { color: colors.primaryLight }]}>Log Outcome</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={resolvingKey === key}
                        onPress={() =>
                          handleResolve(key, { action: "mark_unlogged_rnr", callLogId: c.id }, "Marked as RNR.")
                        }
                        style={[styles.actBtn, { backgroundColor: colors.warningMuted, borderColor: colors.warning + "44" }]}
                      >
                        <Text style={[styles.actText, { color: colors.warning }]}>Mark RNR</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={resolvingKey === `${key}-d`}
                        onPress={() =>
                          handleResolve(`${key}-d`, { action: "dismiss_unlogged_call", callLogId: c.id }, "Dismissed.")
                        }
                        style={[styles.actBtnSmall, { backgroundColor: colors.cardMuted, borderColor: colors.border }]}
                      >
                        <X size={15} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            ))}

          {/* TAB 3: UNVERIFIED / MISMATCHED */}
          {activeTab === "unverified" &&
            (unverifiedAll.length === 0 ? (
              <EmptyState label="Every disposition is verified against real calls." colors={colors} />
            ) : (
              unverifiedAll.map((item) => {
                const actId = item.activity_id || item.id;
                const key = `unv-${actId}`;
                const flag = item.verification_flag || "unverified";
                return (
                  <View key={key} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TouchableOpacity
                      onPress={() => item.lead_id && navigation.navigate("LeadDetail", { leadId: item.lead_id })}
                      style={styles.cardTop}
                    >
                      <AlertTriangle size={17} color={colors.danger} />
                      <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                        {item.lead_name || `Lead #${item.lead_id}`}
                      </Text>
                      <Text style={[styles.flagBadge, { color: colors.danger, backgroundColor: colors.dangerMuted }]}>
                        {String(flag).replace(/_/g, " ")}
                      </Text>
                    </TouchableOpacity>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {item.title || item.disposition_name || "Disposition"} · {item.created_at}
                    </Text>
                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        disabled={resolvingKey === key}
                        onPress={() =>
                          handleResolve(key, { action: "confirm_other_phone", activityId: actId }, "Marked as verified via other phone.")
                        }
                        style={[styles.actBtn, { backgroundColor: colors.successMuted, borderColor: colors.success + "44" }]}
                      >
                        <Text style={[styles.actText, { color: colors.success }]}>Other Phone</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={resolvingKey === `${key}-rnr`}
                        onPress={() =>
                          handleResolve(`${key}-rnr`, { action: "convert_to_rnr", activityId: actId }, "Converted to RNR.")
                        }
                        style={[styles.actBtn, { backgroundColor: colors.warningMuted, borderColor: colors.warning + "44" }]}
                      >
                        <Text style={[styles.actText, { color: colors.warning }]}>Convert RNR</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            ))}

          {/* TAB 4: MISSED INBOUND */}
          {activeTab === "missed" &&
            (missedInbound.length === 0 ? (
              <EmptyState label="No missed inbound calls pending callback." colors={colors} />
            ) : (
              missedInbound.map((c) => {
                const key = `miss-${c.id}`;
                return (
                  <View key={c.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TouchableOpacity
                      onPress={() => c.lead_id && navigation.navigate("LeadDetail", { leadId: c.lead_id })}
                      style={styles.cardTop}
                    >
                      <PhoneMissed size={17} color={colors.danger} />
                      <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                        {c.lead_name || c.contact_number}
                      </Text>
                    </TouchableOpacity>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {c.contact_number} · {c.call_time_ist || c.call_timestamp}
                    </Text>
                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        onPress={() => Linking.openURL(`tel:${c.contact_number}`)}
                        style={[styles.actBtn, { backgroundColor: colors.successMuted, borderColor: colors.success + "44" }]}
                      >
                        <PhoneCall size={14} color={colors.success} />
                        <Text style={[styles.actText, { color: colors.success }]}>Call Back</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={resolvingKey === key}
                        onPress={() =>
                          handleResolve(key, { action: "dismiss_unlogged_call", callLogId: c.id }, "Missed call dismissed.")
                        }
                        style={[styles.actBtn, { backgroundColor: colors.cardMuted, borderColor: colors.border }]}
                      >
                        <Text style={[styles.actText, { color: colors.textSecondary }]}>Dismiss</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            ))}
        </ScrollView>
      )}

      {/* Create Lead from Unmatched */}
      <QuickCreateLeadModal
        visible={Boolean(createCall)}
        initialPhone={createCall?.contact_number || ""}
        initialName={createCall?.contact_name || ""}
        onClose={() => setCreateCall(null)}
        onCreated={async (lead) => {
          if (createCall?.id && lead?.id) {
            await MobileApiClient.fetchJson("/api/callsync/unmatched", {
              method: "POST",
              body: JSON.stringify({ callId: createCall.id, leadId: lead.id, label: "Primary" }),
            });
          }
          loadData(true);
        }}
      />

      {/* Link Call to Existing Lead Modal */}
      <Modal visible={Boolean(linkCall)} animationType="slide" transparent onRequestClose={() => setLinkCall(null)}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>
                Link {linkCall?.contact_number}
              </Text>
              <TouchableOpacity onPress={() => setLinkCall(null)}>
                <X size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <View style={{ padding: Spacing.md, gap: 10 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {LINK_LABELS.map((lbl) => (
                  <TouchableOpacity
                    key={lbl}
                    onPress={() => setLinkLabel(lbl)}
                    style={[
                      styles.labelChip,
                      {
                        backgroundColor: linkLabel === lbl ? colors.primaryMuted : colors.background,
                        borderColor: linkLabel === lbl ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "700", color: linkLabel === lbl ? colors.primaryLight : colors.textSecondary }}>
                      {lbl}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TextInput
                value={leadQuery}
                onChangeText={searchLeadsForLink}
                placeholder={`Search ${workspaceConfig.entity_singular.toLowerCase()} by name, phone, or code...`}
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.textPrimary }]}
              />

              {searchingLeads ? <ActivityIndicator color={colors.primary} /> : null}

              <ScrollView style={{ maxHeight: 260 }}>
                {leadResults.map((l) => (
                  <TouchableOpacity
                    key={l.id}
                    onPress={() => handleLinkToLead(l.id)}
                    style={[styles.resultRow, { borderBottomColor: colors.border }]}
                  >
                    <Text style={{ fontSize: 15, fontWeight: "700", color: colors.textPrimary }}>{l.name}</Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                      {l.lead_code} · {l.phone}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>
        </View>
      </Modal>

      {logTarget && (
        <RapidLoggerModal
          visible={Boolean(logTarget)}
          leadId={logTarget.leadId}
          studentName={logTarget.name}
          dispositions={dispositions}
          initialDurationSeconds={logTarget.durationSec}
          verifiedFromCallLog
          onClose={() => setLogTarget(null)}
          onSuccess={() => loadData(true)}
        />
      )}
    </View>
  );
}

function EmptyState({ label, colors }: { label: string; colors: any }) {
  return (
    <View style={styles.emptyBox}>
      <CheckCircle2 size={34} color={colors.success} />
      <Text style={{ color: colors.textSecondary, fontSize: 14, textAlign: "center", fontWeight: "600" }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  syncStrip: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: Spacing.md, paddingVertical: 10, borderBottomWidth: 1 },
  syncTitle: { fontSize: 14, fontWeight: "800" },
  syncSub: { fontSize: 11, fontWeight: "600" },
  stripBtn: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tabBar: { flexGrow: 0, paddingVertical: 10 },
  subTab: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  countPill: { borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: Spacing.md, gap: 10, paddingBottom: 30 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: "800", flex: 1 },
  durBadge: { fontSize: 12, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  flagBadge: { fontSize: 10, fontWeight: "800", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, textTransform: "uppercase" },
  meta: { fontSize: 12 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  actBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 38,
    paddingHorizontal: 8,
  },
  actBtnSmall: { borderWidth: 1, borderRadius: 10, width: 38, minHeight: 38, alignItems: "center", justifyContent: "center" },
  actText: { fontSize: 12, fontWeight: "800" },
  emptyBox: { alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 60, paddingHorizontal: 24 },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, maxHeight: "82%" },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: Spacing.md, borderBottomWidth: 1 },
  sheetTitle: { fontSize: 17, fontWeight: "800" },
  labelChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  searchInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, minHeight: Touch.minHeight },
  resultRow: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
