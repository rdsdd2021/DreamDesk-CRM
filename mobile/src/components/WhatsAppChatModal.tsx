import React, { useState, useEffect, useCallback } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ScrollView,
} from "react-native";
import { useTheme } from "../context/ThemeContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { X, Send, MessageSquare, FileText, Sparkles } from "lucide-react-native";

interface WhatsAppChatModalProps {
  visible: boolean;
  leadId: number | null;
  leadName?: string;
  onClose: () => void;
}

export function WhatsAppChatModal({
  visible,
  leadId,
  leadName,
  onClose,
}: WhatsAppChatModalProps) {
  const { colors } = useTheme();
  const [messages, setMessages] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draftingAi, setDraftingAi] = useState(false);
  const [text, setText] = useState("");

  const handleAiDraft = async () => {
    if (!leadId) return;
    setDraftingAi(true);
    try {
      const { data, error } = await MobileApiClient.fetchJson<any>("/api/whatsapp/ai-assist", {
        method: "POST",
        body: JSON.stringify({
          lead_id: leadId,
          conversation_id: conversationId || undefined,
        }),
      });
      if (error) {
        Alert.alert("AI Assist Unavailable", error.message);
        return;
      }
      const draft = data?.suggestion || data?.reply || data?.draft || data?.text;
      if (draft && typeof draft === "string") {
        setText(draft.trim());
      }
    } finally {
      setDraftingAi(false);
    }
  };

  const loadConversation = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    try {
      const [convRes, tplRes] = await Promise.all([
        MobileApiClient.fetchJson<{ conversation?: { id: number }; messages?: any[] }>(
          `/api/whatsapp/conversations?lead_id=${leadId}`
        ),
        MobileApiClient.fetchJson<{ templates?: any[] }>("/api/whatsapp/templates"),
      ]);
      if (!convRes.error && convRes.data) {
        setConversationId(convRes.data.conversation?.id || null);
        setMessages(convRes.data.messages || []);
      }
      if (Array.isArray(tplRes.data?.templates)) {
        setTemplates(tplRes.data.templates);
      } else if (Array.isArray(tplRes.data)) {
        setTemplates(tplRes.data as any[]);
      }
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    if (visible && leadId) {
      loadConversation();
    } else {
      setMessages([]);
      setText("");
      setConversationId(null);
      setShowTemplates(false);
    }
  }, [visible, leadId, loadConversation]);

  const handleSend = async (overrideBody?: string) => {
    const bodyText = (overrideBody ?? text).trim();
    if (!leadId || !bodyText) return;
    setSending(true);
    try {
      const { data, error } = await MobileApiClient.fetchJson<{ message?: any; conversation?: any }>(
        "/api/whatsapp/send",
        {
          method: "POST",
          body: JSON.stringify({
            lead_id: leadId,
            conversation_id: conversationId || undefined,
            message_type: "text",
            body: bodyText,
          }),
        }
      );
      if (error) {
        Alert.alert("WhatsApp Error", error.message);
        return;
      }
      if (!overrideBody) setText("");
      setShowTemplates(false);
      if (data?.conversation?.id) setConversationId(data.conversation.id);
      if (data?.message) {
        setMessages((prev) => [...prev, data.message]);
      } else {
        loadConversation();
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerTitle}>
              <MessageSquare size={20} color={colors.success} />
              <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
                {leadName || "WhatsApp Chat"}
              </Text>
            </View>

            <View style={styles.headerActions}>
              {templates.length > 0 && (
                <TouchableOpacity
                  onPress={() => setShowTemplates((v) => !v)}
                  style={[
                    styles.tplToggle,
                    {
                      backgroundColor: showTemplates ? colors.primaryMuted : colors.cardMuted,
                    },
                  ]}
                >
                  <FileText size={16} color={showTemplates ? colors.primaryLight : colors.textSecondary} />
                  <Text
                    style={[
                      styles.tplToggleText,
                      { color: showTemplates ? colors.primaryLight : colors.textSecondary },
                    ]}
                  >
                    Templates
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={Touch.hitSlop}>
                <X size={24} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          {showTemplates && templates.length > 0 && (
            <View style={[styles.tplDrawer, { backgroundColor: colors.cardMuted, borderBottomColor: colors.border }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tplScroll}>
                {templates.map((tpl, idx) => {
                  const body = tpl.body || tpl.content || tpl.text || tpl.name;
                  return (
                    <TouchableOpacity
                      key={tpl.id || idx}
                      onPress={() => setText(String(body))}
                      style={[styles.tplChip, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      <Text style={[styles.tplName, { color: colors.textPrimary }]} numberOfLines={1}>
                        {tpl.name || `Template ${idx + 1}`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.success} />
            </View>
          ) : (
            <FlatList
              data={messages}
              keyExtractor={(item, idx) => String(item.id || idx)}
              contentContainerStyle={styles.messagesList}
              renderItem={({ item }) => {
                const isOutbound = item.direction === "outbound" || item.sender_type === "user";
                return (
                  <View
                    style={[
                      styles.bubble,
                      isOutbound
                        ? [styles.bubbleOut, { backgroundColor: colors.primary }]
                        : [
                            styles.bubbleIn,
                            { backgroundColor: colors.cardMuted, borderColor: colors.border },
                          ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.bubbleText,
                        { color: isOutbound ? "#ffffff" : colors.textPrimary },
                      ]}
                    >
                      {item.body || item.message || ""}
                    </Text>
                    {item.created_at ? (
                      <Text
                        style={[
                          styles.bubbleTime,
                          { color: isOutbound ? "rgba(255,255,255,0.75)" : colors.textMuted },
                        ]}
                      >
                        {item.created_at}
                      </Text>
                    ) : null}
                  </View>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    No messages yet. Send a message or pick a template to start chatting!
                  </Text>
                </View>
              }
            />
          )}

          <View style={[styles.inputRow, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              onPress={handleAiDraft}
              disabled={draftingAi}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: colors.primaryMuted,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {draftingAi ? (
                <ActivityIndicator size="small" color={colors.primaryLight} />
              ) : (
                <Sparkles size={18} color={colors.primaryLight} />
              )}
            </TouchableOpacity>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
              placeholder="Type a WhatsApp message..."
              placeholderTextColor={colors.textMuted}
              value={text}
              onChangeText={setText}
              multiline
            />
            <TouchableOpacity
              onPress={() => handleSend()}
              disabled={sending || !text.trim()}
              style={[
                styles.sendBtn,
                { backgroundColor: text.trim() ? colors.success : colors.cardMuted },
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Send size={20} color={text.trim() ? "#ffffff" : colors.textMuted} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: "84%",
    borderTopWidth: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: Spacing.lg,
    borderBottomWidth: 1,
    gap: 8,
  },
  headerTitle: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  title: { fontSize: Typography.h2, fontWeight: "700", flex: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  tplToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  tplToggleText: { fontSize: Typography.caption, fontWeight: "700" },
  closeBtn: { padding: 4 },
  tplDrawer: { paddingVertical: 10, borderBottomWidth: 1 },
  tplScroll: { paddingHorizontal: Spacing.lg, gap: 8 },
  tplChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    maxWidth: 180,
  },
  tplName: { fontSize: Typography.caption, fontWeight: "700" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  messagesList: { padding: Spacing.lg, gap: 10 },
  bubble: { maxWidth: "82%", padding: 12, borderRadius: 14 },
  bubbleOut: { alignSelf: "flex-end" },
  bubbleIn: { alignSelf: "flex-start", borderWidth: 1 },
  bubbleText: { fontSize: Typography.body, lineHeight: 22 },
  bubbleTime: { fontSize: 11, marginTop: 4 },
  emptyBox: { padding: 36, alignItems: "center" },
  emptyText: { fontSize: Typography.body, textAlign: "center", lineHeight: 22 },
  inputRow: {
    flexDirection: "row",
    padding: Spacing.md,
    gap: 10,
    borderTopWidth: 1,
    alignItems: "flex-end",
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 110,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: Typography.body,
  },
  sendBtn: {
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
