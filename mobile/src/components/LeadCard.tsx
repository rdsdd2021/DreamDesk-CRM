import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Colors } from "../theme/colors";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { PhoneCall, MessageSquare, Clock } from "lucide-react-native";

export interface MobileLead {
  id: number;
  lead_code: string;
  name: string;
  phone?: string;
  email?: string;
  status: string;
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
  onPress: () => void;
  onPressCall: (lead: MobileLead) => void;
  onPressWhatsApp: (lead: MobileLead) => void;
}

const getStatusStyle = (status: string) => {
  switch (status.toLowerCase()) {
    case "new":
      return { bg: "rgba(59, 130, 246, 0.16)", text: "#60a5fa", border: "rgba(59, 130, 246, 0.3)" };
    case "contacted":
      return { bg: "rgba(245, 158, 11, 0.16)", text: "#fbbf24", border: "rgba(245, 158, 11, 0.3)" };
    case "interested":
      return { bg: "rgba(16, 185, 129, 0.16)", text: "#34d399", border: "rgba(16, 185, 129, 0.3)" };
    case "follow-up":
      return { bg: "rgba(6, 182, 212, 0.16)", text: "#22d3ee", border: "rgba(6, 182, 212, 0.3)" };
    case "admitted":
      return { bg: "rgba(139, 92, 246, 0.16)", text: "#a78bfa", border: "rgba(139, 92, 246, 0.3)" };
    case "unreachable":
    case "not interested":
      return { bg: "rgba(239, 68, 68, 0.16)", text: "#f87171", border: "rgba(239, 68, 68, 0.3)" };
    default:
      return { bg: "rgba(255, 255, 255, 0.08)", text: Colors.textSecondary, border: Colors.cardBorder };
  }
};

export const LeadCard = React.memo(function LeadCard({
  lead,
  onPress,
  onPressCall,
  onPressWhatsApp,
}: LeadCardProps) {
  const statusStyle = getStatusStyle(lead.status || "New");
  const callbackTime = lead.callback_at
    ? new Date(lead.callback_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <TouchableOpacity activeOpacity={0.75} onPress={onPress} style={styles.card}>
      {/* Tier 1: Name (16px bold) + Stage pill (12px) */}
      <View style={styles.topRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(lead.name || "S").charAt(0).toUpperCase()}</Text>
        </View>

        <Text style={styles.nameText} numberOfLines={1}>
          {lead.name || "Unnamed Student"}
        </Text>

        <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg, borderColor: statusStyle.border }]}>
          <Text style={[styles.statusText, { color: statusStyle.text }]}>{lead.status}</Text>
        </View>
      </View>

      {/* Tier 2: 1 concise status/disposition/callback line (14px) + 44px action buttons */}
      <View style={styles.tierTwo}>
        <View style={styles.statusLine}>
          <View
            style={[
              styles.dispDot,
              {
                backgroundColor: lead.disposition_name
                  ? lead.disposition_color || Colors.primary
                  : Colors.textMuted,
              },
            ]}
          />
          <Text style={styles.statusLineText} numberOfLines={1}>
            {lead.disposition_name || "Uncontacted"}
          </Text>
          {callbackTime ? (
            <View style={styles.callbackInline}>
              <Text style={styles.dot}>·</Text>
              <Clock size={13} color={Colors.warning} />
              <Text style={styles.callbackText}>{callbackTime}</Text>
            </View>
          ) : null}
        </View>

        {lead.phone ? (
          <View style={styles.actionButtons}>
            <TouchableOpacity
              onPress={() => onPressCall(lead)}
              style={styles.callButton}
              activeOpacity={0.8}
              hitSlop={Touch.hitSlop}
            >
              <PhoneCall size={15} color="#fff" />
              <Text style={styles.callButtonText}>Call</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => onPressWhatsApp(lead)}
              style={styles.whatsAppButton}
              activeOpacity={0.75}
              hitSlop={Touch.hitSlop}
            >
              <MessageSquare size={15} color="#10b981" />
              <Text style={styles.whatsAppButtonText}>WhatsApp</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.noPhoneText}>No phone number</Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.cardDark,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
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
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primaryMuted,
    borderWidth: 1,
    borderColor: "rgba(59, 130, 246, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: Typography.body,
    fontWeight: "800",
    color: Colors.primaryLight,
  },
  nameText: {
    flex: 1,
    fontSize: Typography.body,
    fontWeight: "700",
    color: Colors.textPrimary,
  },
  statusBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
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
    gap: Spacing.sm,
  },
  dispDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusLineText: {
    fontSize: Typography.label,
    fontWeight: "500",
    color: Colors.textSecondary,
    flexShrink: 1,
  },
  callbackInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  dot: {
    fontSize: Typography.label,
    color: Colors.textMuted,
  },
  callbackText: {
    fontSize: Typography.label,
    fontWeight: "600",
    color: Colors.warning,
  },
  noPhoneText: {
    fontSize: Typography.label,
    color: Colors.textMuted,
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
    gap: Spacing.sm,
    backgroundColor: Colors.success,
    paddingHorizontal: Spacing.md,
    borderRadius: 12,
  },
  callButtonText: {
    fontSize: Typography.label,
    fontWeight: "700",
    color: "#fff",
  },
  whatsAppButton: {
    flex: 1,
    minHeight: Touch.minHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    backgroundColor: Colors.successMuted,
    paddingHorizontal: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
  },
  whatsAppButtonText: {
    fontSize: Typography.label,
    fontWeight: "700",
    color: "#10b981",
  },
});
