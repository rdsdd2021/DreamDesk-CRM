import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch } from "react-native";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { Spacing } from "../theme/tokens";
import { NativeCallSync, NativeSyncHealth } from "../services/nativeCallSync";
import {
  CalendarCheck,
  MessageSquare,
  Bell,
  Play,
  PhoneCall,
  User,
  Moon,
  Sun,
  ChevronRight,
} from "lucide-react-native";

export function MoreScreen({ navigation }: any) {
  const { colors, isDark, toggleMode } = useTheme();
  const { currentUser } = useAuth();
  const { workspaceConfig } = useWorkspace();
  const [syncHealth, setSyncHealth] = useState<NativeSyncHealth | null>(null);

  useEffect(() => {
    const unsub = navigation.addListener("focus", () => {
      setSyncHealth(NativeCallSync.checkPermissionsAndHealth());
    });
    setSyncHealth(NativeCallSync.checkPermissionsAndHealth());
    return unsub;
  }, [navigation]);

  const MenuRow = ({
    icon,
    title,
    subtitle,
    onPress,
    badge,
  }: {
    icon: React.ReactNode;
    title: string;
    subtitle?: string;
    onPress: () => void;
    badge?: string;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.row, { borderBottomColor: colors.border }]}
    >
      <View style={[styles.iconBox, { backgroundColor: colors.cardMuted }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: colors.textPrimary }}>{title}</Text>
        {subtitle ? <Text style={{ fontSize: 12, color: colors.textMuted }}>{subtitle}</Text> : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.successMuted }]}>
          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.success }}>{badge}</Text>
        </View>
      ) : null}
      <ChevronRight size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      {/* User Card */}
      <TouchableOpacity
        onPress={() => navigation.navigate("Profile")}
        style={[styles.userCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={[styles.avatar, { backgroundColor: colors.primaryMuted }]}>
          <Text style={{ fontSize: 20, fontWeight: "800", color: colors.primaryLight }}>
            {(currentUser?.name || "U").charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: "800", color: colors.textPrimary }}>
            {currentUser?.name || "User"}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>
            {workspaceConfig.workspace_name} · {(currentUser?.role || "").replace("_", " ").toUpperCase()}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textMuted} />
      </TouchableOpacity>

      {/* Work & Communication */}
      <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>WORK &amp; COMMUNICATION</Text>
        <MenuRow
          icon={<CalendarCheck size={18} color={colors.primaryLight} />}
          title="Tasks & Work Tasks"
          subtitle="Due callbacks & team checklists"
          onPress={() => navigation.navigate("Tasks")}
        />
        <MenuRow
          icon={<MessageSquare size={18} color={colors.success} />}
          title="WhatsApp Inbox"
          subtitle="Open, unread & resolved chats"
          onPress={() => navigation.navigate("WhatsAppInbox")}
        />
        <MenuRow
          icon={<Bell size={18} color={colors.warning} />}
          title="Notifications"
          subtitle="Cross-caller & lead alerts"
          onPress={() => navigation.navigate("Notifications")}
        />
        <MenuRow
          icon={<Play size={18} color={colors.info} />}
          title="Calling Queue"
          subtitle="Speed dialer for uncalled leads"
          onPress={() => navigation.navigate("SpeedDialer")}
        />
      </View>

      {/* CallSync Setup */}
      <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>PHONE &amp; CALL SYNC</Text>
        <MenuRow
          icon={<PhoneCall size={18} color={syncHealth?.enabled ? colors.success : colors.primaryLight} />}
          title="Call Sync & Work SIM"
          subtitle={
            syncHealth?.enabled
              ? `${syncHealth.workSimLabel || "Work SIM"} · ${syncHealth.recordingFolderName || "No rec folder"}`
              : "Configure dual-SIM exclusion & recording folder"
          }
          badge={syncHealth?.enabled ? "ACTIVE" : undefined}
          onPress={() => navigation.navigate("CallSyncSetup")}
        />
      </View>

      {/* Appearance & Account */}
      <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>PREFERENCES</Text>
        <View style={[styles.row, { borderBottomColor: colors.border }]}>
          <View style={[styles.iconBox, { backgroundColor: colors.cardMuted }]}>
            {isDark ? <Moon size={18} color={colors.primaryLight} /> : <Sun size={18} color={colors.warning} />}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.textPrimary }}>
              {isDark ? "Dark Mode" : "Light Mode"}
            </Text>
          </View>
          <Switch
            value={isDark}
            onValueChange={toggleMode}
            trackColor={{ false: colors.borderStrong, true: colors.primary }}
            thumbColor="#fff"
          />
        </View>
        <MenuRow
          icon={<User size={18} color={colors.textSecondary} />}
          title="Account & Server Settings"
          subtitle="Server URL & sign out"
          onPress={() => navigation.navigate("Profile")}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 32 },
  userCard: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 16, padding: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  group: { borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  groupTitle: { fontSize: 11, fontWeight: "800", letterSpacing: 0.7, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBox: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
});
