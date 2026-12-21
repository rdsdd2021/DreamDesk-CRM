import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from "react-native";
import { Colors } from "../theme/colors";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { useAuth } from "../context/AuthContext";
import { MobileApiClient, DEFAULT_SERVER_URL } from "../api/mobileApiClient";
import { ShieldCheck, Server, Lock, Mail, Eye, EyeOff } from "lucide-react-native";

export function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [showServerConfig, setShowServerConfig] = useState(false);

  React.useEffect(() => {
    MobileApiClient.getServerUrl().then((url) => setServerUrl(url));
  }, []);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert("Missing Fields", "Please enter both email and password.");
      return;
    }

    try {
      setLoading(true);
      const cleanUrl = serverUrl.trim().replace(/\/+$/, "");
      if (cleanUrl && cleanUrl !== DEFAULT_SERVER_URL) {
        await MobileApiClient.setServerUrl(cleanUrl);
      }
      const res = await login(email.trim(), password);
      if (!res.success) {
        Alert.alert("Login Failed", res.error || "Invalid email or password");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Brand Header */}
        <View style={styles.brandContainer}>
          <View style={styles.logoBadge}>
            <ShieldCheck size={36} color="#fff" />
          </View>
          <Text style={styles.brandTitle}>DreamDesk CRM</Text>
          <Text style={styles.brandSubtitle}>Admissions Outreach & Telephony Suite</Text>
        </View>

        {/* Login Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeader}>Staff Sign In</Text>

          {/* Email Input */}
          <View style={styles.inputWrapper}>
            <Mail size={16} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Official Staff Email"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          {/* Password Input */}
          <View style={styles.inputWrapper}>
            <Lock size={16} color={Colors.textMuted} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Account Password"
              placeholderTextColor={Colors.textMuted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              onChangeText={setPassword}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((v) => !v)}
              hitSlop={Touch.hitSlop}
              style={{ paddingLeft: 8 }}
            >
              {showPassword ? (
                <EyeOff size={18} color={Colors.textMuted} />
              ) : (
                <Eye size={18} color={Colors.textMuted} />
              )}
            </TouchableOpacity>
          </View>

          {/* Sign In Button */}
          <TouchableOpacity
            onPress={handleLogin}
            disabled={loading}
            style={[styles.loginBtn, loading && styles.loginBtnDisabled]}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.loginBtnText}>Sign In to Workspace</Text>
            )}
          </TouchableOpacity>

          {/* Server Config Accordion Toggle */}
          <TouchableOpacity
            onPress={() => setShowServerConfig(!showServerConfig)}
            style={styles.serverToggle}
          >
            <Server size={12} color={Colors.textMuted} />
            <Text style={styles.serverToggleText}>
              {showServerConfig ? "Hide Server URL" : "Configure Backend Server"}
            </Text>
          </TouchableOpacity>

          {showServerConfig && (
            <View style={styles.serverConfigBox}>
              <Text style={styles.serverBoxLabel}>API HOST URL</Text>
              <TextInput
                style={styles.serverInput}
                value={serverUrl}
                onChangeText={setServerUrl}
                autoCapitalize="none"
              />
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.backgroundDark,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  brandContainer: {
    alignItems: "center",
    marginBottom: 28,
  },
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
    marginBottom: 16,
  },
  brandTitle: {
    fontSize: Typography.h1,
    fontWeight: "800",
    color: Colors.textPrimary,
    letterSpacing: -0.5,
  },
  brandSubtitle: {
    fontSize: Typography.label,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  card: {
    backgroundColor: Colors.cardDark,
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  cardHeader: {
    fontSize: Typography.title,
    fontWeight: "700",
    color: Colors.textPrimary,
    marginBottom: Spacing.lg,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  inputIcon: {
    marginRight: 0,
  },
  input: {
    flex: 1,
    minHeight: Touch.ctaHeight,
    fontSize: Typography.body,
    color: Colors.textPrimary,
  },
  loginBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 14,
    minHeight: Touch.ctaHeight,
    alignItems: "center",
    justifyContent: "center",
    marginTop: Spacing.sm,
  },
  loginBtnDisabled: {
    opacity: 0.6,
  },
  loginBtnText: {
    fontSize: Typography.body,
    fontWeight: "700",
    color: "#fff",
  },
  serverToggle: {
    minHeight: Touch.minHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  serverToggleText: {
    fontSize: Typography.caption,
    color: Colors.textMuted,
  },
  serverConfigBox: {
    marginTop: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  serverBoxLabel: {
    fontSize: Typography.caption,
    fontWeight: "700",
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  serverInput: {
    minHeight: Touch.ctaHeight,
    fontSize: Typography.label,
    fontFamily: "monospace",
    color: Colors.textSecondary,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderRadius: 8,
  },
});
