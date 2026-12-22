"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRealtimeEvent } from "@/hooks/useRealtimeEvent";
import {
  User,
  FacetGroup,
  SchemaMeta,
  Campaign,
  Disposition,
  DispositionCategory,
  AnalyticsReportData,
  AnalyticsDrilldownType,
  CallFilterRule,
  CustomCallingRecency,
} from "@/types/crm";
import { AnalyticsDrilldownDrawer } from "@/components/crm/AnalyticsDrilldownDrawer";
import { FilterSidebar } from "@/components/crm/FilterSidebar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Users,
  Sparkles,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Target,
  Filter,
  Download,
  RotateCcw,
  SlidersHorizontal,
  Layers,
  X,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  LayoutGrid,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  STATUS_COLORS,
  STREAM_COLORS,
  BreakdownDatum,
  BreakdownSplitSeries,
  BreakdownReportMeta,
  ExtraBreakdownChart,
  AnalyticsLayoutPrefs,
  BreakdownOption,
  DEFAULT_CARD_ORDER,
  DEFAULT_CARD_SPANS,
  RESIZABLE_CARD_IDS,
  CARD_LABELS,
  getDefaultLayoutPrefs,
  normalizeCardOrder,
} from "./analytics/analyticsShared";
import { OverviewFunnelTab } from "./analytics/OverviewFunnelTab";
import { CallingAuditTab } from "./analytics/CallingAuditTab";
import { TeamCampaignsTab } from "./analytics/TeamCampaignsTab";
import { RecordsTab } from "./analytics/RecordsTab";

interface AnalyticsDashboardProps {
  totalCount: number;
  unassignedCount: number;
  assignedCount: number;
  users: User[];
  facets: FacetGroup[];
  schemaMeta?: SchemaMeta[];
  campaigns?: Campaign[];
  dispositions?: Disposition[];
  initialCategories?: DispositionCategory[];
  statusBreakdown: Record<string, number>;
  onNavigateToFilter: (facetKey: string, value: string) => void;
  currentUser?: User | null;
  onOpenLead?: (leadId: number) => void;
}



