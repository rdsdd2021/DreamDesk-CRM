import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  Alert,
  RefreshControl,
  TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../context/ThemeContext";
import { useWorkspace } from "../context/WorkspaceContext";
import { Typography, Spacing, Touch } from "../theme/tokens";
import { MobileApiClient } from "../api/mobileApiClient";
import { MobileLead } from "../components/LeadCard";
import { RapidLoggerModal } from "../components/RapidLoggerModal";
import { WhatsAppChatModal } from "../components/WhatsAppChatModal";
import { AudioPlayerCard } from "../components/AudioPlayerCard";
import { DynamicFieldRenderer } from "../components/DynamicFieldRenderer";
import { useCallTracker } from "../hooks/useCallTracker";
import {
  PhoneCall,
  MessageSquare,
  Mail,
  History,
  FileCheck2,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Play,
  Link2,
  Plus,
  X,
  Send,
  Flame,
  Edit3,
  Check,
} from "lucide-react-native";

interface ActivityItem {
  id: number;
  type?: string;
  title: string;
  description?: string;
  performed_by_name?: string;
  created_at: string;
}

interface CallLogItem {
  id: number;
  phone_number?: string;
  call_type?: string;
  duration_sec?: number;
  ring_sec?: number;
  recording_url?: string | null;
  call_at?: string;
  caller_name?: string;
  lead_id?: number | null;
}

type DetailTab = "overview" | "calls" | "activity" | "details";
type ActivityFilter = "all" | "call" | "whatsapp" | "note" | "system";

const DEFAULT_STAGES = ["New", "Contacted", "Interested", "Follow-up", "Converted", "Unreachable"];

