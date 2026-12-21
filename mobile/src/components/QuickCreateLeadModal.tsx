import React, { useState, useEffect } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { MobileApiClient } from "../api/mobileApiClient";
import { DynamicFieldRenderer } from "./DynamicFieldRenderer";
import { Spacing, Touch } from "../theme/tokens";
import { X, UserPlus } from "lucide-react-native";

interface QuickCreateLeadModalProps {
  visible: boolean;
  initialPhone?: string;
  initialName?: string;
  onClose: () => void;
  onCreated: (lead: any) => void;
}

export function QuickCreateLeadModal({
  visible,
  initialPhone = "",
  initialName = "",
  onClose,
  onCreated,
}: QuickCreateLeadModalProps) {
  const { colors } = useTheme();
  const { workspaceConfig, schemaFields, campaigns } = useWorkspace();

  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState("");
  const [campaignId, setCampaignId] = useState<string>("");
  const [attributes, setAttributes] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setPhone(initialPhone);
      setEmail("");
      setCampaignId("");
      setAttributes({});
    }
  }, [visible, initialPhone, initialName]);

  const visibleFields = schemaFields.filter((f) => f.is_visible === 1).slice(0, 8);

  const handleSave = async () => {
    if (!name.trim() || !phone.trim()) {
      Alert.alert("Required Fields", "Please enter both Name and Phone Number.");
      return;
    }

    setSaving(true);
    try {
      const { data, error } = await MobileApiClient.fetchJson<{ success: boolean; lead: any }>(
        "/api/leads",
        {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim() || undefined,
            campaign_id: campaignId || undefined,
            attributes,
          }),
        }
      );

      if (error) {
        Alert.alert("Could Not Create", error.message);
        return;
      }

      if (data?.lead) {
        onCreated(data.lead);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <UserPlus size={20} color={colors.primaryLight} />
              <Text style={[styles.title, { color: colors.textPrimary }]}>
                New {workspaceConfig.entity_singular}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={Touch.hitSlop}>
              <X size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Name *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.textPrimary }]}
                value={name}
                onChangeText={setName}
                placeholder={`Enter ${workspaceConfig.entity_singular.toLowerCase()} name`}
                placeholderTextColor={colors.textMuted}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Phone Number *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.textPrimary }]}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="+91..."
                placeholderTextColor={colors.textMuted}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Email</Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.textPrimary }]}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="Optional"
                placeholderTextColor={colors.textMuted}
              />
            </View>

            {campaigns.length > 0 && (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Campaign</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {campaigns.map((c) => {
                    const active = campaignId === c.id;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        onPress={() => setCampaignId(active ? "" : c.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primaryMuted : colors.background,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 13, fontWeight: "600", color: active ? colors.primaryLight : colors.textSecondary }}>
                          {c.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {visibleFields.map((f) => (
              <DynamicFieldRenderer
                key={f.key_name}
                field={f}
                value={attributes[f.key_name]}
                mode="form-input"
                onChange={(val) => setAttributes((prev) => ({ ...prev, [f.key_name]: val }))}
              />
            ))}
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>
                  Create {workspaceConfig.entity_singular}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, maxHeight: "88%" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: Spacing.md,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: "800" },
  body: { padding: Spacing.md, gap: 12 },
  field: { gap: 5 },
  label: { fontSize: 13, fontWeight: "700" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  chip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  footer: { padding: Spacing.md, borderTopWidth: 1 },
  saveBtn: { minHeight: Touch.ctaHeight, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  saveBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
