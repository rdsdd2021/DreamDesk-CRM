"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  CallFilterMetric,
  CallFilterOperator,
  CallFilterRule,
  CustomCallingRecency,
  CustomRecencyMode,
  FacetGroup,
  SchemaMeta,
  User,
} from "@/types/crm";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getFunnelIcon } from "@/lib/utils/funnelTheme";
import {
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  RotateCcw,
  X,
  Search,
  Users,
  Target,
  PhoneCall,
  Layers,
  Sparkles,
  Filter,
  Lock,
  Plus,
  Bookmark,
  Trash2,
  Calendar,
  Hash,
  ToggleLeft,
} from "lucide-react";

const CALL_METRIC_OPTIONS: { value: CallFilterMetric; label: string; short: string }[] = [
  { value: "total_calls", label: "Total Calls", short: "Total Calls" },
  { value: "dialled", label: "Dialled (Outbound)", short: "Dialled" },
  { value: "connected", label: "Received (≥5s)", short: "Received" },
  { value: "unanswered", label: "Missed / Unanswered (<5s)", short: "Missed" },
  { value: "talk_minutes", label: "Talk Duration (mins)", short: "Talk mins" },
];

const CALL_OP_OPTIONS: { value: CallFilterOperator; label: string; symbol: string }[] = [
  { value: "gte", label: "At least (≥)", symbol: "≥" },
  { value: "lte", label: "At most (≤)", symbol: "≤" },
  { value: "eq", label: "Equals (=)", symbol: "=" },
  { value: "gt", label: "Greater than (>)", symbol: ">" },
  { value: "lt", label: "Less than (<)", symbol: "<" },
];

interface SavedCallCombo {
  id: string;
  name: string;
  rules: CallFilterRule[];
}

const SAVED_COMBOS_KEY = "dreamdesk_saved_call_combos_v1";

interface FilterSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  facets: FacetGroup[];
  selectedFacets: Record<string, string[]>;
  onFacetToggle: (key: string, value: string) => void;
  onClearAllFilters: () => void;
  schemaMeta: SchemaMeta[];
  totalFilteredCount: number;
  totalCount: number;
  users?: User[];
  isRestrictedCounselor?: boolean;
  isMobileDrawer?: boolean;
  onCloseMobile?: () => void;
  callRules?: CallFilterRule[];
  onCallRulesChange?: (rules: CallFilterRule[]) => void;
  customRecency?: CustomCallingRecency | null;
  onCustomRecencyChange?: (recency: CustomCallingRecency | null) => void;
}

const STATUS_CONFIG: Record<string, { color: string; dotClass: string }> = {
  New: { color: "#38bdf8", dotClass: "bg-sky-500" },
  Contacted: { color: "#3b82f6", dotClass: "bg-blue-500" },
  Interested: { color: "#10b981", dotClass: "bg-emerald-500" },
  "Follow-up": { color: "#f59e0b", dotClass: "bg-amber-500" },
  Converted: { color: "#10b981", dotClass: "bg-emerald-500" },
  Won: { color: "#10b981", dotClass: "bg-emerald-500" },
  Admitted: { color: "#8b5cf6", dotClass: "bg-purple-500" },
  "Not Interested": { color: "#ef4444", dotClass: "bg-rose-500" },
  Closed: { color: "#ef4444", dotClass: "bg-rose-500" },
};

