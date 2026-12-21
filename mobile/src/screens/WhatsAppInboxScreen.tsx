import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Spacing } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { WhatsAppChatModal } from "../components/WhatsAppChatModal";
import { Search, MessageSquare } from "lucide-react-native";

const FILTERS: { id: "all" | "unread" | "open" | "resolved"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "open", label: "Open" },
  { id: "resolved", label: "Resolved" },
];

export function WhatsAppInboxScreen() {
  const { colors } = useTheme();
  const [filter, setFilter] = useState<"all" | "unread" | "open" | "resolved">("all");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeChat, setActiveChat] = useState<{ leadId: number; name: string } | null>(null);

  const loadConversations = useCallback(async (isPull = false) => {
    try {
      if (!isPull) setLoading(true);
      const q = new URLSearchParams({ filter });
      if (search.trim()) q.append("search", search.trim());
      const { data } = await MobileApiClient.fetchJson<{ conversations?: any[] }>(
        `/api/whatsapp/conversations?${q.toString()}`
      );
      setConversations(Array.isArray(data?.conversations) ? data.conversations : []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter, search]);

  useEffect(() => {
    const t = setTimeout(() => loadConversations(), 250);
    return () => clearTimeout(t);
  }, [loadConversations]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Search size={18} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search WhatsApp chats..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setFilter(f.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primaryMuted : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 13, fontWeight: "700", color: active ? colors.primaryLight : colors.textSecondary }}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.success} />
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadConversations(true);
              }}
              tintColor={colors.success}
            />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => {
                if (item.lead_id) {
                  setActiveChat({
                    leadId: Number(item.lead_id),
                    name: item.lead_name || item.contact_name || item.phone_number,
                  });
                }
              }}
              style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={[styles.avatar, { backgroundColor: colors.successMuted }]}>
                <MessageSquare size={18} color={colors.success} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.topRow}>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: colors.textPrimary, flex: 1 }} numberOfLines={1}>
                    {item.lead_name || item.contact_name || item.phone_number}
                  </Text>
                  {Number(item.unread_count || 0) > 0 && (
                    <View style={[styles.unreadBadge, { backgroundColor: colors.success }]}>
                      <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{item.unread_count}</Text>
                    </View>
                  )}
                </View>
                <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }} numberOfLines={1}>
                  {item.last_message_preview || item.phone_number}
                </Text>
              </View>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <View style={{ paddingVertical: 60, alignItems: "center" }}>
              <Text style={{ color: colors.textMuted, fontSize: 14 }}>No WhatsApp conversations found.</Text>
            </View>
          }
        />
      )}

      <WhatsAppChatModal
        visible={Boolean(activeChat)}
        leadId={activeChat?.leadId ?? null}
        leadName={activeChat?.name}
        onClose={() => {
          setActiveChat(null);
          loadConversations(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: Spacing.md, gap: 10 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 44 },
  searchInput: { flex: 1, fontSize: 15 },
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: Spacing.md, gap: 8, paddingBottom: 28 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  topRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  unreadBadge: { minWidth: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
});
