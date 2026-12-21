import React, { useState, useEffect } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { X, Filter, RotateCcw, Check, BookmarkPlus, LayoutGrid } from "lucide-react-native";

export interface MobileFilterState {
  status?: string[];
  calling_recency?: string;
  campaign_id?: string;
  disposition_id?: string;
  min_score?: number;
  sort?: "score_desc" | "newest" | "callback";
  facets?: Record<string, string[]>;
  visible_columns?: string[];
}

interface FilterModalProps {
  visible: boolean;
  filters: MobileFilterState;
  availableFacets?: Record<string, { value: string; count: number }[]>;
  currentSearch?: string;
  onClose: () => void;
  onApply: (filters: MobileFilterState) => void;
  onReset: () => void;
  onViewSaved?: (viewName: string) => void;
}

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
  availableFacets = {},
  currentSearch,
  onClose,
  onApply,
  onReset,
  onViewSaved,
}: FilterModalProps) {
  const { colors } = useTheme();
  const { stages, campaigns, dispositions, schemaFields, createSavedView } = useWorkspace();
  const [localFilters, setLocalFilters] = useState<MobileFilterState>(filters);
  const [viewName, setViewName] = useState("");
  const [savingView, setSavingView] = useState(false);

  useEffect(() => {
    if (visible) {
      setLocalFilters({
        ...filters,
        status: filters.status ? [...filters.status] : undefined,
        facets: filters.facets ? { ...filters.facets } : {},
        visible_columns: filters.visible_columns ? [...filters.visible_columns] : [],
      });
      setViewName("");
    }
  }, [visible, filters]);

  const filterableSchemaFields = schemaFields.filter((f) => f.is_filterable === 1);
  const visibleSchemaFields = schemaFields.filter((f) => f.is_visible === 1);

  const toggleStatus = (stage: string) => {
    const cur = localFilters.status || [];
    const next = cur.includes(stage) ? cur.filter((s) => s !== stage) : [...cur, stage];
    setLocalFilters({ ...localFilters, status: next.length > 0 ? next : undefined });
  };

  const toggleFacetValue = (fieldKey: string, val: string) => {
    const curFacets = { ...(localFilters.facets || {}) };
    const curVals = curFacets[fieldKey] || [];
    const nextVals = curVals.includes(val) ? curVals.filter((v) => v !== val) : [...curVals, val];
    if (nextVals.length > 0) {
      curFacets[fieldKey] = nextVals;
    } else {
      delete curFacets[fieldKey];
    }
    setLocalFilters({ ...localFilters, facets: curFacets });
  };

  const toggleVisibleColumn = (key: string) => {
    const cur = localFilters.visible_columns || [];
    if (cur.includes(key)) {
      setLocalFilters({ ...localFilters, visible_columns: cur.filter((k) => k !== key) });
    } else if (cur.length < 3) {
      setLocalFilters({ ...localFilters, visible_columns: [...cur, key] });
    } else {
      Alert.alert("Card Limit", "Pick up to 3 dynamic fields to display on each mobile card.");
    }
  };

  const handleSaveView = async () => {
    if (!viewName.trim()) {
      Alert.alert("Name Required", "Enter a name for this custom view.");
      return;
    }
    setSavingView(true);
    try {
      const sortMap: Record<string, string> = {
        score_desc: "score",
        newest: "id",
        callback: "callback_at",
      };
      const payloadFilters: Record<string, any> = {
        ...(localFilters.status?.length ? { status: localFilters.status } : {}),
        ...(localFilters.calling_recency ? { calling_recency: localFilters.calling_recency } : {}),
        ...(localFilters.campaign_id ? { campaign_id: [localFilters.campaign_id] } : {}),
        ...(localFilters.disposition_id ? { disposition_id: [localFilters.disposition_id] } : {}),
        ...(localFilters.facets && Object.keys(localFilters.facets).length > 0
          ? { facets: localFilters.facets }
          : {}),
      };
      const { view, error } = await createSavedView({
        name: viewName.trim(),
        filters: payloadFilters,
        search: currentSearch || undefined,
        visible_columns: localFilters.visible_columns?.length ? localFilters.visible_columns : undefined,
        sort_by: localFilters.sort ? sortMap[localFilters.sort] : "id",
        sort_order: localFilters.sort === "callback" ? "asc" : "desc",
      });
      if (error || !view) {
        Alert.alert("Save Failed", error || "Could not save custom view.");
        return;
      }
      onApply(localFilters);
      onViewSaved?.(view.name);
      onClose();
    } finally {
      setSavingView(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Filter size={20} color={colors.primaryLight} />
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                Dynamic Filters &amp; Views
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={Touch.hitSlop}>
              <X size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {/* Calling Recency */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>CALLING RECENCY</Text>
            <View style={styles.chipWrap}>
              {RECENCY_OPTIONS.map((opt) => {
                const active = localFilters.calling_recency === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() =>
                      setLocalFilters({
                        ...localFilters,
                        calling_recency: active ? undefined : opt.value,
                      })
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Dynamic Stages (Multi-select) */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>PIPELINE STAGES</Text>
            <View style={styles.chipWrap}>
              {stages.map((st) => {
                const active = (localFilters.status || []).includes(st);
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
                    <Text style={[styles.chipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                      {st}
                    </Text>
                    {active && <Check size={14} color={colors.primaryLight} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Dispositions */}
            {dispositions.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>OUTCOME</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {dispositions.map((d) => {
                    const active = localFilters.disposition_id === d.id;
                    return (
                      <TouchableOpacity
                        key={d.id}
                        onPress={() =>
                          setLocalFilters({
                            ...localFilters,
                            disposition_id: active ? undefined : d.id,
                          })
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primaryMuted : colors.background,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.chipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                          {d.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {/* Campaigns */}
            {campaigns.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>CAMPAIGN</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {campaigns.map((c) => {
                    const active = localFilters.campaign_id === c.id;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        onPress={() =>
                          setLocalFilters({
                            ...localFilters,
                            campaign_id: active ? undefined : c.id,
                          })
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primaryMuted : colors.background,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.chipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                          {c.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {/* Dynamic Schema Facet Filters */}
            {filterableSchemaFields.map((field) => {
              const facetVals = availableFacets[field.key_name] || [];
              const selectedVals = localFilters.facets?.[field.key_name] || [];
              if (facetVals.length === 0 && selectedVals.length === 0) return null;
              return (
                <View key={field.key_name} style={{ gap: 6 }}>
                  <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                    {field.display_label.toUpperCase()}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {facetVals.slice(0, 20).map((fv) => {
                      const active = selectedVals.includes(fv.value);
                      return (
                        <TouchableOpacity
                          key={`${field.key_name}-${fv.value}`}
                          onPress={() => toggleFacetValue(field.key_name, fv.value)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active ? colors.primaryMuted : colors.background,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text style={[styles.chipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                            {fv.value} ({fv.count})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              );
            })}

            {/* Card Fields Picker (visible_columns) */}
            {visibleSchemaFields.length > 0 && (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <LayoutGrid size={14} color={colors.textMuted} />
                  <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 0 }]}>
                    CARD BADGES (UP TO 3)
                  </Text>
                </View>
                <View style={styles.chipWrap}>
                  {visibleSchemaFields.slice(0, 12).map((f) => {
                    const active = (localFilters.visible_columns || []).includes(f.key_name);
                    return (
                      <TouchableOpacity
                        key={`col-${f.key_name}`}
                        onPress={() => toggleVisibleColumn(f.key_name)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.successMuted : colors.background,
                            borderColor: active ? colors.success : colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.chipText, { color: active ? colors.success : colors.textSecondary }]}>
                          {f.display_label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Score & Sort */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>MIN SCORE</Text>
            <View style={styles.chipWrap}>
              {SCORE_OPTIONS.map((opt) => {
                const active = localFilters.min_score === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.label}
                    onPress={() => setLocalFilters({ ...localFilters, min_score: opt.value })}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>SORT BY</Text>
            <View style={styles.chipWrap}>
              {SORT_OPTIONS.map((opt) => {
                const active = (localFilters.sort || "newest") === opt.value;
                return (
                  <TouchableOpacity
                    key={String(opt.value)}
                    onPress={() => setLocalFilters({ ...localFilters, sort: opt.value })}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryMuted : colors.background,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Save as Custom View */}
            <View style={[styles.saveViewBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 0 }]}>
                SAVE AS CUSTOM VIEW (SYNCED WITH WEB)
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  style={[
                    styles.viewNameInput,
                    { backgroundColor: colors.card, borderColor: colors.border, color: colors.textPrimary },
                  ]}
                  value={viewName}
                  onChangeText={setViewName}
                  placeholder="e.g. Hot MBA Kolkata"
                  placeholderTextColor={colors.textMuted}
                />
                <TouchableOpacity
                  onPress={handleSaveView}
                  disabled={savingView}
                  style={[styles.saveViewBtn, { backgroundColor: colors.primary }]}
                >
                  {savingView ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <BookmarkPlus size={16} color="#fff" />
                      <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>Save</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>

          {/* Footer */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              onPress={() => {
                onReset();
                onClose();
              }}
              style={[styles.resetBtn, { borderColor: colors.border, backgroundColor: colors.cardMuted }]}
            >
              <RotateCcw size={16} color={colors.textSecondary} />
              <Text style={[styles.resetText, { color: colors.textSecondary }]}>Reset</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                onApply(localFilters);
                onClose();
              }}
              style={[styles.applyBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.applyText}>Apply Filters</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, maxHeight: "90%" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: Spacing.md,
    borderBottomWidth: 1,
  },
  title: { fontSize: Typography.title, fontWeight: "800" },
  body: { padding: Spacing.md, gap: 10, paddingBottom: 24 },
  sectionLabel: { fontSize: 12, fontWeight: "800", letterSpacing: 0.6, marginTop: 6 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  chipText: { fontSize: 13, fontWeight: "600" },
  saveViewBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8, marginTop: 10 },
  viewNameInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  saveViewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    borderRadius: 10,
    justifyContent: "center",
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    padding: Spacing.md,
    borderTopWidth: 1,
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    minHeight: Touch.minHeight,
  },
  resetText: { fontSize: 14, fontWeight: "700" },
  applyBtn: {
    flex: 1,
    borderRadius: 12,
    minHeight: Touch.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: { color: "#fff", fontSize: 15, fontWeight: "800" },
});
