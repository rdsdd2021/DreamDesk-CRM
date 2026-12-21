import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { PhoneCall, MessageSquare, Clock, Flame } from "lucide-react-native";
import { SchemaFieldMeta } from "../context/WorkspaceContext";
import { DynamicFieldRenderer } from "./DynamicFieldRenderer";

export interface MobileLead {
  id: number;
  lead_code: string;
  name: string;
  phone?: string;
  email?: string;
  status: string;
  score?: number;
  disposition_name?: string;
  disposition_color?: string;
  campaign_name?: string;
  attempt_count?: number;
  callback_at?: string;
  cooldown_until?: string;
  notes?: string;
  raw_attributes?: Record<string, any>;
}

interface LeadCardProps {
  lead: MobileLead;
  visibleColumns?: string[];
  schemaFields?: SchemaFieldMeta[];
  onPress: () => void;
  onPressCall: (lead: MobileLead) => void;
  onPressWhatsApp: (lead: MobileLead) => void;
}

const getStatusStyle = (status: string, fallbackText: string, fallbackBorder: string) => {
  switch ((status || "").toLowerCase()) {
    case "new":
      return { bg: "rgba(59, 130, 246, 0.14)", text: "#2563eb", border: "rgba(59, 130, 246, 0.35)" };
    case "contacted":
      return { bg: "rgba(245, 158, 11, 0.14)", text: "#d97706", border: "rgba(245, 158, 11, 0.35)" };
    case "interested":
      return { bg: "rgba(16, 185, 129, 0.14)", text: "#059669", border: "rgba(16, 185, 129, 0.35)" };
    case "follow-up":
      return { bg: "rgba(6, 182, 212, 0.14)", text: "#0284c7", border: "rgba(6, 182, 212, 0.35)" };
    case "converted":
    case "won":
    case "admitted":
      return { bg: "rgba(139, 92, 246, 0.14)", text: "#7c3aed", border: "rgba(139, 92, 246, 0.35)" };
    case "unreachable":
    case "not interested":
    case "closed":
      return { bg: "rgba(239, 68, 68, 0.14)", text: "#dc2626", border: "rgba(239, 68, 68, 0.35)" };
    default:
      return { bg: "rgba(148, 163, 184, 0.12)", text: fallbackText, border: fallbackBorder };
  }
};

