"use client";

import { appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { APP_VERSION } from "@/lib/version";
import {
  CallFilterRule,
  CustomCallingRecency,
  Lead,
  FacetGroup,
  SchemaMeta,
  User,
  Disposition,
  DispositionCategory,
  FilterParams,
  LeadsResponse,
  LeadSummaryStats,
  SavedView,
  Campaign,
  PresenceStatus,
  WorkspaceConfig,
} from "@/types/crm";
import { WorkspaceSettingsModal } from "@/components/crm/WorkspaceSettingsModal";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { CommandCenter } from "@/components/crm/CommandCenter";
import { AnalyticsDashboard } from "@/components/crm/AnalyticsDashboard";
import { CampaignsSchemaStudio } from "@/components/crm/CampaignsSchemaStudio";
import { CampaignsWorkspace } from "@/components/crm/CampaignsWorkspace";
import { PlaybookStudioWorkspace } from "@/components/crm/PlaybookStudioWorkspace";
import { SchemaStudioWorkspace } from "@/components/crm/SchemaStudioWorkspace";
import { WorkQueueTabs, WorkQueueId } from "@/components/crm/WorkQueueTabs";
import { KeyboardShortcutsModal } from "@/components/crm/KeyboardShortcutsModal";
import { DynamicFacetToolbar } from "@/components/crm/DynamicFacetToolbar";
import { FilterSidebar } from "@/components/crm/FilterSidebar";
import { LeadsTable } from "@/components/crm/LeadsTable";
import { CompactKpiBar } from "@/components/crm/CompactKpiBar";
import { UnifiedCommandBar } from "@/components/crm/UnifiedCommandBar";
import { BulkActionBar } from "@/components/crm/BulkActionBar";
import { BulkAssignModal } from "@/components/crm/BulkAssignModal";
import { BulkTagsModal } from "@/components/crm/BulkTagsModal";
import { BulkCampaignModal } from "@/components/crm/BulkCampaignModal";
import { BulkFieldModal } from "@/components/crm/BulkFieldModal";
import { ChangeImpactWarningModal, LeadImpactPreview } from "@/components/crm/ChangeImpactWarningModal";
import { NotificationBell } from "@/components/crm/NotificationBell";
import { DailyPresencePill } from "@/components/crm/DailyCheckinBanner";
import { MorningCheckinGate } from "@/components/crm/MorningCheckinGate";
import { EnhancedLeadDrawer } from "@/components/crm/EnhancedLeadDrawer";
import { TasksModal } from "@/components/crm/TasksModal";
import { DuplicatesModal } from "@/components/crm/DuplicatesModal";
import { WhatsAppModal } from "@/components/crm/WhatsAppModal";
import { WhatsAppInboxWorkspace } from "@/components/crm/WhatsAppInboxWorkspace";
import { BroadcastsWorkspace } from "@/components/crm/BroadcastsWorkspace";
import { ImportModal } from "@/components/crm/ImportModal";
import { TeamModal } from "@/components/crm/TeamModal";
import { ActivityLogsModal } from "@/components/crm/ActivityLogsModal";
import { TasksWorkspace } from "@/components/crm/TasksWorkspace";
import { TeamWorkspace } from "@/components/crm/TeamWorkspace";
import { AssignmentReportsWorkspace } from "@/components/crm/AssignmentReportsWorkspace";
import { BackgroundJobsTracker } from "@/components/crm/BackgroundJobsTracker";
import { ImportWorkspace } from "@/components/crm/ImportWorkspace";
import { ActivityWorkspace } from "@/components/crm/ActivityWorkspace";
import { PoliciesWorkspace } from "@/components/crm/PoliciesWorkspace";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { SystemDiagnosticsDrawer } from "@/components/crm/SystemDiagnosticsDrawer";
import { ApiKeysDialog } from "@/components/crm/ApiKeysDialog";
import { GlobalAiCopilotDrawer } from "@/components/crm/GlobalAiCopilotDrawer";
import { GlobalErrorBoundary } from "@/components/ui/GlobalErrorBoundary";
import { WorkspaceErrorBoundary } from "@/components/ui/WorkspaceErrorBoundary";
import { NetworkStatusPill } from "@/components/ui/NetworkStatusPill";
import { PaginationBar } from "@/components/crm/PaginationBar";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sparkles,
  Upload,
  SlidersHorizontal,
  Users,
  Search,
  CheckCircle2,
  AlertCircle,
  Command,
  Filter,
  Eye,
  UserCheck,
  UserX,
  Target,
  Kanban,
  LayoutDashboard,
  GraduationCap,
  Layers,
  Sun,
  Moon,
  ChevronDown,
  Clock,
  GitMerge,
  Zap,
  History,
  Tag,
  LogOut,
  PhoneCall,
  Menu,
  ShieldCheck,
  MessageSquare,
} from "lucide-react";

