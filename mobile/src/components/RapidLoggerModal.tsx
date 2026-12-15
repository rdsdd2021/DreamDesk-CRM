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
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { X, Clock, Check, PhoneOff, PhoneCall, Sparkles, Calendar } from "lucide-react-native";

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
  code?: string;
  score?: number;
  requires_callback?: number;
  sub_dispositions?: SubDispositionOption[];
}

interface RapidLoggerModalProps {
  visible: boolean;
  leadId: number;
  studentName: string;
  dispositions: DispositionOption[];
  onClose: () => void;
  onSuccess: (updatedLead?: any) => void;
  initialDurationSeconds?: number;
}

type CallbackPreset = "none" | "15m" | "1h" | "tom_10am" | "tom_4pm";

function computeCallbackIso(preset: CallbackPreset): string | undefined {
  if (preset === "none") return undefined;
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
  dispositions,
  onClose,
  onSuccess,
  initialDurationSeconds = 0,
}: RapidLoggerModalProps) {
  const { colors } = useTheme();
  const [outcomeType, setOutcomeType] = useState<"connected" | "unreachable">("connected");
  const [selectedDispId, setSelectedDispId] = useState<string>("");
  const [selectedSubDispId, setSelectedSubDispId] = useState<string>("");
  const [callbackPreset, setCallbackPreset] = useState<CallbackPreset>("none");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setOutcomeType("connected");
      setSelectedDispId("");
      setSelectedSubDispId("");
      setCallbackPreset("none");
      setNotes("");
    }
  }, [visible, leadId]);

  const selectedDisposition = useMemo(
    () => dispositions.find((d) => d.id === selectedDispId) || null,
    [dispositions, selectedDispId]
  );

  const subDispositions = selectedDisposition?.sub_dispositions || [];

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}m ${remSecs < 10 ? "0" : ""}${remSecs}s`;
  };

  const handleSaveOutcome = async () => {
    if (!selectedDispId) {
      Alert.alert("Outcome Required", "Please select a call outcome before saving.");
      return;
    }

    try {
      setSubmitting(true);
      const callbackAt = computeCallbackIso(callbackPreset);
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

  const filteredDispositions = dispositions.filter((d) => {
    const isUnreach =
      d.category === "unreachable" ||
      d.code === "INVALID_NUM" ||
      ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(d.code || "");
    return outcomeType === "unreachable" ? isUnreach : !isUnreach;
  });

  const presets: { id: CallbackPreset; label: string }[] = [
    { id: "none", label: "No Callback" },
    { id: "15m", label: "+15 min" },
    { id: "1h", label: "+1 hour" },
    { id: "tom_10am", label: "Tom 10 AM" },
    { id: "tom_4pm", label: "Tom 4 PM" },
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
                Lead: <Text style={{ color: colors.textPrimary, fontWeight: "700" }}>{studentName}</Text>
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={Touch.hitSlop}>
              <X size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Call Duration */}
            {initialDurationSeconds > 0 && (
              <View style={[styles.durationBanner, { backgroundColor: colors.primaryMuted }]}>
                <Clock size={18} color={colors.primaryLight} />
                <Text style={[styles.durationText, { color: colors.primaryLight }]}>
                  Detected Call Duration: {formatDuration(initialDurationSeconds)}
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
                <Text
                  style={[
                    styles.outcomeToggleText,
                    { color: outcomeType === "connected" ? colors.success : colors.textSecondary },
                  ]}
                >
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
                <Text
                  style={[
                    styles.outcomeToggleText,
                    { color: outcomeType === "unreachable" ? colors.danger : colors.textSecondary },
                  ]}
                >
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
                    <Text
                      style={[
                        styles.dispChipText,
                        { color: isSelected ? colors.primaryLight : colors.textPrimary },
                      ]}
                    >
                      {disp.name}
                    </Text>
                    {isSelected && <Check size={16} color={colors.primaryLight} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 2b. Sub-Dispositions (Reason Chips) */}
            {subDispositions.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                  REASON (OPTIONAL)
                </Text>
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
                        <Text
                          style={[
                            styles.subChipText,
                            { color: active ? colors.primaryLight : colors.textSecondary },
                          ]}
                        >
                          {sub.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {/* 3. Schedule Callback */}
            <View style={styles.callbackLabelRow}>
              <Calendar size={14} color={colors.textMuted} />
              <Text style={[styles.sectionLabel, { color: colors.textMuted, marginBottom: 0, marginTop: 0 }]}>
                3. SCHEDULE CALLBACK
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetsScroll}>
              {presets.map((p) => {
                const isSelected = callbackPreset === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => setCallbackPreset(p.id)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: isSelected ? colors.warningMuted : colors.background,
                        borderColor: isSelected ? colors.warning : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        { color: isSelected ? colors.warning : colors.textSecondary },
                      ]}
                    >
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* 4. Notes */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>4. CALL NOTES</Text>
            <TextInput
              style={[
                styles.notesInput,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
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

          {/* Save Footer */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.cancelBtn, { backgroundColor: colors.cardMuted }]}
            >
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
  sectionLabel: {
    fontSize: Typography.caption,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginBottom: 10,
    marginTop: 10,
  },
  outcomeRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  outcomeToggleBtn: {
    flex: 1,
    height: Touch.ctaHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  outcomeToggleText: { fontSize: Typography.body, fontWeight: "700" },
  dispGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  dispChip: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  dispDot: { width: 9, height: 9, borderRadius: 5 },
  dispChipText: { fontSize: Typography.label, fontWeight: "700" },
  subChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
  },
  subChipText: { fontSize: Typography.label, fontWeight: "600" },
  callbackLabelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, marginBottom: 10 },
  presetsScroll: { gap: 8, paddingBottom: 12 },
  presetChip: {
    minHeight: 42,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
  },
  presetChipText: { fontSize: Typography.label, fontWeight: "600" },
  notesInput: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    fontSize: Typography.body,
    minHeight: 90,
    textAlignVertical: "top",
  },
  footer: {
    flexDirection: "row",
    padding: Spacing.lg,
    gap: 12,
    borderTopWidth: 1,
  },
  cancelBtn: {
    height: Touch.ctaHeight,
    paddingHorizontal: 20,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  cancelBtnText: { fontSize: Typography.body, fontWeight: "600" },
  saveBtn: {
    flex: 1,
    height: Touch.ctaHeight,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  saveBtnText: { color: "#ffffff", fontSize: Typography.body, fontWeight: "800" },
});
