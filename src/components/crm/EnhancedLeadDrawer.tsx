"use client";

import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useRef } from "react";
import { Lead, User, SchemaMeta, Disposition, DispositionCategory, Campaign, LeadActivity, ScoreBreakdown, LeadScoringPolicyConfig } from "@/types/crm";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WhatsAppChatPanel } from "@/components/crm/WhatsAppChatPanel";
import { LeadTimeline } from "@/components/crm/LeadTimeline";
import { LeadProfileHealthCard } from "@/components/crm/LeadProfileHealthCard";
import { LeadAiCopilotBar } from "@/components/crm/LeadAiCopilotBar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Phone,
  Play,
  Mail,
  Calendar,
  UserCheck,
  Tag,
  Clock,
  Sparkles,
  School,
  MessageSquare,
  PhoneCall,
  History,
  FileText,
  ExternalLink,
  Target,
  CheckCircle2,
  AlertCircle,
  Save,
  Square,
  Timer,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Copy,
  Check,
  User as UserIcon,
  Search,
  BookOpen,
  RotateCw,
  Send,
  CalendarClock,
  ArrowRight,
  Bookmark,
  Plus,
  X,
  Lock,
  ShieldAlert,
  ShieldCheck,
  PhoneOff,
  PhoneIncoming,
  PhoneOutgoing,
  Smartphone,
  AlertTriangle,
  Link2,
  UserX,
  XCircle,
  Flame,
  Eye,
  Loader2,
  PhoneMissed,
  PowerOff,
  Ban,
  MapPin,
  Volume2,
  GraduationCap,
  Hash,
  Gauge,
  LayoutGrid,
  Activity,
  MessageCircle,
  SlidersHorizontal,
} from "lucide-react";
import { ApiClient } from "@/lib/api/apiClient";

interface EnhancedLeadDrawerProps {
  lead: Lead | null;
  isOpen: boolean;
  onClose: () => void;
  users: User[];
  schemaMeta: SchemaMeta[];
  campaigns?: Campaign[];
  currentUser?: User | null;
  onUpdateLeadStatus: (leadId: number, status: string) => void;
  onAssignLead: (leadId: number, userId: string) => void;
  onLeadUpdated?: (updatedLead: Lead, isAdvancing?: boolean) => void;
  onNextLead?: () => void;
  onPrevLead?: () => void;
  hasPrevLead?: boolean;
  hasNextLead?: boolean;
  nextLeadId?: number;
  prevLeadId?: number;
  leadIndex?: number;
  totalLeadsCount?: number;
}

// Module-level caches for instant lead swiping & zero redundant metadata/sync requests
type CachedLeadDrawerData = {
  activities: LeadActivity[];
  calls: any[];
  lock: any | null;
  scoreBreakdown?: ScoreBreakdown | null;
  scoringConfig?: LeadScoringPolicyConfig | null;
  ts: number;
};
const LEAD_DRAWER_CACHE_TTL_MS = 30_000;
const LEAD_DRAWER_CACHE_MAX = 30;
const leadDrawerCache = new Map<number, CachedLeadDrawerData>();

const setLeadCacheEntry = (leadId: number, entry: Partial<CachedLeadDrawerData>) => {
  const existing = leadDrawerCache.get(leadId);
  const merged: CachedLeadDrawerData = {
    activities: entry.activities ?? existing?.activities ?? [],
    calls: entry.calls ?? existing?.calls ?? [],
    lock: entry.lock !== undefined ? entry.lock : (existing?.lock ?? null),
    scoreBreakdown: entry.scoreBreakdown !== undefined ? entry.scoreBreakdown : existing?.scoreBreakdown,
    scoringConfig: entry.scoringConfig !== undefined ? entry.scoringConfig : existing?.scoringConfig,
    ts: Date.now(),
  };
  if (leadDrawerCache.has(leadId)) leadDrawerCache.delete(leadId);
  leadDrawerCache.set(leadId, merged);
  if (leadDrawerCache.size > LEAD_DRAWER_CACHE_MAX) {
    const oldestKey = leadDrawerCache.keys().next().value;
    if (oldestKey !== undefined) leadDrawerCache.delete(oldestKey);
  }
};

let categoriesCache: { data: DispositionCategory[]; ts: number } | null = null;
const dispositionsCache = new Map<string, { data: Disposition[]; ts: number }>();
const unmatchedCache = new Map<string, { calls: any[]; ts: number }>();
let lastBackgroundCallSyncTs = 0;

const PRESET_TAGS = [
  "High Priority",
  "VIP",
  "Callback Requested",
  "Follow-up Needed",
  "Price Sensitive",
  "Decision Maker",
  "Document Pending",
  "Hot Lead",
];