export default function CRMPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [needsMorningCheckin, setNeedsMorningCheckin] = useState(true);
  const [dailyTarget, setDailyTarget] = useState<any>(null);
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>("available");
  const [presenceUpdatedAt, setPresenceUpdatedAt] = useState<string | null>(null);
  const [dailyCheckin, setDailyCheckin] = useState<any>(null);
  const [dailyAutoStats, setDailyAutoStats] = useState<any>(null);

  // Authenticate session on load
  const checkAuth = useCallback(async () => {
    let authenticated = false;
    try {
      setAuthLoading(true);
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        console.error("Auth check returned non-OK status:", res.status);
        return;
      }
      const data = await res.json();
      if (!data.authenticated || !data.user) {
        router.replace("/login");
        return;
      }
      authenticated = true;
      setCurrentUser(data.user);
      setPermissions(data.permissions);
      setNeedsMorningCheckin(!data.dailyOps?.checkin?.checked_in_at);
      setDailyTarget(data.dailyOps?.target || null);
      setPresenceStatus(data.dailyOps?.checkin?.presence_status || "available");
      setPresenceUpdatedAt(data.dailyOps?.checkin?.updated_at || data.dailyOps?.checkin?.checked_in_at || null);
      setDailyCheckin(data.dailyOps?.checkin ?? null);
      setDailyAutoStats(data.dailyOps?.autoStats ?? null);

      // Enforce counselor perspective lock
      if (
        data.user.role === "counselor" ||
        data.user.role === "senior_counselor" ||
        data.user.role === "telecaller"
      ) {
        setRoleMode("counselor");
        setActiveCounselorId(data.user.id);
        setSelectedFacets((prev) => ({ ...prev, assigned_to: [data.user.id] }));
      }
    } catch (err) {
      console.error("Auth check failed:", err);
      router.replace("/login");
    } finally {
      if (authenticated) {
        setAuthLoading(false);
      }
    }
  }, [router]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Live session deactivation heartbeat:
  // Instantly kicks out deactivated users and boots them to login
  useEffect(() => {
    if (!currentUser) return;
    const interval = setInterval(async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/auth/me");
        if (res.status === 401) {
          router.push("/login?reason=deactivated");
        }
      } catch {
        // network glitch
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [currentUser, router]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
    }
  };

  // Navigation & View State (persisted in localStorage so refresh resumes where you left off)
  const [currentView, setCurrentView] = useState<string>("leads");
  const [studioTab, setStudioTab] = useState<"fields" | "campaigns" | "dispositions" | "matrix">("fields");
  const [viewHydrated, setViewHydrated] = useState(false);

  useEffect(() => {
    try {
      const savedView = localStorage.getItem("dreamdesk_current_view");
      if (savedView) setCurrentView(savedView);
      const savedStudio = localStorage.getItem("dreamdesk_studio_tab");
      if (savedStudio && ["fields", "campaigns", "dispositions", "matrix"].includes(savedStudio)) {
        setStudioTab(savedStudio as any);
      }
    } catch {
      // ignore
    } finally {
      setViewHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!viewHydrated) return;
    try {
      localStorage.setItem("dreamdesk_current_view", currentView);
    } catch {
      // ignore
    }
  }, [currentView, viewHydrated]);

  useEffect(() => {
    if (!viewHydrated) return;
    try {
      localStorage.setItem("dreamdesk_studio_tab", studioTab);
    } catch {
      // ignore
    }
  }, [studioTab, viewHydrated]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isCommandCenterOpen, setIsCommandCenterOpen] = useState(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [isApiKeysOpen, setIsApiKeysOpen] = useState(false);
  const [isAiCopilotOpen, setIsAiCopilotOpen] = useState(false);
  const [isWorkspaceSettingsOpen, setIsWorkspaceSettingsOpen] = useState(false);
  const [orgName, setOrgName] = useState<string>("DreamDesk CRM");
  const [workspaceConfig, setWorkspaceConfig] = useState<WorkspaceConfig>({
    workspace_name: "DreamDesk CRM",
    domain_preset: "general",
    entity_singular: "Lead",
    entity_plural: "Leads",
    agent_singular: "Agent",
    agent_plural: "Agents",
    won_label: "Won",
    timezone: "Asia/Kolkata",
    currency: "INR",
  });

  useEffect(() => {
    if (!currentUser) return;
    fetch("/api/setup", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings?.org_name) {
          setOrgName(data.settings.org_name);
        }
      })
      .catch(() => {
        // non-blocking
      });
    fetch("/api/workspace/config", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.config) {
          setWorkspaceConfig(data.config);
          if (data.config.workspace_name) setOrgName(data.config.workspace_name);
        }
      })
      .catch(() => {});
  }, [currentUser]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setIsAiCopilotOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const canAccessView = useCallback(
    (viewId: string) => {
      if (!permissions?.allowedViews) return viewId === "leads";
      if (viewId === "studio") return permissions.allowedViews.includes("campaigns");
      return permissions.allowedViews.includes(viewId);
    },
    [permissions]
  );

  useEffect(() => {
    if (permissions?.allowedViews && !canAccessView(currentView)) {
      setCurrentView("leads");
    }
  }, [permissions, currentView, canAccessView]);

  // Right Filter Sidebar State (persisted in localStorage after hydration)
  const [filterSidebarOpen, setFilterSidebarOpen] = useState<boolean>(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("dreamdesk_filter_sidebar_open");
      if (saved !== null) {
        setFilterSidebarOpen(saved === "true");
      }
    } catch {
      // ignore
    }
  }, []);

  // Adaptive mobile page size (15 leads on mobile to eliminate Android OOM crashes)
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setPageSize(15);
    }
  }, []);

  // Mobile Drawer State
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const toggleFilterSidebar = () => {
    setFilterDrawerOpen((prev) => !prev);
  };

  // Counselor Role Filter (Admin: all leads, or Counselor: my leads)
  const [roleMode, setRoleMode] = useState<"admin" | "counselor">("admin");
  const [activeCounselorId, setActiveCounselorId] = useState<string>("usr_admin");

  const isRestrictedCounselor = currentUser
    ? (currentUser.role === "counselor" || currentUser.role === "senior_counselor" || currentUser.role === "telecaller")
    : (roleMode === "counselor");

  const isTelecaller = currentUser?.role === "telecaller";

  // Data State
  const [leads, setLeads] = useState<Lead[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalFilteredCount, setTotalFilteredCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [facets, setFacets] = useState<FacetGroup[]>([]);
  const [schemaMeta, setSchemaMeta] = useState<SchemaMeta[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [summary, setSummary] = useState<LeadSummaryStats>({
    totalLeads: 0,
    unassignedCount: 0,
    assignedCount: 0,
    statusBreakdown: {} as Record<string, number>,
    isFiltered: false,
  });
  const [globalSummary, setGlobalSummary] = useState<LeadSummaryStats>({
    totalLeads: 0,
    unassignedCount: 0,
    assignedCount: 0,
    statusBreakdown: {} as Record<string, number>,
    isFiltered: false,
  });

  // Filter & Query State
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedFacets, setSelectedFacets] = useState<Record<string, string[]>>({});
  const [callRules, setCallRules] = useState<CallFilterRule[]>([]);
  const [customRecency, setCustomRecency] = useState<CustomCallingRecency | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      return 15;
    }
    return 50;
  });
  const [sortBy, setSortBy] = useState("id");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [loading, setLoading] = useState(true);

  // Column Visibility (persisted in localStorage)
  const DEFAULT_VISIBLE_COLUMNS = [
    "lead_code",
    "name",
    "phone",
    "status",
    "disposition",
    "campaign",
    "assigned_to",
    "stream",
    "school",
    "board",
    "city",
    "score",
  ];
  const [visibleColumns, setVisibleColumns] = useState<string[]>(DEFAULT_VISIBLE_COLUMNS);
  const [columnsHydrated, setColumnsHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("dreamdesk_visible_columns");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setVisibleColumns(parsed);
        }
      }
    } catch {
      // ignore
    } finally {
      setColumnsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!columnsHydrated) return;
    try {
      localStorage.setItem("dreamdesk_visible_columns", JSON.stringify(visibleColumns));
    } catch {
      // ignore
    }
  }, [visibleColumns, columnsHydrated]);

  // Selection State
  const [selectedLeadIds, setSelectedLeadIds] = useState<number[]>([]);
  const [isAllFilteredSelected, setIsAllFilteredSelected] = useState(false);

  // Modals & Sheets
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isTasksModalOpen, setIsTasksModalOpen] = useState(false);
  const [isDuplicatesModalOpen, setIsDuplicatesModalOpen] = useState(false);
  const [isBulkTagsModalOpen, setIsBulkTagsModalOpen] = useState(false);
  const [isBulkFieldModalOpen, setIsBulkFieldModalOpen] = useState(false);
  const [isBulkCampaignModalOpen, setIsBulkCampaignModalOpen] = useState(false);
  const [inlineImpactState, setInlineImpactState] = useState<{
    leadId: number;
    field: string;
    value: any;
    targetLabel: string;
    preview: LeadImpactPreview;
  } | null>(null);
  const [inlineImpactLoading, setInlineImpactLoading] = useState(false);
  const [isAutoDistributing, setIsAutoDistributing] = useState(false);
  const [selectedLeadForDetail, setSelectedLeadForDetail] = useState<Lead | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [whatsAppTargetLead, setWhatsAppTargetLead] = useState<Lead | null>(null);

  // Intuitive Productivity State
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [activeQueue, setActiveQueue] = useState<WorkQueueId>("all");
  const [dispositions, setDispositions] = useState<Disposition[]>([]);
  const [dispositionCategories, setDispositionCategories] = useState<DispositionCategory[]>([]);
  const [stageOptions, setStageOptions] = useState<string[]>(["New"]);
  const [highIntentThreshold, setHighIntentThreshold] = useState<number>(70);
  const [density, setDensity] = useState<"compact" | "comfortable">("comfortable");
  const [activeLeadIndex, setActiveLeadIndex] = useState<number | null>(null);
  const [claimingLeads, setClaimingLeads] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [reassignedOnly, setReassignedOnly] = useState(false);

  // Live Uncalled Today Count for Dialing Queue
  const uncalledTodayCount = useMemo(() => {
    const recencyFacet = facets.find((f) => f.key_name === "calling_recency");
    return recencyFacet?.options.find((o) => o.value === "uncalled_today")?.count || 0;
  }, [facets]);

  // Toast Notification State
  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: "success" | "error";
  } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Theme State
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("dreamdesk_theme");
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      if (savedTheme === "dark" || (!savedTheme && prefersDark)) {
        document.documentElement.classList.add("dark");
        setIsDark(true);
      } else {
        document.documentElement.classList.remove("dark");
        setIsDark(false);
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    try {
      if (nextDark) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("dreamdesk_theme", "dark");
      } else {
        document.documentElement.classList.remove("dark");
        localStorage.setItem("dreamdesk_theme", "light");
      }
    } catch {
      // ignore
    }
  };

  // Active Lead Drawer Session Persistence:
  // When making phone calls or launching WhatsApp on mobile, Android WebView can reload
  // or undergo low-memory activity recreation. Persisting the active lead ID in sessionStorage
  // guarantees the telecaller or counselor returns directly to their open lead without losing context.
  useEffect(() => {
    try {
      if (selectedLeadForDetail?.id) {
        sessionStorage.setItem("dreamdesk_active_lead_id", String(selectedLeadForDetail.id));
      } else {
        sessionStorage.removeItem("dreamdesk_active_lead_id");
      }
    } catch {
      // sessionStorage unavailable
    }
  }, [selectedLeadForDetail]);

  // Restore active lead drawer if returning after a call intent or browser resume
  useEffect(() => {
    if (!currentUser || selectedLeadForDetail) return;
    try {
      const savedLeadId = sessionStorage.getItem("dreamdesk_active_lead_id");
      if (!savedLeadId) return;

      const leadIdNum = parseInt(savedLeadId, 10);
      if (isNaN(leadIdNum)) return;

      // 1. Try finding in current leads in memory
      const localMatch = leads.find((l) => l.id === leadIdNum);
      if (localMatch) {
        setSelectedLeadForDetail(localMatch);
        return;
      }

      // 2. Fetch directly from dedicated lead endpoint
      fetch(`/api/leads/${leadIdNum}`)
        .then((res) => {
          if (!res.ok) throw new Error("Lead fetch failed");
          return res.json();
        })
        .then((data) => {
          if (data?.lead) {
            setSelectedLeadForDetail(data.lead);
          }
        })
        .catch(() => {
          sessionStorage.removeItem("dreamdesk_active_lead_id");
        });
    } catch {
      // ignore
    }
  }, [currentUser, leads, selectedLeadForDetail]);

  // Native Android Hardware Back Button & In-App Navigation Bridge:
  // Instead of navigating back to the login page, Android back button sequentially:
  // 1. Closes open modals (WhatsApp, Tags, Command Center, Diagnostics)
  // 2. Closes slide-over Filter Drawers and Mobile Menus
  // 3. Closes open Student Lead Drawer
  // 4. Returns from secondary workspaces (Tasks, Analytics, Studio) back to Leads view
  // 5. Signals ROOT state so native shell prompts "Press back again to exit"
  const backStateRef = useRef({
    whatsAppTargetLead,
    isBulkTagsModalOpen,
    isBulkCampaignModalOpen,
    isCommandCenterOpen,
    isDiagnosticsOpen,
    isMobileFilterOpen,
    isMobileNavOpen,
    filterDrawerOpen,
    selectedLeadForDetail,
    currentView,
  });
  backStateRef.current = {
    whatsAppTargetLead,
    isBulkTagsModalOpen,
    isBulkCampaignModalOpen,
    isCommandCenterOpen,
    isDiagnosticsOpen,
    isMobileFilterOpen,
    isMobileNavOpen,
    filterDrawerOpen,
    selectedLeadForDetail,
    currentView,
  };

  useEffect(() => {
    const handleBackAction = (): "HANDLED" | "ROOT" => {
      const s = backStateRef.current;
      if (s.whatsAppTargetLead) {
        setWhatsAppTargetLead(null);
        return "HANDLED";
      }
      if (s.isBulkTagsModalOpen) {
        setIsBulkTagsModalOpen(false);
        return "HANDLED";
      }
      if (s.isBulkCampaignModalOpen) {
        setIsBulkCampaignModalOpen(false);
        return "HANDLED";
      }
      if (s.isCommandCenterOpen) {
        setIsCommandCenterOpen(false);
        return "HANDLED";
      }
      if (s.isDiagnosticsOpen) {
        setIsDiagnosticsOpen(false);
        return "HANDLED";
      }
      if (s.isMobileFilterOpen) {
        setIsMobileFilterOpen(false);
        return "HANDLED";
      }
      if (s.isMobileNavOpen) {
        setIsMobileNavOpen(false);
        return "HANDLED";
      }
      if (s.filterDrawerOpen) {
        setFilterDrawerOpen(false);
        return "HANDLED";
      }
      if (s.selectedLeadForDetail) {
        setSelectedLeadForDetail(null);
        return "HANDLED";
      }
      if (s.currentView !== "leads") {
        setCurrentView("leads");
        return "HANDLED";
      }
      return "ROOT";
    };

    (window as any).handleAndroidHardwareBack = handleBackAction;

    const onPopState = (e: PopStateEvent) => {
      const outcome = handleBackAction();
      if (outcome === "HANDLED") {
        // Kept user inside the app and handled closing the current modal/drawer
        e.preventDefault?.();
      }
    };

    window.addEventListener("popstate", onPopState);

    return () => {
      delete (window as any).handleAndroidHardwareBack;
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  // Push history state whenever a drawer or modal opens to capture browser edge-swipe back
  useEffect(() => {
    if (
      selectedLeadForDetail ||
      filterDrawerOpen ||
      isMobileFilterOpen ||
      isMobileNavOpen ||
      isCommandCenterOpen
    ) {
      window.history.pushState({ modalOpen: true }, "");
    }
  }, [
    Boolean(selectedLeadForDetail),
    filterDrawerOpen,
    isMobileFilterOpen,
    isMobileNavOpen,
    isCommandCenterOpen,
  ]);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(handler);
  }, [search]);

  // Targeted metadata refresh helpers
  const refreshUsers = useCallback(async () => {
    try {
      const res = await fetch("/api/users");
      const data = await res.json();
      if (Array.isArray(data)) setUsers(data);
    } catch (err) {
      console.error("Failed to refresh users:", err);
    }
  }, []);

  const refreshCampaigns = useCallback(async () => {
    try {
      const res = await fetch("/api/campaigns");
      const data = await res.json();
      if (Array.isArray(data)) setCampaigns(data);
    } catch (err) {
      console.error("Failed to refresh campaigns:", err);
    }
  }, []);

  const refreshSchema = useCallback(async () => {
    try {
      const res = await fetch("/api/schema");
      const data = await res.json();
      if (Array.isArray(data)) setSchemaMeta(data);
    } catch (err) {
      console.error("Failed to refresh schema:", err);
    }
  }, []);

  // Load initial Schema, Users, Dispositions & Saved Views
  const loadMetaAndUsers = useCallback(async () => {
    try {
      const [metaRes, usersRes, dispRes, viewsRes, campsRes, scoringRes, catsRes] = await Promise.all([
        fetch("/api/schema").then((r) => r.json()),
        fetch("/api/users").then((r) => r.json()),
        fetch("/api/dispositions").then((r) => r.json()),
        fetch("/api/saved-views").then((r) => r.json()),
        fetch("/api/campaigns").then((r) => r.json()),
        fetch("/api/dispositions/scoring-config").then((r) => r.json()).catch(() => null),
        fetch("/api/dispositions/categories").then((r) => r.json()).catch(() => null),
      ]);
      if (Array.isArray(metaRes)) setSchemaMeta(metaRes);
      if (Array.isArray(usersRes)) setUsers(usersRes);
      if (Array.isArray(dispRes)) setDispositions(dispRes);
      if (Array.isArray(viewsRes)) setSavedViews(viewsRes);
      if (Array.isArray(campsRes)) setCampaigns(campsRes);
      if (scoringRes?.config?.high_intent_threshold !== undefined) {
        setHighIntentThreshold(Number(scoringRes.config.high_intent_threshold) || 70);
      }
      const cats: DispositionCategory[] = Array.isArray(catsRes)
        ? catsRes
        : Array.isArray(catsRes?.categories)
          ? catsRes.categories
          : [];
      setDispositionCategories(cats);
      setStageOptions(
        Array.from(
          new Set(["New", ...cats.map((c) => (c.target_status || c.label || "").trim()).filter(Boolean)])
        )
      );
    } catch (err) {
      console.error("Failed to load metadata/users/dispositions/views/campaigns:", err);
    }
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    loadMetaAndUsers();
  }, [currentUser, loadMetaAndUsers]);

  // Helper to construct lead filter & search query parameters
  const getFilterQueryParams = useCallback(
    (targetPage: number) => {
      const params = new URLSearchParams();
      params.set("page", String(targetPage));
      params.set("limit", String(pageSize));
      params.set("sortBy", sortBy);
      params.set("sortOrder", sortOrder);

      if (debouncedSearch.trim()) {
        params.set("search", debouncedSearch.trim());
      }
      if (reassignedOnly) {
        params.set("reassigned_only", "1");
      }

      // If in counselor mode, force assigned_to = activeCounselorId (except global phone/Lead ID search)
      const facetsToApply = { ...selectedFacets };
      const trimmedSearch = debouncedSearch.trim();
      const cleanDigits = trimmedSearch.replace(/[^0-9]/g, "");
      const isGlobalLookup =
        cleanDigits.length >= 6 || /^ld-\d+/i.test(trimmedSearch) || /^\d{1,10}$/.test(trimmedSearch);

      if (roleMode === "counselor" && !isGlobalLookup) {
        facetsToApply["assigned_to"] = [activeCounselorId];
      } else if (isGlobalLookup) {
        delete facetsToApply["assigned_to"];
      }

      // Append Facets
      Object.entries(facetsToApply).forEach(([key, values]) => {
        if (values && values.length > 0) {
          if (key === "status") {
            params.set("status", values.join(","));
          } else if (key === "assigned_to") {
            params.set("assigned_to", values.join(","));
          } else if (key === "campaign_id") {
            params.set("campaign_id", values.join(","));
          } else if (key === "disposition_id") {
            params.set("disposition_id", values.join(","));
          } else if (key === "calling_recency") {
            params.set("calling_recency", values.join(","));
          } else if (key === "call_volume") {
            params.set("call_volume", values.join(","));
          } else {
            params.set(`facet_${key}`, values.join(","));
          }
        }
      });

      if (callRules.length > 0) {
        params.set("call_rules", JSON.stringify(callRules));
      }
      if (customRecency) {
        params.set("custom_recency", JSON.stringify(customRecency));
      }

      return params;
    },
    [pageSize, sortBy, sortOrder, debouncedSearch, reassignedOnly, selectedFacets, callRules, customRecency, roleMode, activeCounselorId]
  );

  // Load Leads with Filters (silent=true avoids flashing loading skeletons during background sync)
  const lastLocalMutationRef = useRef<number>(0);
  const syncDebounceRef = useRef<any>(null);
  const lastFacetKeyRef = useRef<string>("");
  const facetReqIdRef = useRef<number>(0);
  const facetsCountRef = useRef<number>(0);
  facetsCountRef.current = facets.length;

  const fetchLeads = useCallback(async (silent = false) => {
    if (!currentUser) return;
    if (!silent) setLoading(true);
    try {
      const params = getFilterQueryParams(page);
      const leadParams = new URLSearchParams(params);
      leadParams.set("include_facets", "0");

      const res = await fetch(`/api/leads?${leadParams.toString()}`);
      if (res.status === 401) {
        router.push("/login?reason=deactivated");
        return;
      }
      const data: LeadsResponse = await res.json();

      setLeads(data.leads || []);
      setTotalFilteredCount(data.total || 0);
      setTotalPages(data.totalPages || 1);
      if (data.facets && data.facets.length > 0) {
        setFacets(data.facets);
        if (data.summary) {
          setSummary(data.summary);
        }
        if (data.globalSummary) {
          setGlobalSummary(data.globalSummary);
          setTotalCount(data.globalSummary.totalLeads);
        } else if (data.summary && !data.summary.isFiltered) {
          setGlobalSummary(data.summary);
          setTotalCount(data.summary.totalLeads);
        }
      }
      if (!silent) setLoading(false);

      const facetParams = new URLSearchParams(params);
      facetParams.delete("page");
      facetParams.delete("limit");
      facetParams.delete("sortBy");
      facetParams.delete("sortOrder");
      const facetKey = facetParams.toString();

      if (facetKey !== lastFacetKeyRef.current || facetsCountRef.current === 0) {
        lastFacetKeyRef.current = facetKey;
        const reqId = ++facetReqIdRef.current;
        const bgParams = new URLSearchParams(params);
        bgParams.delete("include_facets");
        bgParams.set("facets_only", "1");
        fetch(`/api/leads?${bgParams.toString()}`)
          .then(async (bgRes) => {
            if (!bgRes.ok) return;
            const bgData: LeadsResponse = await bgRes.json();
            if (reqId !== facetReqIdRef.current) return;
            if (bgData.facets && bgData.facets.length > 0) {
              setFacets(bgData.facets);
            }
            if (bgData.summary) {
              setSummary(bgData.summary);
            }
            if (bgData.globalSummary) {
              setGlobalSummary(bgData.globalSummary);
              setTotalCount(bgData.globalSummary.totalLeads);
            } else if (bgData.summary && !bgData.summary.isFiltered) {
              setGlobalSummary(bgData.summary);
              setTotalCount(bgData.summary.totalLeads);
            }
          })
          .catch((bgErr) => {
            console.error("Failed to fetch lead facets:", bgErr);
          });
      }
    } catch (err) {
      console.error("Failed to fetch leads:", err);
      if (!silent) showToast("Error retrieving leads", "error");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [currentUser, page, getFilterQueryParams, router]);

  useEffect(() => {
    if (!currentUser || !viewHydrated || currentView !== "leads") return;
    fetchLeads();
  }, [currentUser, viewHydrated, currentView, fetchLeads]);

  // Realtime Sync Engine: Debounced & silent, ignoring self-triggered mutations within 2s
  const handleRealtimeLeadSync = useCallback(() => {
    if (currentView !== "leads") return;
    if (Date.now() - lastLocalMutationRef.current < 2000) {
      return;
    }
    if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
    syncDebounceRef.current = setTimeout(() => {
      fetchLeads(true);
    }, 600);
  }, [currentView, fetchLeads]);

  useRealtimeSync({
    onLeadChange: handleRealtimeLeadSync,
    onWhatsAppChange: useCallback((evt: any) => {
      window.dispatchEvent(new CustomEvent("dreamdesk-whatsapp-sync", { detail: evt }));
    }, []),
    onNotification: useCallback(() => {
      window.dispatchEvent(new CustomEvent("dreamdesk-notification-sync"));
    }, []),
    onTaskChange: useCallback(() => {
      if (currentView === "leads") fetchLeads(true);
    }, [currentView, fetchLeads]),
    enabled: true,
  });

  // Handle Facet Toggle
  const handleFacetToggle = (key: string, value: string) => {
    setSelectedFacets((prev) => {
      const current = prev[key] || [];
      const updated = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];

      if (updated.length === 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return { ...prev, [key]: updated };
    });
    setPage(1);
    setSelectedLeadIds([]);
    setIsAllFilteredSelected(false);
  };

  const handleClearAllFilters = () => {
    setActiveQueue("all");
    setSearch("");
    setDebouncedSearch("");
    setSelectedFacets({});
    setCallRules([]);
    setCustomRecency(null);
    setPage(1);
    setSelectedLeadIds([]);
    setIsAllFilteredSelected(false);
  };

  // Work Queue Selection
  const handleSelectQueue = (queueId: WorkQueueId) => {
    setActiveQueue(queueId);
    setPage(1);
    setSelectedLeadIds([]);
    setIsAllFilteredSelected(false);

    if (queueId === "all") {
      setSelectedFacets({});
    } else if (queueId === "uncalled_today") {
      setSelectedFacets({ calling_recency: ["uncalled_today"] });
    } else if (queueId === "callbacks") {
      const cbDispIds = dispositions.filter((d) => d.requires_callback === 1).map((d) => d.id);
      setSelectedFacets({ disposition_id: cbDispIds.length > 0 ? cbDispIds : ["disp_cb_requested", "disp_couns_booked", "disp_followup_needed"] });
    } else if (queueId === "unassigned") {
      setSelectedFacets({ assigned_to: ["unassigned"] });
    } else if (queueId === "high_intent") {
      // Clear server-side disposition-only facet so leads with score >= highIntentThreshold are also included
      setSelectedFacets({});
    } else if (queueId === "followups") {
      setSelectedFacets({ status: ["Follow-up"] });
    } else if (queueId === "unreached") {
      const unreachedDispIds = dispositions.filter((d) => d.category === "unreachable").map((d) => d.id);
      setSelectedFacets({ disposition_id: unreachedDispIds.length > 0 ? unreachedDispIds : ["disp_rnr", "disp_busy", "disp_switched_off"] });
    }
  };

  const displayedLeads = useMemo(() => {
    if (activeQueue !== "high_intent") return leads;
    const highIntentDispIds = new Set(
      dispositions.length > 0
        ? dispositions.filter((d) => d.category === "positive" || d.score >= 60).map((d) => d.id)
        : ["disp_adm_filled", "disp_couns_booked", "disp_high_intent"]
    );
    return leads.filter((lead) => {
      const score = lead.priority_score ?? Number(lead.raw_attributes?.score ?? 0);
      const hasHighScore = Number.isFinite(score) && score >= highIntentThreshold;
      const hasPositiveDisposition = Boolean(lead.disposition_id && highIntentDispIds.has(lead.disposition_id));
      return hasHighScore || hasPositiveDisposition;
    });
  }, [leads, activeQueue, dispositions, highIntentThreshold]);

  // 1-Click Counselor Self-Allocation
  const handleClaimLeads = async () => {
    setClaimingLeads(true);
    try {
      const res = await fetch("/api/leads/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: activeCounselorId, count: 25 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to claim leads");
      showToast(data.message, data.claimedCount > 0 ? "success" : "error");
      if (data.claimedCount > 0) {
        fetchLeads(true);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to claim leads", "error");
    } finally {
      setClaimingLeads(false);
    }
  };

  // Fast In-Table Call Outcome Logging (0ms optimistic update)
  const handleQuickDispositionChange = async (
    leadId: number,
    dispositionId: string,
    extra?: {
      call_outcome?: string;
      callback_at?: string;
      notes?: string;
      sub_disposition_id?: string;
      call_source?: "callsync" | "other_phone";
      call_log_id?: number;
      other_phone_call_id?: number;
    }
  ) => {
    const disp = dispositions.find((d) => d.id === dispositionId);
    lastLocalMutationRef.current = Date.now();

    // Instant optimistic UI update
    if (disp) {
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadId
            ? {
                ...l,
                disposition_id: disp.id,
                disposition_name: disp.name,
                disposition_color: disp.color,
              }
            : l
        )
      );
    }

    try {
      const res = await fetch(`/api/leads/${leadId}/disposition`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposition_id: dispositionId,
          call_outcome: extra?.call_outcome,
          callback_at: extra?.callback_at,
          notes: extra?.notes,
          sub_disposition_id: extra?.sub_disposition_id,
          call_source: extra?.call_source,
          call_log_id: extra?.call_log_id,
          other_phone_call_id: extra?.other_phone_call_id,
        }),
      });
      if (!res.ok) throw new Error("Failed to update disposition");
      lastLocalMutationRef.current = Date.now();
      const updatedLead = await res.json();
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, ...updatedLead } : l)));

      if (disp?.category === "unreachable" || extra?.call_outcome === "unreachable") {
        const attemptMsg = updatedLead.attempt_count ? `Attempt #${updatedLead.attempt_count}/3 logged.` : "Attempt logged.";
        showToast(`${attemptMsg} Cooldown active. Lead kept in retry queue.`, "success");
      } else {
        showToast(`Logged outcome: ${disp?.name || "Updated"}`, "success");
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update disposition", "error");
      fetchLeads(true);
    }
  };

  // Fast Inline Cell Update Handler (Airtable-grade editing)
  const executeInlineFieldUpdate = async (leadId: number, field: string, value: any) => {
    // 1. Optimistic UI update
    setLeads((prev) =>
      prev.map((l) => {
        if (l.id === leadId) {
          if (field === "status") {
            return { ...l, status: value };
          }
          if (field === "assigned_to") {
            const userObj = users.find((u) => u.id === value);
            return {
              ...l,
              assigned_to: value || null,
              assigned_user_name: userObj?.name || null,
              assigned_user_color: userObj?.avatar_color || null,
            };
          }
          if (field === "score") {
            return {
              ...l,
              raw_attributes: {
                ...(l.raw_attributes || {}),
                score: Number(value),
              },
            };
          }
        }
        return l;
      })
    );

    // 2. Persist in background
    try {
      const res = await fetch(`/api/leads/${leadId}/field`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, value }),
      });
      if (!res.ok) throw new Error("Failed to update field");
      showToast(`Updated ${field}`, "success");
    } catch (err: any) {
      showToast(err.message || "Update failed", "error");
      fetchLeads();
    }
  };

  const handleInlineFieldUpdate = async (leadId: number, field: string, value: any) => {
    if (field === "assigned_to") {
      try {
        const res = await fetch("/api/leads/impact-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "assign_change",
            lead_ids: [leadId],
            target_user_id: value || null,
          }),
        });
        if (res.ok) {
          const preview: LeadImpactPreview = await res.json();
          if (preview.has_clashes) {
            const targetUser = users.find((u) => u.id === value);
            const targetLabel = value ? (targetUser?.name || "Selected Counselor") : "Unassigned Pool";
            setInlineImpactState({
              leadId,
              field,
              value,
              targetLabel,
              preview,
            });
            return;
          }
        }
      } catch (err) {
        console.error("Impact preview failed, proceeding:", err);
      }
    }

    await executeInlineFieldUpdate(leadId, field, value);
  };

  // 1-Click Automated Lead Routing & Distribution Engine
  const handleAutoDistribute = async (count: number = 250) => {
    setIsAutoDistributing(true);
    try {
      const res = await fetch("/api/leads/auto-distribute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to auto-distribute");
      showToast(data.message, "success");
      fetchLeads(true);
      refreshUsers();
    } catch (err: any) {
      showToast(err.message || "Failed to auto-distribute", "error");
    } finally {
      setIsAutoDistributing(false);
    }
  };

  // Sequential Lead Navigation & Multi-Page Filtered Stepper
  const currentLeadIndex = selectedLeadForDetail
    ? leads.findIndex((l) => String(l.id) === String(selectedLeadForDetail.id))
    : -1;

  const effectiveTotalCount = totalFilteredCount > 0 ? totalFilteredCount : (totalCount > 0 ? totalCount : leads.length);
  const globalLeadIndex = currentLeadIndex >= 0 ? (page - 1) * pageSize + currentLeadIndex : 0;

  const hasPrevLead = globalLeadIndex > 0 || currentLeadIndex > 0 || page > 1;
  const hasNextLead = (
    (currentLeadIndex >= 0 && currentLeadIndex < leads.length - 1) ||
    page < totalPages ||
    globalLeadIndex < effectiveTotalCount - 1 ||
    (currentLeadIndex === -1 && leads.length > 0)
  );

  const handleNextLead = useCallback(async () => {
    if (!selectedLeadForDetail && leads.length === 0) return;

    const idx = selectedLeadForDetail
      ? leads.findIndex((l) => String(l.id) === String(selectedLeadForDetail.id))
      : -1;

    // Case 1: Next lead exists within current page
    if (idx !== -1 && idx < leads.length - 1) {
      const nextLead = leads[idx + 1];
      setSelectedLeadForDetail(nextLead);
      setActiveLeadIndex(idx + 1);
      return;
    }

    // Case 2: At end of current page and more pages exist in filtered queue
    if ((idx === leads.length - 1 || idx === -1) && page < totalPages) {
      const nextPage = page + 1;
      try {
        const params = getFilterQueryParams(nextPage);
        params.set("include_facets", "0");
        const res = await fetch(`/api/leads?${params.toString()}`);
        if (res.ok) {
          const data: LeadsResponse = await res.json();
          if (data.leads && data.leads.length > 0) {
            setPage(nextPage);
            setLeads(data.leads);
            setTotalFilteredCount(data.total || 0);
            setTotalPages(data.totalPages || 1);
            setSelectedLeadForDetail(data.leads[0]);
            setActiveLeadIndex(0);
            return;
          }
        }
      } catch (err) {
        console.error("Failed to fetch next page for lead stepper:", err);
      }
    }

    // Case 3: Lead was not found in current page array (e.g. filtered out after status change), advance to next eligible
    if (idx === -1 && leads.length > 0) {
      const nextIdx = (selectedLeadForDetail && String(leads[0].id) === String(selectedLeadForDetail.id)) ? 1 : 0;
      if (nextIdx < leads.length) {
        setSelectedLeadForDetail(leads[nextIdx]);
        setActiveLeadIndex(nextIdx);
        return;
      }
    }

    showToast("You have reached the end of the filtered queue.", "success");
  }, [selectedLeadForDetail, leads, page, totalPages, getFilterQueryParams, showToast]);

  const handlePrevLead = useCallback(async () => {
    if (!selectedLeadForDetail && leads.length === 0) return;

    const idx = selectedLeadForDetail
      ? leads.findIndex((l) => String(l.id) === String(selectedLeadForDetail.id))
      : -1;

    // Case 1: Previous lead exists within current page
    if (idx > 0) {
      const prevLead = leads[idx - 1];
      setSelectedLeadForDetail(prevLead);
      setActiveLeadIndex(idx - 1);
      return;
    }

    // Case 2: At start of current page and previous page exists
    if (idx === 0 && page > 1) {
      const prevPage = page - 1;
      try {
        const params = getFilterQueryParams(prevPage);
        params.set("include_facets", "0");
        const res = await fetch(`/api/leads?${params.toString()}`);
        if (res.ok) {
          const data: LeadsResponse = await res.json();
          if (data.leads && data.leads.length > 0) {
            setPage(prevPage);
            setLeads(data.leads);
            setTotalFilteredCount(data.total || 0);
            setTotalPages(data.totalPages || 1);
            const lastLead = data.leads[data.leads.length - 1];
            setSelectedLeadForDetail(lastLead);
            setActiveLeadIndex(data.leads.length - 1);
            return;
          }
        }
      } catch (err) {
        console.error("Failed to fetch prev page for lead stepper:", err);
      }
    }
  }, [selectedLeadForDetail, leads, page, getFilterQueryParams]);

  // Saved Views Handlers
  const handleApplySavedView = (view: SavedView) => {
    setSearch(view.search_query || view.search || "");
    setSelectedFacets(view.filters || {});
    if (view.sort_by) setSortBy(view.sort_by);
    if (view.sort_order) setSortOrder(view.sort_order);
    setPage(1);
    showToast(`Applied saved view: "${view.name}"`, "success");
  };

  const handleSaveCurrentView = async (name: string) => {
    try {
      const res = await fetch("/api/saved-views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          filters: selectedFacets,
          sort_by: sortBy,
          sort_order: sortOrder,
          search_query: search,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save view");
      setSavedViews((prev) => [data, ...prev]);
      showToast(`Saved view "${name}"`, "success");
    } catch (err: any) {
      showToast(err.message || "Failed to save view", "error");
    }
  };

  const handleDeleteSavedView = async (id: string) => {
    try {
      const res = await fetch(`/api/saved-views?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete view");
      setSavedViews((prev) => prev.filter((v) => v.id !== id));
      showToast("Saved view removed", "success");
    } catch (err: any) {
      showToast(err.message || "Failed to delete view", "error");
    }
  };

  // Global Keyboard Shortcuts
  const keydownStateRef = useRef({
    leads,
    activeLeadIndex,
    toggleFilterSidebar,
    selectedLeadForDetail,
    handleNextLead,
    handlePrevLead,
    handleSelectQueue,
    handleToggleLeadSelection: (id: number) => handleToggleLeadSelection(id),
  });
  keydownStateRef.current = {
    leads,
    activeLeadIndex,
    toggleFilterSidebar,
    selectedLeadForDetail,
    handleNextLead,
    handlePrevLead,
    handleSelectQueue,
    handleToggleLeadSelection: (id: number) => handleToggleLeadSelection(id),
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        if (e.key === "Escape") {
          target.blur();
        }
        return;
      }

      const s = keydownStateRef.current;

      if (e.key === "/") {
        e.preventDefault();
        const searchInput = document.querySelector('input[placeholder*="Search leads"]') as HTMLInputElement;
        if (searchInput) searchInput.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
      } else if (e.key === "1") {
        s.handleSelectQueue("all");
      } else if (e.key === "2") {
        s.handleSelectQueue("uncalled_today");
      } else if (e.key === "3") {
        s.handleSelectQueue("callbacks");
      } else if (e.key === "4") {
        s.handleSelectQueue("unassigned");
      } else if (e.key === "5") {
        s.handleSelectQueue("high_intent");
      } else if (e.key === "6") {
        s.handleSelectQueue("followups");
      } else if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        setActiveLeadIndex((prev) => (prev === null ? 0 : Math.min(s.leads.length - 1, prev + 1)));
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        setActiveLeadIndex((prev) => (prev === null ? 0 : Math.max(0, prev - 1)));
      } else if (e.key === "Enter" || e.key === "o") {
        if (s.activeLeadIndex !== null && s.leads[s.activeLeadIndex]) {
          e.preventDefault();
          setSelectedLeadForDetail(s.leads[s.activeLeadIndex]);
        }
      } else if (e.key === "x" || e.key === " ") {
        if (s.activeLeadIndex !== null && s.leads[s.activeLeadIndex]) {
          e.preventDefault();
          s.handleToggleLeadSelection(s.leads[s.activeLeadIndex].id);
        }
      } else if (e.key.toLowerCase() === "c") {
        const targetLead = s.selectedLeadForDetail || (s.activeLeadIndex !== null ? s.leads[s.activeLeadIndex] : null);
        if (targetLead?.id) {
          e.preventDefault();
          fetch(`/api/leads/${targetLead.id}/call-intent`, { method: "POST" })
            .then((r) => r.json())
            .then((d) => {
              if (d.dialUri) window.location.href = d.dialUri;
            })
            .catch(console.error);
        }
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        s.toggleFilterSidebar();
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        setIsTasksModalOpen((prev) => !prev);
      } else if (e.key === "[" || (e.altKey && e.key === "ArrowLeft")) {
        if (s.selectedLeadForDetail) {
          e.preventDefault();
          s.handlePrevLead();
        }
      } else if (e.key === "]" || (e.altKey && e.key === "ArrowRight")) {
        if (s.selectedLeadForDetail) {
          e.preventDefault();
          s.handleNextLead();
        }
      } else if (e.key.toLowerCase() === "w") {
        const targetLead = s.selectedLeadForDetail || (s.activeLeadIndex !== null ? s.leads[s.activeLeadIndex] : null);
        if (targetLead?.id) {
          e.preventDefault();
          setWhatsAppTargetLead(targetLead);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Global listener for integrated WhatsApp modal
  useEffect(() => {
    const onOpenWa = async (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      if (detail.lead) {
        setWhatsAppTargetLead(detail.lead);
        return;
      }
      if (detail.leadId) {
        const found = leads.find((l) => l.id === Number(detail.leadId));
        if (found) {
          setWhatsAppTargetLead(found);
          return;
        }
        try {
          const res = await fetch(`/api/leads/${detail.leadId}`);
          if (res.ok) {
            const data = await res.json();
            if (data?.lead) setWhatsAppTargetLead(data.lead);
          }
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("open-whatsapp", onOpenWa);
    return () => window.removeEventListener("open-whatsapp", onOpenWa);
  }, [leads]);

  const handleToggleColumnVisibility = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  // Selection Handlers
  const selectedLeadIdSet = useMemo(() => new Set(selectedLeadIds), [selectedLeadIds]);

  const handleToggleLeadSelection = (id: number) => {
    setIsAllFilteredSelected(false);
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const isAllPageSelected = useMemo(
    () => leads.length > 0 && leads.every((l) => selectedLeadIdSet.has(l.id)),
    [leads, selectedLeadIdSet]
  );

  const handleToggleSelectAllPage = () => {
    const pageLeadIds = leads.map((l) => l.id);
    if (isAllPageSelected) {
      // Unselect only current page items, preserving selections from other pages!
      setSelectedLeadIds((prev) => prev.filter((id) => !pageLeadIds.includes(id)));
      setIsAllFilteredSelected(false);
    } else {
      // Merge current page items with existing selections across pages without wiping!
      setSelectedLeadIds((prev) => Array.from(new Set([...prev, ...pageLeadIds])));
      setIsAllFilteredSelected(false);
    }
  };

  const handleSelectAllFiltered = () => {
    setIsAllFilteredSelected(true);
    setSelectedLeadIds(leads.map((l) => l.id));
  };

  const handleClearSelection = () => {
    setSelectedLeadIds([]);
    setIsAllFilteredSelected(false);
  };

  // Bulk Assignment Complete
  const handleAssignComplete = (affected: number, message: string) => {
    showToast(message, "success");
    handleClearSelection();
    fetchLeads(true);
    refreshUsers();
  };

  // Bulk Status Change
  const handleBulkStatusChange = async (status: string) => {
    try {
      const res = await fetch("/api/leads/bulk-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          lead_ids: isAllFilteredSelected ? undefined : selectedLeadIds,
          apply_to_all_filtered: isAllFilteredSelected,
          filter_params: isAllFilteredSelected ? filterParamsObject : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      if (data?.async) {
        window.dispatchEvent(new CustomEvent("background-job-queued", { detail: data?.job }));
        showToast(data.message || "Queued stage update in background.", "success");
        handleClearSelection();
      } else {
        showToast(data.message, "success");
        handleClearSelection();
        fetchLeads(true);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update status", "error");
    }
  };

  // Bulk Campaign Change
  const handleBulkCampaignChange = async (campaignId: string | null) => {
    try {
      const res = await fetch("/api/leads/bulk-campaign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaign_id: campaignId,
          lead_ids: isAllFilteredSelected ? undefined : selectedLeadIds,
          apply_to_all_filtered: isAllFilteredSelected,
          filter_params: isAllFilteredSelected ? filterParamsObject : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update campaign");

      showToast(data.message, "success");
      handleClearSelection();
      fetchLeads(true);
      refreshCampaigns();
    } catch (err: any) {
      showToast(err.message || "Failed to update campaign", "error");
    }
  };

  // Bulk Tags Applied Handler
  const handleBulkTagsApplied = (message: string) => {
    showToast(message, "success");
    handleClearSelection();
    fetchLeads(true);
  };

  // Bulk Delete
  const handleBulkDelete = async () => {
    const count = isAllFilteredSelected ? totalFilteredCount : selectedLeadIds.length;
    if (!await appConfirm(`Are you sure you want to permanently delete ${count.toLocaleString()} leads?`)) {
      return;
    }

    try {
      const res = await fetch("/api/leads/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead_ids: isAllFilteredSelected ? undefined : selectedLeadIds,
          apply_to_all_filtered: isAllFilteredSelected,
          filter_params: isAllFilteredSelected ? filterParamsObject : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      if (data?.async) {
        window.dispatchEvent(new CustomEvent("background-job-queued", { detail: data?.job }));
        showToast(data.message || "Queued bulk delete in background.", "success");
        handleClearSelection();
      } else {
        showToast(data.message, "success");
        handleClearSelection();
        fetchLeads(true);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to delete leads", "error");
    }
  };

  // Export CSV
  const handleExportCsv = async () => {
    try {
      let leadsToExport = leads;

      // If user selected all matching filtered leads or multiple items, fetch the filtered set
      if (isAllFilteredSelected || (selectedLeadIds.length > leads.length)) {
        showToast("Generating comprehensive CSV export...", "success");
        const params = new URLSearchParams();
        params.set("limit", "10000"); // export up to 10k in a batch
        params.set("page", "1");
        params.set("sortBy", sortBy);
        params.set("sortOrder", sortOrder);
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

        const facetsToExport = { ...selectedFacets };
        if (roleMode === "counselor") {
          facetsToExport["assigned_to"] = [activeCounselorId];
        }

        Object.entries(facetsToExport).forEach(([k, vals]) => {
          if (vals && vals.length > 0) {
            if (k === "status") params.set("status", vals.join(","));
            else if (k === "assigned_to") params.set("assigned_to", vals.join(","));
            else if (k === "campaign_id") params.set("campaign_id", vals.join(","));
            else if (k === "disposition_id") params.set("disposition_id", vals.join(","));
            else params.set(`facet_${k}`, vals.join(","));
          }
        });

        const res = await fetch(`/api/leads?${params.toString()}`);
        const data = await res.json();
        if (Array.isArray(data.leads) && data.leads.length > 0) {
          leadsToExport = data.leads;
        }
      } else if (selectedLeadIds.length > 0) {
        leadsToExport = leads.filter((l) => selectedLeadIds.includes(l.id));
      }

      if (leadsToExport.length === 0) {
        showToast("No leads to export", "error");
        return;
      }

      const headers = [
        "Lead Code",
        "Student Name",
        "Phone",
        "Email",
        "Status",
        "Call Outcome",
        "Campaign",
        "Assigned Counselor",
        "Scheduled Callback",
        "Registered Date",
      ];
      const dynamicKeys = schemaMeta.map((m) => m.key_name);
      const allHeaders = [...headers, ...schemaMeta.map((m) => m.display_label)];

      const rows = leadsToExport.map((l) => [
        l.lead_code,
        `"${(l.name || "").replace(/"/g, '""')}"`,
        `"${(l.phone || "").replace(/"/g, '""')}"`,
        `"${(l.email || "").replace(/"/g, '""')}"`,
        `"${l.status}"`,
        `"${l.disposition_name || "Uncontacted"}"`,
        `"${l.campaign_name || "Direct / Organic"}"`,
        `"${l.assigned_user_name || "Unallocated"}"`,
        `"${l.callback_at ? new Date(l.callback_at).toLocaleString() : ""}"`,
        `"${new Date(l.created_at).toLocaleDateString()}"`,
        ...dynamicKeys.map((k) => `"${String(l.raw_attributes[k] ?? "").replace(/"/g, '""')}"`),
      ]);

      const csvString = "\uFEFF" + [allHeaders.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
      const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `dreamdesk_leads_export_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast(`Exported ${leadsToExport.length.toLocaleString()} leads to CSV`, "success");
    } catch (err: any) {
      showToast(err.message || "Failed to export CSV", "error");
    }
  };

  // Single Lead Update Handlers
  const handleUpdateLeadStatus = async (leadId: number, status: string) => {
    try {
      await fetch("/api/leads/bulk-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lead_ids: [leadId], status }),
      });
      showToast(`Updated status to "${status}"`, "success");
      fetchLeads(true);
      if (selectedLeadForDetail?.id === leadId) {
        setSelectedLeadForDetail((prev) => (prev ? { ...prev, status } : null));
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update status", "error");
    }
  };

  const handleAssignSingleLead = async (leadId: number, userId: string) => {
    try {
      await fetch("/api/leads/bulk-assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          lead_ids: [leadId],
          single_user_id: userId || null,
        }),
      });
      const assignedUser = users.find((u) => u.id === userId);
      showToast(
        userId ? `Assigned to ${assignedUser?.name || "Counselor"}` : "Unassigned lead",
        "success"
      );
      fetchLeads(true);
      refreshUsers();
      if (selectedLeadForDetail?.id === leadId) {
        setSelectedLeadForDetail((prev) =>
          prev
            ? {
                ...prev,
                assigned_to: userId || null,
                assigned_user_name: assignedUser?.name || null,
              }
            : null
        );
      }
    } catch (err: any) {
      showToast(err.message || "Failed to assign lead", "error");
    }
  };

  // Schema Meta Update
  const handleUpdateHeader = async (keyName: string, updates: Partial<SchemaMeta>) => {
    try {
      const res = await fetch("/api/schema", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key_name: keyName, updates }),
      });
      if (!res.ok) throw new Error("Update failed");
      showToast(`Header configuration saved`, "success");
      refreshSchema();
      fetchLeads(true);
    } catch (err: any) {
      showToast(err.message || "Failed to update header", "error");
    }
  };

  const getFilterParamsObject = useCallback((): FilterParams => {
    const facetsToApply = { ...selectedFacets };
    const trimmedSearch = debouncedSearch.trim();
    const cleanDigits = trimmedSearch.replace(/[^0-9]/g, "");
    const isGlobalLookup =
      cleanDigits.length >= 6 || /^ld-\d+/i.test(trimmedSearch) || /^\d{1,10}$/.test(trimmedSearch);

    if (roleMode === "counselor" && !isGlobalLookup) {
      facetsToApply["assigned_to"] = [activeCounselorId];
    } else if (isGlobalLookup) {
      delete facetsToApply["assigned_to"];
    }

    return {
      search: debouncedSearch || undefined,
      status: facetsToApply["status"],
      assigned_to: facetsToApply["assigned_to"],
      campaign_id: facetsToApply["campaign_id"],
      disposition_id: facetsToApply["disposition_id"],
      facets: Object.fromEntries(
        Object.entries(facetsToApply).filter(
          ([k]) => !["status", "assigned_to", "campaign_id", "disposition_id"].includes(k)
        )
      ),
    };
  }, [selectedFacets, debouncedSearch, roleMode, activeCounselorId]);

  const filterParamsObject = useMemo(() => getFilterParamsObject(), [getFilterParamsObject]);

  if (authLoading || !currentUser) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/logo.png"
            alt="DreamDesk CRM"
            className="w-10 h-10 rounded-xl object-contain bg-card p-1 animate-pulse shadow-sm ring-1 ring-border/50"
          />
          <p className="text-xs font-semibold text-muted-foreground animate-pulse">
            Loading DreamDesk CRM...
          </p>
        </div>
      </div>
    );
  }

  return (
    <GlobalErrorBoundary>
      <MorningCheckinGate
        currentUser={currentUser}
        initialNeedsCheckin={needsMorningCheckin}
        initialTarget={dailyTarget}
        initialPresenceStatus={presenceStatus}
        initialPresenceUpdatedAt={presenceUpdatedAt}
        onLogout={handleLogout}
      >
      <div className="flex h-dvh bg-background overflow-hidden text-foreground">
        {/* Floating Network Offline/Online Indicator */}
        <NetworkStatusPill />

        {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 animate-in fade-in slide-in-from-top-4 duration-200">
          <div
            className={`px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-semibold border ${
              toastMessage.type === "success"
                ? "bg-card text-foreground border-emerald-500/40 shadow-emerald-500/10"
                : "bg-destructive text-destructive-foreground border-destructive"
            }`}
          >
            {toastMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-white shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
        </div>
      )}

      {/* Global Command Center (Ctrl+K) */}
      <CommandCenter
        open={isCommandCenterOpen}
        onOpenChange={setIsCommandCenterOpen}
        allowedViews={permissions?.allowedViews}
        canImportLeads={Boolean(permissions?.canImportLeads)}
        onSelectView={(v) => {
          if (!canAccessView(v)) return;
          if (v === "fields") {
            setStudioTab("fields");
            setCurrentView("fields");
          } else if (v === "campaigns") {
            setStudioTab("campaigns");
            setCurrentView("campaigns");
          } else if (v === "dispositions") {
            setStudioTab("dispositions");
            setCurrentView("dispositions");
          } else if (v === "studio") {
            setStudioTab("campaigns");
            setCurrentView("campaigns");
          } else {
            setCurrentView(v);
          }
        }}
        onSelectLead={(l) => setSelectedLeadForDetail(l)}
        onOpenImport={() => {
          if (canAccessView("import") && permissions?.canImportLeads) {
            setCurrentView("import");
          }
        }}
      />

      {/* Modern Collapsible Sidebar */}
      <AppSidebar
        currentView={currentView}
        onSelectView={(v) => {
          if (v === "fields") {
            setStudioTab("fields");
            setCurrentView("fields");
          } else if (v === "campaigns") {
            setStudioTab("campaigns");
            setCurrentView("campaigns");
          } else if (v === "dispositions") {
            setStudioTab("dispositions");
            setCurrentView("dispositions");
          } else {
            setCurrentView(v);
          }
        }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        totalLeadsCount={totalCount}
        unassignedCount={globalSummary.unassignedCount || summary.unassignedCount}
        counselorsCount={users.length}
        currentUser={currentUser}
        allowedViews={permissions?.allowedViews}
        onLogout={handleLogout}
        onOpenDiagnostics={() => setIsDiagnosticsOpen(true)}
        onOpenApiKeys={() => setIsApiKeysOpen(true)}
        onOpenWorkspaceSettings={() => setIsWorkspaceSettingsOpen(true)}
        workspaceConfig={workspaceConfig}
        orgName={orgName}
      />

      {/* Main App Container */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="h-11 border-b border-border bg-card px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          {/* Left Header: Logo + View Title */}
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-[13px] sm:text-[15px] font-semibold tracking-tight text-foreground capitalize flex items-center gap-2 truncate">
              <img
                src="/logo.png"
                alt="DreamDesk CRM"
                className="w-5 h-5 rounded-md object-contain shrink-0 bg-card p-0.5 ring-1 ring-border"
              />
              <span className="truncate max-w-[125px] sm:max-w-none">
                {currentView === "leads" && `${workspaceConfig.entity_plural} Workspace`}
                {currentView === "dashboard" && "Dashboard & Analytics"}
                {currentView === "campaigns" && "Campaigns & Marketing Outreach"}
                {currentView === "dispositions" && "Funnel & Call Outcomes"}
                {currentView === "whatsapp" && "WhatsApp Inbox & Management"}
                {currentView === "fields" && "Dynamic Schema & Fields Studio"}
                {currentView === "tasks" && "Tasks & Daily Ops"}
                {currentView === "team" && `${workspaceConfig.agent_plural} & Team Directory`}
                {currentView === "assignments" && "Assignment Batches & Caller Reports"}
                {currentView === "broadcasts" && "Broadcasts & Action Alerts"}
                {currentView === "import" && "Batch CSV Ingestion & Field Mapping Studio"}
                {currentView === "activity" && "Compliance & Activity Audit Trail"}
                {currentView === "policies" && "Governance & CRM Policies"}
              </span>
            </h1>
          </div>

          {/* Right Header Actions: User Info (Desktop) + Status + Notification + Theme Mode */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Desktop-only User Name & Designation */}
            {currentUser && (
              <div className="hidden md:flex items-center gap-2 pr-2.5 mr-0.5 border-r border-border/70">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-white text-xs shadow-2xs shrink-0"
                  style={{ backgroundColor: currentUser.avatar_color || "#4f46e5" }}
                >
                  {currentUser.name.charAt(0)}
                </div>
                <div className="leading-tight text-right">
                  <div className="text-xs font-bold text-foreground truncate max-w-[140px]">
                    {currentUser.name}
                  </div>
                  <div className="text-[10px] text-muted-foreground capitalize font-medium">
                    {currentUser.role.replace("_", " ")}
                  </div>
                </div>
              </div>
            )}

            {/* AI Copilot Trigger */}
            {currentUser && (
              <button
                type="button"
                onClick={() => setIsAiCopilotOpen(true)}
                title="DreamDesk AI Copilot (Ctrl+J)"
                className="h-8 px-2.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">AI Copilot</span>
              </button>
            )}

            {/* 1. Status Button */}
            {currentUser && (
              <DailyPresencePill
                initialCheckin={dailyCheckin}
                initialAutoStats={dailyAutoStats}
              />
            )}

            {/* 2. Notification Button */}
            <NotificationBell
              currentUser={currentUser}
              onNavigateToTasks={() => setCurrentView("tasks")}
            />

            {/* 3. Theme Mode Button (Dark / Light) */}
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              className="h-8 w-8 text-muted-foreground hover:text-foreground rounded-lg bg-card"
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
             aria-label="Action">
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-slate-700" />
              )}
            </Button>
          </div>
        </header>

        {/* View Routing Body with Slide-Over Filter Drawer */}
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {/* Slide-over Filter Sheet for Leads Workspace */}
          {currentView === "leads" && (
            <Sheet open={filterDrawerOpen} onOpenChange={setFilterDrawerOpen}>
              <SheetContent side="right" className="p-0 sm:max-w-md w-full border-l border-border/80 shadow-2xl flex flex-col">
                <SheetTitle className="sr-only">Filter Leads</SheetTitle>
                <SheetDescription className="sr-only">Configure facets and lead filters</SheetDescription>
                <FilterSidebar
                  collapsed={false}
                  onToggleCollapse={() => setFilterDrawerOpen(false)}
                  facets={facets}
                  selectedFacets={selectedFacets}
                  onFacetToggle={handleFacetToggle}
                  onClearAllFilters={handleClearAllFilters}
                  schemaMeta={schemaMeta}
                  totalFilteredCount={totalFilteredCount}
                  totalCount={totalCount}
                  users={users}
                  isRestrictedCounselor={isRestrictedCounselor}
                  isMobileDrawer={true}
                  onCloseMobile={() => setFilterDrawerOpen(false)}
                  callRules={callRules}
                  onCallRulesChange={(rules) => {
                    setCallRules(rules);
                    setPage(1);
                  }}
                  customRecency={customRecency}
                  onCustomRecencyChange={(recency) => {
                    setCustomRecency(recency);
                    setPage(1);
                  }}
                />
              </SheetContent>
            </Sheet>
          )}

          <main
            className={
              currentView === "whatsapp"
                ? "flex-1 overflow-hidden p-0 min-w-0 h-[calc(100dvh-48px)]"
                : "flex-1 overflow-y-auto p-2.5 sm:px-4 sm:pt-3 pb-20 md:pb-5 min-w-0"
            }
          >
          <div
            key={currentView}
            className={currentView === "whatsapp" ? "animate-tab-in h-full" : "animate-tab-in"}
          >
          {/* VIEW 1: LEADS WORKSPACE */}
          {currentView === "leads" && (
            <div className="space-y-2.5 max-w-[1600px] mx-auto">
              {/* Ultra-Clean Compact KPI Bar */}
              <CompactKpiBar
                summary={summary}
                globalSummary={globalSummary}
                totalCount={totalCount}
                users={users}
                isRestrictedCounselor={isRestrictedCounselor}
                onFilterStatus={(st) => setSelectedFacets((prev) => ({ ...prev, status: [st] }))}
                onFilterUnassigned={() => setSelectedFacets((prev) => ({ ...prev, assigned_to: ["unassigned"] }))}
                onManageTeam={() => setIsTeamModalOpen(true)}
              />

              {/* Single Consolidated Command Bar */}
              <UnifiedCommandBar
                activeQueue={activeQueue}
                onSelectQueue={handleSelectQueue}
                unassignedCount={globalSummary.unassignedCount || summary.unassignedCount}
                callbacksCount={globalSummary.statusBreakdown["Follow-up"] || summary.statusBreakdown["Follow-up"] || 0}
                uncalledTodayCount={uncalledTodayCount}
                myLeadsCount={globalSummary.totalLeads || summary.totalLeads}
                roleMode={isRestrictedCounselor ? "counselor" : roleMode}
                search={search}
                onSearchChange={setSearch}
                reassignedOnly={reassignedOnly}
                onToggleReassignedOnly={() => {
                  setReassignedOnly((prev) => !prev);
                  setPage(1);
                }}
                filterDrawerOpen={filterDrawerOpen}
                onToggleFilterDrawer={() => setFilterDrawerOpen((prev) => !prev)}
                selectedFacets={selectedFacets}
                onFacetToggle={handleFacetToggle}
                onClearAllFilters={handleClearAllFilters}
                facets={facets}
                density={density}
                onToggleDensity={() => setDensity((d) => (d === "compact" ? "comfortable" : "compact"))}
                visibleColumns={visibleColumns}
                onToggleColumnVisibility={handleToggleColumnVisibility}
                schemaMeta={schemaMeta}
                savedViews={savedViews}
                onApplySavedView={handleApplySavedView}
                onSaveCurrentView={handleSaveCurrentView}
                onDeleteSavedView={handleDeleteSavedView}
                onClaimLeads={handleClaimLeads}
                claimingLeads={claimingLeads}
                onAutoDistribute={!isTelecaller ? () => handleAutoDistribute(250) : undefined}
                isAutoDistributing={isAutoDistributing}
                onOpenImport={!isTelecaller ? () => setCurrentView("import") : undefined}
                onOpenDuplicates={!isTelecaller ? () => setIsDuplicatesModalOpen(true) : undefined}
                onOpenShortcuts={() => setIsShortcutsOpen(true)}
                canManageTeam={!isTelecaller && permissions?.canManageTeam}
              />

              {/* Leads Table View */}
              <>
                  <LeadsTable
                    leads={displayedLeads}
                    schemaMeta={schemaMeta}
                    visibleColumns={visibleColumns}
                    selectedLeadIds={selectedLeadIds}
                    onToggleLeadSelection={handleToggleLeadSelection}
                    onToggleSelectAllPage={handleToggleSelectAllPage}
                    isAllPageSelected={isAllPageSelected}
                    totalFilteredCount={totalFilteredCount}
                    isAllFilteredSelected={isAllFilteredSelected}
                    onSelectAllFiltered={handleSelectAllFiltered}
                    onClearSelection={handleClearSelection}
                    onViewLeadDetails={(lead) => setSelectedLeadForDetail(lead)}
                    onQuickAssignLead={(lead) => {
                      setSelectedLeadIds([lead.id]);
                      setIsAssignModalOpen(true);
                    }}
                    sortBy={sortBy}
                    sortOrder={sortOrder}
                    onSortChange={(col) => {
                      if (sortBy === col) {
                        setSortOrder(sortOrder === "asc" ? "desc" : "asc");
                      } else {
                        setSortBy(col);
                        setSortOrder("desc");
                      }
                    }}
                    users={users}
                    loading={loading}
                    dispositions={dispositions}
                    stageOptions={stageOptions}
                    onQuickDispositionChange={handleQuickDispositionChange}
                    density={density}
                    activeLeadId={activeLeadIndex !== null && leads[activeLeadIndex] ? leads[activeLeadIndex].id : null}
                    onInlineUpdate={handleInlineFieldUpdate}
                    isTelecaller={isTelecaller}
                  />

                  <PaginationBar
                    currentPage={page}
                    totalPages={totalPages}
                    totalItems={totalFilteredCount}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(newSize) => {
                      setPageSize(newSize);
                      setPage(1);
                    }}
                  />
                </>
            </div>
          )}

          {/* VIEW 2: DASHBOARD & INSIGHTS */}
          {currentView === "dashboard" && canAccessView("dashboard") && (
            <WorkspaceErrorBoundary workspaceName="Analytics Dashboard">
              <div className="max-w-7xl mx-auto">
                <AnalyticsDashboard
                  totalCount={totalCount}
                  unassignedCount={summary.unassignedCount}
                  assignedCount={summary.assignedCount}
                  users={users}
                  facets={facets}
                  schemaMeta={schemaMeta}
                  campaigns={campaigns}
                  dispositions={dispositions}
                  initialCategories={dispositionCategories}
                  statusBreakdown={summary.statusBreakdown}
                  onNavigateToFilter={(key, val) => {
                    setSelectedFacets({ [key]: [val] });
                    setCurrentView("leads");
                  }}
                  onOpenLead={async (leadId: number) => {
                    const found = leads.find((l) => l.id === leadId);
                    if (found) {
                      setSelectedLeadForDetail(found);
                      return;
                    }
                    const res = await fetch(`/api/leads/${leadId}`);
                    if (res.ok) {
                      const d = await res.json();
                      if (d?.lead) setSelectedLeadForDetail(d.lead);
                    }
                  }}
                  currentUser={currentUser}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 4A: DEDICATED CAMPAIGNS & SOURCES WORKSPACE */}
          {currentView === "campaigns" && canAccessView("campaigns") && (
            <WorkspaceErrorBoundary workspaceName="Campaigns & Marketing Outreach">
              <div className="max-w-7xl mx-auto">
                <CampaignsWorkspace
                  onFilterByCampaign={(campaignId, campaignName) => {
                    setSelectedFacets({ campaign_id: [campaignId] });
                    setCurrentView("leads");
                  }}
                  totalLeadsCount={totalCount}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 4B: ADMISSIONS PLAYBOOK & SMART OUTCOMES STUDIO */}
          {currentView === "dispositions" && canAccessView("dispositions") && (
            <WorkspaceErrorBoundary workspaceName="Admissions Playbook & Smart Outcomes">
              <div className="max-w-7xl mx-auto">
                <PlaybookStudioWorkspace
                  onFilterByDisposition={(dispName) => {
                    setSelectedFacets({ disposition: [dispName] });
                    setCurrentView("leads");
                  }}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 4B-2: INTEGRATED WHATSAPP INBOX & MANAGEMENT */}
          {currentView === "whatsapp" && canAccessView("whatsapp") && (
            <WorkspaceErrorBoundary workspaceName="WhatsApp Inbox & Management">
              <WhatsAppInboxWorkspace
                currentUser={currentUser}
                users={users}
                onShowToast={showToast}
                onOpenLeadById={async (leadId) => {
                  const found = leads.find((l) => l.id === leadId);
                  if (found) {
                    setSelectedLeadForDetail(found);
                    return;
                  }
                  const res = await fetch(`/api/leads/${leadId}`);
                  if (res.ok) {
                    const d = await res.json();
                    if (d?.lead) setSelectedLeadForDetail(d.lead);
                  }
                }}
              />
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 4C: DEDICATED DYNAMIC SCHEMA & FIELDS STUDIO */}
          {currentView === "fields" && canAccessView("fields") && (
            <WorkspaceErrorBoundary workspaceName="Dynamic Schema & Fields Studio">
              <div className="max-w-7xl mx-auto">
                <SchemaStudioWorkspace
                  schemaMeta={schemaMeta}
                  onSchemaChange={() => {
                    refreshSchema();
                    fetchLeads(true);
                  }}
                  totalLeadsCount={totalCount}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 4D: ARCHITECTURE LINKAGE STUDIO (FALLBACK/CROSS-MATRIX) */}
          {currentView === "studio" && canAccessView("studio") && (
            <WorkspaceErrorBoundary workspaceName="Linkage Studio">
              <div className="max-w-7xl mx-auto">
                <CampaignsSchemaStudio
                  initialTab={studioTab}
                  schemaMeta={schemaMeta}
                  onSchemaChange={() => {
                    loadMetaAndUsers();
                    fetchLeads(true);
                  }}
                  onFilterByCampaign={(campaignId, campaignName) => {
                    setSelectedFacets({ campaign_id: [campaignId] });
                    setCurrentView("leads");
                  }}
                  totalLeadsCount={totalCount}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 5: DEDICATED TASKS & SCHEDULED CALLBACKS WORKSPACE */}
          {currentView === "tasks" && canAccessView("tasks") && (
            <WorkspaceErrorBoundary workspaceName="Tasks & Scheduled Callbacks">
              <div className="max-w-7xl mx-auto">
                <TasksWorkspace
                  roleMode={roleMode}
                  activeCounselorId={activeCounselorId}
                  users={users}
                  onSelectLeadById={async (leadId) => {
                    const found = leads.find((l) => l.id === leadId);
                    if (found) {
                      setSelectedLeadForDetail(found);
                    } else {
                      try {
                        const res = await fetch(`/api/leads?search=${leadId}&limit=1&include_facets=0`);
                        const data = await res.json();
                        if (data.leads && data.leads.length > 0) {
                          setSelectedLeadForDetail(data.leads[0]);
                        }
                      } catch (e) {
                        console.error("Failed to load lead by id:", e);
                      }
                    }
                  }}
                  onOpenWhatsApp={(lead) => setWhatsAppTargetLead(lead)}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 6: DEDICATED COUNSELORS & TEAM WORKLOAD WORKSPACE */}
          {currentView === "team" && canAccessView("team") && (
            <WorkspaceErrorBoundary workspaceName="Counselors & Team Workload">
              <div className="max-w-7xl mx-auto">
                <TeamWorkspace
                  users={users}
                  totalCount={totalCount}
                  unassignedCount={summary.unassignedCount}
                  assignedCount={summary.assignedCount}
                  currentUser={currentUser}
                  canManageTeam={permissions?.canManageTeam}
                  onUserAdded={() => {
                    refreshUsers();
                    showToast("Counselor added to roster", "success");
                  }}
                  onUserUpdated={() => {
                    refreshUsers();
                  }}
                  onFilterByCounselor={(counselorId) => {
                    setSelectedFacets({ assigned_to: [counselorId] });
                    setCurrentView("leads");
                  }}
                  onAutoDistribute={() => handleAutoDistribute(250)}
                  isAutoDistributing={isAutoDistributing}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 6B: TEAM LEAD ASSIGNMENT BATCH REPORTS */}
          {currentView === "assignments" && canAccessView("assignments") && (
            <WorkspaceErrorBoundary workspaceName="Assignment Batch Reports">
              <div className="max-w-7xl mx-auto">
                <AssignmentReportsWorkspace />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 6C: BROADCASTS & ACTION ALERTS */}
          {currentView === "broadcasts" && canAccessView("broadcasts") && (
            <WorkspaceErrorBoundary workspaceName="Broadcasts & Action Alerts">
              <BroadcastsWorkspace
                currentUser={currentUser}
                onShowToast={showToast}
              />
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 7: DEDICATED BATCH CSV INGESTION & FIELD MAPPING STUDIO */}
          {currentView === "import" && canAccessView("import") && (
            <WorkspaceErrorBoundary workspaceName="Batch Ingestion & Field Mapping">
              <div className="max-w-7xl mx-auto">
                <ImportWorkspace
                  campaigns={campaigns}
                  schemaMeta={schemaMeta}
                  onImportComplete={(count, newHeaders) => {
                    showToast(
                      `Imported ${count.toLocaleString()} leads! ${
                        newHeaders.length > 0 ? `Registered new fields: ${newHeaders.join(", ")}` : ""
                      }`,
                      "success"
                    );
                    fetchLeads(true);
                    refreshSchema();
                    refreshCampaigns();
                  }}
                  onNavigateToLeads={() => setCurrentView("leads")}
                />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 8: DEDICATED AUDIT & ACTIVITY LOGS WORKSPACE */}
          {currentView === "activity" && canAccessView("activity") && (
            <WorkspaceErrorBoundary workspaceName="Compliance & Activity Audit Trail">
              <div className="max-w-7xl mx-auto">
                <ActivityWorkspace />
              </div>
            </WorkspaceErrorBoundary>
          )}

          {/* VIEW 9: DEDICATED GOVERNANCE & CRM POLICIES WORKSPACE */}
          {currentView === "policies" && canAccessView("policies") && (
            <WorkspaceErrorBoundary workspaceName="Governance & CRM Policies">
              <div className="max-w-7xl mx-auto">
                <PoliciesWorkspace />
              </div>
            </WorkspaceErrorBoundary>
          )}
          </div>
        </main>
      </div>
    </div>

      {/* Floating Sticky Bulk Actions Bar */}
      {!isTelecaller && (
        <BulkActionBar
          selectedCount={selectedLeadIds.length}
          totalFilteredCount={totalFilteredCount}
          isAllFilteredSelected={isAllFilteredSelected}
          onSelectAllFiltered={handleSelectAllFiltered}
          onClearSelection={handleClearSelection}
          onOpenAssignModal={permissions?.canAssignLeads ? () => setIsAssignModalOpen(true) : undefined}
          onBulkStatusChange={handleBulkStatusChange}
          stageOptions={stageOptions}
          onBulkDelete={permissions?.canDeleteLeads ? handleBulkDelete : undefined}
          onExportCsv={permissions?.canExportLeads ? handleExportCsv : undefined}
          campaigns={campaigns}
          onBulkCampaignChange={handleBulkCampaignChange}
          onOpenBulkCampaignModal={() => setIsBulkCampaignModalOpen(true)}
          onOpenBulkTagsModal={() => setIsBulkTagsModalOpen(true)}
          onOpenBulkFieldModal={currentUser?.role === "admin" ? () => setIsBulkFieldModalOpen(true) : undefined}
        />
      )}

      {/* Bulk Assignment Modal */}
      <BulkAssignModal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        users={users}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        currentUser={currentUser}
        onAssignComplete={handleAssignComplete}
      />

      {/* Bulk Tags Modal */}
      <BulkTagsModal
        isOpen={isBulkTagsModalOpen}
        onClose={() => setIsBulkTagsModalOpen(false)}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        onTagsApplied={handleBulkTagsApplied}
      />

      {/* Bulk Campaign Re-attribution Modal */}
      <BulkCampaignModal
        isOpen={isBulkCampaignModalOpen}
        onClose={() => setIsBulkCampaignModalOpen(false)}
        campaigns={campaigns}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        onCampaignApplied={(msg) => {
          showToast(msg, "success");
          handleClearSelection();
          fetchLeads(true);
          refreshCampaigns();
        }}
      />

      <ChangeImpactWarningModal
        isOpen={Boolean(inlineImpactState)}
        onClose={() => {
          if (!inlineImpactLoading) setInlineImpactState(null);
        }}
        onConfirm={async () => {
          if (!inlineImpactState) return;
          setInlineImpactLoading(true);
          try {
            await executeInlineFieldUpdate(
              inlineImpactState.leadId,
              inlineImpactState.field,
              inlineImpactState.value
            );
            setInlineImpactState(null);
          } finally {
            setInlineImpactLoading(false);
          }
        }}
        loading={inlineImpactLoading}
        action="assign_change"
        targetLabel={inlineImpactState?.targetLabel || ""}
        sourceContext="table_inline"
        preview={inlineImpactState?.preview || null}
      />

      {/* Admin Bulk Edit Field Modal */}
      <BulkFieldModal
        isOpen={isBulkFieldModalOpen}
        onClose={() => setIsBulkFieldModalOpen(false)}
        schemaMeta={schemaMeta}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        onComplete={(msg) => {
          showToast(msg, "success");
          handleClearSelection();
          fetchLeads(true);
        }}
        onError={(err) => showToast(err, "error")}
      />

      {/* Enhanced Multi-Tab Lead Drawer */}
      <EnhancedLeadDrawer
        lead={selectedLeadForDetail}
        isOpen={Boolean(selectedLeadForDetail)}
        onClose={() => {
          setSelectedLeadForDetail(null);
        }}
        users={users}
        schemaMeta={schemaMeta}
        campaigns={campaigns}
        currentUser={currentUser}
        onUpdateLeadStatus={handleUpdateLeadStatus}
        onAssignLead={handleAssignSingleLead}
        onLeadUpdated={(rawUpdatedLead, isAdvancing) => {
          if (!rawUpdatedLead) return;
          lastLocalMutationRef.current = Date.now();
          const updatedLead: Lead = (rawUpdatedLead as any).lead || rawUpdatedLead;
          if (!updatedLead || !updatedLead.id) return;

          if (!isAdvancing) {
            setSelectedLeadForDetail(updatedLead);
          }

          if (activeQueue === "uncalled_today" || selectedFacets.calling_recency?.[0] === "uncalled_today") {
            setLeads((prev) => prev.filter((l) => String(l.id) !== String(updatedLead.id)));
            setTotalFilteredCount((prev) => Math.max(0, prev - 1));
          } else {
            setLeads((prev) =>
              prev.map((l) => (String(l.id) === String(updatedLead.id) ? updatedLead : l))
            );
          }
        }}
        onNextLead={handleNextLead}
        onPrevLead={handlePrevLead}
        hasPrevLead={hasPrevLead}
        hasNextLead={hasNextLead}
        nextLeadId={currentLeadIndex >= 0 && currentLeadIndex < leads.length - 1 ? leads[currentLeadIndex + 1]?.id : undefined}
        prevLeadId={currentLeadIndex > 0 ? leads[currentLeadIndex - 1]?.id : undefined}
        leadIndex={globalLeadIndex}
        totalLeadsCount={effectiveTotalCount}
      />

      {/* Scheduled Tasks & Callbacks Modal */}
      <TasksModal
        isOpen={isTasksModalOpen}
        onClose={() => setIsTasksModalOpen(false)}
        roleMode={roleMode}
        activeCounselorId={activeCounselorId}
        onSelectLeadById={async (leadId) => {
          const found = leads.find((l) => l.id === leadId);
          if (found) {
            setSelectedLeadForDetail(found);
          } else {
            try {
              const res = await fetch(`/api/leads?search=${leadId}&limit=1&include_facets=0`);
              const data = await res.json();
              if (data.leads && data.leads.length > 0) {
                setSelectedLeadForDetail(data.leads[0]);
              }
            } catch (e) {
              console.error("Failed to load lead by id:", e);
            }
          }
          setIsTasksModalOpen(false);
        }}
      />

      {/* CSV Import Modal */}
      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportComplete={(count, newHeaders) => {
          showToast(
            `Imported ${count.toLocaleString()} leads! ${
              newHeaders.length > 0
                ? `Discovered new headers: ${newHeaders.join(", ")}`
                : ""
            }`,
            "success"
          );
          fetchLeads(true);
          refreshSchema();
          refreshCampaigns();
        }}
      />

      {/* Team Modal */}
      <TeamModal
        isOpen={isTeamModalOpen}
        onClose={() => setIsTeamModalOpen(false)}
        users={users}
        totalAssignedLeads={summary.assignedCount}
        currentUser={currentUser}
        canManageTeam={permissions?.canManageTeam}
        onUserAdded={() => {
          refreshUsers();
          showToast("Counselor added to team successfully", "success");
        }}
        onUserUpdated={() => {
          refreshUsers();
        }}
      />

      {/* Activity Logs Modal */}
      <ActivityLogsModal
        isOpen={isActivityModalOpen}
        onClose={() => setIsActivityModalOpen(false)}
      />

      {/* Keyboard Shortcuts Cheat Sheet Modal */}
      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* Duplicates Radar & Merge Modal */}
      <DuplicatesModal
        isOpen={isDuplicatesModalOpen}
        onClose={() => setIsDuplicatesModalOpen(false)}
        onMergeComplete={(mergedCount) => {
          showToast(`Successfully merged ${mergedCount} duplicate record${mergedCount === 1 ? "" : "s"}`, "success");
          fetchLeads(true);
        }}
      />

      {/* Shared WhatsApp Template Messenger Modal */}
      <WhatsAppModal
        isOpen={whatsAppTargetLead !== null}
        onClose={() => setWhatsAppTargetLead(null)}
        lead={whatsAppTargetLead}
        currentUser={users.find((u) => u.id === activeCounselorId) || null}
      />

      {/* Mobile Navigation Drawer Sheet */}
      <Sheet open={isMobileNavOpen} onOpenChange={setIsMobileNavOpen}>
        <SheetContent side="right" className="p-0 w-72 sm:w-80 border-l border-border/80" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
          <SheetDescription className="sr-only">Main CRM navigation and workspace switcher</SheetDescription>
          <AppSidebar
            currentView={currentView}
            onSelectView={(v) => {
              if (v === "fields") {
                setStudioTab("fields");
                setCurrentView("fields");
              } else if (v === "campaigns") {
                setStudioTab("campaigns");
                setCurrentView("campaigns");
              } else if (v === "dispositions") {
                setStudioTab("dispositions");
                setCurrentView("dispositions");
              } else {
                setCurrentView(v);
              }
              setIsMobileNavOpen(false);
            }}
            collapsed={false}
            onToggleCollapse={() => {}}
            totalLeadsCount={totalCount}
            unassignedCount={globalSummary.unassignedCount || summary.unassignedCount}
            counselorsCount={users.length}
            currentUser={currentUser}
            allowedViews={permissions?.allowedViews}
            onLogout={handleLogout}
            orgName={orgName}
            onOpenDiagnostics={() => {
              setIsMobileNavOpen(false);
              setIsDiagnosticsOpen(true);
            }}
            onOpenApiKeys={() => {
              setIsMobileNavOpen(false);
              setIsApiKeysOpen(true);
            }}
            isMobileDrawer={true}
            onCloseMobileDrawer={() => setIsMobileNavOpen(false)}
          />
        </SheetContent>
      </Sheet>


      {/* Ergonomic Mobile Bottom Navigation Bar (Visible only on mobile screens) */}
      <MobileBottomNav
        currentView={currentView}
        onSelectView={(v) => setCurrentView(v)}
        onOpenSearch={() => setIsCommandCenterOpen(true)}
        onOpenMobileMenu={() => setIsMobileNavOpen(true)}
        pendingTasksCount={summary.statusBreakdown["Follow-up"] || 0}
        myLeadsCount={summary.totalLeads}
        allowedViews={permissions?.allowedViews}
      />

      {/* System Diagnostics & Database Health Drawer */}
      <SystemDiagnosticsDrawer
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />

      {/* Workspace Domain & Terminology Modal */}
      <WorkspaceSettingsModal
        isOpen={isWorkspaceSettingsOpen}
        onClose={() => setIsWorkspaceSettingsOpen(false)}
        currentConfig={workspaceConfig}
        onSaved={(updated) => {
          setWorkspaceConfig(updated);
          if (updated.workspace_name) setOrgName(updated.workspace_name);
          loadMetaAndUsers();
        }}
      />

      {/* External API Keys Management Modal */}
      <ApiKeysDialog
        open={isApiKeysOpen}
        onOpenChange={setIsApiKeysOpen}
      />

      {/* Global CRM-Wide AI Copilot Drawer */}
      <GlobalAiCopilotDrawer
        isOpen={isAiCopilotOpen}
        onOpenChange={setIsAiCopilotOpen}
        currentUser={currentUser}
        currentView={currentView}
        onApplyFilters={(filters) => {
          if (filters.view && canAccessView(filters.view)) {
            setCurrentView(filters.view);
          } else {
            setCurrentView("leads");
          }
          if (filters.search !== undefined) setSearch(filters.search);
          const nextFacets: Record<string, string[]> = {};
          if (filters.facets && typeof filters.facets === "object") {
            for (const [k, vals] of Object.entries(filters.facets)) {
              if (Array.isArray(vals) && vals.length > 0) nextFacets[k] = vals;
            }
          }
          if (filters.status && filters.status.length > 0) nextFacets.status = filters.status;
          if (filters.campaign && filters.campaign.length > 0) nextFacets.campaign_id = filters.campaign;
          if (filters.campaign_id && filters.campaign_id.length > 0) nextFacets.campaign_id = filters.campaign_id;
          if (filters.assigned_to && filters.assigned_to.length > 0) nextFacets.assigned_to = filters.assigned_to;
          if (filters.disposition_id && filters.disposition_id.length > 0) nextFacets.disposition_id = filters.disposition_id;
          if (filters.tags && filters.tags.length > 0) nextFacets.tags = filters.tags;
          if (filters.calling_recency) nextFacets.calling_recency = [filters.calling_recency];
          if (Object.keys(nextFacets).length > 0) {
            setSelectedFacets(nextFacets);
          }
          setPage(1);
        }}
        onActionExecuted={(_actionType, message) => {
          showToast(message, "success");
          fetchLeads(true);
          refreshUsers();
        }}
      />

      {/* Non-Blocking Server Background Jobs Tracker */}
      <BackgroundJobsTracker
        onJobCompleted={() => {
          fetchLeads(true);
          refreshUsers();
        }}
      />
    </div>
      </MorningCheckinGate>
  </GlobalErrorBoundary>
  );
}
