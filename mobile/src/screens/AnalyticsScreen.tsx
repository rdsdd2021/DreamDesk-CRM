import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { Spacing } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import {
  PhoneCall,
  CheckCircle2,
  Clock,
  Trophy,
  Users,
  Smartphone,
  X,
  BarChart3,
} from "lucide-react-native";

const DATE_PRESETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
];

function formatDuration(secs: number): string {
  const s = Math.max(0, Math.floor(secs || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function AnalyticsScreen({ navigation }: any) {
  const { colors } = useTheme();
  const { currentUser, permissions } = useAuth();
  const { workspaceConfig, schemaFields, getStageColor } = useWorkspace();

  const canViewTeam = Boolean(
    permissions?.canViewAllLeads ||
      currentUser?.role === "admin" ||
      currentUser?.role === "team_lead"
  );

  const [preset, setPreset] = useState("today");
  const [scope, setScope] = useState<"mine" | "team">(canViewTeam ? "team" : "mine");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [devices, setDevices] = useState<any[]>([]);

  // Dynamic field breakdown
  const [breakdownField, setBreakdownField] = useState<string>("campaign");
  const [breakdownRows, setBreakdownRows] = useState<any[]>([]);
  const [loadingBreakdown, setLoadingBreakdown] = useState(false);

  // Drilldown modal
  const [drillTitle, setDrillTitle] = useState<string | null>(null);
  const [drillItems, setDrillItems] = useState<any[]>([]);
  const [loadingDrill, setLoadingDrill] = useState(false);

  const loadReport = useCallback(
    async (isPull = false) => {
      try {
        if (!isPull) setLoading(true);
        const scopeParam =
          scope === "mine" && currentUser?.id ? `&counselor_id=${encodeURIComponent(currentUser.id)}` : "";
        const reqs: Promise<any>[] = [
          MobileApiClient.fetchJson<any>(
            `/api/analytics/report?preset=${preset}&breakdown_field=${encodeURIComponent(breakdownField)}${scopeParam}`
          ),
        ];
        if (canViewTeam && scope === "team") {
          reqs.push(MobileApiClient.fetchJson<any>("/api/callsync/devices"));
        }
        const [repRes, devRes] = await Promise.all(reqs);
        if (repRes?.data) {
          setReport(repRes.data);
          const rows = Array.isArray(repRes.data.streamBreakdown) ? repRes.data.streamBreakdown : [];
          setBreakdownRows(rows);
        }
        if (devRes?.data?.devices) {
          setDevices(devRes.data.devices);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [preset, scope, breakdownField, currentUser?.id, canViewTeam]
  );

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleChangeBreakdown = async (fieldKey: string) => {
    setBreakdownField(fieldKey);
    setLoadingBreakdown(true);
    try {
      const scopeParam =
        scope === "mine" && currentUser?.id ? `&counselor_id=${encodeURIComponent(currentUser.id)}` : "";
      const { data } = await MobileApiClient.fetchJson<any>(
        `/api/analytics/report?preset=${preset}&breakdown_field=${encodeURIComponent(fieldKey)}&breakdown_only=1${scopeParam}`
      );
      setBreakdownRows(Array.isArray(data?.streamBreakdown) ? data.streamBreakdown : []);
    } finally {
      setLoadingBreakdown(false);
    }
  };

  const openDrilldown = async (type: string, title: string) => {
    setDrillTitle(title);
    setDrillItems([]);
    setLoadingDrill(true);
    try {
      const scopeParam =
        scope === "mine" && currentUser?.id ? `&counselor_id=${encodeURIComponent(currentUser.id)}` : "";
      const { data } = await MobileApiClient.fetchJson<any>(
        `/api/analytics/drilldown?preset=${preset}&type=${type}&page=1&page_size=25${scopeParam}`
      );
      const list = data?.rows || data?.items || data?.leads || data?.calls || [];
      setDrillItems(Array.isArray(list) ? list : []);
    } finally {
      setLoadingDrill(false);
    }
  };

  const cs = report?.callSync || {};
  const counselors: any[] = Array.isArray(report?.counselorBreakdown) ? report.counselorBreakdown : [];
  const myRow = counselors.find((c) => c.counselor_id === currentUser?.id);

  const totalCalls = scope === "mine" ? myRow?.totalCalls ?? cs.totalCalls ?? 0 : cs.totalCalls ?? 0;
  const connectedCalls =
    scope === "mine" ? myRow?.connectedCalls ?? cs.connectedCalls ?? 0 : cs.connectedCalls ?? 0;
  const talkSec =
    scope === "mine" ? myRow?.totalDurationSec ?? cs.totalDurationSec ?? 0 : cs.totalDurationSec ?? 0;
  const conversions =
    scope === "mine"
      ? myRow?.wonCount ?? myRow?.convertedCount ?? report?.summary?.wonLeads ?? 0
      : report?.summary?.wonLeads ?? report?.funnelSummary?.won ?? 0;
  const connectRate = totalCalls > 0 ? Math.round((connectedCalls / totalCalls) * 100) : 0;

  const funnelRows: { label: string; count: number }[] = React.useMemo(() => {
    if (Array.isArray(report?.funnel)) {
      return report.funnel.map((f: any) => ({
        label: String(f.stage || f.label || f.name || "Stage"),
        count: Number(f.count ?? f.total ?? 0),
      }));
    }
    if (Array.isArray(report?.stageBreakdown)) {
      return report.stageBreakdown.map((f: any) => ({
        label: String(f.stage || f.label || f.status || "Stage"),
        count: Number(f.count ?? f.total ?? 0),
      }));
    }
    return [];
  }, [report]);

  const maxFunnel = Math.max(1, ...funnelRows.map((r) => r.count));
  const maxBreakdown = Math.max(1, ...breakdownRows.map((r) => Number(r.total ?? r.count ?? 0)));

  const breakdownOptions = [
    { key: "campaign", label: "Campaign" },
    ...schemaFields.slice(0, 8).map((f) => ({ key: f.key_name, label: f.display_label })),
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Controls */}
      <View style={[styles.controlsBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {DATE_PRESETS.map((p) => {
            const active = preset === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => setPreset(p.id)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? colors.primary : colors.cardMuted,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: active ? "#fff" : colors.textSecondary }}>
                  {p.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {canViewTeam && (
          <View style={[styles.scopeToggle, { backgroundColor: colors.cardMuted }]}>
            {(["mine", "team"] as const).map((s) => (
              <TouchableOpacity
                key={s}
                onPress={() => setScope(s)}
                style={[
                  styles.scopeBtn,
                  scope === s ? { backgroundColor: colors.primary } : null,
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: "800", color: scope === s ? "#fff" : colors.textSecondary }}>
                  {s === "mine" ? "Me" : "Team"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadReport(true);
              }}
              tintColor={colors.primary}
            />
          }
        >
          {/* KPI Grid */}
          <View style={styles.kpiGrid}>
            <TouchableOpacity
              onPress={() => openDrilldown("all_calls", "All Calls")}
              style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <PhoneCall size={18} color={colors.primaryLight} />
              <Text style={[styles.kpiVal, { color: colors.textPrimary }]}>{totalCalls}</Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>Total Calls</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => openDrilldown("connected_calls", "Connected Calls (≥5s)")}
              style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <CheckCircle2 size={18} color={colors.success} />
              <Text style={[styles.kpiVal, { color: colors.textPrimary }]}>
                {connectedCalls} <Text style={{ fontSize: 13, color: colors.success }}>{connectRate}%</Text>
              </Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>Connected</Text>
            </TouchableOpacity>

            <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Clock size={18} color={colors.info} />
              <Text style={[styles.kpiVal, { color: colors.textPrimary }]}>{formatDuration(talkSec)}</Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>Talk Time</Text>
            </View>

            <TouchableOpacity
              onPress={() => openDrilldown("won_leads", workspaceConfig.won_label)}
              style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Trophy size={18} color={colors.warning} />
              <Text style={[styles.kpiVal, { color: colors.textPrimary }]}>{conversions}</Text>
              <Text style={[styles.kpiLbl, { color: colors.textMuted }]}>{workspaceConfig.won_label}</Text>
            </TouchableOpacity>
          </View>

          {/* Dynamic Funnel */}
          {funnelRows.length > 0 && (
            <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.sectionHeader}>
                <BarChart3 size={17} color={colors.primaryLight} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Pipeline Funnel</Text>
              </View>
              {funnelRows.map((row) => {
                const pct = Math.max(4, Math.round((row.count / maxFunnel) * 100));
                const stColor = getStageColor(row.label);
                return (
                  <View key={row.label} style={{ gap: 4 }}>
                    <View style={styles.barHeader}>
                      <Text style={{ fontSize: 13, fontWeight: "700", color: colors.textPrimary }}>{row.label}</Text>
                      <Text style={{ fontSize: 13, fontWeight: "800", color: stColor.text }}>{row.count}</Text>
                    </View>
                    <View style={[styles.barTrack, { backgroundColor: colors.cardMuted }]}>
                      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: stColor.text }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Dynamic Field Breakdown */}
          <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Breakdown by Field</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {breakdownOptions.map((opt) => {
                const active = breakdownField === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => handleChangeBreakdown(opt.key)}
                    style={[
                      styles.fieldChip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "700", color: active ? colors.primaryLight : colors.textSecondary }}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {loadingBreakdown ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 14 }} />
            ) : breakdownRows.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>No breakdown data for this range.</Text>
            ) : (
              breakdownRows.slice(0, 12).map((row, idx) => {
                const label = String(row.label ?? row.stream ?? row.value ?? row.name ?? "Unknown");
                const total = Number(row.total ?? row.count ?? 0);
                const pct = Math.max(4, Math.round((total / maxBreakdown) * 100));
                return (
                  <View key={`${label}-${idx}`} style={{ gap: 4 }}>
                    <View style={styles.barHeader}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textPrimary }} numberOfLines={1}>
                        {label}
                      </Text>
                      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.textSecondary }}>
                        {total}
                      </Text>
                    </View>
                    <View style={[styles.barTrack, { backgroundColor: colors.cardMuted }]}>
                      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: colors.primaryLight }]} />
                    </View>
                  </View>
                );
              })
            )}
          </View>

          {/* Team Leaderboard (Admin / TL) */}
          {canViewTeam && scope === "team" && counselors.length > 0 && (
            <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.sectionHeader}>
                <Users size={17} color={colors.primaryLight} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  {workspaceConfig.agent_plural} Leaderboard
                </Text>
              </View>
              {counselors.map((c, idx) => (
                <View key={c.counselor_id || idx} style={[styles.leaderRow, { borderBottomColor: colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.textPrimary }}>
                      {c.counselor_name || c.name || "Counselor"}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                      {c.totalCalls ?? 0} calls · {c.connectedCalls ?? 0} connected · {formatDuration(c.totalDurationSec ?? 0)}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: colors.success }}>
                    {c.totalCalls > 0 ? Math.round(((c.connectedCalls ?? 0) / c.totalCalls) * 100) : 0}%
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Mobile CallSync Devices Health (Admin / TL) */}
          {canViewTeam && scope === "team" && devices.length > 0 && (
            <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.sectionHeader}>
                <Smartphone size={17} color={colors.success} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Mobile CallSync Health
                </Text>
              </View>
              {devices.map((d) => (
                <View key={`${d.user_id}-${d.device_id}`} style={[styles.leaderRow, { borderBottomColor: colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.textPrimary }}>
                      {d.user_name || d.user_email}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                      {d.device_model || "Android"} · {d.work_sim_label || "No SIM"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: d.is_online ? colors.success : colors.textMuted }}>
                    {d.is_online ? "ONLINE" : "IDLE"}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {/* Drilldown Modal */}
      <Modal visible={Boolean(drillTitle)} animationType="slide" transparent onRequestClose={() => setDrillTitle(null)}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: colors.textPrimary }}>{drillTitle}</Text>
              <TouchableOpacity onPress={() => setDrillTitle(null)}>
                <X size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {loadingDrill ? (
              <View style={{ padding: 40, alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : (
              <ScrollView contentContainerStyle={{ padding: Spacing.md, gap: 8 }}>
                {drillItems.length === 0 ? (
                  <Text style={{ color: colors.textMuted, textAlign: "center", paddingVertical: 24 }}>
                    No records found.
                  </Text>
                ) : (
                  drillItems.map((it, idx) => (
                    <TouchableOpacity
                      key={it.id || idx}
                      onPress={() => {
                        const targetLeadId = it.lead_id || (it.lead_code ? it.id : null);
                        setDrillTitle(null);
                        if (targetLeadId) {
                          navigation.navigate("LeadDetail", { leadId: Number(targetLeadId) });
                        }
                      }}
                      style={[styles.drillRow, { borderBottomColor: colors.border }]}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.textPrimary }}>
                        {it.lead_name || it.name || it.contact_number || `Record #${idx + 1}`}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.textMuted }}>
                        {it.contact_number || it.phone || ""}
                        {it.duration_sec !== undefined ? ` · ${formatDuration(it.duration_sec)}` : ""}
                        {it.call_time_ist ? ` · ${it.call_time_ist}` : ""}
                      </Text>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  controlsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  presetChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 6 },
  scopeToggle: { flexDirection: "row", borderRadius: 10, padding: 2 },
  scopeBtn: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 32 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpiCard: { width: "48%", borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  kpiVal: { fontSize: 22, fontWeight: "800", marginTop: 4 },
  kpiLbl: { fontSize: 12, fontWeight: "600" },
  sectionCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  barHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  barTrack: { height: 8, borderRadius: 4, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4 },
  fieldChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  leaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, maxHeight: "78%" },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: Spacing.md, borderBottomWidth: 1 },
  drillRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
});