export function AnalyticsDashboard({
  totalCount: initialTotal,
  unassignedCount: initialUnassigned,
  assignedCount: initialAssigned,
  users,
  facets,
  schemaMeta = [],
  campaigns = [],
  dispositions = [],
  initialCategories,
  statusBreakdown: initialStatusBreakdown,
  onNavigateToFilter,
  currentUser,
  onOpenLead,
}: AnalyticsDashboardProps) {
  // Filter States
  const [datePreset, setDatePreset] = useState<string>("today");
  const [dateMode, setDateMode] = useState<"activity" | "created">("activity");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [timeFrom, setTimeFrom] = useState<string>("00:00");
  const [dateTo, setDateTo] = useState<string>("");
  const [timeTo, setTimeTo] = useState<string>("23:59");
  const [showCustomDate, setShowCustomDate] = useState<boolean>(false);

  const isRestrictedCaller = Boolean(
    currentUser && !["admin", "team_lead"].includes(currentUser.role)
  );

  const [selectedCounselor, setSelectedCounselor] = useState<string>("all");
  const [selectedCampaign, setSelectedCampaign] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedStream, setSelectedStream] = useState<string>("all");
  const [selectedDisposition, setSelectedDisposition] = useState<string>("all");
  const [selectedCustomFieldKey, setSelectedCustomFieldKey] = useState<string>("all");
  const [selectedCustomFieldVal, setSelectedCustomFieldVal] = useState<string>("all");
  const [minScore, setMinScore] = useState<number>(0);

  // Full Leads Filtering Drawer State (multi-select facets, call rules, custom recency)
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState<boolean>(false);
  const [selectedFacets, setSelectedFacets] = useState<Record<string, string[]>>({});
  const [customCallingRecency, setCustomCallingRecency] = useState<CustomCallingRecency | null>(null);
  const [callFilterRules, setCallFilterRules] = useState<CallFilterRule[]>([]);

  const handleFacetToggle = useCallback((key: string, value: string) => {
    setSelectedFacets((prev) => {
      const current = prev[key] || [];
      const exists = current.includes(value);
      const nextVals = exists ? current.filter((v) => v !== value) : [...current, value];
      const next = { ...prev };
      if (nextVals.length > 0) {
        next[key] = nextVals;
      } else {
        delete next[key];
      }
      return next;
    });
  }, []);

  // Active Top-Level Section Tab & Filter Drawer Toggle
  const [activeSectionTab, setActiveSectionTab] = useState<"overview" | "calling" | "team" | "records">("overview");

  useEffect(() => {
    if (isRestrictedCaller && activeSectionTab === "team") {
      setActiveSectionTab("overview");
    }
  }, [isRestrictedCaller, activeSectionTab]);
  const [showMoreFilters, setShowMoreFilters] = useState<boolean>(false);

  // Per-user Dashboard Layout & Breakdown Preferences (persisted in localStorage)
  const layoutStorageKey = `dreamdesk_analytics_layout_${currentUser?.id || "default"}`;
  const [layoutPrefs, setLayoutPrefs] = useState<AnalyticsLayoutPrefs>(() => getDefaultLayoutPrefs());
  const [layoutHydrated, setLayoutHydrated] = useState<boolean>(false);
  const [isCustomizeModalOpen, setIsCustomizeModalOpen] = useState<boolean>(false);
  const [extraChartData, setExtraChartData] = useState<
    Record<
      string,
      {
        data: BreakdownDatum[];
        fieldLabel?: string;
        splitLabel?: string;
        splitSeries?: BreakdownSplitSeries[];
        loading?: boolean;
      }
    >
  >({});

  useEffect(() => {
    setLayoutHydrated(false);
    try {
      const raw = localStorage.getItem(layoutStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const extraCharts: ExtraBreakdownChart[] = Array.isArray(parsed.extraCharts)
            ? parsed.extraCharts.slice(0, 3)
            : [];
          setLayoutPrefs({
            hiddenCards: Array.isArray(parsed.hiddenCards) ? parsed.hiddenCards : [],
            cardOrder: normalizeCardOrder(parsed.cardOrder, extraCharts),
            cardSpans: { ...DEFAULT_CARD_SPANS, ...(parsed.cardSpans || {}) },
            breakdownField: typeof parsed.breakdownField === "string" ? parsed.breakdownField : "",
            breakdownSplit: typeof parsed.breakdownSplit === "string" ? parsed.breakdownSplit : "none",
            chartType: ["hbar", "vbar", "stacked", "donut"].includes(parsed.chartType)
              ? parsed.chartType
              : "hbar",
            extraCharts,
          });
        } else {
          setLayoutPrefs(getDefaultLayoutPrefs());
        }
      } else {
        setLayoutPrefs(getDefaultLayoutPrefs());
      }
    } catch {
      setLayoutPrefs(getDefaultLayoutPrefs());
    } finally {
      setLayoutHydrated(true);
    }
  }, [layoutStorageKey]);

  useEffect(() => {
    if (!layoutHydrated) return;
    try {
      localStorage.setItem(layoutStorageKey, JSON.stringify(layoutPrefs));
    } catch {
      // ignore
    }
  }, [layoutPrefs, layoutHydrated, layoutStorageKey]);

  // Drill-Down Drawer State
  const [drilldownState, setDrilldownState] = useState<{
    open: boolean;
    drilldownType: AnalyticsDrilldownType | null;
    callerId?: string | null;
    dispositionId?: string | null;
    title?: string;
  }>({
    open: false,
    drilldownType: null,
  });

  const openDrilldown = useCallback(
    (
      drilldownType: AnalyticsDrilldownType,
      opts?: { callerId?: string | null; dispositionId?: string | null; title?: string }
    ) => {
      setDrilldownState({
        open: true,
        drilldownType,
        callerId: opts?.callerId ?? null,
        dispositionId: opts?.dispositionId ?? null,
        title: opts?.title,
      });
    },
    []
  );

  // Numbers Called Drill-Down States
  const [numbersSearch, setNumbersSearch] = useState<string>("");
  const [debouncedNumbersSearch, setDebouncedNumbersSearch] = useState<string>("");
  const [numbersDirection, setNumbersDirection] = useState<"all" | "outbound" | "inbound" | "missed">("all");
  const [numbersConnected, setNumbersConnected] = useState<"all" | "connected" | "unconnected">("all");
  const [numbersSort, setNumbersSort] = useState<string>("last_call");
  const [numbersPage, setNumbersPage] = useState<number>(1);
  const NUMBERS_PAGE_SIZE = 25;

  // Data fetching state
  const [reportData, setReportData] = useState<AnalyticsReportData | null>(null);
  const [numbersCalledData, setNumbersCalledData] = useState<AnalyticsReportData["numbersCalled"] | null>(null);
  const [numbersLoading, setNumbersLoading] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [customFunnelCategories, setCustomFunnelCategories] = useState<DispositionCategory[]>(initialCategories || []);
  const [customFunnelTotals, setCustomFunnelTotals] = useState<{ totalLeads: number; unloggedLeads: number }>({
    totalLeads: 0,
    unloggedLeads: 0,
  });

  const reportAbortRef = useRef<AbortController | null>(null);
  const reportInFlightRef = useRef<boolean>(false);
  const numbersAbortRef = useRef<AbortController | null>(null);
  const hasMountedNumbersRef = useRef<boolean>(false);

  const refreshCategories = useCallback(() => {
    fetch("/api/dispositions/categories")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.categories) {
          setCustomFunnelCategories(d.categories);
          setCustomFunnelTotals({
            totalLeads: d.totalLeads || 0,
            unloggedLeads: d.unloggedLeads || 0,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialCategories && initialCategories.length > 0) {
      setCustomFunnelCategories(initialCategories);
      return;
    }
    refreshCategories();
  }, [initialCategories, refreshCategories]);

  // Debounce numbers search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedNumbersSearch(numbersSearch.trim());
      setNumbersPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [numbersSearch]);

  // Keep latest numbers filter values in a ref so fetchReport doesn't re-run on numbers pagination/search
  const numbersParamsRef = useRef({
    debouncedNumbersSearch,
    numbersDirection,
    numbersConnected,
    numbersSort,
    numbersPage,
  });
  numbersParamsRef.current = {
    debouncedNumbersSearch,
    numbersDirection,
    numbersConnected,
    numbersSort,
    numbersPage,
  };

  // Build shared filter query params (decoupled from Numbers Called table state)
  const buildReportParams = useCallback(
    (includeNumbersParams = false) => {
      const params = new URLSearchParams();
      params.set("date_preset", datePreset);
      if (datePreset !== "all") {
        params.set("date_mode", dateMode);
      }

      if (datePreset === "custom") {
        if (dateFrom) params.set("date_from", `${dateFrom} ${timeFrom || "00:00"}:00`);
        if (dateTo) params.set("date_to", `${dateTo} ${timeTo || "23:59"}:59`);
      }

      const assignedVals = new Set<string>(selectedFacets.assigned_to || []);
      if (isRestrictedCaller && currentUser?.id) {
        params.set("assigned_to", currentUser.id);
      } else {
        if (selectedCounselor && selectedCounselor !== "all") assignedVals.add(selectedCounselor);
        if (assignedVals.size > 0) params.set("assigned_to", Array.from(assignedVals).join(","));
      }

      const campaignVals = new Set<string>(selectedFacets.campaign_id || []);
      if (selectedCampaign && selectedCampaign !== "all") campaignVals.add(selectedCampaign);
      if (campaignVals.size > 0) params.set("campaign_id", Array.from(campaignVals).join(","));

      const statusVals = new Set<string>(selectedFacets.status || []);
      if (selectedStatus && selectedStatus !== "all") statusVals.add(selectedStatus);
      if (statusVals.size > 0) params.set("status", Array.from(statusVals).join(","));

      if (selectedStream && selectedStream !== "all") {
        params.set("stream", selectedStream);
      }

      const dispVals = new Set<string>(selectedFacets.disposition_id || []);
      if (selectedDisposition && selectedDisposition !== "all") dispVals.add(selectedDisposition);
      if (dispVals.size > 0) params.set("disposition_id", Array.from(dispVals).join(","));

      if (selectedFacets.calling_recency && selectedFacets.calling_recency.length > 0) {
        params.set("calling_recency", selectedFacets.calling_recency.join(","));
      }
      if (selectedFacets.call_volume && selectedFacets.call_volume.length > 0) {
        params.set("call_volume", selectedFacets.call_volume.join(","));
      }
      if (customCallingRecency) {
        params.set("custom_recency", JSON.stringify(customCallingRecency));
      }
      if (callFilterRules.length > 0) {
        params.set("call_rules", JSON.stringify(callFilterRules));
      }

      // Merge drawer custom attribute facets + quick custom field dropdown
      const mergedFacets: Record<string, string[]> = {};
      for (const [k, vals] of Object.entries(selectedFacets)) {
        if (
          ["assigned_to", "campaign_id", "status", "disposition_id", "calling_recency", "call_volume"].includes(k) ||
          !vals ||
          vals.length === 0
        ) {
          continue;
        }
        mergedFacets[k] = [...vals];
      }
      if (
        selectedCustomFieldKey &&
        selectedCustomFieldKey !== "all" &&
        selectedCustomFieldVal &&
        selectedCustomFieldVal !== "all"
      ) {
        const existing = mergedFacets[selectedCustomFieldKey] || [];
        if (!existing.includes(selectedCustomFieldVal)) {
          mergedFacets[selectedCustomFieldKey] = [...existing, selectedCustomFieldVal];
        }
      }
      for (const [k, vals] of Object.entries(mergedFacets)) {
        if (vals.length > 0) {
          params.set(`facet_${k}`, vals.join(","));
        }
      }
      if (minScore > 0) {
        params.set("min_score", String(minScore));
      }
      if (layoutPrefs.breakdownField) {
        params.set("breakdown_field", layoutPrefs.breakdownField);
      }
      if (layoutPrefs.breakdownSplit && layoutPrefs.breakdownSplit !== "none") {
        params.set("breakdown_split", layoutPrefs.breakdownSplit);
      }

      const np = numbersParamsRef.current;
      if (np.debouncedNumbersSearch) {
        params.set("numbers_search", np.debouncedNumbersSearch);
      }
      if (np.numbersDirection !== "all") {
        params.set("numbers_direction", np.numbersDirection);
      }
      if (np.numbersConnected !== "all") {
        params.set("numbers_connected", np.numbersConnected);
      }
      if (np.numbersSort) {
        params.set("numbers_sort", np.numbersSort);
      }
      if (includeNumbersParams) {
        params.set("numbers_page", String(np.numbersPage));
        params.set("numbers_page_size", String(NUMBERS_PAGE_SIZE));
      }
      return params;
    },
    [
      datePreset,
      dateMode,
      dateFrom,
      timeFrom,
      dateTo,
      timeTo,
      isRestrictedCaller,
      currentUser?.id,
      selectedCounselor,
      selectedCampaign,
      selectedStatus,
      selectedStream,
      selectedDisposition,
      selectedCustomFieldKey,
      selectedCustomFieldVal,
      minScore,
      selectedFacets,
      customCallingRecency,
      callFilterRules,
      layoutPrefs.breakdownField,
      layoutPrefs.breakdownSplit,
    ]
  );

  // Fetch report data whenever top-level filters change
  const fetchReport = useCallback(
    async (silent = false) => {
      if (reportAbortRef.current) {
        reportAbortRef.current.abort();
      }
      const controller = new AbortController();
      reportAbortRef.current = controller;
      reportInFlightRef.current = true;

      if (!silent) setLoading(true);
      setError(null);
      try {
        const params = buildReportParams(true);
        const res = await fetch(`/api/analytics/report?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to load filtered analytics report");
        const data: AnalyticsReportData = await res.json();
        setReportData(data);
        setNumbersCalledData(data.numbersCalled ?? null);
        setLastRefreshedAt(new Date());
      } catch (err: any) {
        if (err?.name === "AbortError") return;
        console.error("Report fetch error:", err);
        if (!silent) setError(err?.message || "Error generating report");
      } finally {
        if (reportAbortRef.current === controller) {
          reportInFlightRef.current = false;
          if (!silent) setLoading(false);
        }
      }
    },
    [buildReportParams]
  );

  const buildReportParamsRef = useRef(buildReportParams);
  buildReportParamsRef.current = buildReportParams;

  // Fetch only Numbers Called table when search/filter/sort/page changes
  const fetchNumbersCalled = useCallback(async () => {
    if (numbersAbortRef.current) {
      numbersAbortRef.current.abort();
    }
    const controller = new AbortController();
    numbersAbortRef.current = controller;
    setNumbersLoading(true);
    try {
      const params = buildReportParamsRef.current(true);
      params.set("numbers_only", "1");
      const res = await fetch(`/api/analytics/report?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Failed to load numbers called");
      const data = await res.json();
      if (data?.numbersCalled && typeof data.numbersCalled === "object" && "rows" in data.numbersCalled) {
        setNumbersCalledData(data.numbersCalled);
      } else if (Array.isArray(data?.numbersCalled)) {
        setNumbersCalledData({
          rows: data.numbersCalled,
          total: data.numbersTotal ?? 0,
          page: data.numbersPage ?? numbersParamsRef.current.numbersPage,
          pageSize: data.numbersPageSize ?? NUMBERS_PAGE_SIZE,
        });
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      console.error("Numbers called fetch error:", err);
    } finally {
      if (numbersAbortRef.current === controller) {
        setNumbersLoading(false);
      }
    }
  }, []);

  const handleExportNumbersCSV = () => {
    const params = buildReportParams(false);
    params.set("export", "numbers_csv");
    const url = `/api/analytics/report?${params.toString()}`;
    const anchor = document.createElement("a");
    anchor.setAttribute("href", url);
    anchor.setAttribute("download", `DreamDesk_Numbers_Called_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  useEffect(() => {
    if (isFilterDrawerOpen) return;
    fetchReport(false);
    return () => {
      reportAbortRef.current?.abort();
    };
  }, [fetchReport, isFilterDrawerOpen]);

  useEffect(() => {
    if (!hasMountedNumbersRef.current) {
      hasMountedNumbersRef.current = true;
      return;
    }
    fetchNumbersCalled();
    return () => {
      numbersAbortRef.current?.abort();
    };
  }, [
    debouncedNumbersSearch,
    numbersDirection,
    numbersConnected,
    numbersSort,
    numbersPage,
    fetchNumbersCalled,
  ]);

  // 30-Second Auto-Refresh while Dashboard is active & tab is visible
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (reportInFlightRef.current) return;
      fetchReport(true);
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchReport]);

  useRealtimeEvent(
    [
      "lead_updated",
      "leads_bulk_updated",
      "campaign_updated",
      "flow_updated",
      "disposition_updated",
      "task_updated",
    ],
    () => fetchReport(true),
    { debounceMs: 1500 }
  );

  useRealtimeEvent(
    ["flow_updated", "disposition_updated"],
    () => refreshCategories(),
    { debounceMs: 400 }
  );

  const [localFacets, setLocalFacets] = useState<FacetGroup[]>(facets);
  useEffect(() => {
    if (facets.length > 0) {
      setLocalFacets(facets);
      return;
    }
    fetch("/api/leads?facets_only=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.facets) && d.facets.length > 0) {
          setLocalFacets(d.facets);
        }
      })
      .catch(() => {});
  }, [facets]);

  // Refresh live contextual faceted counts whenever the Analytics filter drawer is open and filters change
  useEffect(() => {
    if (!isFilterDrawerOpen) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const p = buildReportParams(false);
      p.set("facets_only", "1");
      p.delete("date_preset");
      p.delete("date_mode");
      p.delete("date_from");
      p.delete("date_to");
      p.delete("breakdown_field");
      p.delete("breakdown_split");
      p.delete("numbers_search");
      p.delete("numbers_direction");
      p.delete("numbers_connected");
      p.delete("numbers_sort");
      const streamVal = p.get("stream");
      if (streamVal) {
        p.delete("stream");
        if (!p.has("facet_stream")) p.set("facet_stream", streamVal);
      }

      fetch(`/api/leads?${p.toString()}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (controller.signal.aborted) return;
          if (Array.isArray(d?.facets) && d.facets.length > 0) {
            setLocalFacets(d.facets);
          }
        })
        .catch(() => {});
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isFilterDrawerOpen, buildReportParams]);

  // Extract unique academic streams from facets
  const streamOptions = useMemo(() => {
    const streamFacet = localFacets.find((f) => f.key_name === "stream");
    return streamFacet?.options || [];
  }, [localFacets]);

  // Dynamic custom field groups from facets + schemaMeta (excluding dedicated filters)
  const customFieldGroups = useMemo(() => {
    const excluded = new Set([
      "stream",
      "status",
      "assigned_to",
      "campaign_id",
      "disposition_id",
      "calling_recency",
      "call_volume",
    ]);
    const metaLabelMap = new Map<string, string>();
    schemaMeta.forEach((m) => {
      if (m.key_name && m.display_label) {
        metaLabelMap.set(m.key_name, m.display_label);
      }
    });
    return localFacets
      .filter((f) => !excluded.has(f.key_name) && Array.isArray(f.options) && f.options.length > 0)
      .map((f) => ({
        key_name: f.key_name,
        display_label: metaLabelMap.get(f.key_name) || f.display_label || f.key_name,
        options: f.options,
      }));
  }, [localFacets, schemaMeta]);

  const activeCustomFieldGroup = useMemo(
    () => customFieldGroups.find((g) => g.key_name === selectedCustomFieldKey) || null,
    [customFieldGroups, selectedCustomFieldKey]
  );

  // Compute active filters count
  const drawerFacetCount = useMemo(
    () =>
      Object.values(selectedFacets).reduce((sum, vals) => sum + (Array.isArray(vals) ? vals.length : 0), 0) +
      (customCallingRecency ? 1 : 0) +
      callFilterRules.length,
    [selectedFacets, customCallingRecency, callFilterRules]
  );

  const activeFiltersCount = useMemo(() => {
    let count = drawerFacetCount;
    if (datePreset !== "today") count++;
    if (!isRestrictedCaller && selectedCounselor !== "all") count++;
    if (selectedCampaign !== "all") count++;
    if (selectedStatus !== "all") count++;
    if (selectedStream !== "all") count++;
    if (selectedDisposition !== "all") count++;
    if (selectedCustomFieldKey !== "all" && selectedCustomFieldVal !== "all") count++;
    if (minScore > 0) count++;
    return count;
  }, [
    drawerFacetCount,
    datePreset,
    isRestrictedCaller,
    selectedCounselor,
    selectedCampaign,
    selectedStatus,
    selectedStream,
    selectedDisposition,
    selectedCustomFieldKey,
    selectedCustomFieldVal,
    minScore,
  ]);

  // Reset all filters
  const handleResetFilters = () => {
    setDatePreset("today");
    setDateMode("activity");
    setDateFrom("");
    setTimeFrom("00:00");
    setDateTo("");
    setTimeTo("23:59");
    setShowCustomDate(false);
    if (!isRestrictedCaller) {
      setSelectedCounselor("all");
    }
    setSelectedCampaign("all");
    setSelectedStatus("all");
    setSelectedStream("all");
    setSelectedDisposition("all");
    setSelectedCustomFieldKey("all");
    setSelectedCustomFieldVal("all");
    setMinScore(0);
    setSelectedFacets({});
    setCustomCallingRecency(null);
    setCallFilterRules([]);
    setNumbersSearch("");
    setDebouncedNumbersSearch("");
    setNumbersDirection("all");
    setNumbersConnected("all");
    setNumbersSort("last_call");
    setNumbersPage(1);
  };

  // CSV Export Function
  const handleExportCSV = () => {
    if (!reportData) return;

    const lines: string[] = [];
    lines.push("DreamDesk CRM - Filtered Pipeline & Performance Report");
    lines.push(`Generated: ${new Date().toLocaleString("en-IN")}`);
    lines.push(`Date Range Preset: ${reportData.filters.date_preset.toUpperCase()}`);
    if (reportData.filters.date_from || reportData.filters.date_to) {
      lines.push(`Date Range: ${reportData.filters.date_from || "Start"} to ${reportData.filters.date_to || "Present"}`);
    }
    lines.push(
      `Counselor Filter: ${isRestrictedCaller ? currentUser?.name || currentUser?.id || "Self" : selectedCounselor}`
    );
    lines.push(`Campaign Filter: ${selectedCampaign}`);
    lines.push(`Status Filter: ${selectedStatus}`);
    lines.push("");

    // Summary Section
    lines.push("=== EXECUTIVE KPI SUMMARY ===");
    lines.push("Metric,Value");
    lines.push(`Total Leads,${reportData.summary.totalLeads}`);
    lines.push(`Active Assigned Leads,${reportData.summary.assignedCount}`);
    lines.push(`Unassigned Pool,${reportData.summary.unassignedCount}`);
    lines.push(`Contacted Leads,${reportData.summary.contactedCount}`);
    lines.push(`Interested Leads,${reportData.summary.interestedCount}`);
    lines.push(`Won / Converted,${reportData.summary.admittedCount}`);
    lines.push(`Positive Conversion Rate,${reportData.summary.conversionRate}%`);
    lines.push(`Calls & Outreach Logged,${reportData.summary.callsLogged}`);
    lines.push(`Average Profile Score,${reportData.summary.avgScore}`);
    lines.push("");

    // Counselor Breakdown
    lines.push("=== COUNSELOR PERFORMANCE & CONVERSION ===");
    lines.push("Counselor Name,Active Leads,Calls in Period,Contact Rate %,Won / Converted,Conversion Rate %,Avg Score");
    reportData.counselorBreakdown.forEach((c) => {
      lines.push(
        `"${c.name}",${c.total_assigned},${c.calls_in_period},${c.contact_rate}%,${c.admissions_count},${c.conversion_rate}%,${c.avg_score}`
      );
    });
    lines.push("");

    // Campaign Breakdown
    lines.push("=== CAMPAIGN ATTRIBUTION & CONVERSION ROI ===");
    lines.push("Campaign Name,Total Leads,Contacted,Won / Converted,Conversion Rate %");
    reportData.campaignBreakdown.forEach((camp) => {
      lines.push(`"${camp.name}",${camp.total},${camp.contacted},${camp.admitted},${camp.conversionRate}%`);
    });
    lines.push("");

    // Daily Calling Velocity Breakdown
    if (callingTrendData.length > 0) {
      lines.push("=== DAILY OUTREACH & CALLING VELOCITY ===");
      lines.push("Date / Time,Total Dials,Connected Calls,Unreachable Attempts,Won / Converted");
      callingTrendData.forEach((t) => {
        lines.push(`"${t.date}",${t.total_calls},${t.connected_calls},${t.unreachable_calls},${t.admitted_count}`);
      });
      lines.push("");
    }

    // Sample Leads
    lines.push("=== SAMPLE MATCHING LEADS ===");
    lines.push("Lead Code,Name,Phone,Status,Details,Attribute,Score,Owner,Campaign,Date Added");
    reportData.sampleLeads.forEach((l) => {
      lines.push(
        `"${l.lead_code}","${l.name}","${l.phone}","${l.status}","${l.school}","${l.stream}",${l.score},"${l.assigned_user_name || "Unassigned"}","${l.campaign_name || "Direct"}",${l.created_at}`
      );
    });

    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const blobUrl = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", blobUrl);
    downloadAnchor.setAttribute("download", `DreamDesk_Analytics_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    URL.revokeObjectURL(blobUrl);
  };

  // Active dataset fallback (memoized)
  const summary = useMemo(
    () =>
      reportData
        ? reportData.summary
        : {
            totalLeads: initialTotal,
            assignedCount: initialAssigned,
            unassignedCount: initialUnassigned,
            contactedCount: Math.round(initialTotal * 0.45),
            interestedCount: initialStatusBreakdown["Interested"] || 0,
            admittedCount: initialStatusBreakdown["Admitted"] || 0,
            positiveCount: (initialStatusBreakdown["Admitted"] || 0) + (initialStatusBreakdown["Interested"] || 0),
            conversionRate:
              initialTotal > 0
                ? (((initialStatusBreakdown["Admitted"] || 0) / initialTotal) * 100).toFixed(1)
                : "0.0",
            callsLogged: 0,
            avgScore: 82,
          },
    [reportData, initialTotal, initialAssigned, initialUnassigned, initialStatusBreakdown]
  );

  const statusData = useMemo(
    () =>
      reportData
        ? reportData.statusBreakdown
        : Object.entries(initialStatusBreakdown).map(([status, count]) => ({
            name: status,
            value: count,
            color: STATUS_COLORS[status] || "#64748b",
          })),
    [reportData, initialStatusBreakdown]
  );

  const streamData: BreakdownDatum[] = useMemo(
    () =>
      reportData
        ? reportData.streamBreakdown
        : (facets.find((f) => f.key_name === "stream")?.options || []).slice(0, 6).map((opt, i) => ({
            name: opt.value.replace("Science ", "").replace("Commerce ", "Comm. "),
            fullName: opt.value,
            count: opt.count,
            color: STREAM_COLORS[i % STREAM_COLORS.length],
          })),
    [reportData, facets]
  );

  const reportMeta = reportData as (AnalyticsReportData & BreakdownReportMeta) | null;

  const breakdownGroupOptions = useMemo<BreakdownOption[]>(() => {
    const opts: BreakdownOption[] = [];
    const seen = new Set<string>();
    const addOpt = (value: string, label: string) => {
      if (!value || seen.has(value)) return;
      seen.add(value);
      opts.push({ value, label });
    };

    schemaMeta
      .filter((m) => m.is_visible && m.data_type === "string" && !["score", "priority_score"].includes(m.key_name))
      .forEach((m) => addOpt(m.key_name, m.display_label || m.key_name));

    localFacets
      .filter((f) => !["status", "assigned_to", "campaign_id", "disposition_id", "calling_recency", "call_volume"].includes(f.key_name))
      .forEach((f) => addOpt(f.key_name, f.display_label || f.key_name));

    addOpt("stream", "Primary Attribute");
    addOpt("status", "Lead Stage");
    addOpt("campaign", "Campaign");
    addOpt("counselor", "Counselor");
    addOpt("disposition", "Disposition");
    return opts;
  }, [schemaMeta, localFacets]);

  const breakdownSplitOptions = useMemo<BreakdownOption[]>(() => {
    const opts: BreakdownOption[] = [
      { value: "none", label: "None" },
      { value: "status", label: "Lead Stage" },
      { value: "connectivity", label: "Call Connectivity" },
      { value: "disp_category", label: "Disposition Category" },
    ];
    const seen = new Set(opts.map((o) => o.value));
    schemaMeta
      .filter((m) => m.is_visible && m.data_type === "string" && !["score", "priority_score"].includes(m.key_name))
      .forEach((m) => {
        if (!seen.has(m.key_name)) {
          seen.add(m.key_name);
          opts.push({ value: m.key_name, label: m.display_label || m.key_name });
        }
      });
    return opts;
  }, [schemaMeta]);

  useEffect(() => {
    if (layoutPrefs.extraCharts.length === 0) {
      setExtraChartData({});
      return;
    }

    const controller = new AbortController();
    const baseParams = buildReportParams(false);
    baseParams.delete("breakdown_field");
    baseParams.delete("breakdown_split");

    setExtraChartData((prev) => {
      const next = { ...prev };
      layoutPrefs.extraCharts.forEach((c) => {
        next[c.id] = { ...(next[c.id] || { data: [] }), loading: true };
      });
      return next;
    });

    Promise.all(
      layoutPrefs.extraCharts.map(async (chart) => {
        try {
          const p = new URLSearchParams(baseParams.toString());
          p.set("breakdown_only", "1");
          if (chart.field) p.set("breakdown_field", chart.field);
          if (chart.split && chart.split !== "none") p.set("breakdown_split", chart.split);
          const res = await fetch(`/api/analytics/report?${p.toString()}`, {
            signal: controller.signal,
          });
          if (!res.ok) throw new Error("Failed");
          const d: BreakdownReportMeta = await res.json();
          return {
            id: chart.id,
            result: {
              data: d.streamBreakdown || [],
              fieldLabel: d.breakdownFieldLabel,
              splitSeries: d.breakdownSplitSeries || [],
              loading: false,
            },
          };
        } catch (err: any) {
          if (err?.name === "AbortError") return null;
          return {
            id: chart.id,
            result: { data: [], loading: false },
          };
        }
      })
    ).then((items) => {
      if (controller.signal.aborted) return;
      setExtraChartData((prev) => {
        const next: typeof prev = { ...prev };
        items.forEach((item) => {
          if (item) next[item.id] = item.result;
        });
        return next;
      });
    });

    return () => controller.abort();
  }, [layoutPrefs.extraCharts, buildReportParams]);

  const toggleCardVisibility = (cardId: string) => {
    setLayoutPrefs((prev) => {
      const exists = prev.hiddenCards.includes(cardId);
      return {
        ...prev,
        hiddenCards: exists
          ? prev.hiddenCards.filter((id) => id !== cardId)
          : [...prev.hiddenCards, cardId],
      };
    });
  };

  const moveCardInTab = (tab: "overview" | "calling" | "team", cardId: string, dir: -1 | 1) => {
    setLayoutPrefs((prev) => {
      const order = [...(prev.cardOrder[tab] || DEFAULT_CARD_ORDER[tab])];
      const idx = order.indexOf(cardId);
      const targetIdx = idx + dir;
      if (idx === -1 || targetIdx < 0 || targetIdx >= order.length) return prev;
      [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
      return {
        ...prev,
        cardOrder: { ...prev.cardOrder, [tab]: order },
      };
    });
  };

  const toggleCardSpan = (cardId: string) => {
    setLayoutPrefs((prev) => ({
      ...prev,
      cardSpans: {
        ...prev.cardSpans,
        [cardId]: prev.cardSpans[cardId] === "full" ? "half" : "full",
      },
    }));
  };

  const addExtraChart = () => {
    setLayoutPrefs((prev) => {
      if (prev.extraCharts.length >= 3) return prev;
      const defaultField =
        breakdownGroupOptions.find((o) => o.value !== (prev.breakdownField || reportMeta?.breakdownFieldKey))?.value ||
        "status";
      const newChart: ExtraBreakdownChart = {
        id: `${Date.now().toString(36)}`,
        field: defaultField,
        split: "none",
        chartType: "hbar",
      };
      const nextExtra = [...prev.extraCharts, newChart];
      const extraCardId = `extra_${newChart.id}`;
      return {
        ...prev,
        extraCharts: nextExtra,
        cardOrder: {
          ...prev.cardOrder,
          overview: [...(prev.cardOrder.overview || DEFAULT_CARD_ORDER.overview), extraCardId],
        },
        cardSpans: { ...prev.cardSpans, [extraCardId]: "half" },
      };
    });
  };

  const removeExtraChart = (chartId: string) => {
    const extraCardId = `extra_${chartId}`;
    setLayoutPrefs((prev) => {
      const nextExtra = prev.extraCharts.filter((c) => c.id !== chartId);
      const nextSpans = { ...prev.cardSpans };
      delete nextSpans[extraCardId];
      return {
        ...prev,
        extraCharts: nextExtra,
        hiddenCards: prev.hiddenCards.filter((id) => id !== extraCardId),
        cardOrder: {
          ...prev.cardOrder,
          overview: (prev.cardOrder.overview || DEFAULT_CARD_ORDER.overview).filter((id) => id !== extraCardId),
        },
        cardSpans: nextSpans,
      };
    });
  };

  const updateExtraChart = (chartId: string, patch: Partial<ExtraBreakdownChart>) => {
    setLayoutPrefs((prev) => ({
      ...prev,
      extraCharts: prev.extraCharts.map((c) => (c.id === chartId ? { ...c, ...patch } : c)),
    }));
  };

  const resetLayoutPrefs = () => {
    setLayoutPrefs(getDefaultLayoutPrefs());
  };

  const campaignData = useMemo(
    () =>
      reportData
        ? reportData.campaignBreakdown.map((c) => ({
            name: c.name.length > 20 ? c.name.slice(0, 18) + "..." : c.name,
            fullName: c.name,
            count: c.total,
          }))
        : [],
    [reportData]
  );

  const dispositionData = reportData ? reportData.dispositionBreakdown : [];
  const funnel = reportData ? reportData.funnel : [];
  const counselorData = useMemo(
    () =>
      reportData
        ? reportData.counselorBreakdown.map((c) => ({
            name: c.name.split(" ")[0],
            fullName: c.name,
            leads: c.total_assigned,
            color: c.avatar_color,
          }))
        : [],
    [reportData]
  );

  const activeNumbersCalled = numbersCalledData ?? reportData?.numbersCalled ?? null;

  const counselorPerfData = useMemo(() => {
    return (reportData?.counselorBreakdown || []).map((c) => ({
      name: c.name.split(" ")[0],
      fullName: c.name,
      dialled: c.totalDialled ?? c.calls_in_period ?? 0,
      connected: c.connectedCalls ?? c.connected_calls ?? 0,
      inbound: c.totalInbound ?? 0,
      durationSec: c.totalDurationSec ?? 0,
      avgConnectedSec: c.avgConnectedDurationSec ?? 0,
      admissions: c.admissions_count ?? 0,
      leads: c.total_assigned ?? 0,
      color: c.avatar_color,
    }));
  }, [reportData?.counselorBreakdown]);

  const callingTrendData = useMemo(() => {
    if (reportData?.dailyCallingTrend && reportData.dailyCallingTrend.length > 0) {
      return reportData.dailyCallingTrend;
    }
    return (reportData?.dailyIntakeTrend || []).map((t) => ({
      date: t.date,
      total_calls: t.calls || t.leads || 0,
      connected_calls: t.connected || 0,
      unreachable_calls: t.unreachable || 0,
      admitted_count: t.admitted || 0,
      time_label: undefined as string | undefined,
    }));
  }, [reportData]);

  const callingStats = useMemo(() => {
    let dials = 0;
    let connected = 0;
    let unreachable = 0;
    callingTrendData.forEach((d) => {
      dials += d.total_calls;
      connected += d.connected_calls;
      unreachable += d.unreachable_calls;
    });
    const rate = dials > 0 ? Math.round((connected / dials) * 100) : 0;
    return { dials, connected, unreachable, rate };
  }, [callingTrendData]);

  const counselorCallTotals = useMemo(() => {
    const rows = reportData?.counselorBreakdown || [];
    let totalCalls = 0;
    let totalDialled = 0;
    let totalInbound = 0;
    let totalMissed = 0;
    let connectedCalls = 0;
    let shortDropCalls = 0;
    let unansweredCalls = 0;
    let uniqueNumbers = 0;
    let uniqueConnected = 0;
    let totalDurationSec = 0;
    let weightedConnDurationSec = 0;
    let verifiedCount = 0;
    let mismatchCount = 0;
    let leadsDialled = 0;
    let dispWithoutLogCount = 0;
    let logWithoutDispCount = 0;

    for (const c of rows) {
      const cTotal = c.totalCalls ?? c.calls_in_period ?? 0;
      const cConn = c.connectedCalls ?? c.connected_calls ?? 0;
      totalCalls += cTotal;
      totalDialled += c.totalDialled ?? 0;
      totalInbound += c.totalInbound ?? 0;
      totalMissed += c.totalMissed ?? 0;
      connectedCalls += cConn;
      shortDropCalls += c.shortDropCalls ?? 0;
      unansweredCalls += c.unansweredCalls ?? 0;
      uniqueNumbers += c.uniqueNumbers ?? 0;
      uniqueConnected += c.uniqueConnected ?? 0;
      totalDurationSec += c.totalDurationSec ?? 0;
      weightedConnDurationSec += (c.avgConnectedDurationSec ?? 0) * cConn;
      verifiedCount += c.verifiedCount ?? 0;
      mismatchCount += c.mismatchCount ?? 0;
      leadsDialled += c.leadsDialled ?? 0;
      dispWithoutLogCount += c.dispWithoutLogCount ?? 0;
      logWithoutDispCount += c.logWithoutDispCount ?? 0;
    }

    const avgConnectedDurationSec = connectedCalls > 0 ? Math.round(weightedConnDurationSec / connectedCalls) : 0;
    const connectPct = totalCalls > 0 ? Math.round((connectedCalls / totalCalls) * 100) : 0;

    return {
      totalCalls,
      totalDialled,
      totalInbound,
      totalMissed,
      connectedCalls,
      shortDropCalls,
      unansweredCalls,
      uniqueNumbers,
      uniqueConnected,
      totalDurationSec,
      avgConnectedDurationSec,
      connectPct,
      verifiedCount,
      mismatchCount,
      leadsDialled,
      dispWithoutLogCount,
      logWithoutDispCount,
    };
  }, [reportData?.counselorBreakdown]);

  const advancedFiltersCount =
    (selectedStatus !== "all" ? 1 : 0) +
    (selectedStream !== "all" ? 1 : 0) +
    (selectedDisposition !== "all" ? 1 : 0) +
    (selectedCustomFieldKey !== "all" && selectedCustomFieldVal !== "all" ? 1 : 0) +
    (minScore > 0 ? 1 : 0);

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Header & Filter Control Center */}
      <div className="bg-card border border-border rounded-lg p-3 space-y-2.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <BarChart3 className="w-4 h-4 text-muted-foreground shrink-0" />
            <h1 className="text-[15px] font-semibold tracking-tight text-foreground flex items-center gap-2">
              <span>Executive Analytics &amp; Performance</span>
              {isRestrictedCaller && (
                <Badge variant="secondary" className="text-[10px] font-medium px-2 py-0.5">
                  My Reports
                </Badge>
              )}
              {loading && (
                <span className="w-3.5 h-3.5 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
              )}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto">
            {activeFiltersCount > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleResetFilters}
                className="h-7 rounded-md text-xs font-medium gap-1 border-destructive/30 text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset ({activeFiltersCount})</span>
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={() => fetchReport()}
              disabled={loading}
              className="h-7 rounded-md text-xs font-medium gap-1 border-border hover:bg-accent cursor-pointer"
              title={`Last updated at ${lastRefreshedAt.toLocaleTimeString()}`}
            >
              <RotateCcw className={`w-3 h-3 ${loading ? "animate-spin text-foreground" : ""}`} />
              <span>{loading ? "Refreshing..." : "Refresh"}</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCSV}
              disabled={loading || !reportData}
              className="h-7 rounded-md text-xs font-medium gap-1 border-border bg-secondary text-foreground hover:bg-accent cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Export CSV</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsCustomizeModalOpen(true)}
              className="h-7 rounded-md text-xs font-medium gap-1 border-border hover:bg-accent cursor-pointer"
            >
              <LayoutGrid className="w-3 h-3" />
              <span>Customize</span>
            </Button>
          </div>
        </div>

        {/* INTERACTIVE FILTER CONTROL BAR */}
        <div className="pt-2 border-t border-border space-y-2">
          {/* Row 1: Date & Time Quick Presets */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs font-medium text-muted-foreground mr-1 flex items-center gap-1">
              <Calendar className="w-3 h-3 text-muted-foreground" />
              <span>Time:</span>
            </span>

            {[
              { id: "today", label: "Today" },
              { id: "yesterday", label: "Yesterday" },
              { id: "7days", label: "Last 7D" },
              { id: "30days", label: "Last 30D" },
              { id: "this_month", label: "This Month" },
              { id: "last_month", label: "Last Month" },
              { id: "custom", label: "Custom" },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setDatePreset(preset.id);
                  if (preset.id === "custom") {
                    setShowCustomDate(true);
                  } else {
                    setShowCustomDate(false);
                  }
                }}
                className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer border ${
                  datePreset === preset.id
                    ? "bg-accent text-foreground border-foreground/30"
                    : "bg-transparent hover:bg-muted/60 text-muted-foreground hover:text-foreground border-border"
                }`}
              >
                {preset.label}
              </button>
            ))}

              <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5 ml-1" title="Choose whether date range filters by synced calls or lead creation date">
                <button
                  type="button"
                  onClick={() => setDateMode("activity")}
                  className={`h-6 px-2 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    dateMode === "activity"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Called / Active
                </button>
                <button
                  type="button"
                  onClick={() => setDateMode("created")}
                  className={`h-6 px-2 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    dateMode === "created"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Lead Created
                </button>
              </div>

            <div className="ml-auto flex items-center gap-1.5 flex-wrap">
              {!isRestrictedCaller && (
                <select
                  value={selectedCounselor}
                  onChange={(e) => setSelectedCounselor(e.target.value)}
                  aria-label="Counselor filter"
                  className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Counselors</option>
                  <option value="unassigned">Unassigned Only</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={selectedCampaign}
                onChange={(e) => setSelectedCampaign(e.target.value)}
                aria-label="Campaign filter"
                className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
              >
                <option value="all">All Campaigns</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <Button
                type="button"
                size="sm"
                variant={drawerFacetCount > 0 ? "secondary" : "outline"}
                onClick={() => setIsFilterDrawerOpen(true)}
                className="h-7 rounded-md text-xs font-medium gap-1 px-2.5 border-border cursor-pointer"
              >
                <Filter className="w-3 h-3" />
                <span>All Filters</span>
                {drawerFacetCount > 0 && (
                  <Badge variant="default" className="h-4 px-1 text-[10px] font-mono tabular-nums animate-action-pop">
                    {drawerFacetCount}
                  </Badge>
                )}
              </Button>

              <Button
                type="button"
                size="sm"
                variant={showMoreFilters || advancedFiltersCount > 0 ? "secondary" : "outline"}
                onClick={() => setShowMoreFilters((v) => !v)}
                className="h-7 rounded-md text-xs font-medium gap-1 px-2.5 border-border cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>More</span>
                {advancedFiltersCount > 0 && (
                  <Badge variant="default" className="h-4 px-1 text-[10px] font-mono tabular-nums animate-action-pop">
                    {advancedFiltersCount}
                  </Badge>
                )}
              </Button>
            </div>
          </div>

          {/* Expandable Custom Date & Time Picker */}
          {showCustomDate && (
            <div className="p-2.5 rounded-lg bg-muted/40 border border-primary/30 grid grid-cols-2 sm:grid-cols-4 gap-2 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">From Date</label>
                <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">From Time</label>
                <Input type="time" value={timeFrom} onChange={(e) => setTimeFrom(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">To Date</label>
                <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">To Time</label>
                <Input type="time" value={timeTo} onChange={(e) => setTimeTo(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
            </div>
          )}

          {/* Collapsible More Filters (Stage/Status, Primary Attribute, Disposition, Custom Field, Profile Score) */}
          {showMoreFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1.5 border-t border-border animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3 text-muted-foreground" />
                  <span>Stage / Status</span>
                </label>
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  <option value="New">New</option>
                  <option value="Contacted">Contacted</option>
                  <option value="Interested">Interested</option>
                  <option value="Follow-up">Follow-up</option>
                  <option value="Admitted">Won / Converted</option>
                  <option value="Not Interested">Not Interested</option>
                </select>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Layers className="w-3 h-3 text-muted-foreground" />
                  <span>Primary Attribute</span>
                </label>
                <select
                  value={selectedStream}
                  onChange={(e) => setSelectedStream(e.target.value)}
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Attributes</option>
                  {streamOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label || opt.value} ({opt.count.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Filter className="w-3 h-3 text-muted-foreground" />
                  <span>Disposition</span>
                </label>
                <select
                  value={selectedDisposition}
                  onChange={(e) => setSelectedDisposition(e.target.value)}
                  aria-label="Disposition filter"
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Dispositions</option>
                  {dispositions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Layers className="w-3 h-3 text-muted-foreground" />
                  <span>Custom Field</span>
                </label>
                <div className="flex items-center gap-1">
                  <select
                    value={selectedCustomFieldKey}
                    onChange={(e) => {
                      setSelectedCustomFieldKey(e.target.value);
                      setSelectedCustomFieldVal("all");
                    }}
                    aria-label="Custom field key"
                    className="w-1/2 h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                  >
                    <option value="all">All Fields</option>
                    {customFieldGroups.map((g) => (
                      <option key={g.key_name} value={g.key_name}>
                        {g.display_label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedCustomFieldVal}
                    onChange={(e) => setSelectedCustomFieldVal(e.target.value)}
                    disabled={selectedCustomFieldKey === "all" || !activeCustomFieldGroup}
                    aria-label="Custom field value"
                    className="w-1/2 h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer disabled:opacity-50"
                  >
                    <option value="all">All Values</option>
                    {(activeCustomFieldGroup?.options || []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label || opt.value} ({opt.count.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-muted-foreground" />
                  <span>Profile Score</span>
                </label>
                <select
                  value={minScore}
                  onChange={(e) => setMinScore(parseInt(e.target.value, 10))}
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="0">All Profile Scores</option>
                  <option value="80">Score 80+ (High Intent)</option>
                  <option value="60">Score 60+ (Qualified)</option>
                  <option value="40">Score 40+ (Moderate)</option>
                </select>
              </div>
            </div>
          )}

          {/* Active Filter Chips Bar */}
          {activeFiltersCount > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] font-medium text-muted-foreground">Active:</span>

              {datePreset !== "today" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <Calendar className="w-2.5 h-2.5 text-primary" />
                  <span>
                    {datePreset === "custom"
                      ? `${dateFrom || "Start"} → ${dateTo || "Now"}`
                      : datePreset.replace("_", " ").toUpperCase()}
                  </span>
                  <X
                    className="w-2.5 h-2.5 cursor-pointer hover:text-destructive"
                    onClick={() => {
                      setDatePreset("today");
                      setShowCustomDate(false);
                    }}
                  />
                </Badge>
              )}

              {!isRestrictedCaller && selectedCounselor !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <Users className="w-2.5 h-2.5 text-primary" />
                  <span>{users.find((u) => u.id === selectedCounselor)?.name || selectedCounselor}</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedCounselor("all")} />
                </Badge>
              )}

              {selectedCampaign !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <Target className="w-2.5 h-2.5 text-amber-500" />
                  <span>{campaigns.find((c) => c.id === selectedCampaign)?.name || selectedCampaign}</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedCampaign("all")} />
                </Badge>
              )}

              {selectedStatus !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>Status: {selectedStatus}</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedStatus("all")} />
                </Badge>
              )}

              {selectedStream !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>
                    Attribute:{" "}
                    {streamOptions.find((o) => o.value === selectedStream)?.label ||
                      (selectedStream === "__empty__" ? "Empty / No Value" : selectedStream)}
                  </span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedStream("all")} />
                </Badge>
              )}

              {selectedDisposition !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>
                    Disposition: {dispositions.find((d) => d.id === selectedDisposition)?.name || selectedDisposition}
                  </span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedDisposition("all")} />
                </Badge>
              )}

              {selectedCustomFieldKey !== "all" && selectedCustomFieldVal !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>
                    {activeCustomFieldGroup?.display_label || selectedCustomFieldKey}:{" "}
                    {activeCustomFieldGroup?.options.find((o) => o.value === selectedCustomFieldVal)?.label ||
                      (selectedCustomFieldVal === "__empty__" ? "Empty / No Value" : selectedCustomFieldVal)}
                  </span>
                  <X
                    className="w-2.5 h-2.5 cursor-pointer hover:text-destructive"
                    onClick={() => {
                      setSelectedCustomFieldVal("all");
                      setSelectedCustomFieldKey("all");
                    }}
                  />
                </Badge>
              )}

              {minScore > 0 && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>Score: {minScore}+</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setMinScore(0)} />
                </Badge>
              )}

              {Object.entries(selectedFacets).flatMap(([facetKey, vals]) =>
                (vals || []).map((val) => {
                  const group = localFacets.find((f) => f.key_name === facetKey);
                  const opt = group?.options.find((o) => o.value === val);
                  const groupLabel =
                    group?.display_label ||
                    facetKey.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
                  const valLabel =
                    opt?.label || (val === "__empty__" ? "Empty / No Value" : val);
                  return (
                    <Badge key={`${facetKey}:${val}`} variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                      <span>
                        {groupLabel}: {valLabel}
                      </span>
                      <X
                        className="w-2.5 h-2.5 cursor-pointer hover:text-destructive"
                        onClick={() => handleFacetToggle(facetKey, val)}
                      />
                    </Badge>
                  );
                })
              )}

              {customCallingRecency && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>
                    Recency: {customCallingRecency.mode.replace(/_/g, " ")}
                    {customCallingRecency.days ? ` (${customCallingRecency.days}d)` : ""}
                  </span>
                  <X
                    className="w-2.5 h-2.5 cursor-pointer hover:text-destructive"
                    onClick={() => setCustomCallingRecency(null)}
                  />
                </Badge>
              )}

              {callFilterRules.length > 0 && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>{callFilterRules.length} Call Rule{callFilterRules.length > 1 ? "s" : ""}</span>
                  <X
                    className="w-2.5 h-2.5 cursor-pointer hover:text-destructive"
                    onClick={() => setCallFilterRules([])}
                  />
                </Badge>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Actionable Insights Strip */}
      {!loading && reportData?.insights && reportData.insights.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
          {reportData.insights.map((insight) => {
            const severityStyles =
              insight.severity === "warning"
                ? "border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : insight.severity === "success"
                  ? "border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                  : "border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/10 text-blue-800 dark:text-blue-300";

            const dotColor =
              insight.severity === "warning"
                ? "bg-amber-500"
                : insight.severity === "success"
                  ? "bg-emerald-500"
                  : "bg-blue-500";

            return (
              <button
                key={insight.id}
                type="button"
                onClick={() =>
                  openDrilldown(insight.drilldownType, {
                    callerId: insight.callerId ?? null,
                    title: insight.title,
                  })
                }
                className={`text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer group ${severityStyles}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                    <span className="text-xs font-semibold truncate">{insight.title}</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2 leading-snug">
                  {insight.detail}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Section Sub-Tabs (Attio underline tabs) */}
      <div className="flex items-center gap-5 border-b border-border overflow-x-auto">
        {[
          { id: "overview" as const, label: "Overview & Funnel" },
          { id: "calling" as const, label: "Calling & Audit" },
          ...(!isRestrictedCaller ? [{ id: "team" as const, label: "Team & Campaigns" }] : []),
          {
            id: "records" as const,
            label: "Records",
            count: activeNumbersCalled?.total ?? reportData?.sampleLeads?.length,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSectionTab(tab.id)}
            className={`-mb-px pb-2 pt-1 text-[13px] border-b-2 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeSectionTab === tab.id
                ? "border-foreground text-foreground font-medium"
                : "border-transparent text-muted-foreground hover:text-foreground font-normal"
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === "number" && (
              <span className="text-[10px] font-mono px-1.5 py-0 rounded-full bg-muted text-muted-foreground tabular-nums">
                {tab.count.toLocaleString()}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading analytics report">
          {/* KPI Strip Skeleton */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="px-3.5 py-2.5 rounded-lg border border-border bg-card space-y-2">
                <div className="h-3 w-20 rounded bg-muted" />
                <div className="h-6 w-16 rounded bg-muted" />
                <div className="h-2.5 w-24 rounded bg-muted/70" />
              </div>
            ))}
          </div>

          {/* Wide Card / Funnel Skeleton */}
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="h-4 w-44 rounded bg-muted" />
            <div className="h-3 w-64 rounded bg-muted/70" />
            <div className="space-y-2 pt-1">
              <div className="h-8 w-full rounded bg-muted/80" />
              <div className="h-8 w-5/6 rounded bg-muted/60" />
              <div className="h-8 w-3/5 rounded bg-muted/40" />
            </div>
          </div>

          {/* Two-Column Chart Cards Skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-6 rounded-lg border border-border bg-card p-4 space-y-3">
              <div className="h-4 w-40 rounded bg-muted" />
              <div className="h-3 w-52 rounded bg-muted/70" />
              <div className="h-52 w-full rounded bg-muted/60" />
            </div>
            <div className="lg:col-span-6 rounded-lg border border-border bg-card p-4 space-y-3">
              <div className="h-4 w-44 rounded bg-muted" />
              <div className="h-3 w-48 rounded bg-muted/70" />
              <div className="h-52 w-full rounded bg-muted/60" />
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW & FUNNEL */}
          {activeSectionTab === "overview" && (
            <OverviewFunnelTab
              layoutPrefs={layoutPrefs}
              setLayoutPrefs={setLayoutPrefs}
              summary={summary}
              reportData={reportData}
              reportMeta={reportMeta}
              funnel={funnel}
              customFunnelCategories={customFunnelCategories}
              customFunnelTotals={customFunnelTotals}
              dispositions={dispositions}
              statusData={statusData}
              streamData={streamData}
              breakdownGroupOptions={breakdownGroupOptions}
              breakdownSplitOptions={breakdownSplitOptions}
              loading={loading}
              extraChartData={extraChartData}
              updateExtraChart={updateExtraChart}
              removeExtraChart={removeExtraChart}
              openDrilldown={openDrilldown}
            />
          )}

          {/* TAB 2: CALLING & AUDIT */}
          {activeSectionTab === "calling" && (
            <CallingAuditTab
              layoutPrefs={layoutPrefs}
              reportData={reportData}
              counselorCallTotals={counselorCallTotals}
              callingTrendData={callingTrendData}
              callingStats={callingStats}
              openDrilldown={openDrilldown}
            />
          )}

          {/* TAB 3: TEAM & CAMPAIGNS */}
          {!isRestrictedCaller && activeSectionTab === "team" && (
            <TeamCampaignsTab
              layoutPrefs={layoutPrefs}
              reportData={reportData}
              counselorPerfData={counselorPerfData}
              campaignData={campaignData}
              onNavigateToFilter={onNavigateToFilter}
            />
          )}

          {/* TAB 4: RECORDS & CALL LOG EXPLORER */}
          {activeSectionTab === "records" && (
            <RecordsTab
              activeNumbersCalled={activeNumbersCalled}
              numbersLoading={numbersLoading}
              loading={loading}
              numbersSearch={numbersSearch}
              onNumbersSearchChange={setNumbersSearch}
              numbersDirection={numbersDirection}
              onNumbersDirectionChange={setNumbersDirection}
              numbersConnected={numbersConnected}
              onNumbersConnectedChange={setNumbersConnected}
              numbersSort={numbersSort}
              onNumbersSortChange={setNumbersSort}
              numbersPage={numbersPage}
              onNumbersPageChange={setNumbersPage}
              numbersPageSize={NUMBERS_PAGE_SIZE}
              onExportNumbersCSV={handleExportNumbersCSV}
              sampleLeads={reportData?.sampleLeads || []}
              onOpenLead={onOpenLead}
            />
          )}
        </>
      )}

      <AnalyticsDrilldownDrawer
        open={drilldownState.open}
        onClose={() => setDrilldownState((prev) => ({ ...prev, open: false }))}
        drilldownType={drilldownState.drilldownType}
        callerId={drilldownState.callerId}
        dispositionId={drilldownState.dispositionId}
        title={drilldownState.title}
        filterParams={buildReportParams(false)}
        onOpenLead={onOpenLead}
      />

      {/* Customize Dashboard Cards Modal */}
      <Dialog open={isCustomizeModalOpen} onOpenChange={setIsCustomizeModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh]">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-muted-foreground" />
              <span>Customize Dashboard Cards &amp; Charts</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Show, hide, reorder, or resize dashboard cards per section, or add up to 3 extra custom breakdown charts.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-4 overflow-y-auto max-h-[58vh]">
            {(["overview", "calling", ...(!isRestrictedCaller ? (["team"] as const) : [])] as const).map((tabKey) => {
              const tabTitle =
                tabKey === "overview"
                  ? "Overview & Funnel"
                  : tabKey === "calling"
                    ? "Calling & Audit"
                    : "Team & Campaigns";
              const cardIds = layoutPrefs.cardOrder[tabKey] || DEFAULT_CARD_ORDER[tabKey];

              return (
                <div key={tabKey} className="space-y-2">
                  <div className="flex items-center justify-between border-b border-border pb-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {tabTitle}
                    </h3>
                    {tabKey === "overview" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={addExtraChart}
                        disabled={layoutPrefs.extraCharts.length >= 3}
                        className="h-6 px-2 text-[11px] gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Custom Chart ({layoutPrefs.extraCharts.length}/3)</span>
                      </Button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {cardIds.map((cardId, idx) => {
                      const isHidden = layoutPrefs.hiddenCards.includes(cardId);
                      const isExtra = cardId.startsWith("extra_");
                      const extraId = isExtra ? cardId.slice("extra_".length) : null;
                      const extraChart = extraId
                        ? layoutPrefs.extraCharts.find((c) => c.id === extraId)
                        : null;
                      const isResizable = RESIZABLE_CARD_IDS.has(cardId) || isExtra;
                      const span = layoutPrefs.cardSpans[cardId] || "half";

                      const label = isExtra && extraChart
                        ? `Custom Chart: ${
                            breakdownGroupOptions.find((o) => o.value === extraChart.field)?.label || extraChart.field
                          }`
                        : CARD_LABELS[cardId] || cardId;

                      return (
                        <div
                          key={cardId}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs ${
                            isHidden
                              ? "border-border/60 bg-muted/20 text-muted-foreground"
                              : "border-border bg-card text-foreground"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleCardVisibility(cardId)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            {isHidden ? (
                              <EyeOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            ) : (
                              <Eye className="w-3.5 h-3.5 text-primary shrink-0" />
                            )}
                            <span className={`truncate font-medium ${isHidden ? "line-through" : ""}`}>
                              {label}
                            </span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {isResizable && (
                              <button
                                type="button"
                                onClick={() => toggleCardSpan(cardId)}
                                className="h-6 px-2 rounded border border-border bg-muted/40 hover:bg-muted text-[11px] font-mono cursor-pointer"
                                title="Toggle Half / Full Width"
                              >
                                {span === "full" ? "Full" : "Half"}
                              </button>
                            )}

                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={idx === 0}
                              onClick={() => moveCardInTab(tabKey, cardId, -1)}
                              className="h-6 w-6 cursor-pointer"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={idx === cardIds.length - 1}
                              onClick={() => moveCardInTab(tabKey, cardId, 1)}
                              className="h-6 w-6 cursor-pointer"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </Button>

                            {isExtra && extraId && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => removeExtraChart(extraId)}
                                className="h-6 w-6 text-muted-foreground hover:text-destructive cursor-pointer"
                                title="Delete Custom Chart"
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <DialogFooter className="flex items-center justify-between sm:justify-between">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={resetLayoutPrefs}
              className="h-7 text-xs gap-1 text-muted-foreground hover:text-destructive cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Layout</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setIsCustomizeModalOpen(false)}
              className="h-7 text-xs cursor-pointer"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full Leads-Style Filter Drawer */}
      <Sheet open={isFilterDrawerOpen} onOpenChange={setIsFilterDrawerOpen}>
        <SheetContent side="right" className="w-[340px] sm:w-[380px] p-0 gap-0 overflow-hidden">
          <SheetTitle className="sr-only">Filters &amp; Facets</SheetTitle>
          <FilterSidebar
            collapsed={false}
            onToggleCollapse={() => setIsFilterDrawerOpen(false)}
            facets={localFacets}
            selectedFacets={selectedFacets}
            onFacetToggle={handleFacetToggle}
            onClearAllFilters={handleResetFilters}
            schemaMeta={schemaMeta}
            totalFilteredCount={reportData?.summary?.totalLeads ?? initialTotal}
            totalCount={initialTotal}
            users={users}
            isRestrictedCounselor={isRestrictedCaller}
            isMobileDrawer={true}
            onCloseMobile={() => setIsFilterDrawerOpen(false)}
            callRules={callFilterRules}
            onCallRulesChange={setCallFilterRules}
            customRecency={customCallingRecency}
            onCustomRecencyChange={setCustomCallingRecency}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}