export const LeadCard = React.memo(function LeadCard({
  lead,
  visibleColumns,
  schemaFields = [],
  onPress,
  onPressCall,
  onPressWhatsApp,
}: LeadCardProps) {
  const { colors } = useTheme();
  const statusStyle = getStatusStyle(lead.status || "New", colors.textSecondary, colors.border);
  const rawAttrs =
    lead.raw_attributes && typeof lead.raw_attributes === "object" ? lead.raw_attributes : {};
  const badgeFields =
    visibleColumns && visibleColumns.length > 0
      ? visibleColumns
          .map((k) => schemaFields.find((f) => f.key_name === k))
          .filter((f): f is SchemaFieldMeta => Boolean(f))
          .slice(0, 3)
      : schemaFields
          .filter((f) => f.is_visible === 1 && rawAttrs[f.key_name] !== undefined && rawAttrs[f.key_name] !== "")
          .slice(0, 2);
  const callbackTime = lead.callback_at
    ? new Date(lead.callback_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <TouchableOpacity
      activeOpacity={0.78}
      onPress={onPress}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      {/* Tier 1: Avatar + Lead Name (18px) + Stage Pill */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.avatar,
            { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" },
          ]}
        >
          <Text style={[styles.avatarText, { color: colors.primaryLight }]}>
            {(lead.name || "L").charAt(0).toUpperCase()}
          </Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={[styles.nameText, { color: colors.textPrimary }]} numberOfLines={1}>
            {lead.name || "Unnamed Lead"}
          </Text>
          <View style={styles.metaSubRow}>
            <Text style={[styles.codeText, { color: colors.textMuted }]} numberOfLines={1}>
              {lead.lead_code}
              {lead.campaign_name ? ` · ${lead.campaign_name}` : ""}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.statusBadge,
            { backgroundColor: statusStyle.bg, borderColor: statusStyle.border },
          ]}
        >
          <Text style={[styles.statusText, { color: statusStyle.text }]}>{lead.status}</Text>
        </View>
      </View>

      {/* Dynamic Schema Badges */}
      {badgeFields.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {badgeFields.map((f) => (
            <DynamicFieldRenderer
              key={f.key_name}
              field={f}
              value={rawAttrs[f.key_name]}
              mode="badge"
            />
          ))}
        </View>
      )}

      {/* Tier 2: Disposition + Score + Callback + 48px Call & WhatsApp buttons */}
      <View style={styles.tierTwo}>
        <View style={styles.statusLine}>
          <View
            style={[
              styles.dispDot,
              {
                backgroundColor: lead.disposition_name
                  ? lead.disposition_color || colors.primary
                  : colors.textMuted,
              },
            ]}
          />
          <Text style={[styles.statusLineText, { color: colors.textSecondary }]} numberOfLines={1}>
            {lead.disposition_name || "Uncontacted"}
          </Text>

          {typeof lead.score === "number" && lead.score > 0 ? (
            <View style={[styles.scorePill, { backgroundColor: colors.cardMuted }]}>
              <Flame size={13} color={lead.score >= 70 ? colors.warning : colors.textMuted} />
              <Text style={[styles.scoreText, { color: colors.textPrimary }]}>{lead.score}</Text>
            </View>
          ) : null}

          {callbackTime ? (
            <View style={styles.callbackInline}>
              <Clock size={14} color={colors.warning} />
              <Text style={[styles.callbackText, { color: colors.warning }]}>{callbackTime}</Text>
            </View>
          ) : null}
        </View>

        {lead.phone ? (
          <View style={styles.actionButtons}>
            <TouchableOpacity
              onPress={() => onPressCall(lead)}
              style={[styles.callButton, { backgroundColor: colors.success }]}
              activeOpacity={0.8}
              hitSlop={Touch.hitSlop}
            >
              <PhoneCall size={18} color="#ffffff" />
              <Text style={styles.callButtonText}>Call</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => onPressWhatsApp(lead)}
              style={[
                styles.whatsAppButton,
                {
                  backgroundColor: colors.successMuted,
                  borderColor: colors.success + "44",
                },
              ]}
              activeOpacity={0.75}
              hitSlop={Touch.hitSlop}
            >
              <MessageSquare size={18} color={colors.success} />
              <Text style={[styles.whatsAppButtonText, { color: colors.success }]}>WhatsApp</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={[styles.noPhoneText, { color: colors.textMuted }]}>No phone number</Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    gap: Spacing.md,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: Typography.title,
    fontWeight: "800",
  },
  nameText: {
    fontSize: Typography.title,
    fontWeight: "700",
  },
  metaSubRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  codeText: {
    fontSize: Typography.caption,
    fontWeight: "500",
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusText: {
    fontSize: Typography.caption,
    fontWeight: "700",
  },
  tierTwo: {
    gap: Spacing.md,
  },
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  dispDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  statusLineText: {
    fontSize: Typography.label,
    fontWeight: "600",
    flexShrink: 1,
  },
  scorePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  scoreText: {
    fontSize: Typography.caption,
    fontWeight: "700",
  },
  callbackInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  callbackText: {
    fontSize: Typography.label,
    fontWeight: "700",
  },
  noPhoneText: {
    fontSize: Typography.label,
  },
  actionButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  callButton: {
    flex: 1,
    minHeight: Touch.minHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: Spacing.md,
    borderRadius: 12,
  },
  callButtonText: {
    fontSize: Typography.body,
    fontWeight: "700",
    color: "#ffffff",
  },
  whatsAppButton: {
    flex: 1,
    minHeight: Touch.minHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
  },
  whatsAppButtonText: {
    fontSize: Typography.body,
    fontWeight: "700",
  },
});
