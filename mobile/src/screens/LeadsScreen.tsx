import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Alert,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useWorkspace, SavedViewMeta } from "../context/WorkspaceContext";
import { Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { LeadCard, MobileLead } from "../components/LeadCard";
import { FilterModal, MobileFilterState } from "../components/FilterModal";
import { QuickCreateLeadModal } from "../components/QuickCreateLeadModal";
import { RapidLoggerModal } from "../components/RapidLoggerModal";
import { WhatsAppChatModal } from "../components/WhatsAppChatModal";
import { useCallTracker } from "../hooks/useCallTracker";
import { MobileCache } from "../utils/cache";
import { Search, Filter, X, Play, Plus } from "lucide-react-native";

function buildQueryFromFilters(filters: MobileFilterState, search: string): URLSearchParams {
  const params = new URLSearchParams();
  if (search) params.append("search", search);
  if (filters.status && filters.status.length > 0) {
    params.append("status", filters.status.join(","));
  }
  if (filters.calling_recency) params.append("calling_recency", filters.calling_recency);
  if (filters.campaign_id) params.append("campaign_id", filters.campaign_id);
  if (filters.disposition_id) params.append("disposition_id", filters.disposition_id);
  if (typeof filters.min_score === "number") params.append("min_score", String(filters.min_score));
  if (filters.facets) {
    for (const [k, vals] of Object.entries(filters.facets)) {
      if (vals && vals.length > 0) {
        params.append(`facet_${k}`, vals.join(","));
      }
    }
  }
  if (filters.sort === "score_desc") {
    params.append("sortBy", "score");
    params.append("sortOrder", "desc");
  } else if (filters.sort === "callback") {
    params.append("sortBy", "callback_at");
    params.append("sortOrder", "asc");
  }
  return params;
}

export function LeadsScreen({ navigation }: any) {
  const { colors } = useTheme();
  const {
    workspaceConfig,
    schemaFields,
    dispositions,
    savedViews,
    syncVersion,
    deleteSavedView,
  } = useWorkspace();

  const [leads, setLeads] = useState<MobileLead[]>([]);
  const [availableFacets, setAvailableFacets] = useState<Record<string, { value: string; count: number }[]>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const [activeViewId, setActiveViewId] = useState<string>("all");
  const [filters, setFilters] = useState<MobileFilterState>({});
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [activeCallLead, setActiveCallLead] = useState<{ id: number; name: string } | null>(null);
  const [isRapidLoggerOpen, setIsRapidLoggerOpen] = useState(false);
  const [whatsAppLead, setWhatsAppLead] = useState<{ id: number; name: string } | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [callVerified, setCallVerified] = useState(false);

  const { startCall } = useCallTracker((leadId, leadName, durationSec, meta) => {
    setActiveCallLead({ id: leadId, name: leadName });
    setCallDuration(durationSec);
    setCallVerified(Boolean(meta?.verifiedFromCallLog));
    setIsRapidLoggerOpen(true);
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    MobileCache.get<MobileLead[]>("leads_default").then((cached) => {
      if (cached && cached.length > 0 && leads.length === 0) {
        setLeads(cached);
        setLoading(false);
      }
    });
  }, []);

  const fetchLeads = useCallback(
    async (pageToLoad = 1, isPullRefresh = false) => {
      try {
        if (pageToLoad === 1 && !isPullRefresh && leads.length === 0) {
          setLoading(true);
        } else if (pageToLoad > 1) {
          setLoadingMore(true);
        }

        const params = buildQueryFromFilters(filters, debouncedSearch);
        params.append("page", String(pageToLoad));
        params.append("limit", "25");

        const { data } = await MobileApiClient.fetchJson<{
          leads: MobileLead[];
          total: number;
          totalCount?: number;
          facets?: Record<string, { value: string; count: number }[]>;
        }>(`/api/leads?${params.toString()}`);

        if (data?.leads) {
          if (data.facets) setAvailableFacets(data.facets);
          if (pageToLoad === 1) {
            setLeads(data.leads);
            if (!debouncedSearch && Object.keys(filters).length === 0) {
              MobileCache.set("leads_default", data.leads);
            }
          } else {
            setLeads((prev) => {
              const existingIds = new Set(prev.map((l) => l.id));
              const next = data.leads.filter((l) => !existingIds.has(l.id));
              return [...prev, ...next];
            });
          }
          setTotalCount(data.totalCount ?? data.total ?? 0);
          setHasMore(data.leads.length >= 25);
        }
      } catch (err) {
        console.error("Failed to load leads:", err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [debouncedSearch, filters]
  );

  useEffect(() => {
    setPage(1);
    setHasMore(true);
    fetchLeads(1);
  }, [fetchLeads, syncVersion]);

  const applySavedView = (view: SavedViewMeta) => {
    const vf = view.filters || {};
    const statusArr = Array.isArray(vf.status)
      ? vf.status
      : typeof vf.status === "string" && vf.status
      ? [vf.status]
      : undefined;
    const campId = Array.isArray(vf.campaign_id) ? vf.campaign_id[0] : vf.campaign_id;
    const dispId = Array.isArray(vf.disposition_id) ? vf.disposition_id[0] : vf.disposition_id;

    setActiveViewId(view.id);
    setSearch(view.search || "");
    setFilters({
      status: statusArr,
      calling_recency: vf.calling_recency,
      campaign_id: campId,
      disposition_id: dispId,
      facets: vf.facets || {},
      visible_columns: view.visible_columns,
      sort: view.sort_by === "score" ? "score_desc" : view.sort_by === "callback_at" ? "callback" : "newest",
    });
  };

  const handleDeleteView = (view: SavedViewMeta) => {
    Alert.alert("Delete Custom View", `Delete "${view.name}"? This also removes it on Web.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteSavedView(view.id);
          if (activeViewId === view.id) {
            setActiveViewId("all");
            setFilters({});
          }
        },
      },
    ]);
  };

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.status?.length) n += filters.status.length;
    if (filters.calling_recency) n++;
    if (filters.campaign_id) n++;
    if (filters.disposition_id) n++;
    if (typeof filters.min_score === "number") n++;
    if (filters.facets) {
      for (const vals of Object.values(filters.facets)) {
        if (vals?.length) n += vals.length;
      }
    }
    return n;
  }, [filters]);

  const handleStartQueue = () => {
    const q = buildQueryFromFilters(filters, debouncedSearch).toString();
    const activeViewName =
      savedViews.find((v) => v.id === activeViewId)?.name ||
      (activeViewId === "uncalled" ? "Uncalled Today" : workspaceConfig.entity_plural);
    navigation.navigate("SpeedDialer", { filterQuery: q, viewName: activeViewName });
  };

  const renderLead = useCallback(
    ({ item }: { item: MobileLead }) => (
      <LeadCard
        lead={item}
        visibleColumns={filters.visible_columns}
        schemaFields={schemaFields}
        onPress={() => navigation.navigate("LeadDetail", { leadId: item.id })}
        onPressCall={(l) => startCall(l.id, l.name, l.phone)}
        onPressWhatsApp={(l) => setWhatsAppLead({ id: l.id, name: l.name })}
      />
    ),
    [navigation, startCall, filters.visible_columns, schemaFields]
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Search, Filter & Quick Create */}
      <View style={styles.searchHeader}>
        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Search size={18} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.textPrimary }]}
            placeholder={`Search ${workspaceConfig.entity_plural.toLowerCase()}, code, phone...`}
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch("")} hitSlop={Touch.hitSlop}>
              <X size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          onPress={() => setIsFilterModalOpen(true)}
          style={[
            styles.iconBtn,
            {
              backgroundColor: activeFilterCount > 0 ? colors.primary : colors.card,
              borderColor: activeFilterCount > 0 ? colors.primary : colors.border,
            },
          ]}
        >
          <Filter size={18} color={activeFilterCount > 0 ? "#ffffff" : colors.textSecondary} />
          {activeFilterCount > 0 && (
            <View style={[styles.filterBadge, { backgroundColor: colors.warning }]}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setIsCreateOpen(true)}
          style={[styles.iconBtn, { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" }]}
        >
          <Plus size={20} color={colors.primaryLight} />
        </TouchableOpacity>
      </View>

      {/* Saved Custom Views + System Presets Bar */}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
          <TouchableOpacity
            onPress={() => {
              setActiveViewId("all");
              setFilters({});
            }}
            style={[
              styles.quickChip,
              {
                backgroundColor: activeViewId === "all" && activeFilterCount === 0 ? colors.primaryMuted : colors.card,
                borderColor: activeViewId === "all" && activeFilterCount === 0 ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={[styles.quickChipText, { color: activeViewId === "all" && activeFilterCount === 0 ? colors.primaryLight : colors.textSecondary }]}>
              All {workspaceConfig.entity_plural}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              setActiveViewId("uncalled");
              setFilters({ calling_recency: "uncalled_today" });
            }}
            style={[
              styles.quickChip,
              {
                backgroundColor: activeViewId === "uncalled" ? colors.primaryMuted : colors.card,
                borderColor: activeViewId === "uncalled" ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={[styles.quickChipText, { color: activeViewId === "uncalled" ? colors.primaryLight : colors.textSecondary }]}>
              Uncalled Today
            </Text>
          </TouchableOpacity>

          {savedViews.map((v) => {
            const active = activeViewId === v.id;
            return (
              <TouchableOpacity
                key={v.id}
                onPress={() => applySavedView(v)}
                onLongPress={() => handleDeleteView(v)}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active ? colors.primaryMuted : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.quickChipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                  {v.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Summary & Speed Dialer Bar */}
      <View style={styles.summaryBar}>
        <Text style={[styles.countText, { color: colors.textMuted }]}>
          {totalCount} {totalCount === 1 ? workspaceConfig.entity_singular : workspaceConfig.entity_plural}
        </Text>
        <TouchableOpacity
          onPress={handleStartQueue}
          style={[styles.queueBtn, { backgroundColor: colors.successMuted, borderColor: colors.success + "44" }]}
        >
          <Play size={13} color={colors.success} />
          <Text style={[styles.queueBtnText, { color: colors.success }]}>Start Queue</Text>
        </TouchableOpacity>
      </View>

      {loading && leads.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={leads}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderLead}
          contentContainerStyle={styles.listContent}
          onEndReached={() => {
            if (loading || loadingMore || !hasMore) return;
            const nextPage = page + 1;
            setPage(nextPage);
            fetchLeads(nextPage);
          }}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                setPage(1);
                fetchLeads(1, true);
              }}
              tintColor={colors.primary}
            />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator style={{ marginVertical: 14 }} color={colors.primary} /> : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={{ color: colors.textMuted, fontSize: 15 }}>
                No matching {workspaceConfig.entity_plural.toLowerCase()} found.
              </Text>
            </View>
          }
        />
      )}

      <FilterModal
        visible={isFilterModalOpen}
        filters={filters}
        availableFacets={availableFacets}
        currentSearch={debouncedSearch}
        onClose={() => setIsFilterModalOpen(false)}
        onApply={(next) => {
          setActiveViewId("custom");
          setFilters(next);
        }}
        onReset={() => {
          setActiveViewId("all");
          setFilters({});
        }}
        onViewSaved={(name) => Alert.alert("View Saved", `"${name}" is now synced with Web & Mobile.`)}
      />

      <QuickCreateLeadModal
        visible={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => {
          setPage(1);
          fetchLeads(1, true);
        }}
      />

      {activeCallLead && (
        <RapidLoggerModal
          visible={isRapidLoggerOpen}
          leadId={activeCallLead.id}
          studentName={activeCallLead.name}
          dispositions={dispositions}
          initialDurationSeconds={callDuration}
          verifiedFromCallLog={callVerified}
          onClose={() => setIsRapidLoggerOpen(false)}
          onSuccess={() => fetchLeads(1, true)}
        />
      )}

      <WhatsAppChatModal
        visible={Boolean(whatsAppLead)}
        leadId={whatsAppLead?.id ?? null}
        leadName={whatsAppLead?.name}
        onClose={() => setWhatsAppLead(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: Spacing.md, paddingTop: 10 },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  chipsScroll: { paddingHorizontal: Spacing.md, paddingVertical: 10, gap: 8 },
  quickChip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 7 },
  quickChipText: { fontSize: 13, fontWeight: "700" },
  summaryBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.md,
    paddingBottom: 6,
  },
  countText: { fontSize: 13, fontWeight: "700" },
  queueBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  queueBtnText: { fontSize: 12, fontWeight: "800" },
  listContent: { paddingHorizontal: Spacing.md, paddingBottom: 24, gap: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyBox: { paddingVertical: 50, alignItems: "center" },
});
