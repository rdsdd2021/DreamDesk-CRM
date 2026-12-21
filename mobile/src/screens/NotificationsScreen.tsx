import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Spacing } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { Bell, CheckCheck } from "lucide-react-native";

export function NotificationsScreen({ navigation }: any) {
  const { colors } = useTheme();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadNotifications = useCallback(async (isPull = false) => {
    try {
      if (!isPull) setLoading(true);
      const { data } = await MobileApiClient.fetchJson<any>("/api/notifications?limit=40");
      const list = Array.isArray(data) ? data : Array.isArray(data?.notifications) ? data.notifications : [];
      setItems(list);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    await MobileApiClient.fetchJson("/api/notifications", {
      method: "PATCH",
      body: JSON.stringify({ mark_all: true }),
    });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  const handlePress = async (item: any) => {
    if (!item.is_read) {
      await MobileApiClient.fetchJson("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify({ id: item.id }),
      });
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: 1 } : n)));
    }
    const url = String(item.link_url || "");
    const m = url.match(/leadId=(\d+)/);
    if (m) {
      navigation.navigate("LeadDetail", { leadId: Number(m[1]) });
    } else if (url.includes("task")) {
      navigation.navigate("Tasks");
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.textMuted }}>
          {items.filter((i) => !i.is_read).length} unread
        </Text>
        <TouchableOpacity onPress={handleMarkAllRead} style={styles.markAllBtn}>
          <CheckCheck size={16} color={colors.primaryLight} />
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primaryLight }}>Mark All Read</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadNotifications(true);
              }}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item }) => {
            const unread = !item.is_read;
            return (
              <TouchableOpacity
                onPress={() => handlePress(item)}
                style={[
                  styles.card,
                  {
                    backgroundColor: unread ? colors.primaryMuted : colors.card,
                    borderColor: unread ? colors.primary + "55" : colors.border,
                  },
                ]}
              >
                <Bell size={18} color={unread ? colors.primaryLight : colors.textMuted} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: colors.textPrimary }}>
                    {item.title}
                  </Text>
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>{item.message}</Text>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>{item.created_at}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={{ paddingVertical: 60, alignItems: "center" }}>
              <Text style={{ color: colors.textMuted, fontSize: 14 }}>All caught up! No notifications.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  markAllBtn: { flexDirection: "row", alignItems: "center", gap: 5 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: Spacing.md, gap: 8, paddingBottom: 28 },
  card: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
});