export function EnhancedLeadDrawer({
  lead,
  isOpen,
  onClose,
  users,
  schemaMeta,
  campaigns = [],
  currentUser,
  onUpdateLeadStatus,
  onAssignLead,
  onLeadUpdated,
  onNextLead,
  onPrevLead,
  hasPrevLead = false,
  hasNextLead = false,
  nextLeadId,
  prevLeadId,
  leadIndex,
  totalLeadsCount,
}: EnhancedLeadDrawerProps) {
  const [activeTab, setActiveTab] = useState<"overview" | "activity" | "calls" | "voice_broadcast" | "whatsapp" | "notes" | "details">("overview");
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [waOverridePhone, setWaOverridePhone] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [fieldSearchQuery, setFieldSearchQuery] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const touchSwipeRef = useRef<{
    x: number;
    y: number;
    time: number;
    axis: "x" | "y" | null;
  } | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    setSwipeOffsetX(0);
    touchSwipeRef.current = null;
  }, [lead?.id]);

  // Counselor Ownership Lock Policy State
  const [leadLockInfo, setLeadLockInfo] = useState<{
    isLocked: boolean;
    leadId: number;
    leadCode: string;
    counselorId?: string;
    counselorName?: string;
    lastCallAt?: string;
    daysSinceCall?: number;
    daysRemaining?: number;
    lockDays?: number;
  } | null>(null);

  const isExemptRole =
    currentUser?.role === "admin" || currentUser?.role === "team_lead";
  const isTelecaller = currentUser?.role === "telecaller";
  const isReadOnlyGlobalLookup = Boolean(
    currentUser && !isExemptRole && lead && lead.assigned_to !== currentUser.id
  );

  // Lead Tags & Campaign Attribution State
  const [leadTags, setLeadTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState("");
  const [savingTags, setSavingTags] = useState(false);
  const [updatingCampaign, setUpdatingCampaign] = useState(false);

  // Call & Disposition Logging State
  const [campaignDispositions, setCampaignDispositions] = useState<Disposition[]>([]);
  const [categories, setCategories] = useState<DispositionCategory[]>([]);
  const [selectedDispId, setSelectedDispId] = useState<string>("");
  const [selectedSubDispId, setSelectedSubDispId] = useState<string>("");
  const [callbackDate, setCallbackDate] = useState<string>("");
  const [callNotes, setCallNotes] = useState("");
  const [savingDisp, setSavingDisp] = useState(false);
  const [successToast, setSuccessToast] = useState(false);
  const [loggingUnreachableId, setLoggingUnreachableId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState("Call disposition and note saved successfully!");
  const [recentCalls, setRecentCalls] = useState<any[]>([]);
  const [unlinkedCalls, setUnlinkedCalls] = useState<any[]>([]);
  const [selectedUnlinkedCallId, setSelectedUnlinkedCallId] = useState<string>("");
  const [selectedCallLogId, setSelectedCallLogId] = useState<string>("auto");
  const [refreshingCalls, setRefreshingCalls] = useState(false);
  const [showCallSwitcher, setShowCallSwitcher] = useState(false);
  const [playingCallId, setPlayingCallId] = useState<number | null>(null);
  const [callSource, setCallSource] = useState<"callsync" | "other_phone">("callsync");
  const [otherPhoneChannel, setOtherPhoneChannel] = useState<
    "personal_sim" | "whatsapp" | "alternate_number" | "in_person"
  >("personal_sim");

  // Dynamic Call Outcome & Gatekeeper Navigation Lock State
  const [callOutcomePending, setCallOutcomePending] = useState(false);
  const [slideDirection, setSlideDirection] = useState<"next" | "prev" | "none">("none");
  const [lastDispObj, setLastDispObj] = useState<Disposition | null>(null);
  const [autoAdvanceOnSave, setAutoAdvanceOnSave] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("dreamdesk_auto_advance_leads");
      return stored !== "0";
    }
    return true;
  });

  // Immutable Audit Trail Timeline State + Race-Condition Guards
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [scoreBreakdown, setScoreBreakdown] = useState<ScoreBreakdown | null>(null);
  const [scoringConfig, setScoringConfig] = useState<LeadScoringPolicyConfig | null>(null);
  const activeLeadIdRef = useRef<number | null>(lead?.id ?? null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const [callWatch, setCallWatch] = useState<{
    id: string;
    status: string;
    expires_at: string;
    watched_phones?: string;
  } | null>(null);
  const [watchDurationMins, setWatchDurationMins] = useState<5 | 10>(10);
  const [togglingWatch, setTogglingWatch] = useState(false);
  const [watchNowMs, setWatchNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!lead?.id) {
      setCallWatch(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/leads/${lead.id}/await-call`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setCallWatch(d?.watch || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lead?.id]);

  useEffect(() => {
    if (!callWatch || callWatch.status !== "waiting" || !lead?.id) return;
    const tickTimer = setInterval(() => setWatchNowMs(Date.now()), 1000);
    const pollTimer = setInterval(async () => {
      try {
        const res = await fetch(`/api/leads/${lead.id}/await-call`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.watch) {
          setCallWatch(null);
          const resolvedStatus = data?.lastResolvedWatch?.status;
          if (resolvedStatus === "matched_unreachable") {
            appToast.info("CallSync synced an unanswered call — RNR attempt auto-logged.");
          } else if (resolvedStatus === "matched_connected") {
            appToast.success("Connected call synced! Please select the final disposition.");
          } else if (resolvedStatus === "expired") {
            appToast.info("Call log wait expired without a matching call.");
          }
          fetchActivities(lead.id);
          fetchRecentCalls(lead.id);
          fetchScoreBundle(lead.id);
        } else {
          setCallWatch(data.watch);
        }
      } catch {}
    }, 15_000);
    return () => {
      clearInterval(tickTimer);
      clearInterval(pollTimer);
    };
  }, [callWatch, lead?.id]);

  const handleStartCallWatch = async () => {
    if (!lead?.id) return;
    setTogglingWatch(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/await-call`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationMinutes: watchDurationMins }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start call log watch");
      setCallWatch(data.watch || null);
      setWatchNowMs(Date.now());
      appToast.success(`Waiting ${watchDurationMins}m for CallSync log on linked numbers`);
    } catch (err: unknown) {
      appToast.error(err instanceof Error ? err.message : "Failed to start call log watch");
    } finally {
      setTogglingWatch(false);
    }
  };

  const handleCancelCallWatch = async () => {
    if (!lead?.id) return;
    setTogglingWatch(true);
    try {
      await fetch(`/api/leads/${lead.id}/await-call`, { method: "DELETE" });
      setCallWatch(null);
      appToast.info("Cancelled call log watch");
    } catch {
      appToast.error("Failed to cancel watch");
    } finally {
      setTogglingWatch(false);
    }
  };

  const fetchActivities = async (leadId: number, signal?: AbortSignal) => {
    setLoadingActivities(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/activities`, { signal });
      if (signal?.aborted || activeLeadIdRef.current !== leadId) return;
      if (res.ok) {
        const data = await res.json();
        if (signal?.aborted || activeLeadIdRef.current !== leadId) return;
        const list = Array.isArray(data) ? data : data.activities || [];
        setActivities(list);
        setLeadCacheEntry(leadId, { activities: list });
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        console.error("Failed to load lead activities:", err);
      }
    } finally {
      if (!signal?.aborted && activeLeadIdRef.current === leadId) {
        setLoadingActivities(false);
      }
    }
  };

  const fetchRecentCalls = async (leadId?: number, signal?: AbortSignal, forceUnmatched = false) => {
    const id = leadId ?? lead?.id;
    if (!id) return;
    setRefreshingCalls(true);
    try {
      const targetUserKey = lead?.assigned_to || "__all__";
      const targetUserParam = lead?.assigned_to
        ? `&userId=${encodeURIComponent(lead.assigned_to)}`
        : "";
      const cachedUnmatched = !forceUnmatched ? unmatchedCache.get(targetUserKey) : undefined;
      const useCachedUnmatched = cachedUnmatched && Date.now() - cachedUnmatched.ts < 15_000;

      const [res, unlinkedRes] = await Promise.all([
        fetch(`/api/leads/${id}/calls`, { signal }),
        useCachedUnmatched
          ? Promise.resolve(null)
          : fetch(`/api/callsync/unmatched?scope=mine_24h${targetUserParam}`, { signal }),
      ]);
      if (signal?.aborted || activeLeadIdRef.current !== id) return;

      if (res.ok) {
        const data = await res.json();
        if (signal?.aborted || activeLeadIdRef.current !== id) return;
        const calls = Array.isArray(data.calls) ? data.calls : [];
        setRecentCalls(calls);
        setLeadCacheEntry(id, { calls });
      }

      const applyUnmatched = (uCalls: any[]) => {
        if (signal?.aborted || activeLeadIdRef.current !== id) return;
        setUnlinkedCalls(uCalls);
        if (uCalls.length === 0) {
          setCallSource("callsync");
          setSelectedUnlinkedCallId("");
        } else {
          setSelectedUnlinkedCallId((prev) =>
            prev && uCalls.some((c: any) => String(c.id) === prev) ? prev : String(uCalls[0].id)
          );
        }
      };

      if (useCachedUnmatched && cachedUnmatched) {
        applyUnmatched(cachedUnmatched.calls);
      } else if (unlinkedRes && unlinkedRes.ok) {
        const uData = await unlinkedRes.json();
        const uCalls = Array.isArray(uData.calls) ? uData.calls : [];
        unmatchedCache.set(targetUserKey, { calls: uCalls, ts: Date.now() });
        applyUnmatched(uCalls);
      }
    } catch {
      // non-blocking (includes AbortError)
    } finally {
      if (!signal?.aborted && activeLeadIdRef.current === id) {
        setRefreshingCalls(false);
      }
    }
  };

  const fetchLockStatus = async (leadId?: number, signal?: AbortSignal) => {
    const id = leadId ?? lead?.id;
    if (!id) return;
    try {
      const res = await fetch(`/api/policies/check?lead_id=${id}`, { signal });
      if (signal?.aborted || activeLeadIdRef.current !== id) return;
      if (res.ok) {
        const data = await res.json();
        if (signal?.aborted || activeLeadIdRef.current !== id) return;
        const lock = data.lock || null;
        setLeadLockInfo(lock);
        setLeadCacheEntry(id, { lock });
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        console.error("Failed to check policy lock:", err);
      }
    }
  };

  const fetchScoreBundle = async (leadId?: number, signal?: AbortSignal) => {
    const id = leadId ?? lead?.id;
    if (!id) return;
    try {
      const res = await fetch(`/api/leads/${id}/full`, { signal });
      if (signal?.aborted || activeLeadIdRef.current !== id) return;
      if (res.ok) {
        const data = await res.json();
        if (signal?.aborted || activeLeadIdRef.current !== id) return;
        const nextBreakdown: ScoreBreakdown | null = data?.score_breakdown ?? null;
        const nextConfig: LeadScoringPolicyConfig | null = data?.scoring_config ?? null;
        setScoreBreakdown(nextBreakdown);
        setScoringConfig(nextConfig);
        setLeadCacheEntry(id, {
          scoreBreakdown: nextBreakdown,
          scoringConfig: nextConfig,
        });
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        console.error("Failed to load lead score bundle:", err);
      }
    }
  };

  const formatTimeAgo = (isoString?: string | null) => {
    if (!isoString) return "—";
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
      if (diffSec < 60) return "Just now";
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      if (diffDays < 7) return `${diffDays}d ago`;
      return date.toLocaleDateString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch {
      return String(isoString);
    }
  };

  // On-Demand Dialer & Unmask State
  const [isDialing, setIsDialing] = useState(false);
  const [unmaskedPhone, setUnmaskedPhone] = useState<string | null>(null);
  const [isUnmasking, setIsUnmasking] = useState(false);

  // Multi-Contact / Guardian-to-Student Handoff State
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactLabel, setNewContactLabel] = useState<string>("Student");
  const [makeNewContactPrimary, setMakeNewContactPrimary] = useState<boolean>(true);
  const [savingContact, setSavingContact] = useState(false);
  const [switchingContactId, setSwitchingContactId] = useState<string | null>(null);
  const [duplicateContactNotice, setDuplicateContactNotice] = useState<string | null>(null);

  useEffect(() => {
    setIsAddContactOpen(false);
    setNewContactPhone("");
    setNewContactLabel("Student");
    setMakeNewContactPrimary(true);
    setDuplicateContactNotice(null);
    setWaOverridePhone(null);
  }, [lead?.id]);

  const handleStartCall = async (contactId?: string) => {
    if (!lead?.id) return;
    try {
      setIsDialing(true);
      const { data, error } = await ApiClient.fetchJson<{ success: boolean; dialUri: string }>(
        `/api/leads/${lead.id}/call-intent`,
        {
          method: "POST",
          body: contactId ? JSON.stringify({ contactId }) : undefined,
        }
      );
      if (error) throw new Error(error.message);
      setCallOutcomePending(true);
      if (data?.dialUri) {
        window.location.href = data.dialUri;
      }
      fetchActivities(lead.id);
    } catch (err: any) {
      console.error("Dial failed:", err);
      appToast.error(err.message || "Failed to trigger call dialer");
    } finally {
      setIsDialing(false);
    }
  };

  const handleWhatsAppContact = (phone?: string) => {
    if (!lead?.id) return;
    setWaOverridePhone(phone || null);
    setActiveTab("whatsapp");
  };

  const handleSaveContactHandoff = async () => {
    if (!lead?.id) return;
    const trimmed = newContactPhone.trim();
    if (!trimmed) {
      appToast.error("Please enter a phone number.");
      return;
    }
    setSavingContact(true);
    setDuplicateContactNotice(null);
    try {
      const { data, error } = await ApiClient.fetchJson<{
        success: boolean;
        lead: Lead;
        duplicateMatches?: Array<{ id: number; lead_code: string; name: string | null }>;
      }>(`/api/leads/${lead.id}/contacts`, {
        method: "POST",
        body: JSON.stringify({
          phone: trimmed,
          label: newContactLabel,
          makePrimary: makeNewContactPrimary,
        }),
      });
      if (error || !data?.lead) {
        throw new Error(error?.message || "Failed to save contact number");
      }
      if (onLeadUpdated) {
        onLeadUpdated(data.lead, false);
      }
      setUnmaskedPhone(null);
      setNewContactPhone("");
      if (data.duplicateMatches && data.duplicateMatches.length > 0) {
        const codes = data.duplicateMatches.map((m) => `${m.lead_code}${m.name ? ` (${m.name})` : ""}`).join(", ");
        setDuplicateContactNotice(`Saved! Note: This number also appears on ${codes}.`);
      } else {
        setIsAddContactOpen(false);
      }
      setToastMessage(
        makeNewContactPrimary
          ? `Saved ${newContactLabel} number as Primary (previous number kept in Alternate Contacts).`
          : `Added ${newContactLabel} number to Alternate Contacts.`
      );
      setSuccessToast(true);
      setTimeout(() => setSuccessToast(false), 3500);
      fetchActivities(lead.id);
    } catch (err: any) {
      appToast.error(err.message || "Failed to save contact number");
    } finally {
      setSavingContact(false);
    }
  };

  const handlePromoteContact = async (contactId: string) => {
    if (!lead?.id) return;
    setSwitchingContactId(contactId);
    try {
      const { data, error } = await ApiClient.fetchJson<{ success: boolean; lead: Lead }>(
        `/api/leads/${lead.id}/contacts`,
        {
          method: "PATCH",
          body: JSON.stringify({ contactId }),
        }
      );
      if (error || !data?.lead) {
        throw new Error(error?.message || "Failed to switch primary contact");
      }
      if (onLeadUpdated) {
        onLeadUpdated(data.lead, false);
      }
      setUnmaskedPhone(null);
      setToastMessage("Switched Primary contact number.");
      setSuccessToast(true);
      setTimeout(() => setSuccessToast(false), 3000);
      fetchActivities(lead.id);
    } catch (err: any) {
      appToast.error(err.message || "Failed to switch primary contact");
    } finally {
      setSwitchingContactId(null);
    }
  };

  const handleSetWhatsAppContact = async (contactIdOrPrimary: string) => {
    if (!lead?.id) return;
    setSwitchingContactId(contactIdOrPrimary);
    try {
      const { data, error } = await ApiClient.fetchJson<{ success: boolean; lead: Lead }>(
        `/api/leads/${lead.id}/contacts`,
        {
          method: "PATCH",
          body: JSON.stringify({ contactId: contactIdOrPrimary, action: "set_whatsapp" }),
        }
      );
      if (error || !data?.lead) {
        throw new Error(error?.message || "Failed to set WhatsApp contact");
      }
      if (onLeadUpdated) {
        onLeadUpdated(data.lead, false);
      }
      setToastMessage("Updated default WhatsApp contact number.");
      setSuccessToast(true);
      setTimeout(() => setSuccessToast(false), 3000);
      fetchActivities(lead.id);
    } catch (err: any) {
      appToast.error(err.message || "Failed to set WhatsApp contact");
    } finally {
      setSwitchingContactId(null);
    }
  };

  // Navigation Gatekeeper Lock:
  // Blocks stepper navigation if call outcome is pending, a disposition is selected, or call notes have been typed.
  const isNavigationLocked = Boolean(
    callOutcomePending || selectedDispId || (callNotes.trim().length > 0)
  );

  const handleAttemptClose = async () => {
    if (isNavigationLocked) {
      const confirmDiscard = await appConfirm(
        "You have an active call or unsaved call outcome. Discard changes and close without saving?"
      );
      if (!confirmDiscard) return;
      setCallOutcomePending(false);
      setSelectedDispId("");
      setSelectedSubDispId("");
      setCallNotes("");
    }
    onClose();
  };

  const handleSendWhatsAppTemplate = async (templateText: string) => {
    if (!lead?.id) return;
    try {
      const { error } = await ApiClient.fetchJson<{ success: boolean }>(
        `/api/whatsapp/send`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lead_id: lead.id, message_type: "text", body: templateText }),
        }
      );
      if (error) throw new Error(error.message);
      fetchActivities(lead.id);
    } catch (err: any) {
      console.error("WhatsApp send failed:", err);
      appToast.error(err.message || "Failed to send WhatsApp message");
    }
  };

  const handleUnmaskPhone = async () => {
    if (!lead?.id) return;
    try {
      setIsUnmasking(true);
      const { data, error } = await ApiClient.fetchJson<{ success: boolean; phone: string }>(
        `/api/leads/${lead.id}/unmask`,
        { method: "POST" }
      );
      if (error) throw new Error(error.message);
      if (data?.phone) {
        setUnmaskedPhone(data.phone);
        fetchActivities(lead.id);
      }
    } catch (err: any) {
      appToast.error(err.message || "Failed to unmask phone number");
    } finally {
      setIsUnmasking(false);
    }
  };

  const handleCopyText = (text: string, fieldName: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  useEffect(() => {
    if (lead?.tags) setLeadTags(lead.tags);
    else setLeadTags([]);
  }, [lead?.id, lead?.tags]);

  // Load allowed dispositions and race-safe audit activities / calls for this lead
  useEffect(() => {
    if (!lead) {
      activeLeadIdRef.current = null;
      fetchAbortRef.current?.abort();
      return;
    }

    const leadId = lead.id;
    activeLeadIdRef.current = leadId;
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setSelectedDispId("");
    setSelectedSubDispId("");
    setCallbackDate("");
    setCallNotes("");
    setCallOutcomePending(false);
    setUnmaskedPhone(null);
    setSelectedCallLogId("auto");
    setShowCallSwitcher(false);
    setCallSource("callsync");
    setOtherPhoneChannel("personal_sim");

    // 1. Dispositions & Categories (cached 60s so swiping doesn't re-fetch them)
    const dispKey = lead.campaign_id ? String(lead.campaign_id) : "__default__";
    const cachedDisp = dispositionsCache.get(dispKey);
    if (cachedDisp && Date.now() - cachedDisp.ts < 60_000) {
      setCampaignDispositions(cachedDisp.data);
    } else {
      const url = lead.campaign_id
        ? `/api/dispositions?campaign_id=${encodeURIComponent(lead.campaign_id)}`
        : "/api/dispositions";
      fetch(url, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (Array.isArray(data) && !controller.signal.aborted) {
            dispositionsCache.set(dispKey, { data, ts: Date.now() });
            setCampaignDispositions(data);
          }
        })
        .catch(() => {});
    }

    if (categoriesCache && Date.now() - categoriesCache.ts < 60_000) {
      setCategories(categoriesCache.data);
    } else {
      fetch("/api/dispositions/categories", { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.categories) && !controller.signal.aborted) {
            categoriesCache = { data: d.categories, ts: Date.now() };
            setCategories(d.categories);
          }
        })
        .catch(() => {});
    }

    // 2. Instant cache hit OR immediate clear + 75ms debounce to avoid fast-swipe request pileup
    const cached = leadDrawerCache.get(leadId);
    const isFresh = Boolean(cached && Date.now() - cached.ts < LEAD_DRAWER_CACHE_TTL_MS);

    if (cached && isFresh) {
      setActivities(cached.activities);
      setRecentCalls(cached.calls);
      setLeadLockInfo(cached.lock);
      setScoreBreakdown(cached.scoreBreakdown ?? null);
      setScoringConfig(cached.scoringConfig ?? null);
      setLoadingActivities(false);
      setRefreshingCalls(false);
    } else {
      setActivities([]);
      setRecentCalls([]);
      setLeadLockInfo(null);
      setScoreBreakdown(null);
      setScoringConfig(null);
      setLoadingActivities(true);
      setRefreshingCalls(true);
    }

    const fetchTimer = setTimeout(() => {
      if (controller.signal.aborted || activeLeadIdRef.current !== leadId) return;

      if (!isFresh) {
        Promise.all([
          fetchActivities(leadId, controller.signal),
          fetchRecentCalls(leadId, controller.signal),
          fetchLockStatus(leadId, controller.signal),
          fetchScoreBundle(leadId, controller.signal),
        ]);
      } else if (cached && cached.scoreBreakdown === undefined) {
        fetchScoreBundle(leadId, controller.signal);
      }

      // Throttled background CallSync (at most once per 45s instead of every swipe)
      if (Date.now() - lastBackgroundCallSyncTs > 45_000) {
        lastBackgroundCallSyncTs = Date.now();
        fetch("/api/callsync/sync", { method: "POST" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d?.synced > 0 && activeLeadIdRef.current === leadId && !controller.signal.aborted) {
              unmatchedCache.clear();
              fetchActivities(leadId, controller.signal);
              fetchRecentCalls(leadId, controller.signal, true);
              fetchScoreBundle(leadId, controller.signal);
            }
          })
          .catch(() => {});
      }
    }, isFresh ? 0 : 75);

    // 3. Background prefetch adjacent leads (Next / Prev) once settled for instant 0ms swiping
    const prefetchTimer = setTimeout(() => {
      if (controller.signal.aborted || activeLeadIdRef.current !== leadId) return;
      [nextLeadId, prevLeadId].forEach((adjId) => {
        if (!adjId) return;
        const adjCached = leadDrawerCache.get(adjId);
        if (adjCached && Date.now() - adjCached.ts < LEAD_DRAWER_CACHE_TTL_MS) return;
        Promise.all([
          fetch(`/api/leads/${adjId}/activities`).then((r) => (r.ok ? r.json() : null)),
          fetch(`/api/leads/${adjId}/calls`).then((r) => (r.ok ? r.json() : null)),
          fetch(`/api/policies/check?lead_id=${adjId}`).then((r) => (r.ok ? r.json() : null)),
        ])
          .then(([actData, callData, lockData]) => {
            const acts = Array.isArray(actData) ? actData : actData?.activities || [];
            const calls = Array.isArray(callData?.calls) ? callData.calls : [];
            const lock = lockData?.lock || null;
            setLeadCacheEntry(adjId, { activities: acts, calls, lock });
          })
          .catch(() => {});
      });
    }, 220);

    return () => {
      clearTimeout(fetchTimer);
      clearTimeout(prefetchTimer);
      controller.abort();
    };
  }, [lead?.id, lead?.campaign_id, nextLeadId, prevLeadId]);

  // Campaign Attribution Handler
  const handleCampaignChange = async (newCampId: string) => {
    if (!lead) return;
    const targetVal = newCampId === "unassigned" ? null : newCampId;
    setUpdatingCampaign(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/field`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field: "campaign_id", value: targetVal }),
      });
      if (!res.ok) throw new Error("Failed to update campaign");
      const data = await res.json();
      const actualLead = data?.lead || data;
      if (onLeadUpdated && actualLead) onLeadUpdated(actualLead);
      fetchActivities(lead.id);
      fetchScoreBundle(lead.id);
    } catch (err: any) {
      appToast.error("Error: " + err.message);
    } finally {
      setUpdatingCampaign(false);
    }
  };

  // Lead Tags Management Handlers
  const handleSaveTags = async (nextTags: string[]) => {
    if (!lead) return;
    setSavingTags(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/tags`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: nextTags }),
      });
      if (!res.ok) throw new Error("Failed to update tags");
      const data = await res.json();
      const actualLead = data?.lead || data;
      setLeadTags(actualLead.tags || nextTags);
      if (onLeadUpdated && actualLead) onLeadUpdated(actualLead);
      fetchActivities(lead.id);
      fetchScoreBundle(lead.id);
    } catch (err: any) {
      appToast.error("Error: " + err.message);
    } finally {
      setSavingTags(false);
    }
  };

  const handleAddCustomTag = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = customTagInput.trim();
    if (!clean) return;
    if (!leadTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      const next = [...leadTags, clean];
      setLeadTags(next);
      handleSaveTags(next);
    }
    setCustomTagInput("");
  };

  const handleTogglePresetTag = (tag: string) => {
    const exists = leadTags.some((t) => t.toLowerCase() === tag.toLowerCase());
    const next = exists
      ? leadTags.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : [...leadTags, tag];
    setLeadTags(next);
    handleSaveTags(next);
  };

  const handleRemoveTag = (tag: string) => {
    const next = leadTags.filter((t) => t !== tag);
    setLeadTags(next);
    handleSaveTags(next);
  };

  useEffect(() => {
    if ((activeTab === "activity" || activeTab === "notes" || activeTab === "voice_broadcast") && lead?.id) {
      fetchActivities(lead.id);
    } else if (activeTab === "calls" && lead?.id) {
      fetchRecentCalls(lead.id);
    }
  }, [activeTab, lead?.id]);

  const handleAddNote = async (noteText: string) => {
    if (!lead || !noteText.trim()) return;
    setSavingNote(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Counselor Interaction Note",
          description: noteText.trim(),
          activity_type: "note",
          performed_by_name: currentUser?.name || lead.assigned_user_name || "Counselor",
        }),
      });
      if (!res.ok) throw new Error("Failed to save note");
      await fetchActivities(lead.id);
      fetchScoreBundle(lead.id);
    } catch (err: any) {
      appToast.error(err.message || "Failed to save note");
    } finally {
      setSavingNote(false);
    }
  };

  // Stepper Keyboard Hotkeys ([ and ])
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "[" || (e.key === "ArrowLeft" && e.altKey)) {
        e.preventDefault();
        if (isNavigationLocked) {
          setToastMessage("Please save the call outcome before navigating to another student.");
          setSuccessToast(true);
          setTimeout(() => setSuccessToast(false), 3000);
          return;
        }
        if (hasPrevLead && onPrevLead) {
          setSlideDirection("prev");
          onPrevLead();
        }
      } else if (e.key === "]" || (e.key === "ArrowRight" && e.altKey)) {
        e.preventDefault();
        if (isNavigationLocked) {
          setToastMessage("Please save the call outcome before navigating to another student.");
          setSuccessToast(true);
          setTimeout(() => setSuccessToast(false), 3000);
          return;
        }
        if (hasNextLead && onNextLead) {
          setSlideDirection("next");
          onNextLead();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, hasPrevLead, hasNextLead, onPrevLead, onNextLead, isNavigationLocked]);

  const handleDrawerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (selectedDispId || isAddContactOpen || activeTab === "whatsapp") return;
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
    const t = e.touches[0];
    touchSwipeRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), axis: null };
  };

  const handleDrawerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchSwipeRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.axis) {
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
      start.axis = Math.abs(dx) > Math.abs(dy) * 1.4 ? "x" : "y";
    }

    if (start.axis === "x") {
      const clamped = Math.max(-72, Math.min(72, dx * 0.45));
      setSwipeOffsetX(clamped);
    }
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchSwipeRef.current;
    touchSwipeRef.current = null;
    if (!start || start.axis !== "x") {
      setSwipeOffsetX(0);
      return;
    }

    const t = e.changedTouches[0];
    const dx = t ? t.clientX - start.x : 0;
    const elapsed = Date.now() - start.time;
    const isSwipe = Math.abs(dx) > 60 || (Math.abs(dx) > 35 && elapsed < 260);
    setSwipeOffsetX(0);

    if (!isSwipe) return;

    if (isNavigationLocked) {
      setToastMessage("Please save the call outcome before navigating to another student.");
      setSuccessToast(true);
      setTimeout(() => setSuccessToast(false), 3000);
      return;
    }

    if (dx < 0 && hasNextLead && onNextLead) {
      setSlideDirection("next");
      onNextLead();
    } else if (dx > 0 && hasPrevLead && onPrevLead) {
      setSlideDirection("prev");
      onPrevLead();
    }
  };

  useEffect(() => {
    const found = campaignDispositions.find((d) => d.id === selectedDispId);
    if (found) setLastDispObj(found);
  }, [selectedDispId, campaignDispositions]);

  if (!lead) return null;

  const dynamicAttributes = Object.entries(lead.raw_attributes || {});
  const filteredDynamicAttributes = dynamicAttributes.filter(([k, v]) => {
    if (!fieldSearchQuery.trim()) return true;
    const q = fieldSearchQuery.toLowerCase();
    const meta = schemaMeta.find((m) => m.key_name === k);
    const label = meta ? meta.display_label.toLowerCase() : k.toLowerCase();
    return label.includes(q) || String(v).toLowerCase().includes(q);
  });

  const selectedDispObj = campaignDispositions.find((d) => d.id === selectedDispId);
  const requiresCallback = selectedDispObj ? Boolean(selectedDispObj.requires_callback) : false;
  const requiresSubDisp = Boolean(
    selectedDispObj?.sub_dispositions && selectedDispObj.sub_dispositions.length > 0
  );
  const isMissingMandatoryOutcomeFields = Boolean(
    (requiresSubDisp && !selectedSubDispId) || (requiresCallback && !callbackDate)
  );

  // Preset callback helpers
  const setCallbackInHours = (hours: number) => {
    const d = new Date();
    d.setHours(d.getHours() + hours);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setCallbackDate(iso);
  };

  const setCallbackTomorrow = (hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setCallbackDate(iso);
  };

  const setCallbackNextMonday = () => {
    const d = new Date();
    const day = d.getDay();
    const diff = (8 - day) % 7 || 7;
    d.setDate(d.getDate() + diff);
    d.setHours(11, 0, 0, 0);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setCallbackDate(iso);
  };

  const MATCH_WINDOW_MS = 20 * 60 * 1000;

  const OTHER_PHONE_CHANNELS: {
    id: "personal_sim" | "whatsapp" | "alternate_number" | "in_person";
    label: string;
  }[] = [
    { id: "personal_sim", label: "Personal SIM" },
    { id: "whatsapp", label: "WhatsApp" },
    { id: "alternate_number", label: "Alternate #" },
    { id: "in_person", label: "In Person" },
  ];

  const formatCallDuration = (sec: number) => {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
  };

  const getCallDurationTier = (c: any): "unanswered" | "short_drop" | "connected" => {
    if (
      c?.duration_tier === "unanswered" ||
      c?.duration_tier === "short_drop" ||
      c?.duration_tier === "connected"
    ) {
      return c.duration_tier;
    }
    const sec = Number(c?.duration_sec || 0);
    if (sec <= 0) return "unanswered";
    if (sec < 5) return "short_drop";
    return "connected";
  };

  const isCallInbound = (c: any) => {
    const ct = String(c?.call_type || "").trim().toLowerCase();
    return (
      ct === "incoming" ||
      ct === "inbound" ||
      ct === "in" ||
      ct.includes("incoming") ||
      ct.includes("inbound")
    );
  };

  const getCallLabel = (c: any) => {
    const ct = String(c?.call_type || "").trim().toLowerCase();
    if (ct.includes("reject")) return "Rejected";
    if (ct.includes("miss")) return "Missed";
    if (isCallInbound(c)) return "Incoming";
    const dur = Number(c?.duration_sec || 0);
    if (dur <= 0) return "Not Picked";
    if (dur < 5) return "Short Drop";
    return "Outgoing";
  };

  const unloggedRecentCallsWithin20m = recentCalls
    .filter((c) => {
      if (c.is_already_logged) return false;
      if (!c.call_timestamp) return false;
      const ms = new Date(c.call_timestamp).getTime();
      if (!Number.isFinite(ms)) return false;
      return Date.now() - ms <= MATCH_WINDOW_MS;
    })
    .sort((a, b) => new Date(b.call_timestamp).getTime() - new Date(a.call_timestamp).getTime());

  // Prefer >=5s connected unlogged calls in a burst; otherwise latest unlogged call within 20m
  const autoSelectedCall =
    unloggedRecentCallsWithin20m.find((c) => Number(c.duration_sec || 0) >= 5) ||
    unloggedRecentCallsWithin20m[0] ||
    null;

  const effectiveLinkedCall =
    callSource !== "callsync" || selectedCallLogId === "none"
      ? null
      : selectedCallLogId === "auto"
      ? autoSelectedCall
      : recentCalls.find((c) => String(c.id) === selectedCallLogId) || null;

  const effectiveDurationTier = effectiveLinkedCall ? getCallDurationTier(effectiveLinkedCall) : null;

  const otherConnectedUnloggedCall =
    recentCalls.find(
      (c) =>
        !c.is_already_logged &&
        Number(c.duration_sec || 0) >= 5 &&
        (!effectiveLinkedCall || String(c.id) !== String(effectiveLinkedCall.id))
    ) || null;

  const handleInstantUnreachable = async (opt: { id: string; label: string; code: string }) => {
    if (!lead) return;
    setLoggingUnreachableId(opt.id);
    try {
      const explicitOrAutoCallId =
        callSource === "other_phone" || selectedCallLogId === "none"
          ? undefined
          : selectedCallLogId !== "auto"
          ? Number(selectedCallLogId)
          : autoSelectedCall
          ? Number(autoSelectedCall.id)
          : undefined;

      if (callSource === "other_phone" && !selectedUnlinkedCallId) {
        throw new Error("Select an unlinked phone number from your last 24h CallSync log.");
      }

      const res = await fetch(`/api/leads/${lead.id}/disposition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposition_id: opt.id,
          call_outcome: "unreachable",
          notes: callNotes.trim() ? `[${opt.label}] ${callNotes.trim()}` : `Call Attempt: ${opt.label}`,
          call_source: callSource,
          ...(callSource === "other_phone"
            ? { other_phone_call_id: Number(selectedUnlinkedCallId) }
            : {}),
          ...(explicitOrAutoCallId ? { call_log_id: explicitOrAutoCallId } : {}),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || "Failed to log unreachable call attempt");
      }
      const data = await res.json();
      const updatedLead = data?.lead || data;

      setCallNotes("");
      setSelectedDispId("");
      setSelectedSubDispId("");
      setCallOutcomePending(false);
      setCallSource("callsync");

      if (lead?.id) {
        fetchActivities(lead.id);
        fetchRecentCalls(lead.id);
        fetchScoreBundle(lead.id);
      }

      const willAdvance = Boolean(autoAdvanceOnSave && hasNextLead && onNextLead);

      if (willAdvance) {
        setSlideDirection("next");
        setToastMessage(`Logged "${opt.label}". Advancing to next student...`);
        setSuccessToast(true);
        setTimeout(() => setSuccessToast(false), 3000);
        if (onLeadUpdated) {
          onLeadUpdated(updatedLead, true);
        }
        onNextLead!();
      } else {
        setToastMessage(
          `Logged "${opt.label}" (Attempt #${updatedLead.attempt_count || 1}).`
        );
        setSuccessToast(true);
        setTimeout(() => setSuccessToast(false), 3500);
        if (onLeadUpdated) {
          onLeadUpdated(updatedLead, false);
        }
      }
    } catch (err: any) {
      appToast.error("Error: " + err.message);
    } finally {
      setLoggingUnreachableId(null);
    }
  };

  const handleSaveDynamicOutcome = async (specificDisp?: Disposition) => {
    if (!lead) return;
    const targetDisp = specificDisp || campaignDispositions.find((d) => d.id === selectedDispId);
    if (!targetDisp) {
      appToast.error("Please select a call disposition outcome.");
      return;
    }

    if (targetDisp.sub_dispositions && targetDisp.sub_dispositions.length > 0 && !selectedSubDispId) {
      appToast.error("Please select a specific reason for this disposition.");
      return;
    }

    if (targetDisp.requires_callback && !callbackDate) {
      appToast.error("Please specify a callback date and time for follow-up.");
      return;
    }

    const targetBehavior = targetDisp.category_behavior || targetDisp.category;
    const isUnreach =
      targetBehavior === "unreachable" ||
      ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(targetDisp.code);

    const targetStatus: string | undefined = undefined; // Server resolves target_status from Funnel Stage / behavior

    let notesToSave = callNotes.trim();
    if (selectedSubDispId) {
      const sub = targetDisp.sub_dispositions?.find((s) => s.id === selectedSubDispId);
      if (sub) {
        notesToSave = notesToSave ? `[${sub.name}] ${notesToSave}` : `Reason: ${sub.name}`;
      }
    }

    setSavingDisp(true);
    try {
      const explicitOrAutoCallId =
        callSource === "other_phone" || selectedCallLogId === "none"
          ? undefined
          : selectedCallLogId !== "auto"
          ? Number(selectedCallLogId)
          : autoSelectedCall && (isUnreach || Number(autoSelectedCall.duration_sec || 0) >= 5)
          ? Number(autoSelectedCall.id)
          : undefined;

      if (callSource === "other_phone" && !selectedUnlinkedCallId) {
        throw new Error("Select an unlinked phone number from your last 24h CallSync log.");
      }

      const res = await fetch(`/api/leads/${lead.id}/disposition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposition_id: targetDisp.id,
          sub_disposition_id: selectedSubDispId || undefined,
          call_outcome: isUnreach ? "unreachable" : "connected",
          notes: notesToSave || undefined,
          status: targetStatus,
          callback_at: targetDisp.requires_callback && callbackDate ? callbackDate : undefined,
          call_source: callSource,
          ...(callSource === "other_phone"
            ? { other_phone_call_id: Number(selectedUnlinkedCallId) }
            : {}),
          ...(explicitOrAutoCallId ? { call_log_id: explicitOrAutoCallId } : {}),
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to save call outcome");
      }

      const data = await res.json();
      const updatedLead = data?.lead || data;

      setSelectedDispId("");
      setSelectedSubDispId("");
      setCallbackDate("");
      setCallNotes("");
      setCallOutcomePending(false);
      setCallSource("callsync");

      if (lead.id) {
        fetchActivities(lead.id);
        fetchLockStatus(lead.id);
        fetchRecentCalls(lead.id);
        fetchScoreBundle(lead.id);
      }

      const willAdvance = Boolean(autoAdvanceOnSave && hasNextLead && onNextLead);

      if (willAdvance) {
        setSlideDirection("next");
        setToastMessage(`Saved "${targetDisp.name}". Advancing to next student...`);
        setSuccessToast(true);
        setTimeout(() => setSuccessToast(false), 3000);
        if (onLeadUpdated) {
          onLeadUpdated(updatedLead, true);
        }
        onNextLead!();
      } else {
        setToastMessage(`Saved "${targetDisp.name}" successfully.`);
        setSuccessToast(true);
        setTimeout(() => setSuccessToast(false), 3500);
        if (onLeadUpdated) {
          onLeadUpdated(updatedLead, false);
        }
      }
    } catch (err: any) {
      appToast.error("Error: " + err.message);
    } finally {
      setSavingDisp(false);
    }
  };

  // Dynamic Stage Select options derived from funnel categories + current lead status
  const stageOptions = Array.from(
    new Set(
      [
        "New",
        ...categories.map((c) => (c.target_status || c.label || "").trim()).filter(Boolean),
        lead?.status,
      ].filter(Boolean) as string[]
    )
  );

  // Active dispositions for dynamic rendering (resolved by category_behavior so custom stages appear!)
  const activeReachableDisps = campaignDispositions.filter(
    (d) => d.is_active !== 0 && (d.category_behavior || d.category) !== "unreachable"
  );
  const dynamicUnreachableDisps = campaignDispositions.filter(
    (d) => (d.category_behavior || d.category) === "unreachable" && d.is_active !== 0
  );
  const groupedReachableStages = (() => {
    const map = new Map<
      string,
      { id: string; label: string; behavior: string; order: number; items: Disposition[] }
    >();
    for (const d of activeReachableDisps) {
      const catId = d.category || "neutral";
      const behavior = d.category_behavior || catId;
      const defaultLabel =
        behavior === "positive" ? "Progressing" : behavior === "negative" ? "Closed" : "Follow-up";
      const existing = map.get(catId);
      if (existing) {
        existing.items.push(d);
      } else {
        map.set(catId, {
          id: catId,
          label: d.category_label || defaultLabel,
          behavior,
          order: d.category_order ?? 999,
          items: [d],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.order - b.order);
  })();

  const renderUnreachableIcon = (code: string) => {
    switch (code) {
      case "RNR":
        return <PhoneMissed className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
      case "BUSY":
        return <PhoneOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
      case "SWITCH_OFF":
        return <PowerOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
      case "INVALID_NUM":
        return <Ban className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
      default:
        return <PhoneOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
    }
  };

  const unreachableOptions =
    dynamicUnreachableDisps.length > 0
      ? dynamicUnreachableDisps.map((d) => ({
          id: d.id,
          label: d.name,
          code: d.code,
        }))
      : [
          { id: "disp_rnr", label: "Ringing - No Response", code: "RNR" },
          { id: "disp_busy", label: "Line Busy / Cut", code: "BUSY" },
          { id: "disp_switched_off", label: "Switched Off", code: "SWITCH_OFF" },
          { id: "disp_invalid_num", label: "Invalid / Wrong Number", code: "INVALID_NUM" },
        ];

  // Initials for avatar
  const initials = (lead.name || "S")
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const displayIndex = (leadIndex !== undefined ? leadIndex + 1 : 1).toLocaleString();
  const displayTotal = (totalLeadsCount ?? 0).toLocaleString();

  const getStatusTone = (status?: string | null): "positive" | "warning" | "info" | "danger" | "neutral" => {
    switch (status) {
      case "Admitted":
      case "Interested":
        return "positive";
      case "Follow-up":
      case "Contacted":
        return "info";
      case "Unreachable":
        return "warning";
      case "Not Interested":
      case "Invalid":
        return "danger";
      default:
        return "neutral";
    }
  };

  const getDispTone = (): "positive" | "warning" | "info" | "danger" | "neutral" => {
    const matched = campaignDispositions.find((d) => d.id === lead.disposition_id);
    if (!matched) return getStatusTone(lead.status);
    const behavior = matched.category_behavior || matched.category;
    if (behavior === "positive") return "positive";
    if (behavior === "negative") return "danger";
    if (behavior === "unreachable") return "warning";
    if (behavior === "neutral") return "info";
    return "neutral";
  };

  const noteActivities = activities.filter((a) => a.activity_type === "note");
  const voiceBroadcastActivities = activities.filter((a) => {
    if (a.activity_type !== "call" || !a.metadata) return false;
    try {
      const m = typeof a.metadata === "string" ? JSON.parse(a.metadata) : a.metadata;
      return m?.source === "voice_broadcast";
    } catch {
      return false;
    }
  });
  const priorityScoreValue =
    lead.raw_attributes?.score !== undefined && lead.raw_attributes?.score !== null && String(lead.raw_attributes.score).trim() !== ""
      ? String(lead.raw_attributes.score)
      : lead.priority_score !== undefined && lead.priority_score !== null
      ? String(lead.priority_score)
      : "—";

  return (
    <>
    <Sheet open={isOpen} onOpenChange={(open) => !open && handleAttemptClose()}>
      <SheetContent className="w-full sm:max-w-2xl md:max-w-4xl lg:max-w-[1060px] h-full max-h-screen overflow-hidden p-0 gap-0 flex flex-col md:flex-row bg-card border-l border-border shadow-none">
        {/* LEFT PINNED ATTRIBUTE RAIL (~300-320px desktop, top stacked mobile) */}
        <aside className="w-full md:w-[300px] lg:w-[320px] shrink-0 max-h-[42vh] md:max-h-none border-b md:border-b-0 md:border-r border-border bg-muted/20 overflow-y-auto p-3.5 space-y-3">
          {/* Top Metadata & Lead Stepper Row */}
          <div className="flex items-center justify-between gap-2 pr-9 md:pr-0">
            <span className="font-mono text-[11px] font-medium text-foreground bg-background border border-border px-1.5 py-0.5 rounded-md shrink-0 select-all tabular-nums">
              {lead.lead_code}
            </span>

            {onPrevLead && onNextLead && (
              <div className={cn(
                "flex items-center gap-0.5 rounded-md border bg-background px-0.5 py-0.5 shrink-0 whitespace-nowrap transition-colors",
                isNavigationLocked ? "border-foreground/40 ring-1 ring-foreground/15" : "border-border"
              )}>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 rounded-md hover:bg-muted shrink-0 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 active:scale-[0.97]"
                  disabled={!hasPrevLead || isNavigationLocked}
                  onClick={() => {
                    if (isNavigationLocked) {
                      appToast.error("Please save or log the call outcome before navigating.");
                      return;
                    }
                    setSlideDirection("prev");
                    onPrevLead();
                  }}
                  title={isNavigationLocked ? "Save outcome to unlock navigation" : "Previous Lead (Shortcut: [ or Alt+Left)"}
                  aria-label="Previous Lead"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="text-[11px] text-muted-foreground px-1.5 tabular-nums font-medium select-none whitespace-nowrap">
                  {displayIndex} / {displayTotal}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 rounded-md hover:bg-muted shrink-0 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 active:scale-[0.97]"
                  disabled={!hasNextLead || isNavigationLocked}
                  onClick={() => {
                    if (isNavigationLocked) {
                      appToast.error("Please save or log the call outcome before navigating.");
                      return;
                    }
                    setSlideDirection("next");
                    onNextLead();
                  }}
                  title={isNavigationLocked ? "Save outcome to unlock navigation" : "Next Lead (Shortcut: ] or Alt+Right)"}
                  aria-label="Next Lead"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>

          {/* Compact Identity Header */}
          <div key={lead.id} className="flex items-start justify-between gap-2.5 animate-in fade-in duration-150">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div className="w-11 h-11 md:w-9 md:h-9 rounded-lg bg-background text-foreground font-semibold text-sm md:text-xs flex items-center justify-center border border-border shrink-0">
                {initials}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <SheetTitle className="text-base md:text-[15px] font-semibold tracking-tight text-foreground leading-snug truncate">
                  {lead.name || "Student Profile"}
                </SheetTitle>
                <SheetDescription className="sr-only">
                  Lead record details, call outcome logger, timeline, and attributes for {lead.name || lead.lead_code}.
                </SheetDescription>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <StatusDotBadge tone={getStatusTone(lead.status)} className="h-6 md:h-5 px-2 md:px-1.5 text-xs md:text-[11px]">
                    <span>{lead.status || "New"}</span>
                  </StatusDotBadge>
                  {(lead.attempt_count || 0) > 0 && (
                    <StatusDotBadge
                      tone={(lead.attempt_count || 0) >= 3 ? "danger" : "warning"}
                      className="h-6 md:h-5 px-2 md:px-1.5 text-xs md:text-[11px] tabular-nums"
                      title={`${lead.attempt_count} dial attempt(s)`}
                    >
                      <span>Att {lead.attempt_count || 0}/3</span>
                    </StatusDotBadge>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile Stage & Campaign beside Candidate Name */}
            <div className="flex md:hidden flex-col items-end gap-1 shrink-0 max-w-[44%]">
              {isExemptRole ? (
                <Select
                  value={lead.status || "New"}
                  onValueChange={(val) => {
                    if (val) {
                      onUpdateLeadStatus(lead.id, val);
                      setTimeout(() => fetchActivities(lead.id), 350);
                    }
                  }}
                >
                  <SelectTrigger className="h-7 px-2 text-[11px] font-medium rounded-md border-border bg-background max-w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {stageOptions.map((s) => (
                      <SelectItem key={s} value={s} className="text-xs">
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Badge variant="outline" className="h-6 px-2 text-[11px] font-medium border-border bg-background truncate max-w-full">
                  <Tag className="w-3 h-3 mr-1 text-muted-foreground shrink-0" />
                  <span className="truncate">{lead.status || "New"}</span>
                </Badge>
              )}
              {isExemptRole ? (
                <Select
                  value={lead.campaign_id || "unassigned"}
                  onValueChange={(val) => {
                    if (val !== null) handleCampaignChange(val);
                  }}
                  disabled={updatingCampaign}
                >
                  <SelectTrigger className="h-7 px-2 text-[11px] font-medium rounded-md border-border bg-background max-w-full">
                    <SelectValue placeholder="Campaign" className="min-w-0 overflow-hidden">
                      <span className="truncate">
                        {campaigns.find((c) => c.id === lead.campaign_id)?.name || (lead as any).campaign_name || "No Campaign"}
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned" className="text-xs text-muted-foreground">
                      None (Unattributed)
                    </SelectItem>
                    {campaigns.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Badge variant="secondary" className="h-6 px-2 text-[11px] font-normal truncate max-w-full">
                  <Target className="w-3 h-3 mr-1 text-muted-foreground shrink-0" />
                  <span className="truncate">
                    {campaigns.find((c) => c.id === lead.campaign_id)?.name || (lead as any).campaign_name || "Unattributed"}
                  </span>
                </Badge>
              )}
            </div>
          </div>

          {/* Compact 4-Button Quick Action Strip */}
          <div className="grid grid-cols-4 gap-2 md:gap-1.5">
            <Button
              type="button"
              size="sm"
              onClick={() => handleStartCall()}
              disabled={isDialing || !lead.phone}
              aria-label="Call student"
              title="Call Student"
              className="h-10 md:h-7 px-2 rounded-md bg-foreground hover:bg-foreground/90 text-background shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium cursor-pointer transition-all duration-150 active:scale-[0.97]"
            >
              {isDialing ? <Loader2 className="w-3.5 h-3.5 md:w-3 md:h-3 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5 md:w-3 md:h-3" />}
              <span>Call</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!lead.phone}
              onClick={() => {
                setWaOverridePhone(null);
                setActiveTab("whatsapp");
              }}
              aria-label="WhatsApp student"
              title="WhatsApp Student"
              className="h-10 md:h-7 px-2 rounded-md border-border text-foreground bg-background hover:bg-muted shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium cursor-pointer transition-all duration-150 active:scale-[0.97]"
            >
              <MessageSquare className="w-3.5 h-3.5 md:w-3 md:h-3" />
              <span>WA</span>
            </Button>
            {lead.email ? (
              <a
                href={`mailto:${lead.email}`}
                className="inline-flex items-center justify-center gap-1.5 md:gap-1 h-10 md:h-7 px-2 rounded-md text-xs md:text-[11px] font-medium border border-border bg-background hover:bg-muted text-foreground transition-all duration-150 active:scale-[0.97]"
                title={`Email ${lead.email}`}
              >
                <Mail className="w-3.5 h-3.5 md:w-3 md:h-3 text-muted-foreground" />
                <span>Email</span>
              </a>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled
                className="h-10 md:h-7 px-2 rounded-md border-border bg-background text-muted-foreground shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium"
              >
                <Mail className="w-3.5 h-3.5 md:w-3 md:h-3" />
                <span>Email</span>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsAddContactOpen((prev) => !prev)}
              className="h-10 md:h-7 px-2 rounded-md border-border text-foreground bg-background hover:bg-muted shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium cursor-pointer transition-all duration-150 active:scale-[0.97]"
              title="Add alternate phone number"
            >
              <Plus className="w-3.5 h-3.5 md:w-3 md:h-3" />
              <span>Add #</span>
            </Button>
          </div>

          {/* Inline Confirmation Toast & Status Banners */}
          {successToast && (
            <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-xs font-medium flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-150">
              <CheckCircle2 className="w-3.5 h-3.5 text-foreground shrink-0" />
              <span className="leading-snug">{toastMessage}</span>
            </div>
          )}

          {isNavigationLocked && (
            <div className="px-2.5 py-1.5 rounded-md bg-background border border-foreground/30 text-foreground text-[11px] flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
              <span className="font-medium">Outcome required to unlock navigation</span>
            </div>
          )}

          {lead.is_reassigned && (
            <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-[11px] space-y-1">
              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                <span className="font-medium flex items-center gap-1">
                  <RotateCw className="w-3 h-3 text-muted-foreground shrink-0" />
                  <span>Reassigned (Uncalled)</span>
                </span>
                {lead.previous_disposition_name && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-foreground">
                    Prev: {lead.previous_disposition_name}
                  </span>
                )}
              </div>
              {lead.previous_counselor_name && (
                <div className="text-muted-foreground">From {lead.previous_counselor_name}</div>
              )}
              {lead.previous_notes && (
                <p className="text-muted-foreground line-clamp-2 leading-snug">
                  Last note: {lead.previous_notes}
                </p>
              )}
            </div>
          )}

          {lead.callback_at && (
            <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-[11px] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 tabular-nums">
                <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
                <span className="truncate">
                  Callback:{" "}
                  <strong className="font-medium">
                    {new Date(lead.callback_at).toLocaleString([], {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
              >
                View
              </button>
            </div>
          )}

          {lead.pending_call_disposition && (
            <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-[11px] flex items-start gap-1.5 leading-snug">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-muted-foreground mt-0.5" />
              <span>
                <strong>Pending Disposition:</strong> {lead.pending_call_disposition.call_type} call (
                {lead.pending_call_disposition.duration_sec}s on{" "}
                {lead.pending_call_disposition.matched_label || "Primary"}) has no saved outcome.
              </span>
            </div>
          )}

          {/* Pinned Attribute Rows (icon | label | value) */}
          <div className="pt-1 border-t border-border divide-y divide-border/60">
            {/* Disposition */}
            <div className="py-3 md:py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-sm md:text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground pt-0.5">
                <CheckCircle2 className="w-4 h-4 md:w-3.5 md:h-3.5 text-muted-foreground/80 shrink-0" />
                <span>Disposition</span>
              </span>
              <div className="min-w-0 space-y-1">
                {lead.disposition_name ? (
                  <StatusDotBadge tone={getDispTone()} className="max-w-full h-7 md:h-5 text-xs md:text-[11px]">
                    <span className="truncate">{lead.disposition_name}</span>
                  </StatusDotBadge>
                ) : (
                  <span className="text-sm md:text-[13px] text-muted-foreground">—</span>
                )}
                {lead.sub_disposition_name && (
                  <div className="text-xs md:text-[11px] text-muted-foreground truncate" title={lead.sub_disposition_name}>
                    {lead.sub_disposition_name}
                  </div>
                )}
              </div>
            </div>

            {/* Primary Phone */}
            <div className="py-3 md:py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-sm md:text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground pt-0.5">
                <Phone className="w-4 h-4 md:w-3.5 md:h-3.5 text-muted-foreground/80 shrink-0" />
                <span className="truncate">{lead.phone_label || "Phone"}</span>
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-sm md:text-[13px] font-medium text-foreground tabular-nums truncate">
                    {unmaskedPhone || lead.phone || "—"}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {(currentUser?.role === "admin" || currentUser?.role === "team_lead") &&
                      !unmaskedPhone &&
                      lead.phone && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={handleUnmaskPhone}
                          disabled={isUnmasking}
                          className="h-8 md:h-6 px-2 md:px-1.5 text-xs md:text-[11px] font-medium text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
                          title="Unmask raw phone for compliance"
                        >
                          {isUnmasking ? <Loader2 className="w-3.5 h-3.5 md:w-3 md:h-3 animate-spin" /> : <Eye className="w-3.5 h-3.5 md:w-3 md:h-3" />}
                          <span>Reveal</span>
                        </Button>
                      )}
                    {(currentUser?.role === "admin" || unmaskedPhone) && lead.phone && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleCopyText(unmaskedPhone || lead.phone!, "phone")}
                        className="h-8 w-8 md:h-6 md:w-6 cursor-pointer text-muted-foreground hover:text-foreground"
                        title="Copy Phone"
                        aria-label="Copy Phone"
                      >
                        {copiedField === "phone" ? (
                          <Check className="w-3.5 h-3.5 md:w-3 md:h-3 text-foreground animate-action-pop" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 md:w-3 md:h-3" />
                        )}
                      </Button>
                    )}
                  </div>
                </div>
                <span className="inline-block text-[10px] text-muted-foreground bg-background border border-border rounded px-1 py-0">
                  Primary
                </span>
              </div>
            </div>

            {/* Email (hidden on mobile when empty) */}
            <div className={cn("py-3 md:py-2 grid grid-cols-[100px_1fr] items-center gap-2 text-sm md:text-xs", !lead.email && "hidden md:grid")}>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Mail className="w-4 h-4 md:w-3.5 md:h-3.5 text-muted-foreground/80 shrink-0" />
                <span>Email</span>
              </span>
              <div className="min-w-0 flex items-center justify-between gap-1">
                <span className="text-sm md:text-[13px] text-foreground truncate" title={lead.email || undefined}>
                  {lead.email || "—"}
                </span>
                {lead.email && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => handleCopyText(lead.email!, "email")}
                    className="h-8 w-8 md:h-6 md:w-6 shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                    title="Copy Email"
                    aria-label="Copy Email"
                  >
                    {copiedField === "email" ? (
                      <Check className="w-3.5 h-3.5 md:w-3 md:h-3 text-foreground animate-action-pop" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 md:w-3 md:h-3" />
                    )}
                  </Button>
                )}
              </div>
            </div>

            {/* Assigned Counselor (hidden on mobile for counselors) */}
            <div className={cn("py-3 md:py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-sm md:text-xs", !isExemptRole && "hidden md:grid")}>
              <span className="flex items-center gap-1.5 text-muted-foreground pt-1.5">
                <UserCheck className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                <span>Counselor</span>
              </span>
              <div className="min-w-0 space-y-1">
                <Select
                  value={lead.assigned_to || "unassigned"}
                  disabled={!isExemptRole && Boolean(leadLockInfo?.isLocked)}
                  onValueChange={(val) => {
                    if (val !== null && isExemptRole) {
                      onAssignLead(lead.id, val === "unassigned" ? "" : val);
                      setTimeout(() => {
                        fetchActivities(lead.id);
                        fetchLockStatus();
                      }, 400);
                    }
                  }}
                >
                  <SelectTrigger
                    className={cn(
                      "w-full max-w-full min-w-0 overflow-hidden h-7 text-xs rounded-md border-border bg-background font-medium px-2",
                      (!isExemptRole || leadLockInfo?.isLocked) && !isExemptRole && "opacity-75 cursor-not-allowed bg-muted/30"
                    )}
                  >
                    <SelectValue className="min-w-0 overflow-hidden">
                      <span className="truncate">
                        {users.find((u) => u.id === lead.assigned_to)?.name || "Unassigned Pool"}
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned" className="text-xs">
                      Unassigned Pool
                    </SelectItem>
                    {users.map((u) => (
                      <SelectItem key={u.id} value={u.id} className="text-xs">
                        {u.name} ({u.role.replace("_", " ")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {leadLockInfo?.isLocked && (
                  <p className="text-[11px] text-muted-foreground leading-snug flex items-start gap-1">
                    {isExemptRole ? (
                      <ShieldAlert className="w-3 h-3 shrink-0 mt-0.5" />
                    ) : (
                      <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                    )}
                    <span className="inline-flex items-center gap-1 flex-wrap">
                      <span>
                        {isExemptRole
                          ? `Locked ${leadLockInfo.daysRemaining}d (${leadLockInfo.counselorName}) — override active.`
                          : `Locked ${leadLockInfo.daysRemaining}d under 7-day policy (${leadLockInfo.counselorName}).`}
                      </span>
                      <InfoTip
                        label="7-Day Ownership Lock"
                        description="Locks this lead to its assigned counselor for 7 days after activity so other counselors cannot reassign it. Supervisors and admins can override the lock."
                      />
                    </span>
                  </p>
                )}
              </div>
            </div>

            {/* Admission Stage (moved to header on mobile) */}
            <div className="hidden md:grid py-2 grid-cols-[100px_1fr] items-start gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground pt-1.5">
                <Tag className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                <span>Stage</span>
              </span>
              <div className="min-w-0 space-y-1">
                <Select
                  value={lead.status || "New"}
                  disabled={!isExemptRole}
                  onValueChange={(val) => {
                    if (val) {
                      onUpdateLeadStatus(lead.id, val);
                      setTimeout(() => fetchActivities(lead.id), 350);
                    }
                  }}
                >
                  <SelectTrigger
                    className={cn(
                      "h-7 text-xs rounded-md border-border bg-background font-medium px-2",
                      !isExemptRole && "opacity-75 cursor-not-allowed bg-muted/30"
                    )}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {stageOptions.map((s) => (
                      <SelectItem key={s} value={s} className="text-xs">
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {isExemptRole ? "Supervisor override logged." : "Auto-calculated from call outcomes."}
                </p>
              </div>
            </div>

            {/* Attributed Campaign (moved to header on mobile) */}
            <div className="hidden md:grid py-2 grid-cols-[100px_1fr] items-center gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Target className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                <span>Campaign</span>
              </span>
              <div className="min-w-0">
                <Select
                  value={lead.campaign_id || "unassigned"}
                  onValueChange={(val) => {
                    if (val !== null) handleCampaignChange(val);
                  }}
                  disabled={updatingCampaign || !isExemptRole}
                >
                  <SelectTrigger className="w-full max-w-full min-w-0 overflow-hidden h-7 text-xs rounded-md border-border bg-background font-medium px-2">
                    <SelectValue placeholder="Select campaign..." className="min-w-0 overflow-hidden">
                      <span className="truncate">
                        {campaigns.find((c) => c.id === lead.campaign_id)?.name || (lead as any).campaign_name || "None (Unattributed)"}
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned" className="text-xs text-muted-foreground">
                      None (Unattributed)
                    </SelectItem>
                    {campaigns.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Enrolled Date (desktop only) */}
            <div className="hidden md:grid py-2 grid-cols-[100px_1fr] items-center gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                <span>Enrolled</span>
              </span>
              <span className="text-[13px] text-foreground tabular-nums">
                {new Date(lead.created_at).toLocaleDateString()}
              </span>
            </div>

            {/* Tags */}
            <div className="py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground pt-0.5">
                <Bookmark className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                <span>Tags</span>
              </span>
              <div className="flex items-center gap-1 flex-wrap min-w-0">
                {leadTags && leadTags.length > 0 ? (
                  leadTags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium bg-background text-foreground border border-border animate-action-pop"
                    >
                      #{t}
                    </span>
                  ))
                ) : (
                  <span className="text-[13px] text-muted-foreground">—</span>
                )}
              </div>
            </div>
          </div>

          {/* Saved Alternate / Guardian Numbers */}
          {lead.alternate_contacts && lead.alternate_contacts.length > 0 && (
            <div className="pt-2 border-t border-border space-y-2">
              <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                <span>Alternate Contacts</span>
                <span className="tabular-nums text-[11px]">{lead.alternate_contacts.length}</span>
              </div>
              <div className="space-y-1.5">
                {lead.alternate_contacts.map((cnt) => (
                  <div
                    key={cnt.id}
                    className="p-2 rounded-md border border-border bg-background space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-[11px] font-medium px-1.5 py-0 rounded bg-muted text-foreground border border-border">
                          {cnt.label}
                        </span>
                        {(cnt.is_whatsapp || (lead.whatsapp_phone && lead.whatsapp_phone === cnt.phone)) && (
                          <span className="text-[10px] font-medium text-muted-foreground">WA Default</span>
                        )}
                      </div>
                      {cnt.added_by_name && (
                        <span className="text-[10px] text-muted-foreground truncate">
                          by {cnt.added_by_name}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[13px] font-medium text-foreground tabular-nums">
                      {cnt.phone}
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleStartCall(cnt.id)}
                        disabled={isDialing}
                        className="h-6 px-2 text-[11px] font-medium gap-1 bg-foreground hover:bg-foreground/90 text-background rounded-md cursor-pointer"
                      >
                        <PhoneCall className="w-3 h-3" />
                        <span>Call</span>
                      </Button>
                      {cnt.whatsapp_status !== "invalid" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleWhatsAppContact(cnt.phone)}
                          className="h-6 px-2 text-[11px] font-medium gap-1 border-border text-foreground hover:bg-muted rounded-md cursor-pointer"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>WA</span>
                        </Button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground px-1.5">No WA</span>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={switchingContactId === cnt.id}
                        onClick={() => handlePromoteContact(cnt.id)}
                        className="h-6 px-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-md cursor-pointer"
                      >
                        {switchingContactId === cnt.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <span>Primary</span>
                        )}
                      </Button>
                      {!(cnt.is_whatsapp || (lead.whatsapp_phone && lead.whatsapp_phone === cnt.phone)) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={switchingContactId === cnt.id}
                          onClick={() => handleSetWhatsAppContact(cnt.id)}
                          className="h-6 px-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-md cursor-pointer"
                        >
                          <span>Set WA</span>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* RIGHT TABBED CANVAS */}
        <div className="flex-1 min-w-0 flex flex-col bg-card overflow-hidden gap-0 relative">
          {/* Attio-Style Underline Tab Bar */}
          <div
            role="tablist"
            aria-label="Lead sections"
            className="w-full flex items-center justify-start gap-0.5 h-10 px-3 sm:px-4 pr-14 bg-card border-b border-border shrink-0 overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: "overview" as const, label: "Overview", icon: LayoutGrid },
                { id: "activity" as const, label: "Activity", icon: Activity, count: activities.length },
                { id: "calls" as const, label: "Calls", icon: PhoneCall, count: recentCalls.length },
                {
                  id: "voice_broadcast" as const,
                  label: "Voice Broadcast",
                  icon: Volume2,
                  count: voiceBroadcastActivities.length,
                },
                { id: "whatsapp" as const, label: "WhatsApp", icon: MessageCircle },
                {
                  id: "notes" as const,
                  label: "Notes",
                  icon: FileText,
                  count: noteActivities.length + (lead.notes ? 1 : 0),
                },
                {
                  id: "details" as const,
                  label: "Details",
                  icon: SlidersHorizontal,
                  count: dynamicAttributes.length,
                  alwaysShowCount: true,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const showCount =
                "count" in tab &&
                typeof tab.count === "number" &&
                (tab.count > 0 || ("alwaysShowCount" in tab && tab.alwaysShowCount));

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1 flex-none h-10 px-2 text-xs rounded-t-md border-0 border-b-2 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-0",
                    isActive
                      ? "border-b-foreground text-foreground font-medium"
                      : "border-b-transparent text-muted-foreground font-normal hover:bg-muted/50 hover:text-foreground"
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {showCount && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums leading-none">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {isReadOnlyGlobalLookup && (
            <div className="flex items-center gap-2 px-3 sm:px-4 py-1.5 bg-muted/40 border-b border-border text-[11px] text-muted-foreground shrink-0">
              <Eye className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">
                Read-only global lookup —{" "}
                <span className="font-medium text-foreground">
                  {lead.assigned_user_name ? `Assigned to ${lead.assigned_user_name}` : "Unassigned"}
                </span>
              </span>
            </div>
          )}

          {/* Scrollable Tab Canvas Body */}
          {Math.abs(swipeOffsetX) > 28 && (
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 flex items-center justify-center w-8 h-8 rounded-full bg-foreground/90 text-background shadow-md animate-action-pop",
                swipeOffsetX < 0 ? "right-3" : "left-3"
              )}
            >
              {swipeOffsetX < 0 ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </div>
          )}
          <div
            ref={scrollRef}
            key={lead.id}
            onTouchStart={handleDrawerTouchStart}
            onTouchMove={handleDrawerTouchMove}
            onTouchEnd={handleDrawerTouchEnd}
            style={{
              transform: swipeOffsetX !== 0 ? `translateX(${swipeOffsetX}px)` : undefined,
              opacity: swipeOffsetX !== 0 ? Math.max(0.65, 1 - Math.abs(swipeOffsetX) / 220) : undefined,
              transition: swipeOffsetX === 0 ? "transform 180ms ease-out, opacity 180ms ease-out" : "none",
            }}
            className={cn(
              activeTab === "whatsapp"
                ? "flex-1 min-h-0 flex flex-col overflow-hidden p-0"
                : "flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 overscroll-contain touch-pan-y",
              slideDirection === "next" && "animate-slide-next",
              slideDirection === "prev" && "animate-slide-prev",
              slideDirection === "none" && "animate-in fade-in-60 duration-150"
            )}
          >
            {/* TAB 1: OVERVIEW */}
            {activeTab === "overview" && (
            <div key={activeTab} role="tabpanel" className="space-y-4 m-0 focus-visible:outline-none animate-tab-in">
              <LeadProfileHealthCard
                score={scoreBreakdown?.final_score ?? lead.priority_score ?? 0}
                breakdown={scoreBreakdown}
                config={scoringConfig}
                lead={lead}
              />

              {/* 3x2 Flat Highlight Cards (Attio style, zero nested boxes) */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Highlights</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {schemaMeta
                    .filter((m) => m.is_visible !== 0)
                    .slice(0, 4)
                    .map((field) => {
                      const rawVal = lead.raw_attributes?.[field.key_name];
                      const displayVal =
                        rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== ""
                          ? String(rawVal)
                          : "—";
                      return (
                        <div
                          key={field.key_name}
                          className="rounded-lg border border-border bg-card px-3 py-2 space-y-0.5 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                            <span className="truncate">{field.display_label}</span>
                            <SlidersHorizontal className="w-3 h-3 text-muted-foreground/70 shrink-0" />
                          </div>
                          <div
                            className="text-[13px] font-medium text-foreground truncate"
                            title={displayVal !== "—" ? displayVal : undefined}
                          >
                            {displayVal}
                          </div>
                        </div>
                      );
                    })}

                  <div className="rounded-lg border border-border bg-card px-3 py-2 space-y-0.5 min-w-0">
                    <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span className="truncate">Priority Score</span>
                        <InfoTip
                          label="Priority Score"
                          formula="0–100 = Primary/Academic Weight + Call Outcome Weight − Attempt Penalty"
                          description="Blends profile completeness & academic fit with recent call outcomes, minus a penalty for repeated unanswered attempts."
                        />
                      </span>
                      <Gauge className="w-3 h-3 text-muted-foreground/70 shrink-0" />
                    </div>
                    <div className="text-[13px] font-medium text-foreground tabular-nums truncate">
                      {priorityScoreValue}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-card px-3 py-2 space-y-0.5 min-w-0">
                    <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                      <span className="truncate">Attempts</span>
                      <Hash className="w-3 h-3 text-muted-foreground/70 shrink-0" />
                    </div>
                    <div className="text-[13px] font-medium text-foreground tabular-nums truncate">
                      {lead.attempt_count || 0} / 3
                    </div>
                  </div>
                </div>
              </div>

              {/* Compact Call Outcome & Rapid Logger */}
              <div
                className={cn(
                  "bg-card border rounded-lg p-3.5 space-y-3 shadow-none transition-colors duration-150",
                  isNavigationLocked ? "border-foreground/40 ring-1 ring-foreground/15" : "border-border"
                )}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>Call Outcome</span>
                    </span>
                    {isNavigationLocked && (
                      <StatusDotBadge tone="warning" className="h-5 px-1.5 text-[11px]">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Outcome Required</span>
                      </StatusDotBadge>
                    )}
                  </div>

                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer select-none">
                    <Checkbox
                      checked={autoAdvanceOnSave}
                      onCheckedChange={(checked) => {
                        const val = Boolean(checked);
                        setAutoAdvanceOnSave(val);
                        if (typeof window !== "undefined") {
                          localStorage.setItem("dreamdesk_auto_advance_leads", val ? "1" : "0");
                        }
                      }}
                      className="h-3.5 w-3.5 rounded"
                    />
                    <span className="text-[11px] font-medium">Auto-advance</span>
                  </label>
                </div>

                {/* AI Pre-Call Brief & Notes Parser */}
                <LeadAiCopilotBar
                  leadId={lead.id}
                  notesText={callNotes}
                  onApplyParsedNotes={(parsed) => {
                    if (parsed.disposition_id) setSelectedDispId(parsed.disposition_id);
                    if (parsed.sub_disposition_id) setSelectedSubDispId(parsed.sub_disposition_id);
                    if (parsed.callback_at) setCallbackDate(parsed.callback_at);
                    if (parsed.clean_notes) setCallNotes(parsed.clean_notes);
                  }}
                  onFieldApplied={(_field, label, value) => {
                    setToastMessage(`Updated ${label} → "${value}"`);
                    setSuccessToast(true);
                    setTimeout(() => setSuccessToast(false), 2500);
                    fetchActivities(lead.id);
                  }}
                />

                {/* Latest Call Context Strip */}
                <div className="rounded-md border border-border bg-muted/30 px-2.5 py-2 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {callSource === "other_phone" ? (
                        <>
                          <Smartphone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <span className="text-xs font-medium text-foreground">Other Phone (Unlinked CallSync)</span>
                          <StatusDotBadge tone="neutral" className="text-[10px] h-5 px-1.5">
                            Links on Save
                          </StatusDotBadge>
                        </>
                      ) : effectiveLinkedCall ? (
                        <>
                          {isCallInbound(effectiveLinkedCall) ? (
                            <PhoneIncoming className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          ) : (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          )}
                          <StatusDotBadge
                            tone={
                              effectiveDurationTier === "unanswered" || effectiveDurationTier === "short_drop"
                                ? "warning"
                                : "positive"
                            }
                            className="text-[10px] h-5 px-1.5"
                          >
                            {effectiveDurationTier === "unanswered"
                              ? "No Answer · 0s"
                              : effectiveDurationTier === "short_drop"
                              ? `Short Drop · ${effectiveLinkedCall.duration_sec}s`
                              : `Talk ${formatCallDuration(Number(effectiveLinkedCall.duration_sec || 0))}`}
                          </StatusDotBadge>
                          <span className="text-xs text-foreground truncate max-w-[130px]">
                            {effectiveLinkedCall.caller_name || "Unknown"}
                          </span>
                          {effectiveLinkedCall.user_id &&
                            currentUser?.id &&
                            effectiveLinkedCall.user_id !== currentUser.id && (
                              <Badge variant="outline" className="text-[10px] h-4 px-1.5 bg-background text-muted-foreground border-border">
                                Colleague
                              </Badge>
                            )}
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {formatTimeAgo(effectiveLinkedCall.call_timestamp)}
                          </span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <span className="text-xs text-muted-foreground">
                            {unlinkedCalls.length > 0
                              ? "Waiting for CallSync (up to 5m) or Other Phone"
                              : "Waiting for CallSync (up to 5m)"}
                          </span>
                        </>
                      )}
                      <InfoTip
                        label="Call Verification"
                        formula=">=5s Connected · 1–4s Short Drop · 0s Unanswered"
                        description="Matches your logged outcome against synced phone records within a 5-minute CallSync match window around the call."
                      />
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {callSource === "callsync" && recentCalls.length > (effectiveLinkedCall ? 1 : 0) && (
                        <button
                          type="button"
                          onClick={() => setShowCallSwitcher((prev) => !prev)}
                          className="h-6 px-2 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer transition-colors"
                        >
                          {showCallSwitcher ? "Close" : "Change"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => fetchRecentCalls(lead.id)}
                        disabled={refreshingCalls}
                        title="Refresh recent synced calls"
                        aria-label="Refresh recent synced calls"
                        className="h-6 w-6 rounded-md border border-border bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <RotateCw className={cn("w-3 h-3", refreshingCalls && "animate-spin")} />
                      </button>
                      {unlinkedCalls.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCallSource((prev) => (prev === "other_phone" ? "callsync" : "other_phone"));
                            setShowCallSwitcher(false);
                          }}
                          className={cn(
                            "h-6 px-2 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors",
                            callSource === "other_phone"
                              ? "bg-foreground text-background border-foreground hover:bg-foreground/90"
                              : "bg-background border-border text-muted-foreground hover:text-foreground"
                          )}
                          title="Link an unlinked phone number from your last 24h CallSync log"
                        >
                          <Smartphone className="w-3 h-3" />
                          <span>Other Phone ({unlinkedCalls.length})</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {callSource === "callsync" && effectiveDurationTier === "short_drop" && effectiveLinkedCall && (
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>Short connect ({effectiveLinkedCall.duration_sec}s) — accidental drop or voicemail?</span>
                    </div>
                  )}

                  {callSource === "other_phone" && unlinkedCalls.length > 0 && (
                    <div className="space-y-1 pt-0.5">
                      <select
                        value={selectedUnlinkedCallId}
                        onChange={(e) => setSelectedUnlinkedCallId(e.target.value)}
                        aria-label="Select unlinked phone number from your last 24h CallSync log"
                        className="w-full h-7 rounded-md border border-border bg-background px-2 text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      >
                        {unlinkedCalls.map((uc: any) => (
                          <option key={uc.id} value={String(uc.id)}>
                            {uc.contact_number} · {uc.call_type} · {formatCallDuration(Number(uc.duration_sec || 0))} · {formatTimeAgo(uc.call_timestamp)}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-muted-foreground">
                        Links this number to alternate contacts and verifies against its call duration.
                      </p>
                    </div>
                  )}

                  {showCallSwitcher && callSource === "callsync" && recentCalls.length > 0 && (
                    <div className="pt-1.5 border-t border-border space-y-1 max-h-40 overflow-y-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCallLogId("auto");
                          setShowCallSwitcher(false);
                        }}
                        className={cn(
                          "w-full text-left px-2 py-1 rounded-md text-[11px] flex items-center justify-between cursor-pointer transition-colors",
                          selectedCallLogId === "auto"
                            ? "bg-muted text-foreground font-medium"
                            : "hover:bg-muted/60 text-muted-foreground"
                        )}
                      >
                        <span>Auto-select latest unlogged call (within 20m)</span>
                        {selectedCallLogId === "auto" && <Check className="w-3 h-3 shrink-0" />}
                      </button>
                      {recentCalls.map((c) => {
                        const tier = getCallDurationTier(c);
                        const isPicked = selectedCallLogId === String(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCallLogId(String(c.id));
                              setShowCallSwitcher(false);
                            }}
                            className={cn(
                              "w-full text-left px-2 py-1 rounded-md text-[11px] flex items-center justify-between gap-2 cursor-pointer transition-colors",
                              isPicked ? "bg-muted text-foreground font-medium" : "hover:bg-muted/60 text-foreground"
                            )}
                          >
                            <span className="truncate tabular-nums">
                              {isCallInbound(c) ? "In" : "Out"} ·{" "}
                              {tier === "unanswered"
                                ? "0s (No Answer)"
                                : formatCallDuration(Number(c.duration_sec || 0))}{" "}
                              · {c.caller_name || "Unknown"} · {formatTimeAgo(c.call_timestamp)}
                              {c.is_already_logged ? " (Logged)" : ""}
                            </span>
                            {isPicked && <Check className="w-3 h-3 shrink-0" />}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCallLogId("none");
                          setShowCallSwitcher(false);
                        }}
                        className={cn(
                          "w-full text-left px-2 py-1 rounded-md text-[11px] flex items-center justify-between cursor-pointer transition-colors",
                          selectedCallLogId === "none"
                            ? "bg-muted text-foreground font-medium"
                            : "hover:bg-muted/60 text-muted-foreground"
                        )}
                      >
                        <span>Do not link a call</span>
                        {selectedCallLogId === "none" && <Check className="w-3 h-3 shrink-0" />}
                      </button>
                    </div>
                  )}
                </div>

                {/* Dynamic Funnel Stage Outcome Trays */}
                {groupedReachableStages.length === 0 ? (
                  <div className="p-3 rounded-md border border-dashed border-border text-center text-xs text-muted-foreground">
                    No active call dispositions configured for this campaign.
                  </div>
                ) : (
                  <div
                    className={cn(
                      "space-y-2.5 transition-opacity",
                      callSource === "callsync" && effectiveDurationTier === "unanswered" && "opacity-85"
                    )}
                  >
                    {groupedReachableStages.map((stageGroup) => {
                      const StageIcon =
                        stageGroup.behavior === "positive"
                          ? Flame
                          : stageGroup.behavior === "negative"
                          ? XCircle
                          : Clock;
                      const ItemIcon =
                        stageGroup.behavior === "positive"
                          ? CheckCircle2
                          : stageGroup.behavior === "negative"
                          ? XCircle
                          : Clock;

                      return (
                        <div key={stageGroup.id} className="space-y-1.5">
                          <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                            <StageIcon className="w-3 h-3" />
                            <span>{stageGroup.label}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {stageGroup.items.map((disp) => {
                              const isSelected = selectedDispId === disp.id;
                              return (
                                <button
                                  key={disp.id}
                                  type="button"
                                  onClick={() => {
                                    if (isSelected) {
                                      setSelectedDispId("");
                                      setSelectedSubDispId("");
                                      setCallbackDate("");
                                    } else {
                                      setSelectedDispId(disp.id);
                                      setSelectedSubDispId("");
                                      setCallbackDate("");
                                    }
                                  }}
                                  className={cn(
                                    "inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-xs font-medium border transition-all duration-150 active:scale-[0.97] cursor-pointer select-none",
                                    isSelected
                                      ? "bg-foreground text-background border-foreground"
                                      : "bg-background border-border hover:bg-muted text-foreground"
                                  )}
                                >
                                  <ItemIcon
                                    className={cn(
                                      "w-3 h-3 shrink-0",
                                      isSelected ? "text-background" : "text-muted-foreground"
                                    )}
                                  />
                                  <span>{disp.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Instant 1-Click Unreachable Attempts (lucide icons, no emojis) */}
                <div
                  className={cn(
                    "space-y-1.5 pt-2 border-t border-border transition-opacity",
                    callSource === "callsync" && effectiveDurationTier === "unanswered" && "rounded-md border bg-muted/30 p-2.5",
                    callSource === "callsync" && effectiveDurationTier === "connected" && "opacity-75"
                  )}
                >
                  {/* Await Call Log (Auto-Disposition Watch) */}
                  <div className="rounded-md border border-border bg-muted/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                        <Timer className="w-3.5 h-3.5 text-primary" />
                        <span>Auto-Log from Phone Call</span>
                      </span>
                      {callWatch?.status === "waiting" ? (
                        (() => {
                          const remSec = Math.max(
                            0,
                            Math.floor((new Date(callWatch.expires_at).getTime() - watchNowMs) / 1000)
                          );
                          const mm = String(Math.floor(remSec / 60)).padStart(2, "0");
                          const ss = String(remSec % 60).padStart(2, "0");
                          return (
                            <div className="flex items-center gap-2">
                              <StatusDotBadge tone="info" className="text-[11px] tabular-nums">
                                Waiting for log · {mm}:{ss}
                              </StatusDotBadge>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={togglingWatch}
                                onClick={handleCancelCallWatch}
                                className="h-6 px-2 text-[11px] text-muted-foreground hover:text-destructive cursor-pointer"
                              >
                                Cancel
                              </Button>
                            </div>
                          );
                        })()
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5">
                            {([5, 10] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setWatchDurationMins(m)}
                                className={cn(
                                  "px-1.5 py-0.5 text-[11px] font-medium rounded-sm cursor-pointer transition-colors",
                                  watchDurationMins === m
                                    ? "bg-muted text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {m}m
                              </button>
                            ))}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={togglingWatch}
                            onClick={handleStartCallWatch}
                            className="h-7 px-2.5 text-xs gap-1.5 cursor-pointer"
                          >
                            {togglingWatch ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <PhoneCall className="w-3 h-3 text-primary" />
                            )}
                            <span>Await Call Log ({watchDurationMins}m)</span>
                          </Button>
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      Watches all numbers linked to this lead for {watchDurationMins} minutes. When CallSync receives the call, unanswered calls auto-log RNR and connected calls mark Contacted.
                    </p>
                  </div>

                  {(() => {
                    const isManagerUser = currentUser?.role === "admin" || currentUser?.role === "team_lead";
                    if (!isManagerUser) return null;
                    const cooldownMs = lead.cooldown_until ? new Date(lead.cooldown_until).getTime() : NaN;
                    const isCooldownActive = !Number.isNaN(cooldownMs) && cooldownMs > Date.now();
                    const isCooldownLocked = isCooldownActive && !isManagerUser;
                    const hasConnectedHistory =
                      lead.call_outcome === "answered" ||
                      recentCalls.some((c) => Number(c.duration_sec || 0) >= 5);

                    return (
                      <>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 flex-wrap">
                            <PhoneOff className="w-3 h-3" />
                            <span>Quick Unreachable</span>
                            {callSource === "callsync" && effectiveDurationTier === "unanswered" && (
                              <StatusDotBadge tone="warning" className="text-[10px] h-4 px-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
                                Suggested for 0s call
                              </StatusDotBadge>
                            )}
                            {hasConnectedHistory && (
                              <StatusDotBadge tone="info" className="text-[10px] h-4 px-1.5">
                                Protected (connected history)
                              </StatusDotBadge>
                            )}
                            {isCooldownActive && (
                              <StatusDotBadge tone="warning" className="text-[10px] h-4 px-1.5 tabular-nums">
                                Cooldown until {new Date(cooldownMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </StatusDotBadge>
                            )}
                          </span>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            Attempt {lead.attempt_count || 0}/3 · 3h cooldown
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {unreachableOptions.map((opt) => (
                            <Button
                              key={opt.code}
                              variant="outline"
                              size="sm"
                              disabled={loggingUnreachableId !== null || savingDisp || isCooldownLocked}
                              onClick={() => handleInstantUnreachable(opt)}
                              className={cn(
                                "h-7 px-2.5 text-xs font-medium border-border hover:bg-muted text-foreground rounded-md gap-1.5 cursor-pointer shadow-none select-none transition-all duration-150 active:scale-[0.97]",
                                loggingUnreachableId === opt.id && "bg-muted border-foreground/40"
                              )}
                              title={
                                isCooldownLocked
                                  ? `Cooldown active until ${new Date(cooldownMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                                  : `Log ${opt.label} and apply 3h retry cooldown`
                              }
                            >
                              {loggingUnreachableId === opt.id ? (
                                <RotateCw className="w-3 h-3 animate-spin text-muted-foreground shrink-0" />
                              ) : (
                                renderUnreachableIcon(opt.code)
                              )}
                              <span>{opt.label}</span>
                            </Button>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

            </div>
            )}

            {/* TAB 2: ACTIVITY (Lazy-mounted LeadTimeline) */}
            {activeTab === "activity" && (
            <div key={activeTab} role="tabpanel" className="m-0 focus-visible:outline-none animate-tab-in">
                <LeadTimeline
                  lead={lead}
                  activities={activities}
                  loading={loadingActivities}
                  onRefresh={() => {
                    if (lead?.id) {
                      fetchActivities(lead.id);
                      fetchScoreBundle(lead.id);
                    }
                  }}
                  onAddNote={handleAddNote}
                  currentUser={currentUser}
                  dispositions={campaignDispositions}
                  scoringConfig={scoringConfig}
                  onDispositionAttached={(updatedLead) => {
                    if (lead?.id) {
                      fetchActivities(lead.id);
                      fetchRecentCalls(lead.id);
                      fetchScoreBundle(lead.id);
                    }
                    if (updatedLead && onLeadUpdated) {
                      onLeadUpdated(updatedLead, false);
                    }
                  }}
                />
            </div>
            )}

            {/* TAB 3: CALLS (Dedicated Synced Calls List) */}
            {activeTab === "calls" && (
            <div key={activeTab} role="tabpanel" className="space-y-3 m-0 focus-visible:outline-none animate-tab-in">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Synced Calls</span>
                  <span className="tabular-nums">({recentCalls.length})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fetchRecentCalls(lead.id)}
                    disabled={refreshingCalls}
                    className="h-7 px-2.5 text-xs font-medium rounded-md border-border gap-1.5 shadow-none cursor-pointer"
                  >
                    <RotateCw className={cn("w-3 h-3", refreshingCalls && "animate-spin")} />
                    <span>Refresh</span>
                  </Button>
                  {unlinkedCalls.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCallSource((prev) => (prev === "other_phone" ? "callsync" : "other_phone"))}
                      className={cn(
                        "h-7 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors",
                        callSource === "other_phone"
                          ? "bg-foreground text-background border-foreground"
                          : "bg-background border-border text-foreground hover:bg-muted"
                      )}
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>Other Phone ({unlinkedCalls.length})</span>
                    </button>
                  )}
                </div>
              </div>

              {callSource === "other_phone" && unlinkedCalls.length > 0 && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
                  <span className="text-xs text-muted-foreground">Unlinked number from your last 24h CallSync log:</span>
                  <select
                    value={selectedUnlinkedCallId}
                    onChange={(e) => setSelectedUnlinkedCallId(e.target.value)}
                    aria-label="Select unlinked phone number"
                    className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                  >
                    {unlinkedCalls.map((uc: any) => (
                      <option key={uc.id} value={String(uc.id)}>
                        {uc.contact_number} · {uc.call_type} · {formatCallDuration(Number(uc.duration_sec || 0))} · {formatTimeAgo(uc.call_timestamp)}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-muted-foreground">
                    Saving an outcome links this number to alternate contacts and verifies against its call duration.
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
                {recentCalls.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No synced calls found for this student yet.
                  </div>
                ) : (
                  recentCalls.map((c, idx) => {
                    const tier = getCallDurationTier(c);
                    const isInbound = isCallInbound(c);
                    const callLabel = getCallLabel(c);
                    const isMissedOrRejected = callLabel === "Missed" || callLabel === "Rejected";
                    const isPlaying = playingCallId === Number(c.id);
                    const isLinked =
                      callSource === "callsync" &&
                      (selectedCallLogId === String(c.id) ||
                        (selectedCallLogId === "auto" && autoSelectedCall && String(autoSelectedCall.id) === String(c.id)));
                    return (
                      <div
                        key={c.id}
                        style={{ "--feed-delay": `${Math.min(idx, 5) * 25}ms` } as React.CSSProperties}
                        className={cn(
                          "px-3 py-2.5 space-y-2 text-xs transition-colors animate-feed-in",
                          isLinked ? "bg-muted/40" : "hover:bg-muted/20"
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isMissedOrRejected ? (
                              <PhoneMissed className="w-4 h-4 text-rose-500 shrink-0" />
                            ) : isInbound ? (
                              <PhoneIncoming className="w-4 h-4 text-sky-500 shrink-0" />
                            ) : (
                              <PhoneOutgoing className={cn("w-4 h-4 shrink-0", tier === "connected" ? "text-emerald-500" : "text-blue-500")} />
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[13px] font-medium text-foreground">
                                  {callLabel}
                                </span>
                                <StatusDotBadge
                                  tone={tier === "connected" ? "positive" : "warning"}
                                  className="h-5 px-1.5 text-[10px] tabular-nums"
                                >
                                  {tier === "unanswered"
                                    ? "No Answer · 0s"
                                    : tier === "short_drop"
                                    ? `Short Drop · ${c.duration_sec}s`
                                    : formatCallDuration(Number(c.duration_sec || 0))}
                                </StatusDotBadge>
                                {c.is_already_logged && (
                                  <Badge variant="outline" className="h-4 px-1.5 text-[10px] border-border text-muted-foreground">
                                    Logged
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-foreground tabular-nums truncate">
                                {c.caller_name || "Unknown"} · {formatTimeAgo(c.call_timestamp)}
                                {c.call_timestamp && ` · ${new Date(c.call_timestamp).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`}
                              </div>
                              {(c.sim_label ||
                                (c.ring_sec != null && Number(c.ring_sec) > 0) ||
                                c.never_attended === 1 ||
                                (c.callback_after_sec != null && Number(c.callback_after_sec) > 0) ||
                                c.contact_name) && (
                                <div className="flex items-center gap-1 flex-wrap pt-0.5">
                                  {c.sim_label && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] font-normal border-border/70 text-muted-foreground bg-muted/30"
                                    >
                                      {c.sim_label}
                                    </Badge>
                                  )}
                                  {c.ring_sec != null && Number(c.ring_sec) > 0 && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] font-normal border-border/70 text-muted-foreground bg-muted/30 tabular-nums"
                                    >
                                      Ring {c.ring_sec}s
                                    </Badge>
                                  )}
                                  {c.never_attended === 1 && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] font-normal border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/10"
                                    >
                                      Never Attended
                                    </Badge>
                                  )}
                                  {c.callback_after_sec != null && Number(c.callback_after_sec) > 0 && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] font-normal border-border/70 text-muted-foreground bg-muted/30 tabular-nums"
                                    >
                                      Callback {c.callback_after_sec}s
                                    </Badge>
                                  )}
                                  {c.contact_name && (
                                    <Badge
                                      variant="outline"
                                      className="h-4 px-1.5 text-[10px] font-normal border-border/70 text-muted-foreground bg-muted/30"
                                    >
                                      {c.contact_name}
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {c.recording_url && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setPlayingCallId(isPlaying ? null : Number(c.id))}
                                className="h-7 px-2 text-[11px] font-medium rounded-md border-border gap-1 shadow-none cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                <span>{isPlaying ? "Hide" : "Play"}</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant={isLinked ? "default" : "outline"}
                              size="sm"
                              onClick={() => {
                                setCallSource("callsync");
                                setSelectedCallLogId(isLinked ? "auto" : String(c.id));
                              }}
                              className={cn(
                                "h-7 px-2.5 text-[11px] font-medium rounded-md shrink-0 shadow-none cursor-pointer",
                                isLinked
                                  ? "bg-foreground text-background hover:bg-foreground/90"
                                  : "border-border text-foreground hover:bg-muted"
                              )}
                            >
                              {isLinked ? "Linked" : "Link"}
                            </Button>
                          </div>
                        </div>
                        {c.recording_url && isPlaying && (
                          <div className="pl-6">
                            <audio controls autoPlay preload="none" src={c.recording_url} className="w-full h-8" />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            )}

            {/* TAB 3b: VOICE BROADCAST (Dedicated Smartflo IVR Logs) */}
            {activeTab === "voice_broadcast" && (
            <div key={activeTab} role="tabpanel" className="space-y-3 m-0 focus-visible:outline-none animate-tab-in">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Voice / IVR Broadcasts ({voiceBroadcastActivities.length})</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={loadingActivities}
                  onClick={() => fetchActivities(lead.id)}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
                >
                  <RotateCw className={`w-3 h-3 ${loadingActivities ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </Button>
              </div>

              <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
                {loadingActivities && voiceBroadcastActivities.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading voice broadcast logs...</span>
                  </div>
                ) : voiceBroadcastActivities.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No voice broadcast calls recorded for this lead yet.
                  </div>
                ) : (
                  voiceBroadcastActivities.map((act) => {
                    let meta: Record<string, any> = {};
                    try {
                      meta = typeof act.metadata === "string" ? JSON.parse(act.metadata) : act.metadata || {};
                    } catch {
                      meta = {};
                    }
                    const dur = Number(meta.duration_sec || 0);
                    const isAnswered = dur > 0 || act.new_value === "completed";
                    const hasDtmf =
                      meta.dtmf !== undefined &&
                      meta.dtmf !== null &&
                      String(meta.dtmf).trim() !== "" &&
                      String(meta.dtmf).toLowerCase() !== "none";

                    return (
                      <div key={act.id} className="p-3 space-y-2 hover:bg-muted/20 transition-colors">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <StatusDotBadge tone={isAnswered ? "positive" : "danger"}>
                              {isAnswered ? "Answered" : act.new_value || "Missed"}
                            </StatusDotBadge>
                            <Badge variant="outline" className="text-[11px] h-5 px-1.5 font-normal tabular-nums">
                              Duration: {dur}s
                            </Badge>
                            {hasDtmf && (
                              <Badge
                                variant="outline"
                                className="text-[11px] h-5 px-1.5 font-semibold border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 tabular-nums"
                              >
                                DTMF: Key {String(meta.dtmf)}
                              </Badge>
                            )}
                          </div>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {new Date(
                              /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(act.created_at)
                                ? act.created_at.replace(" ", "T") + "Z"
                                : act.created_at
                            ).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                          {meta.ivr_name && (
                            <Badge variant="outline" className="text-[11px] h-5 px-1.5 font-normal bg-muted/30 text-foreground">
                              IVR: {String(meta.ivr_name)}
                            </Badge>
                          )}
                          {meta.campaign_name && (
                            <span>
                              Campaign: <span className="font-medium text-foreground">{String(meta.campaign_name)}</span>
                            </span>
                          )}
                          {meta.did_used && (
                            <span className="font-mono text-[11px]">· DID: {String(meta.did_used)}</span>
                          )}
                          {meta.hangup_cause && (
                            <span className="text-[11px]">· Cause: {String(meta.hangup_cause)}</span>
                          )}
                        </div>

                        {meta.recording_url && (
                          <div className="pt-1">
                            <audio
                              controls
                              preload="none"
                              src={String(meta.recording_url)}
                              className="w-full h-8"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            )}

            {/* TAB 4: WHATSAPP (Inline Chat Panel) */}
            {activeTab === "whatsapp" && (
            <div key={activeTab} role="tabpanel" className="h-full min-h-0 flex flex-col m-0 focus-visible:outline-none animate-tab-in">
              <WhatsAppChatPanel
                lead={lead}
                compact
                onMessageSent={() => {
                  fetchActivities(lead.id);
                  if (onLeadUpdated && lead) {
                    onLeadUpdated({ ...lead, updated_at: new Date().toISOString() });
                  }
                }}
                overridePhone={waOverridePhone || undefined}
              />
            </div>
            )}

            {/* TAB 5: NOTES */}
            {activeTab === "notes" && (
            <div key={activeTab} role="tabpanel" className="space-y-4 m-0 focus-visible:outline-none animate-tab-in">
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Add Note</div>
                <div className="space-y-2">
                  <Textarea
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Write a counselor note about this student..."
                    className="min-h-[76px] text-[13px] bg-background border-border resize-none rounded-lg focus-visible:ring-1 focus-visible:ring-foreground/30"
                  />
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingNote || !noteDraft.trim()}
                      onClick={async () => {
                        const text = noteDraft.trim();
                        if (!text) return;
                        await handleAddNote(text);
                        setNoteDraft("");
                      }}
                      className="h-7 px-3 text-xs font-medium rounded-md bg-foreground hover:bg-foreground/90 text-background shadow-none gap-1.5 cursor-pointer"
                    >
                      {savingNote ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                      <span>Save Note</span>
                    </Button>
                  </div>
                </div>
              </div>

              {lead.notes && (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Historical Counselor Notes</span>
                  </div>
                  <div className="p-3 rounded-lg border border-border bg-muted/20 text-[13px] font-sans whitespace-pre-wrap text-foreground leading-relaxed">
                    {lead.notes}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-muted-foreground">
                  Interaction Notes ({noteActivities.length})
                </div>
                <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
                  {noteActivities.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                      No interaction notes logged yet.
                    </div>
                  ) : (
                    noteActivities.map((act, idx) => (
                      <div
                        key={act.id}
                        style={{ "--feed-delay": `${Math.min(idx, 5) * 25}ms` } as React.CSSProperties}
                        className="p-3 space-y-1 animate-feed-in"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {act.performed_by_name || "Counselor"}
                          </span>
                          <span className="tabular-nums">{formatTimeAgo(act.created_at)}</span>
                        </div>
                        <p className="text-[13px] text-foreground whitespace-pre-wrap leading-relaxed">
                          {act.description || act.title}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
            )}

            {/* TAB 6: DETAILS (Searchable Dynamic Attributes) */}
            {activeTab === "details" && (
            <div key={activeTab} role="tabpanel" className="space-y-3 m-0 focus-visible:outline-none animate-tab-in">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Filter student attributes (e.g. stream, marks, city)..."
                  value={fieldSearchQuery}
                  onChange={(e) => setFieldSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs rounded-md border-border"
                />
              </div>

              <div className="border border-border rounded-lg divide-y divide-border bg-card overflow-hidden shadow-none">
                {filteredDynamicAttributes.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    No matching student attributes found.
                  </div>
                ) : (
                  filteredDynamicAttributes.map(([key, val]) => {
                    const meta = schemaMeta.find((m) => m.key_name === key);
                    const label = meta ? meta.display_label : key.replace(/_/g, " ");

                    return (
                      <div key={key} className="px-3 py-2 flex items-center justify-between hover:bg-muted/30 transition-colors gap-3">
                        <span className="text-muted-foreground text-xs capitalize shrink-0">
                          {label}
                        </span>
                        <div className="flex items-center gap-1.5 max-w-[65%] justify-end min-w-0">
                          <span className="font-medium text-foreground text-[13px] text-right truncate tabular-nums">
                            {String(val)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(String(val), key)}
                            className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted cursor-pointer shrink-0"
                            title="Copy value"
                            aria-label="Copy value"
                          >
                            {copiedField === key ? (
                              <Check className="w-3.5 h-3.5 text-foreground animate-action-pop" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>

    {/* Centered Sub-Disposition & Call Outcome Dialog */}
    <Dialog
      open={Boolean(selectedDispObj)}
      onOpenChange={(open) => {
        if (!open) {
          setSelectedDispId("");
          setSelectedSubDispId("");
          setCallbackDate("");
        }
      }}
    >
      {(() => {
        const dialogDisp = selectedDispObj || lastDispObj;
        if (!dialogDisp) return null;
        return (
        <DialogContent className="p-0 gap-0 w-[calc(100%-1.5rem)] max-w-md max-h-[85vh] flex flex-col rounded-lg border border-border shadow-lg">
          <DialogHeader className="px-4 py-3 border-b border-border shrink-0 text-left bg-card">
            <DialogTitle className="text-sm font-semibold text-foreground pr-8">
              {dialogDisp.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Stage updates to{" "}
              <strong className="text-foreground font-medium">
                {dialogDisp.category_label
                  ? `${dialogDisp.category_label} (${dialogDisp.name})`
                  : dialogDisp.code === "ADM_SUBMITTED"
                  ? "Admitted"
                  : (dialogDisp.category_behavior || dialogDisp.category) === "positive" || dialogDisp.code === "INT_HIGH"
                  ? "Interested"
                  : dialogDisp.requires_callback
                  ? "Follow-up"
                  : (dialogDisp.category_behavior || dialogDisp.category) === "negative"
                  ? "Not Interested"
                  : "Contacted"}
              </strong>
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-4 overflow-y-auto flex-1">
            {/* Dynamic Sub-dispositions / Reasons */}
            {dialogDisp.sub_dispositions && dialogDisp.sub_dispositions.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>Specific Reason <span className="text-destructive">*</span></span>
                  </label>
                  <span className="text-[11px] font-medium text-destructive">Required</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {dialogDisp.sub_dispositions.map((sub) => {
                    const isSubActive = selectedSubDispId === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setSelectedSubDispId(isSubActive ? "" : sub.id)}
                        className={cn(
                          "px-2.5 h-8 text-xs font-medium rounded-md border transition-colors cursor-pointer select-none flex items-center gap-1.5",
                          isSubActive
                            ? "bg-foreground text-background border-foreground"
                            : "bg-background border-border hover:bg-muted text-foreground"
                        )}
                      >
                        <span>{sub.name}</span>
                        {isSubActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Conditional Callback Date & Time */}
            {dialogDisp.requires_callback === 1 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>Callback Time <span className="text-destructive">*</span></span>
                  </label>
                  <span className="text-[11px] font-medium text-destructive">Required</span>
                </div>
                <Input
                  type="datetime-local"
                  value={callbackDate}
                  onChange={(e) => setCallbackDate(e.target.value)}
                  className="h-8 text-xs bg-background border-border rounded-md font-mono tabular-nums focus-visible:ring-1 focus-visible:ring-foreground/30"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCallbackInHours(2)}
                    className="px-2 py-1 text-[11px] font-medium rounded-md bg-background border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    +2 Hours
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallbackInHours(4)}
                    className="px-2 py-1 text-[11px] font-medium rounded-md bg-background border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    +4 Hours
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallbackTomorrow(11)}
                    className="px-2 py-1 text-[11px] font-medium rounded-md bg-background border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    Tomorrow 11 AM
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallbackTomorrow(16)}
                    className="px-2 py-1 text-[11px] font-medium rounded-md bg-background border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    Tomorrow 4 PM
                  </button>
                  <button
                    type="button"
                    onClick={setCallbackNextMonday}
                    className="px-2 py-1 text-[11px] font-medium rounded-md bg-background border border-border hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                  >
                    Next Mon
                  </button>
                </div>
              </div>
            )}

            {/* Non-blocking Inline Guardrail for 0s or 1-4s calls */}
            {(() => {
              const isSelectedDispUnreachable =
                (dialogDisp.category_behavior || dialogDisp.category) === "unreachable" ||
                ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(dialogDisp.code);
              const showGuardrail =
                !isSelectedDispUnreachable &&
                callSource === "callsync" &&
                effectiveLinkedCall &&
                (effectiveDurationTier === "unanswered" || effectiveDurationTier === "short_drop");
              const rnrOpt =
                unreachableOptions.find((o) => o.code === "RNR") || unreachableOptions[0];

              if (!showGuardrail || !effectiveLinkedCall) return null;

              return (
                <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                    <div className="space-y-0.5 text-xs">
                      <div className="font-medium text-foreground">
                        {effectiveDurationTier === "unanswered"
                          ? "Linked call had 0s talk time (No Answer). Did you actually speak?"
                          : `Short ${effectiveLinkedCall.duration_sec}s call — confirm a real conversation happened.`}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        You can still save as-is, or use a 1-click option below:
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {rnrOpt && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDispId("");
                          setSelectedSubDispId("");
                          setCallbackDate("");
                          handleInstantUnreachable(rnrOpt);
                        }}
                        className="h-7 px-2.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <PhoneOff className="w-3 h-3 text-muted-foreground" />
                        <span>Switch to RNR</span>
                      </button>
                    )}
                    {unlinkedCalls.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCallSource("other_phone")}
                        className="h-7 px-2.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Smartphone className="w-3 h-3 text-muted-foreground" />
                        <span>Spoke on Other Phone ({unlinkedCalls.length})</span>
                      </button>
                    )}
                    {otherConnectedUnloggedCall && (
                      <button
                        type="button"
                        onClick={() => {
                          setCallSource("callsync");
                          setSelectedCallLogId(String(otherConnectedUnloggedCall.id));
                        }}
                        className="h-7 px-2.5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Link2 className="w-3 h-3 text-muted-foreground" />
                        <span>
                          Link to {formatCallDuration(Number(otherConnectedUnloggedCall.duration_sec || 0))} Call
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {callSource === "other_phone" && unlinkedCalls.length > 0 ? (
              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>Select Unlinked Call (Last 24h)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCallSource("callsync")}
                    className="text-[11px] font-medium text-muted-foreground hover:text-foreground underline cursor-pointer"
                  >
                    Use CallSync instead
                  </button>
                </div>
                <select
                  value={selectedUnlinkedCallId}
                  onChange={(e) => setSelectedUnlinkedCallId(e.target.value)}
                  aria-label="Select unlinked phone number"
                  className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                >
                  {unlinkedCalls.map((uc: any) => (
                    <option key={uc.id} value={String(uc.id)}>
                      {uc.contact_number} · {uc.call_type} · {formatCallDuration(Number(uc.duration_sec || 0))} · {formatTimeAgo(uc.call_timestamp)}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  Links this number to alternate contacts and verifies against its call duration.
                </p>
              </div>
            ) : (
              recentCalls.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground flex items-center justify-between">
                    <span>Linked Phone Call</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Auto-pairs latest call</span>
                  </label>
                  <select
                    value={selectedCallLogId}
                    onChange={(e) => setSelectedCallLogId(e.target.value)}
                    className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-foreground/30"
                  >
                    <option value="auto">Auto-link latest unlogged call (within 20m)</option>
                    {recentCalls.map((c) => {
                      const dir = isCallInbound(c) ? "Incoming" : "Outgoing";
                      const dur = Number(c.duration_sec || 0) > 0 ? `${c.duration_sec}s` : "No Answer";
                      const t = c.call_timestamp
                        ? new Date(c.call_timestamp).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "";
                      return (
                        <option key={c.id} value={String(c.id)}>
                          {dir} · {dur} · {c.caller_name} · {t}
                          {c.is_already_logged ? " (Already logged)" : ""}
                        </option>
                      );
                    })}
                    <option value="none">Standalone note (do not link call)</option>
                  </select>
                </div>
              )
            )}

            {/* Notes / Remarks */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground flex items-center justify-between">
                <span>Call Notes & Remarks</span>
                <span className="text-[11px] font-normal text-muted-foreground">Optional</span>
              </label>
              <Textarea
                value={callNotes}
                onChange={(e) => setCallNotes(e.target.value)}
                placeholder="e.g. Student inquiring about fees, entrance test, campus visit..."
                className="text-xs min-h-[68px] bg-background border-border rounded-md resize-none focus-visible:ring-1 focus-visible:ring-foreground/30"
              />
            </div>
          </div>

          <div className="px-4 py-3 border-t border-border bg-muted/20 flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSelectedDispId("");
                setSelectedSubDispId("");
                setCallbackDate("");
              }}
              className="h-8 px-3 text-xs font-medium rounded-md border-border shadow-none cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={savingDisp || isMissingMandatoryOutcomeFields}
              onClick={() => handleSaveDynamicOutcome()}
              className="flex-1 h-8 px-3 text-xs font-medium bg-foreground hover:bg-foreground/90 text-background rounded-md shadow-none cursor-pointer gap-1.5 disabled:opacity-50"
            >
              {savingDisp ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {savingDisp
                  ? "Saving..."
                  : autoAdvanceOnSave && hasNextLead
                  ? "Save & Next"
                  : "Save Outcome"}
              </span>
            </Button>
          </div>
        </DialogContent>
        );
      })()}
    </Dialog>

    {/* Centered Popup for Adding New Contact Number */}
    <Dialog open={isAddContactOpen} onOpenChange={setIsAddContactOpen}>
      <DialogContent className="p-0 gap-0 w-[calc(100%-1.5rem)] max-w-md flex flex-col rounded-lg border border-border shadow-lg">
        <DialogHeader className="px-4 py-3 border-b border-border bg-card text-left">
          <DialogTitle className="text-sm font-semibold text-foreground flex items-center gap-2 pr-8">
            <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
            <span>Save New Contact Number</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Add student, guardian, or family numbers without losing the existing number.
          </DialogDescription>
        </DialogHeader>

        <div className="p-4 space-y-3.5">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Phone Number</label>
            <Input
              type="tel"
              inputMode="tel"
              placeholder="Enter 10-digit mobile number..."
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
              className="h-8 text-xs bg-background border-border rounded-md font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-foreground">Who owns this number?</div>
            <div className="flex flex-wrap gap-1.5">
              {["Student", "Guardian", "Father", "Mother", "Sibling", "Alternate"].map((lbl) => {
                const active = newContactLabel === lbl;
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => {
                      setNewContactLabel(lbl);
                      setMakeNewContactPrimary(lbl === "Student");
                    }}
                    className={cn(
                      "px-2.5 h-7 rounded-md text-xs font-medium border transition-colors cursor-pointer",
                      active
                        ? "bg-foreground text-background border-foreground"
                        : "bg-background border-border text-foreground hover:bg-muted"
                    )}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-foreground cursor-pointer select-none p-2.5 rounded-lg bg-muted/30 border border-border">
            <Checkbox
              checked={makeNewContactPrimary}
              onCheckedChange={(checked) => setMakeNewContactPrimary(Boolean(checked))}
              className="mt-0.5 h-4 w-4 rounded"
            />
            <span className="leading-snug">
              <strong className="font-medium">Make Primary number</strong>{" "}
              <span className="text-muted-foreground">
                (keeps current number in Alternate Contacts)
              </span>
            </span>
          </label>

          {duplicateContactNotice && (
            <div className="p-2.5 rounded-lg bg-muted/40 border border-border text-foreground text-xs font-medium">
              {duplicateContactNotice}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-border bg-muted/20 flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsAddContactOpen(false)}
            className="h-8 px-3 text-xs font-medium rounded-md border-border shadow-none cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={savingContact || !newContactPhone.trim()}
            onClick={handleSaveContactHandoff}
            className="flex-1 h-8 px-3 text-xs font-medium gap-1.5 bg-foreground hover:bg-foreground/90 text-background rounded-md shadow-none cursor-pointer"
          >
            {savingContact ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savingContact ? "Saving..." : "Save Number"}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    </>
  );
}
