import React, { useState, useEffect, useMemo } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTheme } from "../context/ThemeContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { NativeCallSync } from "../services/nativeCallSync";
import {
  X,
  Clock,
  Check,
  PhoneOff,
  PhoneCall,
  Sparkles,
  Calendar,
  ShieldCheck,
  Zap,
} from "lucide-react-native";

interface SubDispositionOption {
  id: string;
  name: string;
  score?: number;
}

interface DispositionOption {
  id: string;
  name: string;
  color?: string;
  category?: string;
  category_behavior?: "positive" | "neutral" | "unreachable" | "negative";
  code?: string;
  score?: number;
  requires_callback?: number;
  sub_dispositions?: SubDispositionOption[];
}

interface RapidLoggerModalProps {
  visible: boolean;
  leadId: number;
  studentName: string;
  dispositions?: DispositionOption[];
  onClose: () => void;
  onSuccess: (updatedLead?: any) => void;
  initialDurationSeconds?: number;
  verifiedFromCallLog?: boolean;
}

type CallbackPreset = "none" | "15m" | "1h" | "tom_10am" | "tom_4pm" | "custom";

function computeCallbackIso(preset: CallbackPreset, customDate?: Date | null): string | undefined {
  if (preset === "none") return undefined;
  if (preset === "custom" && customDate) return customDate.toISOString();
  const now = new Date();
  if (preset === "15m") return new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  if (preset === "1h") return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const tom = new Date(now);
  tom.setDate(tom.getDate() + 1);
  tom.setMinutes(0, 0, 0);
  tom.setHours(preset === "tom_10am" ? 10 : 16);
  return tom.toISOString();
}