export function LeadDetailScreen({ route }: any) {
  const { leadId } = route.params;
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const {
    schemaFields: wsSchemaFields,
    stages: wsStages,
    dispositions: wsDispositions,
    syncVersion,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [lead, setLead] = useState<MobileLead | null>(null);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [calls, setCalls] = useState<CallLogItem[]>([]);
  const [unlinkedCalls, setUnlinkedCalls] = useState<CallLogItem[]>([]);
  const [showOtherPhones, setShowOtherPhones] = useState(false);
  const [stages, setStages] = useState<string[]>(wsStages.length > 0 ? wsStages : DEFAULT_STAGES);
  const [dispositions, setDispositions] = useState<any[]>(wsDispositions);
  const [schemaFields, setSchemaFields] = useState<{ key: string; label: string }[]>([]);
  const [callVerified, setCallVerified] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Notes & Tags
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);

  // Activity filter
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");

  // Inline custom field edit
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");

  // Rapid Logger & WhatsApp
  const [isRapidLoggerOpen, setIsRapidLoggerOpen] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);

  const { startCall } = useCallTracker((_id, _name, durationSec, meta) => {
    setCallDuration(durationSec);
    setCallVerified(Boolean(meta?.verifiedFromCallLog));
    setIsRapidLoggerOpen(true);
  });

  useEffect(() => {
    if (wsStages.length > 0) setStages(wsStages);
  }, [wsStages]);

  useEffect(() => {
    if (wsDispositions.length > 0) setDispositions(wsDispositions);
  }, [wsDispositions]);

  useEffect(() => {
    if (wsSchemaFields.length > 0) {
      setSchemaFields(wsSchemaFields.map((f) => ({ key: f.key_name, label: f.display_label })));
    }
  }, [wsSchemaFields]);

  const fetchLeadDetails = useCallback(async (isPull = false) => {
    try {
      if (!isPull && !lead) setLoading(true);
      const bundleRes = await MobileApiClient.fetchJson<any>(`/api/leads/${leadId}/full`);
      if (bundleRes.data?.lead) {
        const b = bundleRes.data;
        setLead(b.lead);
        const leadTags = b.lead.tags || b.tags;
        if (Array.isArray(leadTags)) setTags(leadTags);
        if (Array.isArray(b.activities)) setActivities(b.activities);
        if (Array.isArray(b.calls)) {
          setCalls(
            b.calls.map((c: any) => ({
              ...c,
              phone_number: c.contact_number || c.phone_number,
              call_at: c.call_time_ist || c.call_timestamp || c.call_at,
            }))
          );
        }
      }
      // Check unlinked calls silently for link action
      MobileApiClient.fetchJson<{ calls?: CallLogItem[]; unlinked?: CallLogItem[] }>(
        `/api/leads/${leadId}/calls?include_unlinked=1`
      ).then(({ data }) => {
        if (data && Array.isArray(data.unlinked)) setUnlinkedCalls(data.unlinked);
      }).catch(() => {});
    } catch {
      Alert.alert("Error", "Could not load lead profile");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [leadId]);

  useEffect(() => {
    fetchLeadDetails();
  }, [fetchLeadDetails, syncVersion]);

  const handleStageChange = async (newStage: string) => {
    if (!lead || lead.status === newStage) return;
    const prevStage = lead.status;
    setLead({ ...lead, status: newStage });
    const { error } = await MobileApiClient.fetchJson(`/api/leads/${lead.id}/field`, {
      method: "PATCH",
      body: JSON.stringify({ field: "status", value: newStage }),
    });
    if (error) {
      setLead({ ...lead, status: prevStage });
      Alert.alert("Update Failed", error.message);
    } else {
      fetchLeadDetails(true);
    }
  };

  const handleAddNote = async () => {
    if (!lead || !noteInput.trim()) return;
    setSavingNote(true);
    try {
      const { error } = await MobileApiClient.fetchJson(`/api/leads/${lead.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ note: noteInput.trim() }),
      });
      if (error) {
        Alert.alert("Error", error.message);
      } else {
        setNoteInput("");
        fetchLeadDetails(true);
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddTag = async () => {
    if (!lead || !tagInput.trim()) return;
    const tag = tagInput.trim();
    const { error } = await MobileApiClient.fetchJson(`/api/leads/${lead.id}/tags`, {
      method: "POST",
      body: JSON.stringify({ tag }),
    });
    if (!error) {
      setTagInput("");
      setTags((prev) => Array.from(new Set([...prev, tag])));
    }
  };

  const handleRemoveTag = async (tag: string) => {
    if (!lead) return;
    const { error } = await MobileApiClient.fetchJson(
      `/api/leads/${lead.id}/tags?tag=${encodeURIComponent(tag)}`,
      { method: "DELETE" }
    );
    if (!error) {
      setTags((prev) => prev.filter((t) => t !== tag));
    }
  };

  const handleLinkCall = async (callLogId: number) => {
    if (!lead) return;
    const { error } = await MobileApiClient.fetchJson(`/api/leads/${lead.id}/calls`, {
      method: "POST",
      body: JSON.stringify({ action: "link", call_log_id: callLogId }),
    });
    if (error) {
      Alert.alert("Link Failed", error.message);
    } else {
      fetchLeadDetails(true);
      setShowOtherPhones(false);
    }
  };

  const handleSaveCustomField = async (fieldKey: string) => {
    if (!lead) return;
    const { error } = await MobileApiClient.fetchJson(`/api/leads/${lead.id}/field`, {
      method: "PATCH",
      body: JSON.stringify({ field: fieldKey, value: editingValue }),
    });
    if (error) {
      Alert.alert("Update Failed", error.message);
    } else {
      setEditingField(null);
      fetchLeadDetails(true);
    }
  };

  const filteredActivities = useMemo(() => {
    if (activityFilter === "all") return activities;
    return activities.filter((a) => {
      const t = (a.type || a.title || "").toLowerCase();
      if (activityFilter === "call") return t.includes("call") || t.includes("disposition");
      if (activityFilter === "whatsapp") return t.includes("whatsapp") || t.includes("wa");
      if (activityFilter === "note") return t.includes("note");
      return !t.includes("call") && !t.includes("whatsapp") && !t.includes("note");
    });
  }, [activities, activityFilter]);

  const detailEntries = useMemo(() => {
    const raw = lead?.raw_attributes || {};
    const labelMap = new Map(schemaFields.map((f) => [f.key, f.label]));
    const keys = Array.from(new Set([...schemaFields.map((f) => f.key), ...Object.keys(raw)]));
    return keys.map((key) => ({
      key,
      label: labelMap.get(key) || key.replace(/_/g, " "),
      value: raw[key] !== undefined && raw[key] !== null ? String(raw[key]) : "",
    }));
  }, [lead?.raw_attributes, schemaFields]);

  const formatDuration = (secs?: number) => {
    const s = secs || 0;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
  };

  if (loading && !lead) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading profile...</Text>
      </View>
    );
  }

  if (!lead) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorText, { color: colors.danger }]}>Lead not found</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + 32, 40) }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchLeadDetails(true);
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* HERO PROFILE CARD */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.heroHeader}>
            <View style={[styles.avatar, { backgroundColor: colors.primaryMuted }]}>
              <Text style={[styles.avatarText, { color: colors.primaryLight }]}>
                {(lead.name || "L").charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.leadName, { color: colors.textPrimary }]}>
                {lead.name || "Unnamed Lead"}
              </Text>
              <Text style={[styles.leadMeta, { color: colors.textMuted }]}>
                {lead.lead_code}
                {lead.campaign_name ? ` · ${lead.campaign_name}` : ""}
              </Text>
            </View>
            {typeof lead.score === "number" && (
              <View style={[styles.scoreBadge, { backgroundColor: colors.warningMuted }]}>
                <Flame size={15} color={colors.warning} />
                <Text style={[styles.scoreBadgeText, { color: colors.warning }]}>
                  {lead.score} pts
                </Text>
              </View>
            )}
          </View>

          {lead.email ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(`mailto:${lead.email}`)}
              style={styles.emailRow}
            >
              <Mail size={16} color={colors.textMuted} />
              <Text style={[styles.emailText, { color: colors.textSecondary }]}>{lead.email}</Text>
            </TouchableOpacity>
          ) : null}

          {/* Primary Action Bar */}
          <View style={styles.actionRow}>
            {lead.phone ? (
              <>
                <TouchableOpacity
                  onPress={() => startCall(lead.id, lead.name, lead.phone)}
                  style={[styles.primaryActionBtn, { backgroundColor: colors.success }]}
                >
                  <PhoneCall size={18} color="#ffffff" />
                  <Text style={styles.primaryActionText}>Call</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setIsWhatsAppOpen(true)}
                  style={[
                    styles.secondaryActionBtn,
                    { backgroundColor: colors.successMuted, borderColor: colors.success + "44" },
                  ]}
                >
                  <MessageSquare size={18} color={colors.success} />
                  <Text style={[styles.secondaryActionText, { color: colors.success }]}>
                    WhatsApp
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            <TouchableOpacity
              onPress={() => {
                setCallDuration(0);
                setIsRapidLoggerOpen(true);
              }}
              style={[
                styles.secondaryActionBtn,
                { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" },
              ]}
            >
              <FileCheck2 size={18} color={colors.primaryLight} />
              <Text style={[styles.secondaryActionText, { color: colors.primaryLight }]}>
                Log Outcome
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 4 INNER TABS */}
        <View style={[styles.tabBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "calls", label: `Calls (${calls.length})` },
              { id: "activity", label: `Activity (${activities.length})` },
              { id: "details", label: "Details" },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => setActiveTab(t.id)}
                style={[
                  styles.tabBtn,
                  active && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    { color: active ? "#ffffff" : colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <View style={styles.tabSection}>
            {/* Dynamic Stage Switcher */}
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Pipeline Stage</Text>
              <View style={styles.chipsWrap}>
                {stages.map((st) => {
                  const active = lead.status === st;
                  return (
                    <TouchableOpacity
                      key={st}
                      onPress={() => handleStageChange(st)}
                      style={[
                        styles.stageChip,
                        {
                          backgroundColor: active ? colors.primaryMuted : colors.background,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stageChipText,
                          { color: active ? colors.primaryLight : colors.textSecondary },
                        ]}
                      >
                        {st}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {lead.disposition_name ? (
                <View style={[styles.infoStrip, { backgroundColor: colors.cardMuted }]}>
                  <Text style={[styles.infoStripLabel, { color: colors.textMuted }]}>
                    Last Outcome:
                  </Text>
                  <Text style={[styles.infoStripValue, { color: colors.textPrimary }]}>
                    {lead.disposition_name}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Quick Note */}
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Add Note</Text>
              <View style={styles.noteRow}>
                <TextInput
                  value={noteInput}
                  onChangeText={setNoteInput}
                  placeholder="Write a quick call or follow-up note..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  style={[
                    styles.noteInput,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleAddNote}
                  disabled={savingNote || !noteInput.trim()}
                  style={[
                    styles.sendBtn,
                    {
                      backgroundColor: noteInput.trim() ? colors.primary : colors.cardMuted,
                    },
                  ]}
                >
                  {savingNote ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Send size={20} color={noteInput.trim() ? "#ffffff" : colors.textMuted} />
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Tags */}
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Tags</Text>
              <View style={styles.chipsWrap}>
                {tags.map((t) => (
                  <View
                    key={t}
                    style={[
                      styles.tagPill,
                      { backgroundColor: colors.primaryMuted, borderColor: colors.primary + "44" },
                    ]}
                  >
                    <Text style={[styles.tagText, { color: colors.primaryLight }]}>{t}</Text>
                    <TouchableOpacity onPress={() => handleRemoveTag(t)} hitSlop={Touch.hitSlop}>
                      <X size={14} color={colors.primaryLight} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
              <View style={styles.tagAddRow}>
                <TextInput
                  value={tagInput}
                  onChangeText={setTagInput}
                  placeholder="Add a tag..."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.tagInput,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleAddTag}
                  style={[styles.tagAddBtn, { backgroundColor: colors.cardMuted }]}
                >
                  <Plus size={20} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* TAB 2: CALLS */}
        {activeTab === "calls" && (
          <View style={styles.tabSection}>
            <View style={styles.callsHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Synced Calls ({calls.length})
              </Text>
              {unlinkedCalls.length > 0 && (
                <TouchableOpacity
                  onPress={() => setShowOtherPhones((v) => !v)}
                  style={[styles.otherPhoneBtn, { backgroundColor: colors.primaryMuted }]}
                >
                  <Link2 size={15} color={colors.primaryLight} />
                  <Text style={[styles.otherPhoneText, { color: colors.primaryLight }]}>
                    Other Phone ({unlinkedCalls.length})
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {showOtherPhones && unlinkedCalls.length > 0 && (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.primary }]}>
                <Text style={[styles.subHeading, { color: colors.textPrimary }]}>
                  Unlinked Calls (Last 24h)
                </Text>
                {unlinkedCalls.map((uc) => (
                  <View
                    key={uc.id}
                    style={[styles.callRow, { borderBottomColor: colors.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.callNumber, { color: colors.textPrimary }]}>
                        {uc.phone_number}
                      </Text>
                      <Text style={[styles.callMeta, { color: colors.textMuted }]}>
                        {uc.call_type} · {formatDuration(uc.duration_sec)} · {uc.call_at}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleLinkCall(uc.id)}
                      style={[styles.linkBtn, { backgroundColor: colors.primary }]}
                    >
                      <Text style={styles.linkBtnText}>Link</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {calls.length === 0 ? (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No synced call logs for this lead yet.
                </Text>
              </View>
            ) : (
              calls.map((c) => {
                const cType = (c.call_type || "outgoing").toLowerCase();
                const isMissed = cType.includes("missed") || cType.includes("reject");
                const isInbound = cType.includes("in");
                return (
                  <View
                    key={c.id}
                    style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <View style={styles.callItemTop}>
                      <View style={styles.callTypeRow}>
                        {isMissed ? (
                          <PhoneMissed size={18} color={colors.danger} />
                        ) : isInbound ? (
                          <PhoneIncoming size={18} color={colors.info} />
                        ) : (
                          <PhoneOutgoing size={18} color={colors.success} />
                        )}
                        <Text style={[styles.callTypeLabel, { color: colors.textPrimary }]}>
                          {c.call_type || "Outgoing"}
                        </Text>
                      </View>
                      <Text style={[styles.callDuration, { color: colors.textSecondary }]}>
                        Talk {formatDuration(c.duration_sec)}
                        {c.ring_sec ? ` · Ring ${c.ring_sec}s` : ""}
                      </Text>
                    </View>
                    <Text style={[styles.callMeta, { color: colors.textMuted }]}>
                      {c.caller_name ? `${c.caller_name} · ` : ""}
                      {c.call_at}
                    </Text>
                    {c.recording_url ? (
                      <AudioPlayerCard recordingUrl={c.recording_url} compact />
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* TAB 3: ACTIVITY */}
        {activeTab === "activity" && (
          <View style={styles.tabSection}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterPillsRow}
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "call", label: "Calls" },
                  { id: "whatsapp", label: "WhatsApp" },
                  { id: "note", label: "Notes" },
                  { id: "system", label: "Updates" },
                ] as const
              ).map((f) => {
                const active = activityFilter === f.id;
                return (
                  <TouchableOpacity
                    key={f.id}
                    onPress={() => setActivityFilter(f.id)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? colors.primary : colors.card,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        { color: active ? "#ffffff" : colors.textSecondary },
                      ]}
                    >
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredActivities.length === 0 ? (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No activity recorded for this filter.
                </Text>
              </View>
            ) : (
              filteredActivities.map((act) => (
                <View
                  key={act.id}
                  style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={styles.actHeader}>
                    <History size={16} color={colors.primaryLight} />
                    <Text style={[styles.actTitle, { color: colors.textPrimary }]}>{act.title}</Text>
                  </View>
                  {act.description ? (
                    <Text style={[styles.actDesc, { color: colors.textSecondary }]}>
                      {act.description}
                    </Text>
                  ) : null}
                  <Text style={[styles.actMeta, { color: colors.textMuted }]}>
                    {act.performed_by_name || "System"} · {act.created_at}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {/* TAB 4: DETAILS (DYNAMIC CUSTOM FIELDS) */}
        {activeTab === "details" && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Dynamic Fields</Text>
            {wsSchemaFields.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                No custom fields configured.
              </Text>
            ) : (
              wsSchemaFields.map((field) => {
                const rawAttrs =
                  lead.raw_attributes && typeof lead.raw_attributes === "object"
                    ? lead.raw_attributes
                    : {};
                const currentVal = rawAttrs[field.key_name] ?? (lead as any)[field.key_name];
                return (
                  <DynamicFieldRenderer
                    key={field.key_name}
                    field={field}
                    value={currentVal}
                    mode="inline-edit"
                    onSave={async (nextVal) => {
                      const { error } = await MobileApiClient.fetchJson(`/api/leads/${lead.id}/field`, {
                        method: "PATCH",
                        body: JSON.stringify({ field: field.key_name, value: nextVal }),
                      });
                      if (error) {
                        Alert.alert("Update Failed", error.message);
                      } else {
                        fetchLeadDetails(true);
                      }
                    }}
                  />
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      <RapidLoggerModal
        visible={isRapidLoggerOpen}
        leadId={lead.id}
        studentName={lead.name}
        dispositions={dispositions}
        initialDurationSeconds={callDuration}
        verifiedFromCallLog={callVerified}
        onClose={() => setIsRapidLoggerOpen(false)}
        onSuccess={() => fetchLeadDetails(true)}
      />

      <WhatsAppChatModal
        visible={isWhatsAppOpen}
        leadId={lead.id}
        leadName={lead.name}
        onClose={() => setIsWhatsAppOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12 },
  loadingText: { fontSize: Typography.body },
  errorText: { fontSize: Typography.title, fontWeight: "700" },
  content: { padding: Spacing.lg, gap: Spacing.md },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  heroHeader: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: Typography.h2, fontWeight: "800" },
  leadName: { fontSize: Typography.h2, fontWeight: "800" },
  leadMeta: { fontSize: Typography.caption, marginTop: 2 },
  scoreBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  scoreBadgeText: { fontSize: Typography.caption, fontWeight: "800" },
  emailRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  emailText: { fontSize: Typography.label },
  actionRow: { flexDirection: "row", gap: 8 },
  primaryActionBtn: {
    flex: 1,
    minHeight: Touch.ctaHeight,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryActionText: { color: "#ffffff", fontSize: Typography.body, fontWeight: "700" },
  secondaryActionBtn: {
    flex: 1,
    minHeight: Touch.ctaHeight,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secondaryActionText: { fontSize: Typography.label, fontWeight: "700" },
  tabBar: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  tabBtnText: { fontSize: Typography.caption, fontWeight: "700" },
  tabSection: { gap: Spacing.md },
  sectionTitle: { fontSize: Typography.title, fontWeight: "700" },
  subHeading: { fontSize: Typography.body, fontWeight: "700" },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stageChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 42,
    justifyContent: "center",
  },
  stageChipText: { fontSize: Typography.label, fontWeight: "600" },
  infoStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: Spacing.md,
    borderRadius: 10,
  },
  infoStripLabel: { fontSize: Typography.label, fontWeight: "600" },
  infoStripValue: { fontSize: Typography.label, fontWeight: "700" },
  noteRow: { flexDirection: "row", gap: 10, alignItems: "flex-end" },
  noteInput: {
    flex: 1,
    minHeight: 54,
    maxHeight: 120,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: Typography.body,
  },
  sendBtn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tagPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  tagText: { fontSize: Typography.label, fontWeight: "600" },
  tagAddRow: { flexDirection: "row", gap: 8 },
  tagInput: {
    flex: 1,
    height: Touch.minHeight,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: Typography.body,
  },
  tagAddBtn: {
    width: Touch.minHeight,
    height: Touch.minHeight,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  callsHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  otherPhoneBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  otherPhoneText: { fontSize: Typography.caption, fontWeight: "700" },
  callRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  callNumber: { fontSize: Typography.body, fontWeight: "700" },
  callMeta: { fontSize: Typography.caption },
  linkBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: 38,
    justifyContent: "center",
  },
  linkBtnText: { color: "#ffffff", fontSize: Typography.caption, fontWeight: "700" },
  callItemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  callTypeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  callTypeLabel: { fontSize: Typography.body, fontWeight: "700" },
  callDuration: { fontSize: Typography.label, fontWeight: "600" },
  playRecBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 44,
    borderRadius: 10,
  },
  playRecText: { fontSize: Typography.label, fontWeight: "700" },
  filterPillsRow: { gap: 8, paddingVertical: 2 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    minHeight: 40,
    justifyContent: "center",
  },
  filterPillText: { fontSize: Typography.label, fontWeight: "600" },
  actHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  actTitle: { fontSize: Typography.body, fontWeight: "700", flex: 1 },
  actDesc: { fontSize: Typography.label, lineHeight: 22 },
  actMeta: { fontSize: Typography.caption },
  emptyText: { fontSize: Typography.body, textAlign: "center", paddingVertical: 12 },
  detailRow: { paddingVertical: 12, borderBottomWidth: 1, gap: 6 },
  detailLabel: { fontSize: Typography.caption, fontWeight: "700", textTransform: "uppercase" },
  detailValueRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  detailValue: { fontSize: Typography.body, fontWeight: "600", flex: 1 },
  editFieldRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  editFieldInput: {
    flex: 1,
    height: Touch.minHeight,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: Typography.body,
  },
  iconSaveBtn: {
    width: Touch.minHeight,
    height: Touch.minHeight,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
});
