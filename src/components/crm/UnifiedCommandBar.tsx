"use client";

import React, { useState } from "react";
import { FacetGroup, SchemaMeta, SavedView, WorkQueueId } from "@/types/crm";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Search,
  X,
  Columns,
  RotateCcw,
  SlidersHorizontal,
  Bookmark,
  Plus,
  Trash2,
  Table as TableIcon,
  LayoutGrid,
  Headphones,
  Sparkles,
  Zap,
  Upload,
  GitMerge,
  Layers,
  Clock,
  Flame,
  Inbox,
  PhoneForwarded,
  PhoneOff,
  PhoneCall,
  ChevronDown,
  Rows3,
  LayoutList,
  Keyboard,
  Smartphone,
} from "lucide-react";

interface UnifiedCommandBarProps {
  // Queue state
  activeQueue: WorkQueueId;
  onSelectQueue: (queue: WorkQueueId) => void;
  unassignedCount: number;
  callbacksCount: number;
  uncalledTodayCount?: number;
  myLeadsCount?: number;
  roleMode: "admin" | "counselor";

  // Search state
  search: string;
  onSearchChange: (val: string) => void;
  reassignedOnly?: boolean;
  onToggleReassignedOnly?: () => void;

  // Filter Flyout Drawer toggle
  filterDrawerOpen: boolean;
  onToggleFilterDrawer: () => void;
  selectedFacets: Record<string, string[]>;
  onFacetToggle: (key: string, val: string) => void;
  onClearAllFilters: () => void;
  facets: FacetGroup[];

  // Table Display options
  density: "compact" | "comfortable";
  onToggleDensity: () => void;
  visibleColumns: string[];
  onToggleColumnVisibility: (key: string) => void;
  schemaMeta: SchemaMeta[];

  // Saved views
  savedViews: SavedView[];
  onApplySavedView: (view: SavedView) => void;
  onSaveCurrentView: (name: string) => void;
  onDeleteSavedView: (id: string) => void;

  // Admin / Operations Triggers
  onClaimLeads?: () => void;
  claimingLeads?: boolean;
  onAutoDistribute?: () => void;
  isAutoDistributing?: boolean;
  onOpenImport?: () => void;
  onOpenAddLead?: () => void;
  onOpenDuplicates?: () => void;
  onGenerateTestData?: () => void;
  onOpenShortcuts?: () => void;
  canManageTeam?: boolean;
}

