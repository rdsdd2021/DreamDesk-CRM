import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  Switch,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { useAuth } from "../context/AuthContext";
import { MobileApiClient, DEFAULT_SERVER_URL } from "../api/mobileApiClient";
import { LogOut, Server, Shield, Sun, Moon, PhoneCall, ChevronRight } from "lucide-react-native";
import { NativeCallSync, NativeSyncHealth } from "../services/nativeCallSync";

export function ProfileScreen({ navigation }: any) {
  const { colors, isDark, toggleMode } = useTheme();
  const { currentUser, logout } = useAuth();
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [isEditingServer, setIsEditingServer] = useState(false);
  const [syncHealth, setSyncHealth] = useState<NativeSyncHealth | null>(null);

  useEffect(() => {
    MobileApiClient.getServerUrl().then((url) => setServerUrl(url));
    setSyncHealth(NativeCallSync.checkPermissionsAndHealth());
  }, []);

  const handleSaveServer = async () => {
    if (!serverUrl.trim()) return;
    await MobileApiClient.setServerUrl(serverUrl.trim());
    setIsEditingServer(false);
    Alert.alert("Server Updated", `Backend set to: ${serverUrl}`);
  };

  const handleLogout = () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: () => logout() },
    ]);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* Profile Card */}
      <View style={[styles.profileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.avatar, { backgroundColor: colors.primaryMuted }]}>
          <Text style={[styles.avatarText, { color: colors.primaryLight }]}>
            {(currentUser?.name || "U").charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={[styles.userName, { color: colors.textPrimary }]}>
          {currentUser?.name || "Counselor"}
        </Text>
        <Text style={[styles.userEmail, { color: colors.textMuted }]}>{currentUser?.email}</Text>

        <View style={[styles.roleBadge, { backgroundColor: colors.primaryMuted }]}>
          <Shield size={14} color={colors.primaryLight} />
          <Text style={[styles.roleText, { color: colors.primaryLight }]}>
            {(currentUser?.role || "Counselor").replace("_", " ").toUpperCase()}
          </Text>
        </View>
      </View>

      {/* Theme Switcher */}
      <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.switchRow}>
          <View style={styles.switchLeft}>
            {isDark ? (
              <Moon size={20} color={colors.primaryLight} />
            ) : (
              <Sun size={20} color={colors.warning} />
            )}
            <View>
              <Text style={[styles.switchTitle, { color: colors.textPrimary }]}>
                {isDark ? "Dark Mode" : "Light Mode"}
              </Text>
              <Text style={[styles.switchSub, { color: colors.textMuted }]}>
                Switch between light and dark appearance
              </Text>
            </View>
          </View>
          <Switch
            value={isDark}
            onValueChange={toggleMode}
            trackColor={{ false: colors.borderStrong, true: colors.primary }}
            thumbColor="#ffffff"
          />
        </View>
      </View>

      {/* CallSync Info */}
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => navigation.navigate("CallSyncSetup")}
        style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={styles.sectionHeader}>
          <PhoneCall size={18} color={syncHealth?.enabled ? colors.success : colors.primaryLight} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary, flex: 1 }]}>
            CALL SYNC &amp; WORK SIM
          </Text>
          <ChevronRight size={18} color={colors.textMuted} />
        </View>
        <Text style={[styles.infoBody, { color: colors.textSecondary }]}>
          {syncHealth?.enabled
            ? `Active · ${syncHealth.workSimLabel || "Work SIM"} · ${syncHealth.recordingFolderName ? "Recordings ON" : "No recording folder"}`
            : "Set up native Work-SIM call log sync & automatic recording upload."}
        </Text>
      </TouchableOpacity>

      {/* Server Connectivity */}
      <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.sectionHeader}>
          <Server size={18} color={colors.primaryLight} />
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>SERVER ENDPOINT</Text>
        </View>

        {isEditingServer ? (
          <View style={{ gap: 10 }}>
            <TextInput
              style={[
                styles.serverInput,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
              value={serverUrl}
              onChangeText={setServerUrl}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={handleSaveServer}
              style={[styles.saveServerBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.saveServerBtnText}>Save Server URL</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.serverRow}>
            <Text style={[styles.serverUrlText, { color: colors.textSecondary }]} numberOfLines={1}>
              {serverUrl}
            </Text>
            <TouchableOpacity
              onPress={() => setIsEditingServer(true)}
              style={[styles.editBtn, { backgroundColor: colors.cardMuted }]}
            >
              <Text style={[styles.editBtnText, { color: colors.textPrimary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Sign Out */}
      <TouchableOpacity
        onPress={handleLogout}
        style={[
          styles.logoutBtn,
          { backgroundColor: colors.dangerMuted, borderColor: colors.danger + "44" },
        ]}
      >
        <LogOut size={20} color={colors.danger} />
        <Text style={[styles.logoutBtnText, { color: colors.danger }]}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: 40 },
  profileCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: Spacing.xl,
    alignItems: "center",
    gap: 8,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  avatarText: { fontSize: 28, fontWeight: "800" },
  userName: { fontSize: Typography.h2, fontWeight: "800" },
  userEmail: { fontSize: Typography.label },
  roleBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    marginTop: 4,
  },
  roleText: { fontSize: Typography.caption, fontWeight: "800" },
  sectionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: 10,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  switchLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  switchTitle: { fontSize: Typography.body, fontWeight: "700" },
  switchSub: { fontSize: Typography.caption, marginTop: 2 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: Typography.caption, fontWeight: "800", letterSpacing: 0.6 },
  infoBody: { fontSize: Typography.label, lineHeight: 22 },
  serverRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  serverUrlText: { fontSize: Typography.label, flex: 1 },
  editBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 38,
    justifyContent: "center",
  },
  editBtnText: { fontSize: Typography.label, fontWeight: "700" },
  serverInput: {
    height: Touch.minHeight,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: Typography.body,
  },
  saveServerBtn: {
    height: Touch.minHeight,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  saveServerBtnText: { color: "#ffffff", fontSize: Typography.body, fontWeight: "700" },
  logoutBtn: {
    height: Touch.ctaHeight,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 6,
  },
  logoutBtnText: { fontSize: Typography.body, fontWeight: "700" },
});
