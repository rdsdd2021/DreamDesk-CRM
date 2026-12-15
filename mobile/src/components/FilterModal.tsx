import React, { useState, useEffect } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { X, Filter, RotateCcw, Check } from "lucide-react-native";

export interface MobileFilterState {
  status?: string;
  calling_recency?: string;
  campaign_id?: string;
  min_score?: number;
  sort?: "score_desc" | "newest" | "callback";
}

interface FilterModalProps {
  visible: boolean;
  filters: MobileFilterState;
  onClose: () => void;
  onApply: (filters: MobileFilterState) => void;
  onReset: () => void;
}

const DEFAULT_STAGES = [
  "New",
  "Contacted",
  "Interested",
  "Follow-up",
  "Converted",
  "Not Interested",
  "Unreachable",
];

const RECENCY_OPTIONS = [
  { label: "Uncalled Today", value: "uncalled_today" },
  { label: "Called Today", value: "called_today" },
  { label: "Never Called", value: "never_called" },
  { label: "Needs Retry", value: "needs_retry" },
];

const SCORE_OPTIONS = [
  { label: "Any Score", value: undefined },
  { label: "50+ Warm", value: 50 },
  { label: "70+ High Intent", value: 70 },
  { label: "90+ Hot", value: 90 },
];

const SORT_OPTIONS: { label: string; value: MobileFilterState["sort"] }[] = [
  { label: "Priority Score", value: "score_desc" },
  { label: "Newest First", value: "newest" },
  { label: "Callback Due", value: "callback" },
];

export function FilterModal({
  visible,
  filters,
  onClose,
  onApply,
  onReset,
}: FilterModalProps) {
  const { colors } = useTheme();
  const [localFilters, setLocalFilters] = useState<MobileFilterState>(filters);
  const [stages, setStages] = useState<string[]>(DEFAULT_STAGES);
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    setLocalFilters(filters);
  }, [filters, visible]);

  useEffect(() => {
    if (!visible) return;
    MobileApiClient.fetchJson<{ categories?: { label: string; target_status?: string }[] }>(
      "/api/dispositions/categories"
    ).then(({ data }) => {
      if (data?.categories && data.categories.length > 0) {
        const dynamicStages = Array.from(
          new Set([
            "New",
            ...data.categories.map((c) => c.target_status || c.label).filter(Boolean),
          ])
        );
        setStages(dynamicStages);
      }
    });

    MobileApiClient.fetchJson<any[]>("/api/campaigns").then(({ data }) => {
      if (Array.isArray(data)) {
        setCampaigns(data.map((c) => ({ id: String(c.id), name: c.name })));
      }
    });
  }, [visible]);

  const toggleStatus = (st: string) => {
    setLocalFilters((prev) => ({
      ...prev,
      status: prev.status === st ? undefined : st,
    }));
  };

  const toggleRecency = (rec: string) => {
    setLocalFilters((prev) => ({
      ...prev,
      calling_recency: prev.calling_recency === rec ? undefined : rec,
    }));
  };

  const handleApply = () => {
    onApply(localFilters);
    onClose();
  };

  const handleReset = () => {
    setLocalFilters({});
    onReset();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerTitleRow}>
              <Filter size={20} color={colors.primaryLight} />
              <Text style={[styles.title, { color: colors.textPrimary }]}>Filter &amp; Sort Leads</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={Touch.hitSlop}>
              <X size={24} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* 1. Sort Order */}
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>SORT ORDER</Text>
            <View style={styles.chipsWrap}>
              {SORT_OPTIONS.map((opt) => {
                const active = (localFilters.sort || "score_desc") === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => setLocalFilters((p) => ({ ...p, sort: opt.value }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? colors.primaryLight : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 2. Calling Recency */}
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>CALLING STATUS</Text>
            <View style={styles.chipsWrap}>
              {RECENCY_OPTIONS.map((opt) => {
                const active = localFilters.calling_recency === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => toggleRecency(opt.value)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? colors.primaryLight : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 3. Pipeline Stage */}
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>PIPELINE STAGE</Text>
            <View style={styles.chipsWrap}>
              {stages.map((st) => {
                const active = localFilters.status === st;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => toggleStatus(st)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? colors.primaryLight : colors.textSecondary },
                      ]}
                    >
                      {st}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 4. Minimum Score */}
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>MINIMUM LEAD SCORE</Text>
            <View style={styles.chipsWrap}>
              {SCORE_OPTIONS.map((opt) => {
                const active = localFilters.min_score === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.label}
                    onPress={() => setLocalFilters((p) => ({ ...p, min_score: opt.value }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? colors.primaryLight : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 5. Campaigns */}
            {campaigns.length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>CAMPAIGN</Text>
                <View style={styles.chipsWrap}>
                  {campaigns.map((camp) => {
                    const active = localFilters.campaign_id === camp.id;
                    return (
                      <TouchableOpacity
                        key={camp.id}
                        onPress={() =>
                          setLocalFilters((p) => ({
                            ...p,
                            campaign_id: p.campaign_id === camp.id ? undefined : camp.id,
                          }))
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primaryMuted : colors.background,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: active ? colors.primaryLight : colors.textSecondary },
                          ]}
                        >
                          {camp.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            <View style={{ height: 24 }} />
          </ScrollView>

          {/* Footer */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              onPress={handleReset}
              style={[
                styles.resetBtn,
                { backgroundColor: colors.cardMuted, borderColor: colors.border },
              ]}
            >
              <RotateCcw size={18} color={colors.textSecondary} />
              <Text style={[styles.resetBtnText, { color: colors.textSecondary }]}>Reset</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleApply}
              style={[styles.applyBtn, { backgroundColor: colors.primary }]}
            >
              <Check size={20} color="#ffffff" />
              <Text style={styles.applyBtnText}>Apply Filters</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "88%",
    borderTopWidth: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: Spacing.lg,
    borderBottomWidth: 1,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontSize: Typography.h2,
    fontWeight: "700",
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    padding: Spacing.lg,
  },
  sectionTitle: {
    fontSize: Typography.caption,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginBottom: 10,
    marginTop: 10,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 42,
    justifyContent: "center",
  },
  chipText: {
    fontSize: Typography.label,
    fontWeight: "600",
  },
  footer: {
    flexDirection: "row",
    padding: Spacing.lg,
    gap: 12,
    borderTopWidth: 1,
  },
  resetBtn: {
    minHeight: Touch.ctaHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
  },
  resetBtnText: {
    fontSize: Typography.body,
    fontWeight: "600",
  },
  applyBtn: {
    flex: 1,
    minHeight: Touch.ctaHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
  },
  applyBtnText: {
    color: "#ffffff",
    fontSize: Typography.body,
    fontWeight: "700",
  },
});