export function FilterSidebar({
  collapsed,
  onToggleCollapse,
  facets,
  selectedFacets,
  onFacetToggle,
  onClearAllFilters,
  schemaMeta,
  totalFilteredCount,
  totalCount,
  users = [],
  isRestrictedCounselor = false,
  isMobileDrawer = false,
  onCloseMobile,
  callRules = [],
  onCallRulesChange,
  customRecency = null,
  onCustomRecencyChange,
}: FilterSidebarProps) {
  // Local state for expanded accordion sections (keep only high-frequency groups open by default)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    calling_recency: true,
    call_volume: true,
    status: true,
    assigned_to: false,
    campaign_id: false,
    disposition_id: false,
    stream: false,
    city: false,
    school: false,
  });

  type FilterCategoryTab = "all" | "calling" | "pipeline" | "fields";
  const [activeCategoryTab, setActiveCategoryTab] = useState<FilterCategoryTab>("all");
  const [showEmptyByGroup, setShowEmptyByGroup] = useState<Record<string, boolean>>({});

  // Search query within the filter sidebar
  const [globalFacetSearch, setGlobalFacetSearch] = useState("");
  // In-section search queries
  const [sectionSearches, setSectionSearches] = useState<Record<string, string>>({});
  // Expanded items for facets with > 6 options
  const [expandedOptionLists, setExpandedOptionLists] = useState<Record<string, boolean>>({});
  const [visibleLimits, setVisibleLimits] = useState<Record<string, number>>({});

  // Inline "+ Custom" toggles for Calling Recency & Call Volume
  const [showCustomRecency, setShowCustomRecency] = useState<boolean>(Boolean(customRecency));
  const [showCustomVolume, setShowCustomVolume] = useState<boolean>(callRules.length > 0);
  const [draftRules, setDraftRules] = useState<CallFilterRule[]>(callRules);

  // Custom Calling Recency draft state
  const [recencyMode, setRecencyMode] = useState<CustomRecencyMode>(
    customRecency?.mode || "called_within_days"
  );
  const [recencyDays, setRecencyDays] = useState<number>(customRecency?.days || 7);
  const [recencyFrom, setRecencyFrom] = useState<string>(customRecency?.from || "");
  const [recencyTo, setRecencyTo] = useState<string>(customRecency?.to || "");

  useEffect(() => {
    if (customRecency) {
      setShowCustomRecency(true);
      setRecencyMode(customRecency.mode);
      if (customRecency.days) setRecencyDays(customRecency.days);
      if (customRecency.from !== undefined) setRecencyFrom(customRecency.from);
      if (customRecency.to !== undefined) setRecencyTo(customRecency.to);
    }
  }, [customRecency]);

  useEffect(() => {
    setDraftRules(callRules);
    if (callRules.length > 0) setShowCustomVolume(true);
  }, [callRules]);

  // Auto-apply Custom Recency (400ms debounced)
  useEffect(() => {
    if (!showCustomRecency || !onCustomRecencyChange) return;
    let next: CustomCallingRecency | null = null;
    if (recencyMode === "called_within_days" || recencyMode === "uncalled_for_days") {
      if (recencyDays > 0) next = { mode: recencyMode, days: recencyDays };
    } else if (recencyFrom || recencyTo) {
      next = {
        mode: recencyMode,
        from: recencyFrom || recencyTo,
        to: recencyTo || recencyFrom,
      };
    }
    if (!next || JSON.stringify(next) === JSON.stringify(customRecency)) return;
    const timer = setTimeout(() => {
      onCustomRecencyChange(next);
    }, 400);
    return () => clearTimeout(timer);
  }, [showCustomRecency, recencyMode, recencyDays, recencyFrom, recencyTo, customRecency, onCustomRecencyChange]);

  // Auto-apply Custom Call Volume Rules (400ms debounced)
  useEffect(() => {
    if (!showCustomVolume || !onCallRulesChange) return;
    if (JSON.stringify(draftRules) === JSON.stringify(callRules)) return;
    const timer = setTimeout(() => {
      onCallRulesChange(draftRules);
    }, 400);
    return () => clearTimeout(timer);
  }, [showCustomVolume, draftRules, callRules, onCallRulesChange]);

  const handleAddDraftRule = () => {
    setShowCustomVolume(true);
    setDraftRules((prev) => [
      ...prev,
      {
        id: `cr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        metric: prev.length === 0 ? "dialled" : "connected",
        op: prev.length === 0 ? "gte" : "eq",
        value: prev.length === 0 ? 5 : 0,
      },
    ]);
  };

  const handleUpdateDraftRule = (id: string, patch: Partial<CallFilterRule>) => {
    setDraftRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleRemoveDraftRule = (id: string) => {
    const next = draftRules.filter((r) => r.id !== id);
    setDraftRules(next);
    if (next.length === 0) setShowCustomVolume(false);
    if (callRules.some((r) => r.id === id)) {
      onCallRulesChange?.(next);
    }
  };

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({
      ...prev,
      [key]: !(prev[key] ?? false),
    }));
  };

  const toggleShowMore = (key: string) => {
    setExpandedOptionLists((prev) => {
      const nextExpanded = !prev[key];
      if (!nextExpanded) {
        setVisibleLimits((limits) => ({ ...limits, [key]: 50 }));
      }
      return {
        ...prev,
        [key]: nextExpanded,
      };
    });
  };

  const handleShow50More = (key: string) => {
    setVisibleLimits((prev) => ({
      ...prev,
      [key]: (prev[key] ?? 50) + 50,
    }));
  };

  const renderDynamicFieldIcon = (keyName: string) => {
    const meta = schemaMeta.find((m) => m.key_name === keyName);
    if (meta?.icon) {
      const IconComp = getFunnelIcon(meta.icon);
      return <IconComp className="w-3.5 h-3.5 text-indigo-500" />;
    }
    switch (meta?.data_type) {
      case "number":
        return <Hash className="w-3.5 h-3.5 text-indigo-500" />;
      case "date":
        return <Calendar className="w-3.5 h-3.5 text-indigo-500" />;
      case "boolean":
        return <ToggleLeft className="w-3.5 h-3.5 text-indigo-500" />;
      default:
        return <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />;
    }
  };

  // Compute active filters count and entries
  const activeFilterEntries = useMemo(() => {
    return Object.entries(selectedFacets).filter(
      ([_, values]) => values && values.length > 0
    );
  }, [selectedFacets]);

  const activeFiltersCount = useMemo(() => {
    return (
      activeFilterEntries.reduce((acc, [_, values]) => acc + values.length, 0) +
      callRules.length +
      (customRecency ? 1 : 0)
    );
  }, [activeFilterEntries, callRules.length, customRecency]);

  // Map users for fast color & name lookup
  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  // Map schema metadata for labels
  const schemaMap = useMemo(() => {
    const map = new Map<string, SchemaMeta>();
    schemaMeta.forEach((m) => map.set(m.key_name, m));
    return map;
  }, [schemaMeta]);

  const formatCompactCount = (n: number): string => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k`;
    return n.toLocaleString();
  };

  const CHIP_LAYOUT_KEYS = new Set(["calling_recency", "call_volume", "status", "campaign_id", "disposition_id"]);

  // Render individual facet group (compact chip pills for short core groups, dense list for large/searchable groups)
  const renderFacetGroup = (facet: FacetGroup, icon?: React.ReactNode, extraFooter?: React.ReactNode) => {
    const key = facet.key_name;
    const selectedValues = selectedFacets[key] || [];
    const isSectionOpen = Boolean(globalFacetSearch) || (openSections[key] ?? false);
    const sectionSearch = (sectionSearches[key] || "").toLowerCase().trim();
    const isExpanded = expandedOptionLists[key] ?? false;

    // Filter options by section search and global search
    const filteredOptions = facet.options.filter((opt) => {
      const label = String(opt.label ?? opt.value ?? "").toLowerCase();
      const matchesSection = !sectionSearch || label.includes(sectionSearch);
      const matchesGlobal =
        !globalFacetSearch ||
        label.includes(globalFacetSearch.toLowerCase()) ||
        String(facet.display_label || "").toLowerCase().includes(globalFacetSearch.toLowerCase());
      return matchesSection && matchesGlobal;
    });

    // If global search is active and nothing matches this section, hide it
    if (globalFacetSearch && filteredOptions.length === 0) {
      return null;
    }

    const useChipLayout =
      CHIP_LAYOUT_KEYS.has(key) &&
      facet.options.length <= 10 &&
      !sectionSearch &&
      !globalFacetSearch;

    const showEmpty = showEmptyByGroup[key] ?? false;
    const nonEmptyOrSelected = useChipLayout
      ? filteredOptions.filter((o) => o.count > 0 || selectedValues.map(String).includes(String(o.value ?? "")))
      : filteredOptions;
    const hiddenEmptyCount = useChipLayout ? filteredOptions.length - nonEmptyOrSelected.length : 0;

    const visibleLimit = visibleLimits[key] ?? 50;
    const displayOptions = useChipLayout
      ? showEmpty
        ? filteredOptions
        : nonEmptyOrSelected
      : isExpanded
      ? filteredOptions.slice(0, visibleLimit)
      : filteredOptions.slice(0, 6);
    const hasMore = !useChipLayout && filteredOptions.length > 6;
    const hasMoreExpanded = !useChipLayout && isExpanded && filteredOptions.length > visibleLimit;

    return (
      <div key={key} className="rounded-lg border border-border/60 bg-card/60 px-2.5 py-1.5">
        {/* Accordion Header */}
        <button
          onClick={() => toggleSection(key)}
          className="w-full flex items-center justify-between py-1 text-[11px] font-semibold text-foreground hover:text-primary transition-colors select-none group cursor-pointer"
        >
          <div className="flex items-center gap-1.5 truncate">
            {icon || <Layers className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary" />}
            <span className="truncate">{facet.display_label}</span>
            {selectedValues.length > 0 && (
              <Badge
                variant="secondary"
                className="h-4 px-1.5 text-[10px] bg-primary text-primary-foreground font-bold rounded-full"
              >
                {selectedValues.length}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-muted-foreground">
            {!isSectionOpen && (
              <span className="text-[10px] font-mono text-muted-foreground/70">
                {facet.options.length}
              </span>
            )}
            <ChevronDown
              className={cn(
                "w-3.5 h-3.5 transition-transform duration-200",
                isSectionOpen && "rotate-180"
              )}
            />
          </div>
        </button>

        {/* Accordion Content */}
        <div className="collapsible-grid" data-open={isSectionOpen}>
          <div className="min-h-0 overflow-hidden">
            <div className="pt-1.5 pb-0.5 space-y-1.5">
            {/* In-facet search if > 6 options and not chip layout */}
            {!useChipLayout && facet.options.length > 6 && (
              <div className="relative">
                <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder={`Filter ${facet.display_label.toLowerCase()}...`}
                  value={sectionSearches[key] || ""}
                  onChange={(e) =>
                    setSectionSearches((prev) => ({
                      ...prev,
                      [key]: e.target.value,
                    }))
                  }
                  className="h-6.5 text-[11px] pl-6 pr-2 bg-muted/40 border-border/70 rounded-md"
                />
              </div>
            )}

            {/* Options List / Compact Pill Grid */}
            {key === "assigned_to" && isRestrictedCounselor ? (
              <div className="p-2 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-xs flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{displayOptions[0]?.label || "Assigned to You"}</span>
                </div>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 shrink-0">
                  {formatCompactCount(displayOptions[0]?.count ?? totalCount)}
                </span>
              </div>
            ) : filteredOptions.length === 0 ? (
              <div className="text-[11px] text-muted-foreground py-1.5 text-center italic">
                No matching options
              </div>
            ) : useChipLayout ? (
              <div className="flex flex-wrap gap-1">
                {displayOptions.map((opt) => {
                  const optValStr = String(opt.value ?? "");
                  const isChecked = selectedValues.map(String).includes(optValStr);
                  const displayLabel = String(opt.label ?? opt.value ?? "");
                  const statusInfo = key === "status" ? STATUS_CONFIG[optValStr] : null;
                  return (
                    <button
                      key={optValStr}
                      type="button"
                      onClick={() => onFacetToggle(key, optValStr)}
                      title={`${displayLabel}: ${opt.count.toLocaleString()} leads`}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border transition-colors cursor-pointer select-none",
                        isChecked
                          ? "bg-primary text-primary-foreground border-primary font-semibold shadow-2xs"
                          : opt.count === 0
                          ? "bg-muted/30 text-muted-foreground/60 border-border/50 hover:bg-muted/60"
                          : "bg-background text-foreground/90 border-border/80 hover:border-primary/40 hover:bg-muted/40"
                      )}
                    >
                      {statusInfo && (
                        <span
                          className={cn(
                            "w-1.5 h-1.5 rounded-full shrink-0",
                            isChecked ? "bg-primary-foreground" : statusInfo.dotClass
                          )}
                        />
                      )}
                      <span className="truncate max-w-[140px]">{displayLabel}</span>
                      <span
                        className={cn(
                          "text-[10px] font-mono tabular-nums",
                          isChecked ? "opacity-85" : "text-muted-foreground"
                        )}
                      >
                        {formatCompactCount(opt.count)}
                      </span>
                    </button>
                  );
                })}
                {hiddenEmptyCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowEmptyByGroup((p) => ({ ...p, [key]: !p[key] }))}
                    className="inline-flex items-center px-2 py-1 rounded-md text-[10px] font-medium text-muted-foreground hover:text-foreground border border-dashed border-border/70 cursor-pointer"
                  >
                    {showEmpty ? "Hide empty" : `+${hiddenEmptyCount} empty`}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-0.5">
                {displayOptions.map((opt) => {
                  const optValStr = String(opt.value ?? "");
                  const isChecked = selectedValues.map(String).includes(optValStr);
                  const displayLabel = String(opt.label ?? opt.value ?? "");
                  const statusInfo = key === "status" ? STATUS_CONFIG[optValStr] : null;
                  const counselor = key === "assigned_to" ? userMap.get(optValStr) : null;

                  return (
                    <label
                      key={optValStr}
                      title={`${displayLabel}: ${opt.count.toLocaleString()} leads`}
                      className={cn(
                        "flex items-center justify-between py-1 px-1.5 rounded-md cursor-pointer text-[11px] transition-colors group select-none",
                        isChecked
                          ? "bg-primary/10 text-primary font-medium"
                          : "hover:bg-muted/60 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <div className="flex items-center gap-1.5 truncate pr-2">
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => onFacetToggle(key, optValStr)}
                          className="h-3.5 w-3.5 rounded"
                        />

                        {statusInfo && (
                          <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", statusInfo.dotClass)} />
                        )}

                        {key === "assigned_to" && (
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: counselor?.avatar_color || "#94a3b8" }}
                          />
                        )}

                        <span
                          className={cn(
                            "truncate group-hover:text-foreground",
                            optValStr === "__empty__" && "italic text-muted-foreground"
                          )}
                        >
                          {displayLabel}
                        </span>
                      </div>

                      <span
                        className={cn(
                          "text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded shrink-0 transition-colors",
                          isChecked
                            ? "bg-primary/20 text-primary font-bold"
                            : "bg-muted/80 text-muted-foreground group-hover:bg-muted font-medium"
                        )}
                      >
                        {formatCompactCount(opt.count)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Show More / Show Less */}
            {hasMore && (
              <div className="flex items-center justify-between pt-0.5 px-1 gap-2">
                {hasMoreExpanded ? (
                  <button
                    onClick={() => handleShow50More(key)}
                    className="text-left text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                  >
                    <span>Show 50 more ({filteredOptions.length - visibleLimit} left)</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  onClick={() => toggleShowMore(key)}
                  className="text-left text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  <span>
                    {isExpanded
                      ? "Show less"
                      : `+${filteredOptions.length - 6} more`}
                  </span>
                </button>
              </div>
            )}
            {extraFooter}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Inline "+ Custom" footer for Calling Recency (auto-applies with 400ms debounce)
  const customRecencyFooter = onCustomRecencyChange ? (
    !showCustomRecency && !customRecency ? (
      <button
        type="button"
        onClick={() => setShowCustomRecency(true)}
        className="mt-1 px-2 py-0.5 text-[11px] font-medium text-primary/80 hover:text-primary inline-flex items-center gap-1 cursor-pointer"
      >
        <Plus className="w-3 h-3" />
        <span>Custom days / dates</span>
      </button>
    ) : (
      <div className="mt-1.5 mx-1 p-2 rounded-md bg-muted/40 border border-border/60 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Custom Range
          </span>
          <button
            type="button"
            onClick={() => {
              setShowCustomRecency(false);
              setRecencyFrom("");
              setRecencyTo("");
              onCustomRecencyChange(null);
            }}
            className="text-muted-foreground hover:text-destructive cursor-pointer"
            title="Clear custom recency"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
        <select
          value={recencyMode}
          onChange={(e) => setRecencyMode(e.target.value as CustomRecencyMode)}
          className="w-full h-7 rounded-md border border-border bg-background px-1.5 text-[11px] text-foreground"
        >
          <option value="called_within_days">Called in last N days</option>
          <option value="uncalled_for_days">Uncalled for N+ days</option>
          <option value="called_between">Called between dates</option>
          <option value="uncalled_between">Uncalled between dates</option>
        </select>
        {recencyMode === "called_within_days" || recencyMode === "uncalled_for_days" ? (
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              min={1}
              value={recencyDays}
              onChange={(e) => setRecencyDays(Math.max(1, Number(e.target.value || 1)))}
              className="h-7 w-20 text-[11px] font-mono tabular-nums bg-background"
            />
            <span className="text-[11px] text-muted-foreground">days</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1">
            <Input
              type="date"
              value={recencyFrom}
              onChange={(e) => setRecencyFrom(e.target.value)}
              className="h-7 text-[10px] bg-background px-1"
            />
            <Input
              type="date"
              value={recencyTo}
              onChange={(e) => setRecencyTo(e.target.value)}
              className="h-7 text-[10px] bg-background px-1"
            />
          </div>
        )}
      </div>
    )
  ) : null;

  // Inline "+ Custom" footer for Call Volume & Connection (auto-applies with 400ms debounce)
  const customVolumeFooter = onCallRulesChange ? (
    !showCustomVolume && draftRules.length === 0 ? (
      <button
        type="button"
        onClick={handleAddDraftRule}
        className="mt-1 px-2 py-0.5 text-[11px] font-medium text-primary/80 hover:text-primary inline-flex items-center gap-1 cursor-pointer"
      >
        <Plus className="w-3 h-3" />
        <span>Custom rule</span>
      </button>
    ) : (
      <div className="mt-1.5 mx-1 p-2 rounded-md bg-muted/40 border border-border/60 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Custom Rules
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddDraftRule}
              className="text-[10px] font-semibold text-primary hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              title="Add AND condition"
            >
              <Plus className="w-3 h-3" />
              <span>AND</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCustomVolume(false);
                setDraftRules([]);
                onCallRulesChange([]);
              }}
              className="text-muted-foreground hover:text-destructive cursor-pointer"
              title="Clear custom rules"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
        <div className="space-y-1">
          {draftRules.map((rule, idx) => (
            <div key={rule.id} className="space-y-1">
              {idx > 0 && (
                <div className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground pl-0.5">
                  AND
                </div>
              )}
              <div className="flex items-center gap-1">
                <select
                  value={rule.metric}
                  onChange={(e) =>
                    handleUpdateDraftRule(rule.id, {
                      metric: e.target.value as CallFilterMetric,
                    })
                  }
                  className="h-7 flex-1 min-w-0 rounded-md border border-border bg-background px-1 text-[11px] text-foreground"
                >
                  {CALL_METRIC_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  value={rule.op}
                  onChange={(e) =>
                    handleUpdateDraftRule(rule.id, {
                      op: e.target.value as CallFilterOperator,
                    })
                  }
                  className="h-7 w-12 rounded-md border border-border bg-background px-1 text-[11px] text-foreground"
                >
                  {CALL_OP_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.symbol}
                    </option>
                  ))}
                </select>
                <Input
                  type="number"
                  min={0}
                  value={rule.value}
                  onChange={(e) =>
                    handleUpdateDraftRule(rule.id, {
                      value: Math.max(0, Number(e.target.value || 0)),
                    })
                  }
                  className="h-7 w-12 px-1 text-[11px] font-mono tabular-nums bg-background"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveDraftRule(rule.id)}
                  className="h-7 w-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                  title="Remove rule"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  ) : null;

  // Group facets into Core & Dynamic
  const callingRecencyFacet = facets.find((f) => f.key_name === "calling_recency");
  const callVolumeFacet = facets.find((f) => f.key_name === "call_volume");
  const statusFacet = facets.find((f) => f.key_name === "status");
  const counselorFacet = facets.find((f) => f.key_name === "assigned_to");
  const campaignFacet = facets.find((f) => f.key_name === "campaign_id");
  const dispositionFacet = facets.find((f) => f.key_name === "disposition_id");

  const coreFacetKeys = new Set(["calling_recency", "call_volume", "status", "assigned_to", "campaign_id", "disposition_id"]);
  const dynamicFacets = facets.filter((f) => !coreFacetKeys.has(f.key_name));

  const callingCount =
    (selectedFacets.calling_recency?.length || 0) +
    (selectedFacets.call_volume?.length || 0) +
    callRules.length +
    (customRecency ? 1 : 0);
  const pipelineCount =
    (selectedFacets.status?.length || 0) +
    (selectedFacets.assigned_to?.length || 0) +
    (selectedFacets.campaign_id?.length || 0) +
    (selectedFacets.disposition_id?.length || 0);
  const fieldsCount = dynamicFacets.reduce(
    (sum, f) => sum + (selectedFacets[f.key_name]?.length || 0),
    0
  );

  const showCallingGroup = Boolean(globalFacetSearch) || activeCategoryTab === "all" || activeCategoryTab === "calling";
  const showPipelineGroup = Boolean(globalFacetSearch) || activeCategoryTab === "all" || activeCategoryTab === "pipeline";
  const showFieldsGroup = Boolean(globalFacetSearch) || activeCategoryTab === "all" || activeCategoryTab === "fields";

  const renderCategoryTabsAndPresets = () => (
    <>
      {!globalFacetSearch && (
        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-muted/60 border border-border/50">
          {(
            [
              { id: "all", label: "All", count: activeFiltersCount },
              { id: "calling", label: "Calling", count: callingCount },
              { id: "pipeline", label: "Pipeline", count: pipelineCount },
              { id: "fields", label: "Fields", count: fieldsCount },
            ] as const
          ).map((tab) => {
            const active = activeCategoryTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategoryTab(tab.id)}
                className={cn(
                  "h-6.5 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer",
                  active
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className="h-3.5 min-w-3.5 px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold inline-flex items-center justify-center">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {!globalFacetSearch && activeFiltersCount === 0 && (
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          <span className="text-[10px] font-semibold text-muted-foreground shrink-0 pr-0.5">Quick:</span>
          {[
            { key: "calling_recency", value: "uncalled_today", label: "Uncalled Today" },
            { key: "call_volume", value: "dialled_5_unreceived", label: "5+ No Ans" },
            { key: "assigned_to", value: "unassigned", label: "Unassigned" },
            { key: "status", value: "Follow-up", label: "Follow-up" },
          ].map((preset) => (
            <button
              key={`${preset.key}-${preset.value}`}
              type="button"
              onClick={() => onFacetToggle(preset.key, preset.value)}
              className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium bg-muted/60 hover:bg-primary/10 hover:text-primary text-muted-foreground border border-border/60 transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}
    </>
  );

  const renderFacetSections = () => (
    <div className="space-y-2">
      {showCallingGroup && (
        <>
          {callingRecencyFacet &&
            renderFacetGroup(callingRecencyFacet, <PhoneCall className="w-3.5 h-3.5 text-blue-500" />, customRecencyFooter)}
          {callVolumeFacet &&
            renderFacetGroup(callVolumeFacet, <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />, customVolumeFooter)}
        </>
      )}

      {showPipelineGroup && (
        <>
          {statusFacet && renderFacetGroup(statusFacet, <Sparkles className="w-3.5 h-3.5 text-sky-500" />)}
          {counselorFacet && renderFacetGroup(counselorFacet, <Users className="w-3.5 h-3.5 text-emerald-500" />)}
          {campaignFacet && renderFacetGroup(campaignFacet, <Target className="w-3.5 h-3.5 text-amber-500" />)}
          {dispositionFacet && renderFacetGroup(dispositionFacet, <PhoneCall className="w-3.5 h-3.5 text-rose-500" />)}
        </>
      )}

      {showFieldsGroup && dynamicFacets.length > 0 && (
        <div className="pt-1 space-y-1.5">
          <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
            <span>Lead Details</span>
            <span className="text-[10px] font-mono text-muted-foreground/70">
              {dynamicFacets.length} fields
            </span>
          </div>
          <div className="space-y-1.5">
            {dynamicFacets.map((facet) => renderFacetGroup(facet, renderDynamicFieldIcon(facet.key_name)))}
          </div>
        </div>
      )}
    </div>
  );

  // If mobile drawer, render dedicated full-width container
  if (isMobileDrawer) {
    return (
      <div className="w-full h-full bg-sidebar flex flex-col justify-between select-none">
        {/* Mobile Header */}
        <div className="p-3.5 border-b border-border/60 flex items-center justify-between h-14 shrink-0 bg-sidebar">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 border border-primary/20">
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </div>
            <div className="flex items-center gap-1.5 truncate">
              <span className="font-bold text-sm tracking-tight text-foreground truncate">
                Filters
              </span>
              {activeFiltersCount > 0 && (
                <Badge
                  variant="secondary"
                  className="h-4.5 px-1.5 text-[10px] bg-[var(--brand-orange)] text-white font-bold rounded-full shrink-0"
                >
                  {activeFiltersCount}
                </Badge>
              )}
            </div>
          </div>

          <div className={`flex items-center gap-1.5 ${onCloseMobile ? "mr-9" : ""}`}>
            {activeFiltersCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onClearAllFilters}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 gap-1 rounded-md"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </Button>
            )}

            {onCloseMobile && (
              <Button
                variant="outline"
                size="sm"
                onClick={onCloseMobile}
                className="h-8 px-3 text-xs font-semibold rounded-lg"
              >
                Done
              </Button>
            )}
          </div>
        </div>

        {/* Filter Content Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* Global Filter Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search all filter criteria..."
              value={globalFacetSearch}
              onChange={(e) => setGlobalFacetSearch(e.target.value)}
              className="h-9 text-xs pl-8 pr-7 bg-card border-border/70 rounded-lg shadow-2xs"
            />
            {globalFacetSearch && (
              <button
                onClick={() => setGlobalFacetSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Active Filters Pill Tray */}
          {activeFiltersCount > 0 && (
            <div className="p-2.5 rounded-lg bg-card border border-border/70 space-y-1.5 shadow-2xs">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground font-semibold">Active Filters ({activeFiltersCount})</span>
                <button onClick={onClearAllFilters} className="text-destructive hover:underline text-[10px] font-semibold">
                  Clear All
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {activeFilterEntries.map(([key, vals]) => {
                  const meta = schemaMeta.find((m) => m.key_name === key);
                  const label =
                    key === "calling_recency"
                      ? "Recency"
                      : key === "call_volume"
                      ? "Call Volume"
                      : key === "status"
                      ? "Status"
                      : key === "assigned_to"
                      ? "Counselor"
                      : key === "campaign_id"
                      ? "Campaign"
                      : key === "disposition_id"
                      ? "Disposition"
                      : meta?.display_label || key;

                  return vals.map((val) => {
                    const counselor = key === "assigned_to" ? userMap.get(val) : null;
                    const facet = facets.find((f) => f.key_name === key);
                    const opt = facet?.options.find((o) => o.value === val);
                    const dispVal = counselor
                      ? counselor.name
                      : opt?.label ||
                        (val === "unassigned"
                          ? "Unassigned"
                          : val === "none"
                          ? "None"
                          : val === "__empty__"
                          ? "Empty / No Value"
                          : val);

                    return (
                      <span
                        key={`${key}-${val}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-primary/10 text-primary border border-primary/20 animate-action-pop"
                      >
                        <span className="opacity-70 font-semibold">{label}:</span>
                        <span className="truncate max-w-[120px] font-bold">{dispVal}</span>
                        <button
                          onClick={() => onFacetToggle(key, val)}
                          className="hover:text-destructive shrink-0 ml-0.5 cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    );
                  });
                })}
                {callRules.map((rule) => {
                  const metricShort =
                    CALL_METRIC_OPTIONS.find((m) => m.value === rule.metric)?.short || rule.metric;
                  const opSym =
                    CALL_OP_OPTIONS.find((o) => o.value === rule.op)?.symbol || rule.op;
                  return (
                    <span
                      key={rule.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-primary/10 text-primary border border-primary/20 animate-action-pop"
                    >
                      <span className="opacity-70 font-semibold">Call:</span>
                      <span className="font-bold">
                        {metricShort} {opSym} {rule.value}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftRule(rule.id)}
                        className="hover:text-destructive shrink-0 ml-0.5 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  );
                })}
                {customRecency && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-primary/10 text-primary border border-primary/20 animate-action-pop">
                    <span className="opacity-70 font-semibold">Recency:</span>
                    <span className="font-bold">
                      {customRecency.mode === "called_within_days"
                        ? `Called ≤ ${customRecency.days}d`
                        : customRecency.mode === "uncalled_for_days"
                        ? `Uncalled ${customRecency.days}d+`
                        : `${customRecency.mode === "called_between" ? "Called" : "Uncalled"} ${customRecency.from || customRecency.to}..${customRecency.to || customRecency.from}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCustomRecencyChange?.(null)}
                      className="hover:text-destructive shrink-0 ml-0.5 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Category Tabs & Quick Presets */}
          {renderCategoryTabsAndPresets()}

          {/* Compact Facet Sections */}
          {renderFacetSections()}
        </div>

        {/* Mobile Sticky Footer */}
        <div className="p-3 border-t border-border/60 bg-card shrink-0 space-y-2">
          <Button
            onClick={onCloseMobile}
            className="w-full h-11 text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl shadow-sm"
          >
            Apply Filters ({totalFilteredCount.toLocaleString()} Leads)
          </Button>
        </div>
      </div>
    );
  }

  // Desktop: If collapsed, display sleek vertical dock strip on the left (hidden on mobile)
  if (collapsed) {
    return (
      <aside
        className="hidden md:flex w-14 border-r border-border/80 bg-sidebar flex-col justify-between transition-all duration-200 shrink-0 z-10 select-none group/collapsed hover:border-primary/40 cursor-pointer"
        onClick={onToggleCollapse}
        title="Expand Filter Panel"
      >
        {/* Top Expand Button */}
        <div className="p-3 border-b border-border/60 flex items-center justify-center h-14">
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse();
            }}
            className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md"
            title="Expand Filters"
           aria-label="Expand Filters">
            <ChevronRight className="w-4 h-4 text-foreground" />
          </Button>
        </div>

        {/* Center Vertical Strip */}
        <div className="flex-1 flex flex-col items-center justify-center gap-4 py-6">
          <div className="relative">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary group-hover/collapsed:scale-105 transition-transform shadow-2xs">
              <Filter className="w-4 h-4" />
            </div>
            {activeFiltersCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center shadow-xs">
                {activeFiltersCount}
              </span>
            )}
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <span className="[writing-mode:vertical-lr] text-[10px] uppercase font-bold tracking-widest text-muted-foreground group-hover/collapsed:text-foreground transition-colors">
              FILTERS
            </span>
          </div>
        </div>

        {/* Bottom Filter Count Pill */}
        <div className="p-2 border-t border-border/60 flex flex-col items-center justify-center gap-1 bg-muted/20">
          <span className="text-[10px] font-mono text-muted-foreground text-center font-bold">
            {totalFilteredCount < 1000
              ? totalFilteredCount
              : `${(totalFilteredCount / 1000).toFixed(1)}k`}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground/70">
            Hits
          </span>
        </div>
      </aside>
    );
  }

  // Desktop: Expanded Filter Sidebar (Docked on Left, hidden on mobile)
  return (
    <aside className="hidden md:flex w-72 border-r border-border/80 bg-sidebar flex-col justify-between transition-all duration-200 shrink-0 z-10 select-none shadow-xs">
      {/* Top Header */}
      <div className="p-3.5 border-b border-border/60 flex items-center justify-between h-14 shrink-0 bg-sidebar">
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="w-7 h-7 rounded-xl bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] flex items-center justify-center shrink-0 border border-[var(--brand-orange)]/25">
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-1.5 truncate">
            <span className="font-bold text-xs tracking-tight text-foreground truncate">
              Filters
            </span>
            {activeFiltersCount > 0 && (
              <Badge
                variant="secondary"
                className="h-4.5 px-1.5 text-[10px] bg-[var(--brand-orange)] text-white font-bold rounded-full shrink-0"
              >
                {activeFiltersCount}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {activeFiltersCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearAllFilters}
              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive hover:bg-destructive/10 gap-1 rounded-md"
              title="Reset all active filters"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md"
            title="Collapse filters (F)"
           aria-label="Collapse filters (F)">
            <ChevronLeft className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Filter Content Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Global Filter Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search all filter criteria..."
            value={globalFacetSearch}
            onChange={(e) => setGlobalFacetSearch(e.target.value)}
            className="h-8 text-xs pl-8 pr-7 bg-card border-border/70 rounded-lg shadow-2xs"
          />
          {globalFacetSearch && (
            <button
              onClick={() => setGlobalFacetSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Active Filters Pill Tray */}
        {activeFiltersCount > 0 && (
          <div className="p-2.5 rounded-lg bg-card border border-border/70 space-y-1.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              <span>Applied Filters ({activeFiltersCount})</span>
              <button
                onClick={onClearAllFilters}
                className="text-primary hover:underline lowercase font-medium text-[10px]"
              >
                clear all
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {activeFilterEntries.flatMap(([key, values]) =>
                values.map((val) => {
                  const schema = schemaMap.get(key);
                  const facet = facets.find((f) => f.key_name === key);
                  const opt = facet?.options.find((o) => o.value === val);

                  const label =
                    key === "calling_recency"
                      ? "Recency"
                      : key === "call_volume"
                      ? "Call Volume"
                      : key === "status"
                      ? "Status"
                      : key === "assigned_to"
                      ? "Counselor"
                      : key === "campaign_id"
                      ? "Campaign"
                      : key === "disposition_id"
                      ? "Disposition"
                      : schema?.display_label || key;

                  const displayVal =
                    opt?.label ||
                    (val === "unassigned"
                      ? "Unassigned"
                      : val === "none"
                      ? "None"
                      : val === "__empty__"
                      ? "Empty / No Value"
                      : val);

                  return (
                    <Badge
                      key={`${key}-${val}`}
                      variant="secondary"
                      className="h-5 gap-1 px-1.5 text-[10px] bg-muted/80 hover:bg-muted font-normal border border-border/60 animate-action-pop"
                    >
                      <span className="font-semibold text-muted-foreground truncate max-w-[80px]">
                        {label}:
                      </span>
                      <span className="truncate max-w-[100px] text-foreground font-medium">
                        {displayVal}
                      </span>
                      <button
                        onClick={() => onFacetToggle(key, val)}
                        className="rounded-full hover:bg-background/80 p-0.5 text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </Badge>
                  );
                })
              )}
              {callRules.map((rule) => {
                const metricShort =
                  CALL_METRIC_OPTIONS.find((m) => m.value === rule.metric)?.short || rule.metric;
                const opSym =
                  CALL_OP_OPTIONS.find((o) => o.value === rule.op)?.symbol || rule.op;
                return (
                  <Badge
                    key={rule.id}
                    variant="secondary"
                    className="h-5 gap-1 px-1.5 text-[10px] bg-muted/80 hover:bg-muted font-normal border border-border/60 animate-action-pop"
                  >
                    <span className="font-semibold text-muted-foreground">Call:</span>
                    <span className="text-foreground font-medium">
                      {metricShort} {opSym} {rule.value}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftRule(rule.id)}
                      className="rounded-full hover:bg-background/80 p-0.5 text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </Badge>
                );
              })}
              {customRecency && (
                <Badge
                  variant="secondary"
                  className="h-5 gap-1 px-1.5 text-[10px] bg-muted/80 hover:bg-muted font-normal border border-border/60 animate-action-pop"
                >
                  <span className="font-semibold text-muted-foreground">Recency:</span>
                  <span className="text-foreground font-medium">
                    {customRecency.mode === "called_within_days"
                      ? `Called ≤ ${customRecency.days}d`
                      : customRecency.mode === "uncalled_for_days"
                      ? `Uncalled ${customRecency.days}d+`
                      : `${customRecency.mode === "called_between" ? "Called" : "Uncalled"} ${customRecency.from || customRecency.to}..${customRecency.to || customRecency.from}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCustomRecency(false);
                      onCustomRecencyChange?.(null);
                    }}
                    className="rounded-full hover:bg-background/80 p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </Badge>
              )}
            </div>
          </div>
        )}

        {/* Category Tabs & Quick Presets */}
        {renderCategoryTabsAndPresets()}

        {/* Compact Facet Sections */}
        {renderFacetSections()}
      </div>

      {/* Bottom Footer Info */}
      <div className="p-3 border-t border-border/60 bg-muted/20 shrink-0 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-muted-foreground font-medium">Matching Leads:</span>
          <span className="font-mono font-bold text-foreground tabular-nums">
            {totalFilteredCount.toLocaleString()}
          </span>
        </div>

        {totalFilteredCount !== totalCount && (
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Filtered from {totalCount.toLocaleString()}</span>
            <span className="font-mono text-emerald-600 font-bold">
              {totalCount > 0
                ? `${((totalFilteredCount / totalCount) * 100).toFixed(1)}%`
                : "0%"}
            </span>
          </div>
        )}

        {activeFiltersCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={onClearAllFilters}
            className="w-full h-7 text-xs text-muted-foreground hover:text-foreground gap-1.5 border-dashed border-border/80"
          >
            <RotateCcw className="w-3 h-3 text-red-500" />
            <span>Clear All Filters</span>
          </Button>
        )}
      </div>
    </aside>
  );
}
