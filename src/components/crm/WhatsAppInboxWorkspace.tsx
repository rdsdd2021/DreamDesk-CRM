"use client";

import { appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useCallback, useEffect, useState } from "react";
import { useRealtimeEvent } from "@/hooks/useRealtimeEvent";
import {
  AiSettings,
  User,
  WhatsAppAiAssistResult,
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppSettings,
  WhatsAppTemplate,
} from "@/types/crm";
import { WhatsAppTemplateStudio } from "@/components/crm/WhatsAppTemplateStudio";
import { WhatsAppAiCopilotPanel } from "@/components/crm/WhatsAppAiCopilotPanel";
import { MetaWabaSetupWizard } from "@/components/crm/MetaWabaSetupWizard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { WhatsAppTemplateBubblePreview } from "@/components/crm/WhatsAppTemplateBubblePreview";
import { prepareMediaForWhatsapp } from "@/lib/utils/imageCompress";
import {
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";

function parseWaTimestamp(val?: string | number | null): Date {
  if (val === null || val === undefined || val === "") return new Date(NaN);
  if (typeof val === "number") {
    return new Date(val < 1e12 ? val * 1000 : val);
  }
  const s = String(val).trim();
  if (/^\d{9,11}$/.test(s)) return new Date(Number(s) * 1000);
  if (/^\d{12,14}$/.test(s)) return new Date(Number(s));
  return new Date(s);
}

function resolveMediaSrc(url?: string | null): string | undefined {
  if (!url) return undefined;
  return url;
}

interface WhatsAppInboxWorkspaceProps {
  currentUser: User | null;
  users: User[];
  onShowToast?: (text: string, type: "success" | "error") => void;
  onOpenLeadById?: (leadId: number) => void;
  mode?: "inbox" | "setup";
  onOpenSetup?: () => void;
}

export function WhatsAppInboxWorkspace({
  currentUser,
  users,
  onShowToast,
  onOpenLeadById,
  mode = "inbox",
  onOpenSetup,
}: WhatsAppInboxWorkspaceProps) {
  const isAdmin = currentUser?.role === "admin";
  const canManageTemplates = ["admin", "team_lead"].includes(currentUser?.role || "");
  const [activeTab, setActiveTab] = useState<"inbox" | "templates" | "setup">(
    mode === "setup" ? "setup" : "inbox"
  );
  const [mobilePane, setMobilePane] = useState<"list" | "chat">("list");

  // Inbox state
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([]);
  const [convFilter, setConvFilter] = useState<"all" | "unread" | "open" | "resolved">("all");
  const [search, setSearch] = useState("");
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [syncingHistory, setSyncingHistory] = useState(false);
  const [selectedConvId, setSelectedConvId] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const saved = localStorage.getItem("dreamdesk_wa_selected_conv");
      const n = saved ? Number(saved) : NaN;
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  });
  const [activeConv, setActiveConv] = useState<WhatsAppConversation | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // Composer & Rich Template state
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsAppTemplate | null>(null);
  const [templateVarValues, setTemplateVarValues] = useState<Record<string, string>>({});
  const [attachedMedia, setAttachedMedia] = useState<{
    type: "image" | "document" | "video" | "audio";
    id?: string;
    url?: string;
    name: string;
  } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // WhatsApp Settings state (Direct Meta Cloud API or Evolution API)
  const [settings, setSettings] = useState<WhatsAppSettings>({
    provider: "meta_direct",
    phone_number_id: "",
    business_account_id: "",
    meta_access_token: "",
    webhook_secret: "",
    display_phone_number: "",
    evolution_api_url: "http://evolution-api:8080",
    evolution_api_key: "",
    evolution_instance: "dreamdesk",
    is_connected: false,
    session_logging_enabled: true,
    session_timeout_minutes: 180,
    ai_auto_summarize_on_end: true,
    ai_auto_apply_disposition: false,
    ai_recalculate_score: true,
  });
  const [showMetaGuide, setShowMetaGuide] = useState(false);
  const [evoQrBase64, setEvoQrBase64] = useState<string | null>(null);
  const [evoState, setEvoState] = useState<string>("");
  const [loadingQr, setLoadingQr] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [endingSession, setEndingSession] = useState(false);

  // AI Copilot & Knowledge Base state
  const [aiAssist, setAiAssist] = useState<WhatsAppAiAssistResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettings>({
    provider: "gemini",
    gemini_api_key: "",
    model: "gemini-2.5-flash",
    tone: "Warm, helpful, concise admissions counselor",
    knowledge_base: "",
    guardrails: "",
    is_enabled: true,
  });
  const [savingAiSettings, setSavingAiSettings] = useState(false);
  const [testingAiConn, setTestingAiConn] = useState(false);
  const messagesEndRef = React.useRef<HTMLDivElement>(null);
  const lastScrolledKeyRef = React.useRef<string>("");

  useEffect(() => {
    const lastId = messages.length > 0 ? messages[messages.length - 1]?.id : "empty";
    const scrollKey = `${selectedConvId || "none"}:${lastId}`;
    if (scrollKey !== lastScrolledKeyRef.current) {
      lastScrolledKeyRef.current = scrollKey;
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, selectedConvId]);

  const loadConversations = useCallback(async () => {
    try {
      const sp = new URLSearchParams();
      sp.set("filter", convFilter);
      if (search.trim()) sp.set("search", search.trim());
      const res = await fetch(`/api/whatsapp/conversations?${sp.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setConversations(data.conversations || []);
      }
    } finally {
      setLoadingConvs(false);
    }
  }, [convFilter, search]);

  const loadThread = useCallback(async (convId: number, silent = false) => {
    if (!silent) setLoadingMsgs(true);
    try {
      const res = await fetch(`/api/whatsapp/conversations/${convId}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const nextConv = data.conversation || null;
        const nextMsgs: WhatsAppMessage[] = data.messages || [];
        setActiveConv((prev) =>
          prev &&
          nextConv &&
          prev.id === nextConv.id &&
          prev.last_inbound_at === nextConv.last_inbound_at &&
          prev.status === nextConv.status &&
          prev.assigned_to === nextConv.assigned_to &&
          prev.lead_id === nextConv.lead_id
            ? prev
            : nextConv
        );
        setMessages((prev) => {
          if (
            prev.length === nextMsgs.length &&
            prev.every(
              (m, i) =>
                m.id === nextMsgs[i]?.id &&
                m.status === nextMsgs[i]?.status &&
                m.error_message === nextMsgs[i]?.error_message
            )
          ) {
            return prev;
          }
          return nextMsgs;
        });
        setConversations((prev) => {
          const target = prev.find((c) => c.id === convId);
          if (!target || target.unread_count === 0) return prev;
          return prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c));
        });
      }
    } finally {
      if (!silent) setLoadingMsgs(false);
    }
  }, []);

  const loadSettingsAndTemplates = useCallback(async () => {
    try {
      const [tplRes, setRes, aiRes] = await Promise.all([
        fetch("/api/whatsapp/templates?approved=1", { cache: "no-store" }),
        canManageTemplates
          ? fetch("/api/whatsapp/settings", { cache: "no-store" })
          : Promise.resolve(null),
        canManageTemplates
          ? fetch("/api/whatsapp/ai-settings", { cache: "no-store" })
          : Promise.resolve(null),
      ]);
      if (tplRes.ok) {
        const tData = await tplRes.json();
        setTemplates(tData.templates || []);
      }
      if (setRes && setRes.ok) {
        const sData = await setRes.json();
        if (sData?.settings) {
          setSettings(sData.settings);
        }
      }
      if (aiRes && aiRes.ok) {
        const aData = await aiRes.json();
        if (aData?.settings) setAiSettings(aData.settings);
      }
    } catch {
      // ignore
    }
  }, [canManageTemplates]);

  useEffect(() => {
    loadConversations();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadConversations();
      }
    }, 20000);
    return () => {
      clearInterval(timer);
    };
  }, [loadConversations]);

  useEffect(() => {
    loadSettingsAndTemplates();
  }, [loadSettingsAndTemplates]);

  useEffect(() => {
    try {
      if (selectedConvId) {
        localStorage.setItem("dreamdesk_wa_selected_conv", String(selectedConvId));
      } else {
        localStorage.removeItem("dreamdesk_wa_selected_conv");
      }
    } catch {
      // ignore
    }
  }, [selectedConvId]);

  useEffect(() => {
    if (!selectedConvId) return;
    loadThread(selectedConvId, false);
    setSelectedTemplate(null);
    setAttachedMedia(null);
    setShowAiPanel(false);
    setAiAssist(null);
    setAiError(null);
    const threadTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadThread(selectedConvId, true);
      }
    }, 20000);
    return () => {
      clearInterval(threadTimer);
    };
  }, [selectedConvId, loadThread]);

  useRealtimeEvent(
    "whatsapp_updated",
    (evt) => {
      loadConversations();
      if (selectedConvId && (!evt.entityId || Number(evt.entityId) === selectedConvId)) {
        loadThread(selectedConvId, true);
      }
    },
    { debounceMs: 150 }
  );

  useRealtimeEvent(
    "lead_updated",
    () => {
      loadConversations();
      if (selectedConvId) {
        loadThread(selectedConvId, true);
      }
    },
    { debounceMs: 400 }
  );

  const handleSyncHistory = async () => {
    setSyncingHistory(true);
    try {
      const res = await fetch("/api/whatsapp/history/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "History sync failed");
      onShowToast?.(
        `Synced ${data.conversationsSynced || 0} conversation(s) & ${data.messagesSynced || 0} message(s)`,
        "success"
      );
      await loadConversations();
      if (selectedConvId) await loadThread(selectedConvId, true);
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to sync WhatsApp chat history", "error");
    } finally {
      setSyncingHistory(false);
    }
  };

  const handleUploadMedia = async (rawFile: File) => {
    setUploadingMedia(true);
    try {
      const { file, compressed } = await prepareMediaForWhatsapp(rawFile);
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/whatsapp/media", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      const type: "image" | "video" | "audio" | "document" = file.type.startsWith("image/")
        ? "image"
        : file.type.startsWith("video/")
        ? "video"
        : file.type.startsWith("audio/")
        ? "audio"
        : "document";
      setAttachedMedia({
        type,
        id: data.id,
        url: data.url || (data.id ? `/api/whatsapp/media?id=${encodeURIComponent(data.id)}` : undefined),
        name: file.name,
      });
      onShowToast?.(
        compressed
          ? `Compressed & attached ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`
          : `Attached ${file.name}`,
        "success"
      );
    } catch (err: any) {
      onShowToast?.(err?.message || "Media upload failed", "error");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSelectTemplate = (tpl: WhatsAppTemplate) => {
    setSelectedTemplate(tpl);
    const defaults: Record<string, string> = {};
    const vars = tpl.variables || [];
    for (const v of vars) {
      const k = v.name.toLowerCase();
      if (k.includes("name") && !k.includes("counselor")) {
        defaults[v.name] = activeConv?.contact_name || activeConv?.lead_name || "Student";
      } else if (k.includes("counselor")) {
        defaults[v.name] = currentUser?.name || "Counselor";
      } else if (k.includes("code") || k.includes("id")) {
        defaults[v.name] = activeConv?.lead_code || "";
      } else {
        defaults[v.name] = v.example || "";
      }
    }
    setTemplateVarValues(defaults);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;

    setSending(true);
    try {
      let payload: any;
      if (selectedTemplate) {
        let renderedBody = selectedTemplate.template_body;
        const vars = (selectedTemplate.variables || []).map((v) => {
          const val = templateVarValues[v.name] || "";
          renderedBody = renderedBody.split(`{{${v.name}}}`).join(val);
          return { name: v.name, value: val };
        });
        payload = {
          conversation_id: activeConv.id,
          lead_id: activeConv.lead_id || undefined,
          message_type: "template",
          template_name: selectedTemplate.name,
          language_code: selectedTemplate.language || "en_US",
          parameter_format: selectedTemplate.parameter_format || "NAMED",
          template_variables: vars,
          header_media_type: selectedTemplate.header_type,
          media_id: attachedMedia?.id,
          media_url: attachedMedia?.url,
          body: renderedBody,
        };
      } else if (attachedMedia) {
        payload = {
          conversation_id: activeConv.id,
          lead_id: activeConv.lead_id || undefined,
          message_type: attachedMedia.type,
          media_id: attachedMedia.id,
          media_url: attachedMedia.url,
          body: replyText.trim(),
        };
      } else {
        if (!replyText.trim()) return;
        payload = {
          conversation_id: activeConv.id,
          lead_id: activeConv.lead_id || undefined,
          message_type: "text",
          body: replyText.trim(),
        };
      }

      // Optimistic instant message bubble
      const tempId = -Date.now();
      const optimisticMsg: WhatsAppMessage = {
        id: tempId,
        conversation_id: activeConv.id,
        lead_id: activeConv.lead_id || null,
        direction: "outbound",
        message_type: payload.message_type || "text",
        body: payload.body,
        template_name: payload.template_name || null,
        media_url: payload.media_url || null,
        status: "sending" as any,
        sent_by_name: currentUser?.name || "You",
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticMsg]);
      setReplyText("");
      setSelectedTemplate(null);
      setAttachedMedia(null);

      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, status: "failed" } : m)));
        throw new Error(data.error || "Failed to send message");
      }

      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === tempId ? data.message : m)));
      }
      loadConversations();
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to send WhatsApp message", "error");
    } finally {
      setSending(false);
    }
  };

  const handleToggleConvStatus = async () => {
    if (!activeConv) return;
    const next = activeConv.status === "resolved" ? "open" : "resolved";
    const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      setActiveConv((prev) => (prev ? { ...prev, status: next } : prev));
      setConversations((prev) => prev.map((c) => (c.id === activeConv.id ? { ...c, status: next } : c)));
      onShowToast?.(`Conversation marked ${next}`, "success");
    }
  };

  const handleEndSession = async () => {
    if (!activeConv) return;
    setEndingSession(true);
    try {
      const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}/end-session`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to finish & summarize session");
      onShowToast?.(
        data.summary
          ? `Session finished & summarized: ${String(data.summary).slice(0, 90)}`
          : data.message || "WhatsApp session finished & summarized",
        "success"
      );
      await Promise.all([loadConversations(), loadThread(activeConv.id, true)]);
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to finish & summarize session", "error");
    } finally {
      setEndingSession(false);
    }
  };

  const handleAssignConv = async (userId: string) => {
    if (!activeConv) return;
    const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assigned_to: userId || null }),
    });
    if (res.ok) {
      setActiveConv((prev) => (prev ? { ...prev, assigned_to: userId || null } : prev));
      loadConversations();
      onShowToast?.("Conversation assignment updated", "success");
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save WhatsApp settings");
      if (data.settings) {
        setSettings(data.settings);
      }
      onShowToast?.("WhatsApp provider settings saved", "success");
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to save settings", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConnectEvolutionQr = async () => {
    setLoadingQr(true);
    try {
      await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, provider: "evolution" }),
      });
      const res = await fetch("/api/whatsapp/evolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evolution_api_url: settings.evolution_api_url,
          evolution_api_key: settings.evolution_api_key,
          evolution_instance: settings.evolution_instance,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate QR");
      setEvoQrBase64(data.qrBase64 || null);
      setEvoState(data.state || "");
      if (data.state === "open") {
        setSettings((prev) => ({ ...prev, is_connected: true }));
        setEvoQrBase64(null);
      }
      onShowToast?.(data.message || "Evolution QR ready", "success");
    } catch (err: any) {
      onShowToast?.(err?.message || "Evolution QR failed", "error");
    } finally {
      setLoadingQr(false);
    }
  };

  const handleAskAi = async () => {
    if (!activeConv) return;
    const lastIn =
      activeConv.last_inbound_at ||
      messages.filter((m) => m.direction === "inbound").slice(-1)[0]?.created_at;
    const is24hOpen = Boolean(
      lastIn && Date.now() - parseWaTimestamp(lastIn).getTime() < 24 * 60 * 60 * 1000
    );
    setShowAiPanel(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/whatsapp/ai-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeConv.id,
          lead_id: activeConv.lead_id || undefined,
          is_24h_open: is24hOpen,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI Copilot failed");
      setAiAssist(data.assist);
    } catch (err: any) {
      setAiError(err?.message || "Failed to generate AI suggestions");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAiSettings(true);
    try {
      const res = await fetch("/api/whatsapp/ai-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(aiSettings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save AI settings");
      if (data.settings) setAiSettings(data.settings);
      onShowToast?.("Gemini AI Copilot settings saved", "success");
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to save AI settings", "error");
    } finally {
      setSavingAiSettings(false);
    }
  };

  const handleTestAiConnection = async () => {
    setTestingAiConn(true);
    try {
      const res = await fetch("/api/whatsapp/ai-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          gemini_api_key: aiSettings.gemini_api_key,
          model: aiSettings.model,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gemini connection test failed");
      onShowToast?.(data.message || "Gemini connected!", "success");
    } catch (err: any) {
      onShowToast?.(err?.message || "Gemini test failed", "error");
    } finally {
      setTestingAiConn(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    try {
      await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, provider: settings.provider || "meta_direct" }),
      });
      const res = await fetch("/api/whatsapp/settings", { method: "PUT" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Connection test failed");
      onShowToast?.(data.message || "Connected to Evolution API!", "success");
      loadSettingsAndTemplates();
    } catch (err: any) {
      onShowToast?.(err?.message || "Connection test failed", "error");
    } finally {
      setTestingConn(false);
    }
  };

  const webhookUrl =
    typeof window !== "undefined" ? `${window.location.origin}/api/whatsapp/webhook` : "/api/whatsapp/webhook";

  return (
    <div
      className={
        mode === "setup"
          ? "space-y-4"
          : activeTab === "inbox"
          ? "h-full flex flex-col bg-card overflow-hidden"
          : "p-4 sm:p-6 max-w-7xl mx-auto space-y-4 overflow-y-auto h-full"
      }
    >
      {/* Top Sub-Navigation (hidden when rendered inside Settings → WhatsApp Setup) */}
      {mode !== "setup" && (
      <div
        className={
          activeTab === "inbox"
            ? "flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border/70 bg-card shrink-0"
            : "flex flex-wrap items-center justify-between gap-3"
        }
      >
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-muted text-muted-foreground border border-border/80 flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-bold text-foreground">
              {settings.provider === "evolution"
                ? "WhatsApp Inbox (Evolution API)"
                : "WhatsApp Business API"}
            </h2>
            <StatusDotBadge
              tone={settings.is_connected ? "positive" : "warning"}
              className="text-[10px] font-semibold"
            >
              {settings.is_connected
                ? settings.provider === "evolution"
                  ? "Evolution Connected"
                  : "Meta WABA Connected"
                : "Setup Required"}
            </StatusDotBadge>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeTab === "inbox" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncingHistory}
              onClick={handleSyncHistory}
              className="h-8 text-xs gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingHistory ? "animate-spin" : ""}`} />
              <span>{syncingHistory ? "Syncing..." : "Sync History"}</span>
            </Button>
          )}

          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab("inbox")}
              className={`h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === "inbox" ? "bg-card text-foreground shadow-none border border-border font-semibold" : "border border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>Inbox</span>
            </button>
            {canManageTemplates && (
              <button
                type="button"
                onClick={() => setActiveTab("templates")}
                className={`h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeTab === "templates" ? "bg-card text-foreground shadow-none border border-border font-semibold" : "border border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Meta Templates</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenSetup) {
                    onOpenSetup();
                  } else {
                    setActiveTab("setup");
                  }
                }}
                className="h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors border border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
                title="Configure WhatsApp in Settings"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Setup ↗</span>
              </button>
            )}
          </div>
        </div>
      </div>
      )}

      {/* TAB 1: 2-PANE INBOX */}
      {activeTab === "inbox" && (
        <>
          {/* Mobile List | Chat Toggle (< lg) */}
          <div className="flex lg:hidden items-center p-1.5 border-b border-border/70 bg-muted/30 gap-1 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className={`flex-1 py-1.5 px-3 rounded-lg font-semibold transition-colors cursor-pointer ${
                mobilePane === "list"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Chats ({conversations.length})
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("chat")}
              className={`flex-1 py-1.5 px-3 rounded-lg font-semibold transition-colors truncate cursor-pointer ${
                mobilePane === "chat"
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {activeConv ? `Chat: ${activeConv.contact_name || activeConv.lead_name || activeConv.phone_number}` : "Active Chat"}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 bg-card overflow-hidden flex-1 min-h-0">
            {/* Left Pane: Conversation List */}
            <div
              className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-border/70 flex-col min-h-0 ${
                mobilePane === "chat" ? "hidden lg:flex" : "flex"
              }`}
            >
            <div className="p-3 border-b border-border/60 space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, phone, or lead ID..."
                  className="h-8 pl-8 text-xs rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1">
                {(["all", "unread", "open", "resolved"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setConvFilter(f)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                      convFilter === f
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/50 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {f}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={loadConversations}
                  className="ml-auto p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  title="Refresh conversations"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingConvs ? "animate-spin" : ""}`} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-border/40 min-h-0">
              {conversations.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs text-muted-foreground space-y-1">
                  <MessageSquare className="w-7 h-7 mx-auto opacity-30" />
                  <p className="font-semibold text-foreground">No conversations yet</p>
                  <p>
                    {canManageTemplates
                      ? "Send a WhatsApp message from any lead or click Sync WhatsApp History."
                      : "Conversations for your assigned leads will appear here."}
                  </p>
                </div>
              ) : (
                conversations.map((c) => {
                  const selected = c.id === selectedConvId;
                  const is24h = Boolean(
                    c.last_inbound_at &&
                      Date.now() - parseWaTimestamp(c.last_inbound_at).getTime() < 24 * 60 * 60 * 1000
                  );
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedConvId(c.id);
                        setMobilePane("chat");
                      }}
                      className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer flex items-start gap-2.5 border-l-2 ${
                        selected
                          ? "bg-muted/70 border-l-foreground"
                          : "border-l-transparent hover:bg-muted/40"
                      }`}
                    >
                      <div className="relative shrink-0">
                        <div className="w-9 h-9 rounded-full bg-muted text-foreground border border-border/80 font-bold text-xs flex items-center justify-center">
                          {(c.contact_name || c.lead_name || "W").charAt(0).toUpperCase()}
                        </div>
                        <span
                          title={is24h ? "24h window open" : "Outside 24h window (Template required)"}
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-card ${
                            is24h ? "bg-emerald-500" : "bg-amber-400"
                          }`}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-foreground truncate">
                            {c.contact_name || c.lead_name || c.phone_number}
                          </span>
                          <span className="text-[10px] text-muted-foreground shrink-0 font-mono">
                            {parseWaTimestamp(c.last_message_at).toLocaleTimeString("en-IN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                          {c.last_message_direction === "outbound" ? "You: " : ""}
                          {c.last_message_preview || c.phone_number}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1.5">
                          {c.lead_code ? (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 font-mono">
                              {c.lead_code}
                            </Badge>
                          ) : (
                            <StatusDotBadge tone="warning" className="text-[10px] h-4 px-1.5">
                              Unlinked
                            </StatusDotBadge>
                          )}
                          <StatusDotBadge
                            tone={c.status === "resolved" ? "neutral" : "positive"}
                            className="text-[10px] h-4 px-1.5 capitalize"
                          >
                            {c.status}
                          </StatusDotBadge>
                          {c.unread_count > 0 && (
                            <Badge className="text-[10px] h-4 px-1.5 bg-primary text-primary-foreground ml-auto">
                              {c.unread_count}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Thread & Rich Composer */}
          <div
            className={`lg:col-span-8 flex-col min-h-0 bg-[#efeae2]/45 dark:bg-zinc-950/60 ${
              mobilePane === "list" ? "hidden lg:flex" : "flex"
            }`}
          >
            {!activeConv ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-muted-foreground space-y-2">
                <MessageSquare className="w-10 h-10 opacity-25" />
                <p className="text-sm font-semibold text-foreground">Select a WhatsApp Conversation</p>
                <p className="max-w-sm">
                  View complete message history, send saved WhatsApp templates with dynamic variables, or attach media.
                </p>
              </div>
            ) : (
              <>
                <div className="p-3.5 bg-card border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-foreground">
                        {activeConv.contact_name || activeConv.lead_name || activeConv.phone_number}
                      </span>
                      <span className="text-xs font-mono text-muted-foreground">
                        {activeConv.phone_number}
                      </span>
                    </div>
                    {activeConv.lead_id && onOpenLeadById ? (
                      <button
                        type="button"
                        onClick={() => onOpenLeadById(activeConv.lead_id!)}
                        className="text-[11px] text-primary hover:underline font-medium cursor-pointer"
                      >
                        Open Lead Profile ({activeConv.lead_code || `#${activeConv.lead_id}`}) →
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 mt-0.5">
                        <StatusDotBadge tone="warning" className="text-[10px]">
                          Not in CRM
                        </StatusDotBadge>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "create_lead" }),
                            });
                            const data = await res.json();
                            if (res.ok) {
                              onShowToast?.(`Saved as Lead ${data.leadCode}`, "success");
                              await loadConversations();
                              await loadThread(activeConv.id, true);
                            } else {
                              onShowToast?.(data.error || "Failed to save lead", "error");
                            }
                          }}
                          className="text-[11px] font-semibold text-foreground hover:underline cursor-pointer"
                        >
                          + Save as Lead
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {(() => {
                      if (settings.provider === "evolution") {
                        return (
                          <StatusDotBadge tone="positive" className="text-[10px] font-semibold">
                            <Clock className="w-3 h-3 text-muted-foreground" />
                            <span>Evolution · Unlimited</span>
                          </StatusDotBadge>
                        );
                      }
                      const lastIn =
                        activeConv.last_inbound_at ||
                        messages.filter((m) => m.direction === "inbound").slice(-1)[0]?.created_at;
                      const diffMs = lastIn ? Date.now() - parseWaTimestamp(lastIn).getTime() : Infinity;
                      const is24hOpen = diffMs < 24 * 60 * 60 * 1000;
                      const hrsLeft = is24hOpen ? Math.max(0, Math.floor((24 * 3600000 - diffMs) / 3600000)) : 0;
                      const minsLeft = is24hOpen ? Math.max(0, Math.floor(((24 * 3600000 - diffMs) % 3600000) / 60000)) : 0;
                      return (
                        <StatusDotBadge
                          tone={is24hOpen ? "positive" : "warning"}
                          className="text-[10px] font-semibold"
                        >
                          {is24hOpen ? <Clock className="w-3 h-3 text-muted-foreground" /> : <Lock className="w-3 h-3 text-muted-foreground" />}
                          <span>{is24hOpen ? `24h Open · ${hrsLeft}h ${minsLeft}m` : "Template Only"}</span>
                        </StatusDotBadge>
                      );
                    })()}
                    {canManageTemplates && (
                      <select
                        value={activeConv.assigned_to || ""}
                        onChange={(e) => handleAssignConv(e.target.value)}
                        className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {activeConv.status !== "resolved" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={endingSession}
                        onClick={handleEndSession}
                        className="h-8 text-xs gap-1 cursor-pointer border-primary/30 text-primary hover:bg-primary/10"
                        title="End current WhatsApp session and generate AI summary"
                      >
                        {endingSession ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>{endingSession ? "Summarizing..." : "Finish & Summarize"}</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleToggleConvStatus}
                      className="h-8 text-xs gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{activeConv.status === "resolved" ? "Reopen" : "Resolve"}</span>
                    </Button>
                  </div>
                </div>

                {/* Messages Feed */}
                <div className="flex-1 min-h-0 p-4 space-y-2.5 overflow-y-auto">
                  {loadingMsgs && messages.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1" />
                      Loading messages...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground">
                      No messages in this thread yet. Send a message or approved template below.
                    </div>
                  ) : (
                    <>
                      {messages.map((m, idx) => {
                        const isOutbound = m.direction === "outbound";
                        const msgDate = parseWaTimestamp(m.created_at);
                        const curDay = msgDate.toDateString();
                        const prevDay = idx > 0 ? parseWaTimestamp(messages[idx - 1].created_at).toDateString() : null;
                        const showDatePill = curDay !== prevDay;
                        const todayStr = new Date().toDateString();
                        const yesterdayStr = new Date(Date.now() - 86400000).toDateString();
                        const dateLabel =
                          curDay === todayStr
                            ? "Today"
                            : curDay === yesterdayStr
                            ? "Yesterday"
                            : msgDate.toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              });

                        return (
                          <React.Fragment key={m.id}>
                            {showDatePill && (
                              <div className="flex justify-center py-1">
                                <span className="px-2.5 py-0.5 rounded-full bg-card/90 border border-border/60 text-[10px] font-semibold text-muted-foreground shadow-2xs">
                                  {dateLabel}
                                </span>
                              </div>
                            )}
                            <div className={`flex ${isOutbound ? "justify-end" : "justify-start"}`}>
                              <div
                                title={m.status === "failed" && m.error_message ? m.error_message : undefined}
                                className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs shadow-xs space-y-1 ${
                                  isOutbound
                                    ? m.status === "failed"
                                      ? "bg-rose-600 text-white rounded-br-xs"
                                      : "bg-primary text-primary-foreground rounded-br-xs"
                                    : "bg-card border border-border/80 text-foreground rounded-bl-xs"
                                }`}
                              >
                                {m.template_name && (
                                  <div className="text-[10px] font-mono opacity-80">
                                    Template: {m.template_name}
                                  </div>
                                )}
                                {m.media_url && m.message_type === "image" && (
                                  <a href={resolveMediaSrc(m.media_url)} target="_blank" rel="noopener noreferrer" className="block">
                                    <img
                                      src={resolveMediaSrc(m.media_url)}
                                      alt="Attachment"
                                      className="rounded-lg max-h-52 object-cover border border-black/10"
                                    />
                                  </a>
                                )}
                                {m.media_url && m.message_type === "video" && (
                                  <video
                                    src={resolveMediaSrc(m.media_url)}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="rounded-lg max-h-56 w-full bg-black/90 border border-black/10"
                                  />
                                )}
                                {m.media_url &&
                                  (m.message_type === "audio" ||
                                    (m.message_type === "document" &&
                                      /\.(mp3|ogg|wav|aac|m4a)(\b|$)/i.test(`${m.media_url} ${m.body || ""}`))) && (
                                    <audio
                                      src={resolveMediaSrc(m.media_url)}
                                      controls
                                      preload="metadata"
                                      className="w-full min-w-[220px] max-w-[300px] h-9"
                                    />
                                  )}
                                {m.media_url &&
                                  m.message_type === "document" &&
                                  !/\.(mp3|ogg|wav|aac|m4a)(\b|$)/i.test(`${m.media_url} ${m.body || ""}`) && (
                                    <a
                                      href={resolveMediaSrc(m.media_url)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium ${
                                        isOutbound
                                          ? "bg-black/15 border-white/20 text-white hover:bg-black/25"
                                          : "bg-muted/60 border-border text-foreground hover:bg-muted"
                                      }`}
                                    >
                                      <FileText className="w-4 h-4 shrink-0" />
                                      <span className="truncate">Open Document</span>
                                    </a>
                                  )}
                                {(() => {
                                  const cleaned = (m.body || "")
                                    .replace(/\s*(?:Image|Video|Audio|Document|Media|File)\s+attached\s*\([^)]*\)\s*\[Size:[^\]]*\]\s*URL:\s*\S+/gi, "")
                                    .replace(/^\[(?:image|video|audio|document):\s*[^\]]+\]\s*/i, "")
                                    .trim();
                                  if (!cleaned) {
                                    if (!m.media_url && m.body) {
                                      return <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>;
                                    }
                                    return null;
                                  }
                                  return <p className="whitespace-pre-wrap leading-relaxed">{cleaned}</p>;
                                })()}
                                {m.status === "failed" && m.error_message && (
                                  <div className="text-[10px] text-rose-100 bg-black/20 px-2 py-0.5 rounded">
                                    Failed: {m.error_message}
                                  </div>
                                )}
                                <div
                                  className={`flex items-center justify-end gap-1.5 text-[10px] ${
                                    isOutbound ? "text-primary-foreground/75" : "text-muted-foreground"
                                  }`}
                                >
                                  {m.sent_by_name && isOutbound && <span>{m.sent_by_name} ·</span>}
                                  <span>
                                    {msgDate.toLocaleTimeString("en-IN", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                  {isOutbound && (
                                    <>
                                      {(m.status as any) === "sending" && <Loader2 className="w-3 h-3 animate-spin" />}
                                      {m.status === "read" && <CheckCheck className="w-3 h-3 text-primary-foreground" />}
                                      {m.status === "delivered" && <CheckCheck className="w-3 h-3" />}
                                      {m.status === "sent" && <Check className="w-3 h-3" />}
                                      {m.status === "failed" && <XCircle className="w-3 h-3 text-rose-200" />}
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </React.Fragment>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </>
                  )}
                </div>

                {/* Rich Reply Composer */}
                <form
                  onSubmit={handleSendReply}
                  className="p-3 bg-card border-t border-border/70 space-y-2"
                >
                  {/* Approved Meta Templates Strip */}
                  {templates.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                        Approved Templates:
                      </span>
                      {templates.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleSelectTemplate(t)}
                          className={`text-[11px] px-2 py-0.5 rounded-md border shrink-0 cursor-pointer ${
                            selectedTemplate?.id === t.id
                              ? "bg-primary text-primary-foreground border-primary font-semibold"
                              : "border-border bg-muted/40 hover:bg-muted text-foreground"
                          }`}
                        >
                          {t.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Selected Template Variable Auto-fill Card */}
                  {selectedTemplate && (
                    <div className="p-2.5 rounded-lg bg-muted/40 border border-border shadow-none space-y-2 text-xs max-h-[240px] overflow-y-auto">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">
                          Sending Template: <code className="font-mono">{selectedTemplate.name}</code>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedTemplate(null)}
                          className="text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
                        {(selectedTemplate.variables || []).length > 0 && (
                          <div className="lg:col-span-6 space-y-1.5">
                            {(selectedTemplate.variables || []).map((v) => {
                              const inboxSuggestions = [
                                { label: "Name", val: activeConv?.lead_name || activeConv?.contact_name || "" },
                                { label: "Code", val: activeConv?.lead_code || "" },
                                { label: "Phone", val: activeConv?.phone_number || "" },
                                { label: "Counselor", val: currentUser?.name || "" },
                              ].filter((s) => s.val);
                              return (
                                <div key={v.name} className="flex items-center gap-1.5">
                                  <span className="w-11 shrink-0 text-[10px] font-mono font-semibold text-muted-foreground truncate">
                                    {`{{${v.name}}}`}
                                  </span>
                                  <Input
                                    value={templateVarValues[v.name] || ""}
                                    onChange={(e) =>
                                      setTemplateVarValues((prev) => ({ ...prev, [v.name]: e.target.value }))
                                    }
                                    placeholder={`{{${v.name}}}`}
                                    className="h-7 text-xs bg-background flex-1 min-w-0"
                                  />
                                  {inboxSuggestions.length > 0 && (
                                    <select
                                      value=""
                                      onChange={(e) => {
                                        if (e.target.value) {
                                          setTemplateVarValues((prev) => ({ ...prev, [v.name]: e.target.value }));
                                        }
                                      }}
                                      className="h-7 max-w-[88px] rounded-md border border-border bg-background px-1 text-[10px] text-muted-foreground cursor-pointer"
                                    >
                                      <option value="">Lead…</option>
                                      {inboxSuggestions.map((s) => (
                                        <option key={s.label} value={s.val}>
                                          {s.label}: {s.val.slice(0, 18)}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div className={(selectedTemplate.variables || []).length > 0 ? "lg:col-span-6" : "lg:col-span-12"}>
                          <WhatsAppTemplateBubblePreview
                            headerType={selectedTemplate.header_type}
                            headerContent={selectedTemplate.header_content}
                            bodyText={selectedTemplate.template_body}
                            footerText={selectedTemplate.footer_text}
                            buttons={selectedTemplate.buttons}
                            variableValues={templateVarValues}
                            templateName={selectedTemplate.name}
                            category={selectedTemplate.category}
                            language={selectedTemplate.language}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Attached Media Pill */}
                  {attachedMedia && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted border border-border text-xs">
                      {attachedMedia.type === "image" ? (
                        <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                      )}
                      <span className="truncate max-w-[200px]">{attachedMedia.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachedMedia(null)}
                        className="text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* AI Copilot Panel */}
                  {showAiPanel && (
                    <WhatsAppAiCopilotPanel
                      assist={aiAssist}
                      loading={aiLoading}
                      error={aiError}
                      leadId={activeConv?.lead_id}
                      assignedTo={activeConv?.assigned_to}
                      currentUserId={currentUser?.id}
                      onUseDraft={(text) => {
                        setSelectedTemplate(null);
                        setReplyText(text);
                      }}
                      onUseTemplate={(tplName, vars) => {
                        const found = templates.find((t) => t.name === tplName);
                        if (found) {
                          handleSelectTemplate(found);
                          setTemplateVarValues((prev) => ({ ...prev, ...vars }));
                        }
                      }}
                      onDismiss={() => setShowAiPanel(false)}
                      onNotify={onShowToast}
                    />
                  )}

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={aiLoading}
                      onClick={handleAskAi}
                      title="Gemini AI Copilot (Reply drafts, summary & 1-click lead updates)"
                      className="h-9 px-2.5 text-xs gap-1 border-border/80 text-foreground hover:bg-muted cursor-pointer shrink-0"
                    >
                      {aiLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">AI</span>
                    </Button>
                    <label
                      className="h-9 w-9 rounded-lg border border-border bg-background hover:bg-muted flex items-center justify-center cursor-pointer shrink-0"
                      title="Attach Image / Video / PDF"
                    >
                      {uploadingMedia ? (
                        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                      ) : (
                        <Paperclip className="w-4 h-4 text-muted-foreground" />
                      )}
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadMedia(f);
                        }}
                      />
                    </label>
                    {!selectedTemplate && (() => {
                      const activeConv = conversations.find((c) => c.id === selectedConvId);
                      const lastIn =
                        activeConv?.last_inbound_at ||
                        messages.filter((m) => m.direction === "inbound").slice(-1)[0]?.created_at;
                      const is24hOpen =
                        settings.provider === "evolution" ||
                        Boolean(lastIn && Date.now() - parseWaTimestamp(lastIn).getTime() < 24 * 60 * 60 * 1000);
                      return is24hOpen ? (
                        <Input
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={
                            attachedMedia
                              ? "Optional caption for attached media..."
                              : "Type a WhatsApp reply..."
                          }
                          className="h-9 text-xs flex-1"
                        />
                      ) : (
                        <div className="h-9 px-3 rounded-lg border border-border/80 bg-muted/50 text-muted-foreground text-[11px] flex items-center gap-2 flex-1 truncate">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            24h window closed — select an Approved Template above to message this lead.
                          </span>
                        </div>
                      );
                    })()}
                    <Button
                      type="submit"
                      disabled={sending || (!selectedTemplate && !attachedMedia && !replyText.trim())}
                      className="h-9 px-4 text-xs font-semibold gap-1.5 cursor-pointer ml-auto"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {sending
                          ? "Sending..."
                          : selectedTemplate
                          ? "Send Template"
                          : "Send"}
                      </span>
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
        </>
      )}

      {/* TAB 2: WHATSAPP TEMPLATE STUDIO */}
      {activeTab === "templates" && canManageTemplates && (
        <WhatsAppTemplateStudio
          onShowToast={onShowToast}
          onTemplatesChanged={loadSettingsAndTemplates}
        />
      )}

      {/* TAB 3: WHATSAPP PROVIDER & AI SETUP (ADMIN ONLY) */}
      {activeTab === "setup" && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <form
          onSubmit={handleSaveSettings}
          className="bg-card border border-border rounded-lg p-4 space-y-3.5 shadow-none"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-border/60 pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-bold text-foreground">WhatsApp Connection (Zero Middleman)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!await appConfirm("Clear all cached WhatsApp chats & messages from local CRM cache? You can re-sync from Evolution API right after.")) return;
                  const res = await fetch("/api/whatsapp/conversations", { method: "DELETE" });
                  if (res.ok) {
                    setConversations([]);
                    setSelectedConvId(null);
                    setActiveConv(null);
                    setMessages([]);
                    onShowToast?.("Cleared stale WhatsApp cache. Click Sync History to pull fresh chats.", "success");
                  }
                }}
                className="h-8 text-xs text-rose-600 border-rose-500/30 hover:bg-rose-500/10 cursor-pointer"
              >
                Purge Stale Chats
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={testingConn}
                onClick={handleTestConnection}
                className="h-8 text-xs gap-1.5 cursor-pointer"
              >
                {testingConn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5 text-muted-foreground" />}
                <span>Test Connection</span>
              </Button>
            </div>
          </div>

          {/* 2-Option Provider Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {[
              {
                id: "meta_direct",
                title: "Direct Meta Cloud API (Official WABA)",
                sub: "Official Graph API · Zero middleman · Free tier",
              },
              {
                id: "evolution",
                title: "Evolution API (Optional QR)",
                sub: "Self-hosted phone link · No 24h/template limits",
              },
            ].map((p) => {
              const selected = (settings.provider || "meta_direct") === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSettings({ ...settings, provider: p.id as any })}
                  className={`text-left p-3 rounded-lg border transition-all cursor-pointer shadow-none ${
                    selected
                      ? "border-foreground bg-muted/60 ring-1 ring-foreground/20"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <div className="font-bold text-foreground">{p.title}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">{p.sub}</div>
                </button>
              );
            })}
          </div>

          {(settings.provider || "meta_direct") === "meta_direct" ? (
            <MetaWabaSetupWizard
              settings={settings}
              onChangeSettings={setSettings}
              webhookUrl={webhookUrl}
              templates={templates}
              onRefreshSettings={loadSettingsAndTemplates}
              onShowToast={onShowToast}
            />
          ) : (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1 shadow-none">
                <div className="font-semibold text-foreground">
                  How to connect Evolution API (Self-Hosted QR — No 24h / Template Limits)
                </div>
                <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-muted-foreground leading-relaxed">
                  <li>
                    Start Evolution API via Docker (<code className="px-1 rounded bg-muted">docker compose up -d --build</code>) or enter your existing Evolution server URL, API Key, and Instance Name below.
                  </li>
                  <li>
                    Click <strong>Connect &amp; Show QR</strong>, scan the QR code in <strong>WhatsApp → Settings → Linked Devices</strong>, then click <strong>Register Webhook</strong> &amp; <strong>Test Connection</strong>.
                  </li>
                </ol>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <label className="font-semibold text-foreground">Evolution API URL *</label>
                  <Input
                    value={settings.evolution_api_url || ""}
                    onChange={(e) => setSettings({ ...settings, evolution_api_url: e.target.value })}
                    placeholder="http://evolution-api:8080 or https://evo.yourdomain.com"
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Evolution API Key *</label>
                  <Input
                    value={settings.evolution_api_key || ""}
                    onChange={(e) => setSettings({ ...settings, evolution_api_key: e.target.value })}
                    placeholder="AUTHENTICATION_API_KEY (default: dreamdesk_evo_secret_key)"
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Instance Name *</label>
                  <Input
                    value={settings.evolution_instance || ""}
                    onChange={(e) => setSettings({ ...settings, evolution_instance: e.target.value })}
                    placeholder="dreamdesk"
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  disabled={loadingQr}
                  onClick={handleConnectEvolutionQr}
                  className="h-8 text-xs cursor-pointer"
                >
                  {loadingQr ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                  <span>Connect &amp; Show QR</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      const res = await fetch("/api/whatsapp/evolution", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "register_webhook",
                          webhook_url: webhookUrl,
                          evolution_api_url: settings.evolution_api_url,
                          evolution_api_key: settings.evolution_api_key,
                          evolution_instance: settings.evolution_instance,
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || "Webhook failed");
                      onShowToast?.(data.message || "Evolution webhook set!", "success");
                    } catch (err: any) {
                      onShowToast?.(err?.message || "Failed to set webhook", "error");
                    }
                  }}
                  className="h-8 text-xs cursor-pointer"
                >
                  Register Webhook
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const res = await fetch("/api/whatsapp/evolution", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "logout" }),
                    });
                    const d = await res.json();
                    setEvoQrBase64(null);
                    setEvoState("close");
                    onShowToast?.(d.message || "Disconnected", res.ok ? "success" : "error");
                  }}
                  className="h-8 text-xs text-rose-600 cursor-pointer"
                >
                  Disconnect Session
                </Button>
                {evoState && (
                  <Badge variant="outline" className="text-[10px] font-mono">
                    State: {evoState}
                  </Badge>
                )}
              </div>

              {evoQrBase64 && (
                <div className="p-4 rounded-lg border border-border bg-muted/40 flex flex-col items-center gap-2 shadow-none">
                  <div className="text-xs font-semibold text-foreground">
                    Scan with WhatsApp → Settings → Linked Devices
                  </div>
                  <img
                    src={evoQrBase64.startsWith("data:") ? evoQrBase64 : `data:image/png;base64,${evoQrBase64}`}
                    alt="WhatsApp QR Code"
                    className="w-52 h-52 rounded-lg bg-card p-2 border border-border"
                  />
                </div>
              )}
            </div>
          )}

          <div className="p-3 rounded-lg bg-muted/30 border border-border space-y-1.5 text-xs shadow-none">
            <div className="font-semibold text-foreground">
              Webhook Endpoint URL{" "}
              {settings.provider === "evolution"
                ? "(Auto-registered via Register Webhook above)"
                : "(Paste in Meta Developers → WhatsApp → Configuration)"}
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 bg-background border border-border rounded-lg px-2.5 py-1.5 font-mono text-[11px] truncate">
                {webhookUrl}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(webhookUrl);
                  setCopiedWebhook(true);
                  setTimeout(() => setCopiedWebhook(false), 2000);
                }}
                className="h-8 text-xs gap-1 cursor-pointer"
              >
                {copiedWebhook ? <Check className="w-3.5 h-3.5 text-foreground" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWebhook ? "Copied" : "Copy"}</span>
              </Button>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30 border border-border space-y-2.5 text-xs shadow-none">
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Session Logging &amp; AI Summarization</span>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.session_logging_enabled ?? true}
                  onChange={(e) =>
                    setSettings({ ...settings, session_logging_enabled: e.target.checked })
                  }
                  className="rounded border-border"
                />
                <span className="text-foreground">Group WhatsApp messages into conversation sessions</span>
              </label>

              <div className="flex items-center justify-between gap-3">
                <label className="text-foreground">Session inactivity timeout (minutes)</label>
                <Input
                  type="number"
                  min={5}
                  max={1440}
                  value={settings.session_timeout_minutes ?? 180}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      session_timeout_minutes: Math.max(5, Number(e.target.value) || 180),
                    })
                  }
                  className="h-8 w-24 text-xs tabular-nums"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.ai_auto_summarize_on_end ?? true}
                  onChange={(e) =>
                    setSettings({ ...settings, ai_auto_summarize_on_end: e.target.checked })
                  }
                  className="rounded border-border"
                />
                <span className="text-foreground">AI auto-summarize conversation when ended</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.ai_auto_apply_disposition ?? false}
                  onChange={(e) =>
                    setSettings({ ...settings, ai_auto_apply_disposition: e.target.checked })
                  }
                  className="rounded border-border"
                />
                <span className="text-foreground">AI auto-assign disposition when summarized</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.ai_recalculate_score ?? true}
                  onChange={(e) =>
                    setSettings({ ...settings, ai_recalculate_score: e.target.checked })
                  }
                  className="rounded border-border"
                />
                <span className="text-foreground">Recalculate lead score when session ends</span>
              </label>
            </div>
          </div>

          <Button
            type="submit"
            disabled={savingSettings}
            className="h-9 px-5 text-xs font-semibold cursor-pointer"
          >
            {savingSettings ? "Saving..." : "Save WhatsApp Configuration"}
          </Button>
        </form>

        {/* Gemini AI Copilot & College Knowledge Base */}
        <form
          onSubmit={handleSaveAiSettings}
          className="bg-card border border-border rounded-lg p-4 space-y-3.5 shadow-none"
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-bold text-foreground">Gemini AI Copilot & Knowledge Base</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={testingAiConn}
              onClick={handleTestAiConnection}
              className="h-8 text-xs gap-1.5 cursor-pointer"
            >
              {testingAiConn ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
              )}
              <span>Test Gemini</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1 sm:col-span-2">
              <label className="font-semibold text-foreground">Gemini API Key (Google AI Studio)</label>
              <Input
                value={aiSettings.gemini_api_key}
                onChange={(e) => setAiSettings({ ...aiSettings, gemini_api_key: e.target.value })}
                placeholder="AIza... (or set GEMINI_API_KEY env var)"
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-foreground">Model</label>
              <Input
                value={aiSettings.model}
                onChange={(e) => setAiSettings({ ...aiSettings, model: e.target.value })}
                placeholder="gemini-2.5-flash"
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-foreground">Counselor Tone</label>
              <Input
                value={aiSettings.tone}
                onChange={(e) => setAiSettings({ ...aiSettings, tone: e.target.value })}
                placeholder="Warm, helpful, concise admissions counselor"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="font-semibold text-foreground">
                College Knowledge Base (Courses, Fees, Eligibility, Campus, Scholarships)
              </label>
              <textarea
                rows={5}
                value={aiSettings.knowledge_base}
                onChange={(e) => setAiSettings({ ...aiSettings, knowledge_base: e.target.value })}
                placeholder="Example: BBA (3 Years) - ₹1.2L/yr, 50% in 12th. MBA (2 Years) - ₹2.4L/yr. Campus: Salt Lake Sector V, Kolkata. Hostel available..."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="font-semibold text-foreground">Guardrails & Reply Rules</label>
              <textarea
                rows={2}
                value={aiSettings.guardrails}
                onChange={(e) => setAiSettings({ ...aiSettings, guardrails: e.target.value })}
                placeholder="Never invent fee figures or deadlines not listed above."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={aiSettings.is_enabled}
                onChange={(e) => setAiSettings({ ...aiSettings, is_enabled: e.target.checked })}
                className="rounded border-border"
              />
              <span>Enable AI Copilot for Counselors</span>
            </label>
            <Button
              type="submit"
              disabled={savingAiSettings}
              className="h-9 px-5 text-xs font-semibold cursor-pointer"
            >
              {savingAiSettings ? "Saving..." : "Save AI Settings"}
            </Button>
          </div>
        </form>
        </div>
      )}
    </div>
  );
}