export function RapidLoggerModal({
  visible,
  leadId,
  studentName,
  dispositions: propDispositions,
  onClose,
  onSuccess,
  initialDurationSeconds = 0,
  verifiedFromCallLog = false,
}: RapidLoggerModalProps) {
  const { colors } = useTheme();
  const { dispositions: wsDispositions, categories, sopRules } = useWorkspace();

  const dispositions = useMemo<DispositionOption[]>(
    () => (wsDispositions.length > 0 ? wsDispositions : propDispositions || []),
    [wsDispositions, propDispositions]
  );

  const [outcomeType, setOutcomeType] = useState<"connected" | "unreachable">("connected");
  const [selectedDispId, setSelectedDispId] = useState<string>("");
  const [selectedSubDispId, setSelectedSubDispId] = useState<string>("");
  const [callbackPreset, setCallbackPreset] = useState<CallbackPreset>("none");
  const [customDate, setCustomDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<"date" | "time">("date");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [draftingAi, setDraftingAi] = useState(false);

  useEffect(() => {
    if (visible) {
      // Auto-select based on verified carrier duration (>=5s connected, <5s unreachable)
      const autoUnreachable = verifiedFromCallLog && initialDurationSeconds < 5;
      setOutcomeType(autoUnreachable ? "unreachable" : "connected");
      setSelectedDispId("");
      setSelectedSubDispId("");
      setCallbackPreset("none");
      setCustomDate(null);
      setNotes("");
    }
  }, [visible, leadId, verifiedFromCallLog, initialDurationSeconds]);

  const selectedDisposition = useMemo(
    () => dispositions.find((d) => d.id === selectedDispId) || null,
    [dispositions, selectedDispId]
  );

  const subDispositions = selectedDisposition?.sub_dispositions || [];

  const matchedSopRules = useMemo(() => {
    if (!selectedDispId) return [];
    return sopRules.filter(
      (r) =>
        (r.sub_disposition_id && r.sub_disposition_id === selectedSubDispId) ||
        (!r.sub_disposition_id && r.disposition_id === selectedDispId)
    );
  }, [sopRules, selectedDispId, selectedSubDispId]);

  const categoryBehaviorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.behavior);
    }
    return map;
  }, [categories]);

  const filteredDispositions = useMemo(() => {
    return dispositions.filter((d) => {
      const behavior = d.category_behavior || categoryBehaviorMap.get(d.category || "") || d.category;
      const isUnreach = behavior === "unreachable";
      return outcomeType === "unreachable" ? isUnreach : !isUnreach;
    });
  }, [dispositions, categoryBehaviorMap, outcomeType]);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}m ${remSecs < 10 ? "0" : ""}${remSecs}s`;
  };

  const handleAiNoteDraft = async () => {
    setDraftingAi(true);
    try {
      const { data, error } = await MobileApiClient.fetchJson<any>("/api/ai/lead-assist", {
        method: "POST",
        body: JSON.stringify({
          leadId,
          prompt: `Draft a concise 1-line call follow-up note for outcome: ${selectedDisposition?.name || outcomeType}.`,
        }),
      });
      if (error) {
        Alert.alert("AI Assist Unavailable", error.message);
        return;
      }
      const suggestion = data?.suggestion || data?.reply || data?.text || data?.message;
      if (suggestion && typeof suggestion === "string") {
        setNotes(suggestion.trim());
      }
    } finally {
      setDraftingAi(false);
    }
  };

  const handleSaveOutcome = async () => {
    if (!selectedDispId) {
      Alert.alert("Outcome Required", "Please select a call outcome before saving.");
      return;
    }

    const callbackAt = computeCallbackIso(callbackPreset, customDate);
    if (selectedDisposition?.requires_callback === 1 && !callbackAt) {
      Alert.alert(
        "Callback Required",
        `"${selectedDisposition.name}" requires scheduling a callback date/time.`
      );
      return;
    }

    try {
      setSubmitting(true);
      if (verifiedFromCallLog && NativeCallSync.isAvailable()) {
        await Promise.race([
          NativeCallSync.syncNow().catch(() => null),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }
      const { data, error } = await MobileApiClient.fetchJson<{ success: boolean; lead?: any }>(
        `/api/leads/${leadId}/disposition`,
        {
          method: "POST",
          body: JSON.stringify({
            disposition_id: selectedDispId,
            sub_disposition_id: selectedSubDispId || undefined,
            call_outcome: outcomeType,
            notes: notes.trim(),
            callback_at: callbackAt,
            call_duration_seconds: initialDurationSeconds,
          }),
        }
      );

      if (error) {
        Alert.alert("Logging Failed", error.message);
        return;
      }

      onSuccess(data?.lead || data);
      onClose();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to log outcome");
    } finally {
      setSubmitting(false);
    }
  };

  const presets: { id: CallbackPreset; label: string }[] = [
    { id: "none", label: "No Callback" },
    { id: "15m", label: "+15 min" },
    { id: "1h", label: "+1 hour" },
    { id: "tom_10am", label: "Tom 10 AM" },
    { id: "tom_4pm", label: "Tom 4 PM" },
    {
      id: "custom",
      label: customDate
        ? customDate.toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
        : "Custom...",
    },
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheetContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <View style={styles.titleRow}>
                <Sparkles size={18} color={colors.primaryLight} />
                <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>Log Call Outcome</Text>
              </View>
              <Text style={[styles.subTitle, { color: colors.textMuted }]} numberOfLines={1}>
                <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>{studentName}</Text>
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={Touch.hitSlop}>
              <X size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Duration Banner */}
            {(initialDurationSeconds > 0 || verifiedFromCallLog) && (
              <View
                style={[
                  styles.durationBanner,
                  {
                    backgroundColor: verifiedFromCallLog ? colors.successMuted : colors.primaryMuted,
                  },
                ]}
              >
                {verifiedFromCallLog ? (
                  <ShieldCheck size={18} color={colors.success} />
                ) : (
                  <Clock size={18} color={colors.primaryLight} />
                )}
                <Text
                  style={[
                    styles.durationText,
                    { color: verifiedFromCallLog ? colors.success : colors.primaryLight },
                  ]}
                >
                  {verifiedFromCallLog
                    ? `Verified Carrier Duration: ${formatDuration(initialDurationSeconds)}`
                    : `Detected Call Duration: ${formatDuration(initialDurationSeconds)}`}
                </Text>
              </View>
            )}

            {/* 1. Connected vs Unreachable */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>1. CALL RESULT</Text>
            <View style={styles.outcomeRow}>
              <TouchableOpacity
                onPress={() => {
                  setOutcomeType("connected");
                  setSelectedDispId("");
                  setSelectedSubDispId("");
                }}
                style={[
                  styles.outcomeToggleBtn,
                  {
                    backgroundColor: outcomeType === "connected" ? colors.successMuted : colors.background,
                    borderColor: outcomeType === "connected" ? colors.success : colors.border,
                  },
                ]}
              >
                <PhoneCall size={18} color={outcomeType === "connected" ? colors.success : colors.textSecondary} />
                <Text style={[styles.outcomeToggleText, { color: outcomeType === "connected" ? colors.success : colors.textSecondary }]}>
                  Connected
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setOutcomeType("unreachable");
                  setSelectedDispId("");
                  setSelectedSubDispId("");
                }}
                style={[
                  styles.outcomeToggleBtn,
                  {
                    backgroundColor: outcomeType === "unreachable" ? colors.dangerMuted : colors.background,
                    borderColor: outcomeType === "unreachable" ? colors.danger : colors.border,
                  },
                ]}
              >
                <PhoneOff size={18} color={outcomeType === "unreachable" ? colors.danger : colors.textSecondary} />
                <Text style={[styles.outcomeToggleText, { color: outcomeType === "unreachable" ? colors.danger : colors.textSecondary }]}>
                  Unreachable
                </Text>
              </TouchableOpacity>
            </View>

            {/* 2. Outcome Chips */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>2. SELECT OUTCOME</Text>
            <View style={styles.dispGrid}>
              {filteredDispositions.map((disp) => {
                const isSelected = selectedDispId === disp.id;
                return (
                  <TouchableOpacity
                    key={disp.id}
                    onPress={() => {
                      setSelectedDispId(disp.id);
                      setSelectedSubDispId("");
                    }}
                    style={[
                      styles.dispChip,
                      {
                        backgroundColor: isSelected ? colors.primaryMuted : colors.background,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <View style={[styles.dispDot, { backgroundColor: disp.color || colors.primary }]} />
                    <Text style={[styles.dispChipText, { color: isSelected ? colors.primaryLight : colors.textPrimary }]}>
                      {disp.name}
                    </Text>
                    {isSelected && <Check size={16} color={colors.primaryLight} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Sub-Dispositions */}
            {subDispositions.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>REASON (OPTIONAL)</Text>
                <View style={styles.dispGrid}>
                  {subDispositions.map((sub) => {
                    const active = selectedSubDispId === sub.id;
                    return (
                      <TouchableOpacity
                        key={sub.id}
                        onPress={() => setSelectedSubDispId(active ? "" : sub.id)}
                        style={[
                          styles.subChip,
                          {
                            backgroundColor: active ? colors.primaryMuted : colors.cardMuted,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.subChipText, { color: active ? colors.primaryLight : colors.textSecondary }]}>
                          {sub.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {/* Dynamic SOP Auto-Task Preview */}
            {matchedSopRules.length > 0 && (
              <View style={[styles.sopBanner, { backgroundColor: colors.infoMuted, borderColor: colors.info + "44" }]}>
                <Zap size={15} color={colors.info} />
                <View style={{ flex: 1 }}>
                  {matchedSopRules.map((rule) => (
                    <Text key={rule.id} style={[styles.sopText, { color: colors.info }]}>
                      Auto-creates task: {rule.title}
                      {rule.sla_hours ? ` · ${rule.sla_hours}h SLA` : ""}
                    </Text>
                  ))}
                </View>
              </View>
            )}

            {/* 3. Schedule Callback */}
            <View style={styles.callbackLabelRow}>
              <Calendar size={14} color={colors.textMuted} />
              <Text style={[styles.sectionLabel, { color: colors.textMuted, marginBottom: 0, marginTop: 0 }]}>
                3. SCHEDULE CALLBACK{selectedDisposition?.requires_callback === 1 ? " *" : ""}
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetsScroll}>
              {presets.map((p) => {
                const isSelected = callbackPreset === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => {
                      if (p.id === "custom") {
                        setCallbackPreset("custom");
                        setPickerMode("date");
                        setShowDatePicker(true);
                      } else {
                        setCallbackPreset(p.id);
                      }
                    }}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: isSelected ? colors.warningMuted : colors.background,
                        borderColor: isSelected ? colors.warning : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.presetChipText, { color: isSelected ? colors.warning : colors.textSecondary }]}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {showDatePicker && (
              <DateTimePicker
                value={customDate || new Date(Date.now() + 3600 * 1000)}
                mode={pickerMode}
                display={Platform.OS === "ios" ? "spinner" : "default"}
                minimumDate={new Date()}
                onChange={(_evt, selected) => {
                  if (!selected) {
                    setShowDatePicker(false);
                    return;
                  }
                  if (pickerMode === "date") {
                    setCustomDate(selected);
                    setShowDatePicker(Platform.OS === "ios");
                    if (Platform.OS === "android") {
                      setPickerMode("time");
                      setShowDatePicker(true);
                    }
                  } else {
                    const base = customDate || new Date();
                    base.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
                    setCustomDate(new Date(base));
                    setShowDatePicker(false);
                  }
                }}
              />
            )}

            {/* 4. Call Notes + AI Helper */}
            <View style={styles.notesHeader}>
              <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 0, marginBottom: 0 }]}>
                4. CALL NOTES
              </Text>
              <TouchableOpacity
                onPress={handleAiNoteDraft}
                disabled={draftingAi}
                style={[styles.aiBtn, { backgroundColor: colors.primaryMuted }]}
              >
                {draftingAi ? (
                  <ActivityIndicator size="small" color={colors.primaryLight} />
                ) : (
                  <>
                    <Sparkles size={12} color={colors.primaryLight} />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: colors.primaryLight }}>AI Draft</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
            <TextInput
              style={[
                styles.notesInput,
                { backgroundColor: colors.background, borderColor: colors.border, color: colors.textPrimary },
              ]}
              placeholder="Write key takeaways from this call..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              value={notes}
              onChangeText={setNotes}
            />

            <View style={{ height: 24 }} />
          </ScrollView>

          {/* Footer */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity onPress={onClose} style={[styles.cancelBtn, { backgroundColor: colors.cardMuted }]}>
              <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSaveOutcome}
              disabled={submitting}
              style={[styles.saveBtn, { backgroundColor: colors.primary }, submitting && { opacity: 0.6 }]}
            >
              {submitting ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <>
                  <Check size={20} color="#ffffff" />
                  <Text style={styles.saveBtnText}>Save Outcome</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0, 0, 0, 0.65)", justifyContent: "flex-end" },
  sheetContainer: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "90%", borderTopWidth: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: Spacing.lg,
    borderBottomWidth: 1,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  sheetTitle: { fontSize: Typography.h2, fontWeight: "800" },
  subTitle: { fontSize: Typography.label, marginTop: 3 },
  closeBtn: { padding: 6 },
  scrollBody: { padding: Spacing.lg },
  durationBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 14,
  },
  durationText: { fontSize: Typography.label, fontWeight: "700" },
  sectionLabel: { fontSize: 12, fontWeight: "800", letterSpacing: 0.6, marginTop: 14, marginBottom: 8 },
  outcomeRow: { flexDirection: "row", gap: 10 },
  outcomeToggleBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: Touch.minHeight,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  outcomeToggleText: { fontSize: 15, fontWeight: "700" },
  dispGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dispChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  dispDot: { width: 8, height: 8, borderRadius: 4 },
  dispChipText: { fontSize: 14, fontWeight: "700" },
  subChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 8, borderWidth: 1 },
  subChipText: { fontSize: 13, fontWeight: "600" },
  sopBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 12,
  },
  sopText: { fontSize: 12, fontWeight: "700" },
  callbackLabelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, marginBottom: 8 },
  presetsScroll: { gap: 8, paddingBottom: 4 },
  presetChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  presetChipText: { fontSize: 13, fontWeight: "700" },
  notesHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14, marginBottom: 8 },
  aiBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  notesInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 84,
    textAlignVertical: "top",
  },
  footer: { flexDirection: "row", gap: 10, padding: Spacing.md, borderTopWidth: 1 },
  cancelBtn: { paddingHorizontal: 18, minHeight: Touch.minHeight, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cancelBtnText: { fontSize: 15, fontWeight: "700" },
  saveBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
    minHeight: Touch.minHeight,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: { color: "#fff", fontSize: 15, fontWeight: "800" },
});
