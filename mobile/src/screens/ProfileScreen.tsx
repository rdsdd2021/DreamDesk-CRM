import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
} from "react-native";
import { Colors } from "../theme/colors";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { useAuth } from "../context/AuthContext";
import { MobileApiClient, DEFAULT_SERVER_URL } from "../api/mobileApiClient";
import { User, LogOut, Server, Shield, Sparkles } from "lucide-react-native";

export function ProfileScreen() {
  const { currentUser, logout } = useAuth();
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [isEditingServer, setIsEditingServer] = useState(false);

  useEffect(() => {
    MobileApiClient.getServerUrl().then((url) => setServerUrl(url));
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Profile Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(currentUser?.name || "U").charAt(0)}</Text>
        </View>
        <Text style={styles.userName}>{currentUser?.name || "Staff Member"}</Text>
        <Text style={styles.userEmail}>{currentUser?.email}</Text>

        <View style={styles.roleBadge}>
          <Shield size={12} color={Colors.primaryLight} />
          <Text style={styles.roleText}>
            {(currentUser?.role || "Counselor").replace("_", " ").toUpperCase()}
          </Text>
        </View>
      </View>

      {/* Backend Settings */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Server size={16} color={Colors.primaryLight} />
          <Text style={styles.sectionTitle}>SERVER CONNECTIVITY</Text>
        </View>

        <Text style={styles.serverLabel}>CURRENT ENDPOINT</Text>
        {isEditingServer ? (
          <View>
            <TextInput
              style={styles.serverInput}
              value={serverUrl}
              onChangeText={setServerUrl}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={handleSaveServer} style={styles.saveServerBtn}>
              <Text style={styles.saveServerBtnText}>Save Server URL</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.serverRow}>
            <Text style={styles.serverUrlText} numberOfLines={1}>
              {serverUrl}
            </Text>
            <TouchableOpacity onPress={() => setIsEditingServer(true)} style={styles.editBtn}>
              <Text style={styles.editBtnText}>Edit</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* App Information */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Sparkles size={16} color={Colors.primaryLight} />
          <Text style={styles.sectionTitle}>ABOUT DREAMDESK MOBILE</Text>
        </View>
        <Text style={styles.aboutText}>
          DreamDesk Native Telecaller Suite v1.4.2{"\n"}
          Optimized for low-RAM devices, 60fps gesture rendering, and direct Android telephony integration.
        </Text>
      </View>

      {/* Logout Action */}
      <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn} activeOpacity={0.8}>
        <LogOut size={16} color={Colors.danger} />
        <Text style={styles.logoutBtnText}>Sign Out of Session</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.backgroundDark,
  },
  content: {
    padding: Spacing.lg,
  },
  profileCard: {
    backgroundColor: Colors.cardDark,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.xl,
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.primaryMuted,
    borderWidth: 2,
    borderColor: Colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.md,
  },
  avatarText: {
    fontSize: Typography.h1,
    fontWeight: "800",
    color: Colors.primaryLight,
  },
  userName: {
    fontSize: Typography.h2,
    fontWeight: "800",
    color: Colors.textPrimary,
  },
  userEmail: {
    fontSize: Typography.label,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  roleBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primaryMuted,
    borderRadius: 12,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  roleText: {
    fontSize: Typography.caption,
    fontWeight: "700",
    color: Colors.primaryLight,
  },
  sectionCard: {
    backgroundColor: Colors.cardDark,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: Typography.caption,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 0.8,
  },
  serverLabel: {
    fontSize: Typography.caption,
    fontWeight: "700",
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    padding: Spacing.md,
    borderRadius: 10,
    gap: Spacing.sm,
  },
  serverUrlText: {
    fontSize: Typography.label,
    fontFamily: "monospace",
    color: Colors.textSecondary,
    flex: 1,
  },
  editBtn: {
    minHeight: Touch.minHeight,
    paddingHorizontal: Spacing.lg,
    borderRadius: 8,
    backgroundColor: Colors.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  editBtnText: {
    fontSize: Typography.label,
    fontWeight: "600",
    color: Colors.textPrimary,
  },
  serverInput: {
    minHeight: Touch.ctaHeight,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 10,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: Typography.label,
    color: Colors.textPrimary,
    fontFamily: "monospace",
    marginBottom: Spacing.md,
  },
  saveServerBtn: {
    minHeight: Touch.ctaHeight,
    backgroundColor: Colors.primary,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  saveServerBtnText: {
    color: "#fff",
    fontSize: Typography.body,
    fontWeight: "700",
  },
  aboutText: {
    fontSize: Typography.label,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  logoutBtn: {
    minHeight: Touch.ctaHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.dangerMuted,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.3)",
    borderRadius: 14,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
    marginTop: Spacing.sm,
    marginBottom: 24,
  },
  logoutBtnText: {
    fontSize: Typography.body,
    fontWeight: "700",
    color: Colors.danger,
  },
});