export function UnifiedCommandBar({
  activeQueue,
  onSelectQueue,
  unassignedCount,
  callbacksCount,
  uncalledTodayCount,
  myLeadsCount,
  roleMode,
  search,
  onSearchChange,
  reassignedOnly = false,
  onToggleReassignedOnly,
  filterDrawerOpen,
  onToggleFilterDrawer,
  selectedFacets,
  onFacetToggle,
  onClearAllFilters,
  facets,
  density,
  onToggleDensity,
  visibleColumns,
  onToggleColumnVisibility,
  schemaMeta,
  savedViews,
  onApplySavedView,
  onSaveCurrentView,
  onDeleteSavedView,
  onClaimLeads,
  claimingLeads = false,
  onAutoDistribute,
  isAutoDistributing = false,
  onOpenImport,
  onOpenAddLead,
  onOpenDuplicates,
  onGenerateTestData,
  onOpenShortcuts,
  canManageTeam = false,
}: UnifiedCommandBarProps) {
  const [newViewName, setNewViewName] = useState("");

  // Count active filter pills
  const activeFilterEntries = Object.entries(selectedFacets).filter(
    ([_, values]) => values && values.length > 0
  );
  const activeFiltersCount = activeFilterEntries.reduce(
    (acc, [_, values]) => acc + values.length,
    0
  );

  const queues = [
    {
      id: "all" as WorkQueueId,
      label: roleMode === "counselor" ? "My Leads" : "All Leads",
      icon: Layers,
      count: roleMode === "counselor" && myLeadsCount !== undefined ? myLeadsCount : null,
      shortcut: "1",
    },
    {
      id: "uncalled_today" as WorkQueueId,
      label: "Uncalled Today",
      icon: PhoneCall,
      count: uncalledTodayCount !== undefined && uncalledTodayCount > 0 ? uncalledTodayCount : null,
      badgeColor: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30",
      shortcut: "2",
    },
    {
      id: "callbacks" as WorkQueueId,
      label: "Urgent Callbacks",
      icon: Clock,
      count: callbacksCount > 0 ? callbacksCount : null,
      badgeColor: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
      shortcut: "3",
    },
    ...(roleMode !== "counselor"
      ? [
          {
            id: "unassigned" as WorkQueueId,
            label: "Unassigned Pool",
            icon: Inbox,
            count: unassignedCount > 0 ? unassignedCount : null,
            badgeColor: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30",
            shortcut: "4",
          },
        ]
      : []),
    {
      id: "high_intent" as WorkQueueId,
      label: "High Intent",
      icon: Flame,
      count: null,
      badgeColor: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
      shortcut: "5",
    },
    {
      id: "followups" as WorkQueueId,
      label: "Follow-up",
      icon: PhoneForwarded,
      count: null,
      shortcut: "6",
    },
  ];

  return (
    <div className="space-y-1.5">
      {/* Unified Command Panel Card */}
      <div className="rounded-md bg-card border border-border shadow-none overflow-hidden">
        {/* Tier 1: Work Queues Navigation & View Mode Switcher */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-border">
          {/* Left: Queue Segment Pills */}
          <div className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1 scrollbar-thin scrollbar-thumb-border/60">
            {queues.map((q) => {
              const Icon = q.icon;
              const isActive = activeQueue === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onSelectQueue(q.id)}
                  className={`flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                    isActive
                      ? "bg-muted text-foreground border-border font-semibold"
                      : "bg-transparent text-muted-foreground border-transparent hover:text-foreground hover:bg-muted/60"
                  }`}
                  title={q.shortcut ? `Shortcut: ${q.shortcut}` : undefined}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-foreground" : "text-muted-foreground"}`} />
                  <span>{q.label}</span>
                  {q.count !== null && q.count !== undefined && (
                    <span
                      className={`ml-0.5 text-[11px] font-medium px-1.5 py-0.5 rounded-md leading-none tabular-nums ${
                        isActive
                          ? "bg-background text-foreground border border-border"
                          : q.badgeColor || "bg-muted text-muted-foreground"
                      }`}
                    >
                      {q.count.toLocaleString()}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tier 2: Search, Filters & Action Tools */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1.5 px-2.5 py-1.5">
          {/* Universal Search Input + Filters Button */}
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <div className="relative flex-1 max-w-md min-w-[140px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                placeholder="Search leads by name, phone, school (/)..."
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                className="pl-8 pr-7 h-7 text-xs rounded-md bg-background border-border shadow-none focus-visible:ring-1"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <kbd className="hidden sm:inline-block absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono font-medium text-muted-foreground bg-muted px-1 py-0.5 leading-none rounded border border-border">
                  /
                </kbd>
              )}
            </div>

            {/* Filter Flyout Drawer Button with Active Badge */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onToggleFilterDrawer}
              className={`h-7 px-2.5 text-xs gap-1.5 rounded-md font-medium shadow-none cursor-pointer shrink-0 ${
                activeFiltersCount > 0 || filterDrawerOpen
                  ? "border-solid border-border bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300"
                  : "border-dashed border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/60"
              }`}
              title="Toggle Filter Panel (F)"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Filter</span>
              {activeFiltersCount > 0 && (
                <span className="inline-flex items-center justify-center h-4 px-1 text-[10px] min-w-4 rounded bg-blue-600 text-white font-semibold tabular-nums leading-none">
                  {activeFiltersCount}
                </span>
              )}
            </Button>

            {onToggleReassignedOnly && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onToggleReassignedOnly}
                className={`h-7 px-2.5 text-xs gap-1.5 rounded-md font-medium shadow-none cursor-pointer shrink-0 ${
                  reassignedOnly
                    ? "border-solid border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300"
                    : "border-dashed border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/60"
                }`}
                title="Show only leads reassigned from another caller"
              >
                <span>Reassigned</span>
              </Button>
            )}
          </div>

          {/* Action Tools & Dropdowns Row */}
          <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 flex-wrap">

            {/* Display Options: Density & Columns (Hidden on mobile < sm) */}
            <div className="hidden sm:inline-flex">
              <DropdownMenu>
            <DropdownMenuTrigger
              className="inline-flex items-center justify-center h-7 px-2.5 text-xs font-medium border border-border bg-background hover:bg-muted/60 rounded-md cursor-pointer gap-1.5 shadow-none"
            >
              <Columns className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="hidden md:inline">Display</span>
              <ChevronDown className="w-3 h-3 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 text-xs p-1.5 rounded-xl shadow-lg">
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground px-2 py-1">
                Row Density
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={onToggleDensity}
                className="gap-2 cursor-pointer text-xs rounded-md py-1.5 px-2"
              >
                {density === "compact" ? (
                  <Rows3 className="w-3.5 h-3.5 text-foreground" />
                ) : (
                  <LayoutList className="w-3.5 h-3.5 text-muted-foreground" />
                )}
                <span>Density: <strong className="capitalize">{density}</strong></span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-1" />
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground px-2 py-1">
                Core Columns
              </DropdownMenuLabel>
              <div className="space-y-0.5">
                {[
                  { key: "lead_code", label: "Code" },
                  { key: "name", label: "Student Name" },
                  { key: "phone", label: "Contact" },
                  { key: "status", label: "Stage" },
                  { key: "disposition", label: "Call Outcome" },
                  { key: "campaign", label: "Campaign" },
                  { key: "assigned_to", label: "Counselor" },
                ].map((col) => (
                  <DropdownMenuCheckboxItem
                    key={col.key}
                    checked={visibleColumns.includes(col.key)}
                    onCheckedChange={() => onToggleColumnVisibility(col.key)}
                    className="text-xs cursor-pointer rounded-md py-1 px-2"
                  >
                    {col.label}
                  </DropdownMenuCheckboxItem>
                ))}
              </div>
              {schemaMeta.length > 0 && (
                <>
                  <DropdownMenuSeparator className="my-1" />
                  <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground px-2 py-1">
                    Dynamic Fields
                  </DropdownMenuLabel>
                  <div className="max-h-44 overflow-y-auto space-y-0.5">
                    {schemaMeta.map((col) => (
                      <DropdownMenuCheckboxItem
                        key={col.key_name}
                        checked={visibleColumns.includes(col.key_name)}
                        onCheckedChange={() => onToggleColumnVisibility(col.key_name)}
                        className="text-xs cursor-pointer rounded-md py-1 px-2"
                      >
                        {col.display_label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </div>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Saved Views Dropdown (Hidden on mobile < sm) */}
        <div className="hidden sm:inline-flex">
        <DropdownMenu>
            <DropdownMenuTrigger
              className="inline-flex items-center justify-center h-7 px-2.5 text-xs font-medium border border-border bg-background hover:bg-muted/60 rounded-md cursor-pointer gap-1.5 shadow-none"
            >
              <Bookmark className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="hidden xl:inline">Views</span>
              <ChevronDown className="w-3 h-3 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 text-xs p-1.5 rounded-xl shadow-lg">
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground px-2 py-1">
                Saved Segments
              </DropdownMenuLabel>
              {savedViews.length === 0 ? (
                <div className="px-2 py-3 text-center text-[11px] text-muted-foreground">
                  No saved views yet.
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-0.5">
                  {savedViews.map((sv) => (
                    <div
                      key={sv.id}
                      className="flex items-center justify-between py-1 px-2 hover:bg-muted rounded-md group"
                    >
                      <button
                        onClick={() => onApplySavedView(sv)}
                        className="truncate flex-1 text-left font-medium text-xs hover:text-foreground cursor-pointer"
                      >
                        {sv.name}
                      </button>
                      <button
                        onClick={() => onDeleteSavedView(sv.id)}
                        className="text-muted-foreground hover:text-red-600 opacity-0 group-hover:opacity-100 p-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <DropdownMenuSeparator className="my-1" />
              <div className="p-1 space-y-1.5">
                <Input
                  placeholder="View name..."
                  value={newViewName}
                  onChange={(e) => setNewViewName(e.target.value)}
                  className="h-7 text-xs rounded-md border-border shadow-none"
                />
                <Button
                  size="sm"
                  className="w-full h-7 text-xs font-medium rounded-md bg-primary text-primary-foreground cursor-pointer shadow-none"
                  disabled={!newViewName.trim()}
                  onClick={() => {
                    onSaveCurrentView(newViewName.trim());
                    setNewViewName("");
                  }}
                >
                  <Plus className="w-3 h-3 mr-1" /> Save Active View
                </Button>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
          </div>

          {/* Admin Add Single Lead Button */}
          {onOpenAddLead && (
            <Button
              type="button"
              size="sm"
              onClick={onOpenAddLead}
              className="h-7 px-2.5 text-xs font-medium rounded-md cursor-pointer gap-1 shadow-none shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Lead</span>
            </Button>
          )}

          {/* Standalone Claim Fresh Leads Button */}
          {onClaimLeads && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onClaimLeads}
              disabled={claimingLeads}
              className="h-7 px-2.5 text-xs font-medium border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 rounded-md cursor-pointer gap-1.5 shadow-none shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{claimingLeads ? "Claiming..." : "Claim 25 Leads"}</span>
            </Button>
          )}
        </div>
      </div>
    </div>

      {/* Active Filters Pill Bar (renders only when filters or search are active) */}
      {(activeFiltersCount > 0 || search) && (
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted/30 border border-border text-xs animate-in fade-in duration-150">
          <span className="text-[11px] font-medium text-muted-foreground mr-1">Active:</span>

          {search && (
            <Badge
              variant="secondary"
              className="h-5 gap-1.5 pl-2 pr-1 rounded-md text-[11px] bg-background border border-border shadow-none font-normal"
            >
              <span>Search: &ldquo;{search}&rdquo;</span>
              <button
                onClick={() => onSearchChange("")}
                className="hover:text-red-600 p-0.5 rounded cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </Badge>
          )}

          {activeFilterEntries.map(([key, values]) => {
            const groupMeta = facets.find((f) => f.key_name === key);
            const label = groupMeta?.display_label || key;
            return values.map((val) => (
              <Badge
                key={`${key}-${val}`}
                variant="secondary"
                className="h-5 gap-1.5 pl-2 pr-1 rounded-md text-[11px] bg-background border border-border shadow-none font-normal"
              >
                <span className="text-muted-foreground">{label}:</span>
                <span className="font-medium text-foreground">{val}</span>
                <button
                  onClick={() => onFacetToggle(key, val)}
                  className="hover:text-red-600 p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            ));
          })}

          <Button
            variant="ghost"
            size="sm"
            onClick={onClearAllFilters}
            className="h-5 px-2 text-[11px] text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-md cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3 h-3 mr-1" />
            Clear all
          </Button>
        </div>
      )}
    </div>
  );
}
