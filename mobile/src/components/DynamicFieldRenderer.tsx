import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  ScrollView,
  StyleSheet,
  Platform,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTheme } from "../context/ThemeContext";
import { SchemaFieldMeta } from "../context/WorkspaceContext";
import { Check, Edit3, X, Calendar } from "lucide-react-native";

interface DynamicFieldRendererProps {
  field: SchemaFieldMeta;
  value: any;
  mode: "badge" | "inline-edit" | "form-input";
  onChange?: (nextVal: any) => void;
  onSave?: (nextVal: any) => Promise<void> | void;
  facetOptions?: string[];
}

export function formatDynamicValue(field: SchemaFieldMeta, value: any): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.data_type === "boolean") {
    return value === true || value === 1 || value === "1" || String(value).toLowerCase() === "true"
      ? "Yes"
      : "No";
  }
  if (field.data_type === "date") {
    const d = new Date(String(value));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });
    }
  }
  return String(value);
}

export function DynamicFieldRenderer({
  field,
  value,
  mode,
  onChange,
  onSave,
  facetOptions,
}: DynamicFieldRendererProps) {
  const { colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<any>(value ?? "");
  const [showDatePicker, setShowDatePicker] = useState(false);

  if (mode === "badge") {
    const display = formatDynamicValue(field, value);
    if (display === "—") return null;
    return (
      <View
        style={[
          styles.badge,
          { backgroundColor: colors.cardMuted, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.badgeLabel, { color: colors.textMuted }]} numberOfLines={1}>
          {field.display_label}:{" "}
        </Text>
        <Text style={[styles.badgeValue, { color: colors.textPrimary }]} numberOfLines={1}>
          {display}
        </Text>
      </View>
    );
  }

  const commitSave = async (val: any) => {
    if (onSave) {
      await onSave(val);
    }
    setEditing(false);
  };

  const renderInput = (currentVal: any, updateVal: (v: any) => void, autoSaveOnPick = false) => {
    if (field.data_type === "boolean") {
      const boolVal =
        currentVal === true ||
        currentVal === 1 ||
        currentVal === "1" ||
        String(currentVal).toLowerCase() === "true";
      return (
        <Switch
          value={boolVal}
          onValueChange={(next) => {
            updateVal(next);
            if (autoSaveOnPick) void commitSave(next);
          }}
          trackColor={{ false: colors.borderStrong, true: colors.primary }}
          thumbColor="#fff"
        />
      );
    }

    if (field.data_type === "date") {
      const dateObj = currentVal ? new Date(String(currentVal)) : new Date();
      const validDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
      return (
        <View>
          <TouchableOpacity
            onPress={() => setShowDatePicker(true)}
            style={[
              styles.dateBtn,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
          >
            <Calendar size={16} color={colors.primaryLight} />
            <Text style={{ color: currentVal ? colors.textPrimary : colors.textMuted, fontSize: 14 }}>
              {currentVal ? formatDynamicValue(field, currentVal) : `Select ${field.display_label}`}
            </Text>
          </TouchableOpacity>
          {showDatePicker && (
            <DateTimePicker
              value={validDate}
              mode="date"
              display={Platform.OS === "ios" ? "spinner" : "default"}
              onChange={(_evt, selected) => {
                setShowDatePicker(Platform.OS === "ios");
                if (selected) {
                  const isoDate = selected.toISOString().slice(0, 10);
                  updateVal(isoDate);
                  if (autoSaveOnPick) void commitSave(isoDate);
                }
              }}
            />
          )}
        </View>
      );
    }

    return (
      <View style={{ gap: 6 }}>
        <TextInput
          style={[
            styles.textInput,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              color: colors.textPrimary,
            },
          ]}
          value={currentVal === null || currentVal === undefined ? "" : String(currentVal)}
          onChangeText={(txt) => updateVal(field.data_type === "number" ? txt.replace(/[^0-9.\-]/g, "") : txt)}
          placeholder={`Enter ${field.display_label}`}
          placeholderTextColor={colors.textMuted}
          keyboardType={field.data_type === "number" ? "numeric" : "default"}
        />
        {facetOptions && facetOptions.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {facetOptions.slice(0, 8).map((opt) => (
              <TouchableOpacity
                key={opt}
                onPress={() => updateVal(opt)}
                style={[
                  styles.quickOpt,
                  {
                    backgroundColor: String(currentVal) === opt ? colors.primaryMuted : colors.cardMuted,
                    borderColor: String(currentVal) === opt ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    color: String(currentVal) === opt ? colors.primaryLight : colors.textSecondary,
                    fontWeight: "600",
                  }}
                >
                  {opt}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>
    );
  };

  if (mode === "form-input") {
    return (
      <View style={styles.formRow}>
        <Text style={[styles.formLabel, { color: colors.textSecondary }]}>
          {field.display_label}
        </Text>
        {renderInput(value, (v) => onChange?.(v), false)}
      </View>
    );
  }

  // inline-edit mode
  if (field.data_type === "boolean") {
    return (
      <View style={[styles.inlineRow, { borderBottomColor: colors.border }]}>
        <Text style={[styles.inlineLabel, { color: colors.textMuted }]}>{field.display_label}</Text>
        {renderInput(value, (v) => onChange?.(v), true)}
      </View>
    );
  }

  return (
    <View style={[styles.inlineRow, { borderBottomColor: colors.border }]}>
      {editing ? (
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[styles.inlineLabel, { color: colors.textMuted }]}>{field.display_label}</Text>
          {renderInput(draft, setDraft, false)}
          <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
            <TouchableOpacity
              onPress={() => {
                setDraft(value ?? "");
                setEditing(false);
              }}
              style={[styles.iconBtn, { backgroundColor: colors.cardMuted }]}
            >
              <X size={16} color={colors.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void commitSave(draft)}
              style={[styles.iconBtn, { backgroundColor: colors.primary }]}
            >
              <Check size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <>
          <View style={{ flex: 1 }}>
            <Text style={[styles.inlineLabel, { color: colors.textMuted }]}>{field.display_label}</Text>
            <Text style={[styles.inlineValue, { color: colors.textPrimary }]}>
              {formatDynamicValue(field, value)}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              setDraft(value ?? "");
              setEditing(true);
            }}
            style={[styles.editBtn, { backgroundColor: colors.cardMuted }]}
          >
            <Edit3 size={15} color={colors.primaryLight} />
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: 170,
  },
  badgeLabel: { fontSize: 11, fontWeight: "600" },
  badgeValue: { fontSize: 11, fontWeight: "700", flexShrink: 1 },
  formRow: { gap: 5 },
  formLabel: { fontSize: 13, fontWeight: "700" },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  quickOpt: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  inlineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  inlineLabel: { fontSize: 12, fontWeight: "600" },
  inlineValue: { fontSize: 15, fontWeight: "600", marginTop: 2 },
  editBtn: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  iconBtn: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
});
