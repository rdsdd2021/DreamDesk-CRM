import React, { useState, useEffect, useCallback } from "react";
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
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { LeadCard, MobileLead } from "../components/LeadCard";
import { FilterModal, MobileFilterState } from "../components/FilterModal";
import { RapidLoggerModal } from "../components/RapidLoggerModal";
import { WhatsAppChatModal } from "../components/WhatsAppChatModal";
import { useCallTracker } from "../hooks/useCallTracker";
import { MobileCache } from "../utils/cache";
import { Search, Filter, X, Play } from "lucide-react-native";

const QUICK_CHIPS: { id: string; label: string; apply: Partial<MobileFilterState> }[] = [
  { id: "all", label: "All Leads", apply: {} },
  { id: "uncalled", label: "Uncalled Today", apply: { calling_recency: "uncalled_today" } },
  { id: "new", label: "New", apply: { status: "New" } },
  { id: "interested", label: "Interested", apply: { status: "Interested" } },
  { id: "followup", label: "Follow-up", apply: { status: "Follow-up" } },
];

export function LeadsScreen({ navigation }: any) {
  const { colors } = useTheme();
  const [leads, setLeads] = useState<MobileLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const [filters, setFilters] = useState<MobileFilterState>({});
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);

  const [activeCallLead, setActiveCallLead] = useState<{ id: number; name: string } | null>(null);
  const [isRapidLoggerOpen, setIsRapidLoggerOpen] = useState(false);
  const [whatsAppLead, setWhatsAppLead] = useState<{ id: number; name: string } | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [dispositions, setDispositions] = useState<any[]>([]);

  const { startCall } = useCallTracker((leadId, leadName, durationSec) => {
    setActiveCallLead({ id: leadId, name: leadName });
    setCallDuration(durationSec);
    setIsRapidLoggerOpen(true);
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    MobileCache.get<MobileLead[]>("leads_default").then((cached) => {
      if (cached && cached.length > 0 && leads.length === 0) {
        setLeads(cached);
        setLoading(false);
      }
    });
    MobileCache.get<any[]>("dispositions").then((cachedDisp) => {
      if (cachedDisp && cachedDisp.length > 0) {
        setDispositions(cachedDisp);
      }
    });
    MobileApiClient.fetchJson<any[]>("/api/dispositions").then(({ data }) => {
      if (Array.isArray(data)) {
        setDispositions(data);
        MobileCache.set("dispositions", data);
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

        const params = new URLSearchParams();
        params.append("page", String(pageToLoad));
        params.append("limit", "25");

        if (debouncedSearch) params.append("search", debouncedSearch);
        if (filters.status) params.append("status", filters.status);
        if (filters.calling_recency) params.append("calling_recency", filters.calling_recency);
        if (filters.campaign_id) params.append("campaign_id", filters.campaign_id);
        if (typeof filters.min_score === "number") params.append("min_score", String(filters.min_score));
        if (filters.sort) params.append("sort", filters.sort);

        const { data } = await MobileApiClient.fetchJson<{
          leads: MobileLead[];
          total: number;
          totalCount?: number;
        }>(`/api/leads?${params.toString()}`);

        if (data?.leads) {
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
  }, [fetchLeads]);

  const handleRefresh = () => {
    setRefreshing(true);
    setPage(1);
    fetchLeads(1, true);
  };

  const handleLoadMore = () => {
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setPage(nextPage);
    fetchLeads(nextPage);
  };

  const handleTriggerWhatsApp = (lead: MobileLead) => {
    setWhatsAppLead({ id: lead.id, name: lead.name });
  };

  const activeFilterCount = Object.values(filters).filter((v) => v !== undefined && v !== "").length;

  const isChipActive = (chipId: string) => {
    if (chipId === "all") return activeFilterCount === 0;
    if (chipId === "uncalled") return filters.calling_recency === "uncalled_today";
    if (chipId === "new") return filters.status === "New";
    if (chipId === "interested") return filters.status === "Interested";
    if (chipId === "followup") return filters.status === "Follow-up";
    return false;
  };

  const renderLead = useCallback(
    ({ item }: { item: MobileLead }) => (
      <LeadCard
        lead={item}
        onPress={() => navigation.navigate("LeadDetail", { leadId: item.id })}
        onPressCall={(l) => startCall(l.id, l.name, l.phone)}
        onPressWhatsApp={handleTriggerWhatsApp}
      />
    ),
    [navigation, startCall]
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Search & Filter Bar */}
      <View style={styles.searchHeader}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Search size={20} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.textPrimary }]}
            placeholder="Search name, code, or phone..."
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity
              onPress={() => setSearch("")}
              style={styles.clearSearchBtn}
              hitSlop={Touch.hitSlop}
            >
              <X size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          onPress={() => setIsFilterModalOpen(true)}
          style={[
            styles.filterButton,
            {
              backgroundColor: activeFilterCount > 0 ? colors.primary : colors.card,
              borderColor: activeFilterCount > 0 ? colors.primary : colors.border,
            },
          ]}
          hitSlop={Touch.hitSlop}
        >
          <Filter size={20} color={activeFilterCount > 0 ? "#ffffff" : colors.textSecondary} />
          {activeFilterCount > 0 && (
            <View style={[styles.filterBadge, { backgroundColor: colors.warning }]}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* 1-Tap Quick Filter Chips */}
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          {QUICK_CHIPS.map((chip) => {
            const active = isChipActive(chip.id);
            return (
              <TouchableOpacity
                key={chip.id}
                onPress={() => setFilters(chip.apply)}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active ? colors.primaryMuted : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.quickChipText,
                    { color: active ? colors.primaryLight : colors.textSecondary },
                  ]}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Leads Counter + Speed Dial Button */}
      <View style={styles.countRow}>
        <Text style={[styles.countText, { color: colors.textMuted }]}>
          Showing <Text style={[styles.countBold, { color: colors.textPrimary }]}>{leads.length}</Text> of{" "}
          <Text style={[styles.countBold, { color: colors.textPrimary }]}>{totalCount.toLocaleString()}</Text> leads
        </Text>

        <View style={styles.countActions}>
          {activeFilterCount > 0 && (
            <TouchableOpacity onPress={() => setFilters({})} hitSlop={Touch.hitSlop}>
              <Text style={[styles.clearText, { color: colors.danger }]}>Clear</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => navigation.navigate("SpeedDialer")}
            style={[styles.speedDialPill, { backgroundColor: colors.primary }]}
          >
            <Play size={14} color="#ffffff" fill="#ffffff" />
            <Text style={styles.speedDialText}>Speed Dial</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Leads List */}
      {loading && leads.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading leads...</Text>
        </View>
      ) : (
        <FlatList
          data={leads}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderLead}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No leads found</Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                Try adjusting your search or filter settings.
              </Text>
            </View>
          }
        />
      )}

      <FilterModal
        visible={isFilterModalOpen}
        filters={filters}
        onClose={() => setIsFilterModalOpen(false)}
        onApply={(newF) => setFilters(newF)}
        onReset={() => setFilters({})}
      />

      {activeCallLead && (
        <RapidLoggerModal
          visible={isRapidLoggerOpen}
          leadId={activeCallLead.id}
          studentName={activeCallLead.name}
          dispositions={dispositions}
          initialDurationSeconds={callDuration}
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
  searchHeader: {
    flexDirection: "row",
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    gap: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: Touch.ctaHeight,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: Typography.body,
  },
  clearSearchBtn: { padding: 4 },
  filterButton: {
    width: Touch.ctaHeight,
    height: Touch.ctaHeight,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  filterBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadgeText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "800",
  },
  chipsScroll: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: 8,
  },
  quickChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: 1,
    minHeight: 42,
    justifyContent: "center",
  },
  quickChipText: {
    fontSize: Typography.label,
    fontWeight: "600",
  },
  countRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  countText: { fontSize: Typography.label },
  countBold: { fontWeight: "700" },
  countActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  clearText: { fontSize: Typography.label, fontWeight: "700" },
  speedDialPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    minHeight: 38,
  },
  speedDialText: {
    color: "#ffffff",
    fontSize: Typography.caption,
    fontWeight: "700",
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 32,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingText: { fontSize: Typography.body },
  footerLoader: { paddingVertical: 18 },
  emptyState: { padding: 48, alignItems: "center", gap: 6 },
  emptyTitle: { fontSize: Typography.title, fontWeight: "700" },
  emptySub: { fontSize: Typography.body, textAlign: "center" },
});
