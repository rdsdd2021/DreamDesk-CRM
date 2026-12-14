import React, { useState, useEffect } from "react";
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
import { Colors } from "../theme/colors";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { X, Clock, Check, PhoneOff, PhoneCall, Sparkles, Calendar } from "lucide-react-native";

interface DispositionOption {
  id: string;
  name: string;
  color?: string;
  category?: string;
  code?: string;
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
  if (preset === "15m") {
    return new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  }
  if (preset === "1h") {
    return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  }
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
  const [outcomeType, setOutcomeType] = useState<"connected" | "unreachable">("connected");
  const [selectedDispId, setSelectedDispId] = useState<string>("");
  const [callbackPreset, setCallbackPreset] = useState<CallbackPreset>("none");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  // Reset form cleanly whenever opened for a lead
  useEffect(() => {
    if (visible) {
      setOutcomeType("connected");
      setSelectedDispId("");
      setCallbackPreset("none");
      setNotes("");
    }
  }, [visible, leadId]);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}m ${remSecs < 10 ? "0" : ""}${remSecs}s`;
  };

  const handleSaveOutcome = async () => {
    if (!selectedDispId) {
      Alert.alert("Disposition Required", "Please select a call disposition to log this interaction.");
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
      Alert.alert("Error", err?.message || "Failed to log disposition");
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
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheetContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <View style={styles.titleRow}>
                <Sparkles size={16} color={Colors.primaryLight} />
                <Text style={styles.sheetTitle}>Log Call Outcome</Text>
              </View>
              <Text style={styles.subTitle} numberOfLines={1}>
                Student: <Text style={styles.studentNameHighlight}>{studentName}</Text>
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={Touch.hitSlop}>
              <X size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Duration Pill */}
            {initialDurationSeconds > 0 && (
              <View style={styles.durationPill}>
                <Clock size={14} color={Colors.warning} />
                <Text style={styles.durationText}>
                  Call Duration: <Text style={styles.bold}>{formatDuration(initialDurationSeconds)}</Text>
                </Text>
              </View>
            )}

            {/* Outcome Switcher */}
            <Text style={styles.sectionLabel}>STEP 1: CALL STATUS</Text>
            <View style={styles.outcomeToggleContainer}>
              <TouchableOpacity
                onPress={() => {
                  setOutcomeType("connected");
                  setSelectedDispId("");
                }}
                style={[
                  styles.outcomeBtn,
                  outcomeType === "connected" && styles.outcomeBtnConnectedActive,
                ]}
              >
                <PhoneCall
                  size={16}
                  color={outcomeType === "connected" ? "#fff" : Colors.textSecondary}
                />
                <Text
                  style={[
                    styles.outcomeBtnText,
                    outcomeType === "connected" && styles.outcomeBtnTextActive,
                  ]}
                >
                  Connected
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setOutcomeType("unreachable");
                  setSelectedDispId("");
                }}
                style={[
                  styles.outcomeBtn,
                  outcomeType === "unreachable" && styles.outcomeBtnUnreachableActive,
                ]}
              >
                <PhoneOff
                  size={16}
                  color={outcomeType === "unreachable" ? "#fff" : Colors.textSecondary}
                />
                <Text
                  style={[
                    styles.outcomeBtnText,
                    outcomeType === "unreachable" && styles.outcomeBtnTextActive,
                  ]}
                >
                  Unreachable
                </Text>
              </TouchableOpacity>
            </View>

            {/* Disposition List */}
            <Text style={styles.sectionLabel}>STEP 2: SELECT DISPOSITION</Text>
            <View style={styles.dispGrid}>
              {filteredDispositions.map((d) => {
                const isSelected = selectedDispId === d.id;
                const badgeColor = d.color || Colors.primary;
                return (
                  <TouchableOpacity
                    key={d.id}
                    onPress={() => setSelectedDispId(d.id)}
                    style={[
                      styles.dispPill,
                      isSelected && {
                        borderColor: badgeColor,
                        backgroundColor: `${badgeColor}25`,
                      },
                    ]}
                  >
                    <View style={[styles.dispDot, { backgroundColor: badgeColor }]} />
                    <Text
                      style={[
                        styles.dispText,
                        isSelected && { color: "#fff", fontWeight: "700" },
                      ]}
                      numberOfLines={1}
                    >
                      {d.name}
                    </Text>
                    {isSelected && <Check size={14} color={badgeColor} style={{ marginLeft: "auto" }} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Quick Callback Presets */}
            <View style={styles.callbackHeaderRow}>
              <Calendar size={12} color={Colors.textMuted} />
              <Text style={[styles.sectionLabel, { marginBottom: 0, marginTop: 0 }]}>
                SCHEDULE FOLLOW-UP CALLBACK
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetRow}
            >
              {presets.map((p) => {
                const active = callbackPreset === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => setCallbackPreset(p.id)}
                    style={[styles.presetChip, active && styles.presetChipActive]}
                  >
                    <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Quick Notes */}
            <Text style={styles.sectionLabel}>COUNSELOR CALL NOTES</Text>
            <TextInput
              style={styles.notesInput}
              multiline
              numberOfLines={3}
              placeholder="Record conversation summary, preferred course, budget..."
              placeholderTextColor={Colors.textMuted}
              value={notes}
              onChangeText={setNotes}
            />
          </ScrollView>

          {/* Footer Save Action */}
          <View style={styles.footer}>
            <TouchableOpacity
              onPress={handleSaveOutcome}
              disabled={submitting}
              style={[
                styles.saveButton,
                !selectedDispId && styles.saveButtonDisabled,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.saveButtonText}>Save Call Outcome</Text>
              )}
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
    backgroundColor: "rgba(0, 0, 0, 0.78)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    backgroundColor: Colors.backgroundDark,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    maxHeight: "88%",
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  sheetTitle: {
    fontSize: Typography.title,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  subTitle: {
    fontSize: Typography.label,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  studentNameHighlight: {
    color: Colors.textPrimary,
    fontWeight: "600",
  },
  closeBtn: {
    minWidth: Touch.minHeight,
    minHeight: Touch.minHeight,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 22,
  },
  body: {
    marginVertical: Spacing.md,
  },
  durationPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.warningMuted,
    borderRadius: 12,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.3)",
  },
  durationText: {
    fontSize: Typography.label,
    color: Colors.textPrimary,
  },
  bold: {
    fontWeight: "700",
    color: Colors.warning,
  },
  sectionLabel: {
    fontSize: Typography.caption,
    fontWeight: "700",
    color: Colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: Spacing.sm,
    marginTop: Spacing.sm,
  },
  outcomeToggleContainer: {
    flexDirection: "row",
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  outcomeBtn: {
    flex: 1,
    minHeight: Touch.minHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderRadius: 12,
    backgroundColor: Colors.cardDark,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  outcomeBtnConnectedActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primaryLight,
  },
  outcomeBtnUnreachableActive: {
    backgroundColor: Colors.danger,
    borderColor: Colors.danger,
  },
  outcomeBtnText: {
    fontSize: Typography.label,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  outcomeBtnTextActive: {
    color: "#fff",
    fontWeight: "700",
  },
  dispGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  dispPill: {
    minHeight: Touch.minHeight,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 10,
    backgroundColor: Colors.cardDark,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    gap: Spacing.sm,
    width: "48%",
  },
  dispDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dispText: {
    fontSize: Typography.label,
    color: Colors.textSecondary,
    fontWeight: "500",
    flex: 1,
  },
  callbackHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
    marginTop: Spacing.xs,
  },
  presetRow: {
    gap: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  presetChip: {
    minHeight: Touch.minHeight,
    justifyContent: "center",
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 10,
    backgroundColor: Colors.cardDark,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  presetChipActive: {
    backgroundColor: Colors.primaryMuted,
    borderColor: Colors.primaryLight,
  },
  presetChipText: {
    fontSize: Typography.label,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  presetChipTextActive: {
    color: Colors.primaryLight,
    fontWeight: "700",
  },
  notesInput: {
    backgroundColor: Colors.cardDark,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.md,
    fontSize: Typography.label,
    color: Colors.textPrimary,
    textAlignVertical: "top",
    minHeight: 88,
  },
  footer: {
    paddingTop: Spacing.md,
  },
  saveButton: {
    minHeight: Touch.ctaHeight,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: Spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: "#fff",
    fontSize: Typography.body,
    fontWeight: "700",
  },
});
