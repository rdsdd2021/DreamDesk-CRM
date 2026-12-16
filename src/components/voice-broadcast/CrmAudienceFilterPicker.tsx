"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CallFilterRule,
  CustomCallingRecency,
  FacetGroup,
  LeadsResponse,
  SchemaMeta,
  User,
} from "@/types/crm";
import { FilterSidebar } from "@/components/crm/FilterSidebar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertCircle,
  CheckCircle2,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";

export interface CrmAudienceFilterPickerProps {
  onEnroll: (filterParams: Record<string, unknown>, limit: number) => void | Promise<void>;
  enrolling?: boolean;
  defaultLimit?: number;
}

const CORE_FACET_KEYS = new Set([
  "status",
  "assigned_to",
  "campaign_id",
  "disposition_id",
  "calling_recency",
  "call_volume",
]);

export function CrmAudienceFilterPicker({
  onEnroll,
  enrolling = false,
  defaultLimit = 10000,
}: CrmAudienceFilterPickerProps) {
  const [schemaMeta, setSchemaMeta] = useState<SchemaMeta[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const [search, setSearch] = useState("");
  const [selectedFacets, setSelectedFacets] = useState<Record<string, string[]>>({});
  const [callRules, setCallRules] = useState<CallFilterRule[]>([]);
  const [customRecency, setCustomRecency] = useState<CustomCallingRecency | null>(null);
  const [enrollLimit, setEnrollLimit] = useState<number>(defaultLimit);

  const [facets, setFacets] = useState<FacetGroup[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  // Load schema & users once on mount
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/schema", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
      fetch("/api/users", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
    ]).then(([schemaData, usersData]) => {
      if (!active) return;
      if (Array.isArray(schemaData)) setSchemaMeta(schemaData);
      else if (Array.isArray(schemaData?.schema)) setSchemaMeta(schemaData.schema);

      if (Array.isArray(usersData)) setUsers(usersData);
      else if (Array.isArray(usersData?.users)) setUsers(usersData.users);
    });
    return () => {
      active = false;
    };
  }, []);

  // Debounced fetch of matching leads & facets (250ms)
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setFetchError(null);

      try {
        const params = new URLSearchParams({
          limit: "10",
          include_facets: "1",
        });

        const trimmedSearch = search.trim();
        if (trimmedSearch) {
          params.set("search", trimmedSearch);
        }

        Object.entries(selectedFacets).forEach(([key, values]) => {
          if (!values || values.length === 0) return;
          if (CORE_FACET_KEYS.has(key)) {
            params.set(key, values.join(","));
          } else {
            params.set(`facet_${key}`, values.join(","));
          }
        });

        if (callRules.length > 0) {
          params.set("call_rules", JSON.stringify(callRules));
        }
        if (customRecency) {
          params.set("custom_recency", JSON.stringify(customRecency));
        }

        const res = await fetch(`/api/leads?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || "Failed to fetch matching CRM leads");
        }

        const data: LeadsResponse = await res.json();
        setTotal(data.total ?? 0);
        setTotalCount(
          data.globalSummary?.totalLeads ??
            data.summary?.totalLeads ??
            data.total ??
            0
        );
        setFacets(data.facets || []);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "Failed to load CRM leads";
        setFetchError(msg);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [search, selectedFacets, callRules, customRecency]);

  const handleFacetToggle = useCallback((key: string, value: string) => {
    setSelectedFacets((prev) => {
      const current = prev[key] || [];
      const exists = current.includes(value);
      const next = exists ? current.filter((v) => v !== value) : [...current, value];
      if (next.length === 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return { ...prev, [key]: next };
    });
  }, []);

  const handleClearAllFilters = useCallback(() => {
    setSearch("");
    setSelectedFacets({});
    setCallRules([]);
    setCustomRecency(null);
  }, []);

  const filterParamsPayload = useMemo<Record<string, unknown>>(() => {
    const payload: Record<string, unknown> = {};
    const trimmedSearch = search.trim();
    if (trimmedSearch) payload.search = trimmedSearch;

    const dynamicFacets: Record<string, string[]> = {};
    Object.entries(selectedFacets).forEach(([key, values]) => {
      if (!values || values.length === 0) return;
      if (key === "calling_recency") {
        payload.calling_recency = values[0];
      } else if (CORE_FACET_KEYS.has(key)) {
        payload[key] = values;
      } else {
        dynamicFacets[key] = values;
      }
    });

    if (Object.keys(dynamicFacets).length > 0) {
      payload.facets = dynamicFacets;
    }
    if (callRules.length > 0) {
      payload.call_rules = callRules;
    }
    if (customRecency) {
      payload.custom_recency = customRecency;
    }

    return payload;
  }, [search, selectedFacets, callRules, customRecency]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    Object.values(selectedFacets).forEach((vals) => {
      count += vals.length;
    });
    count += callRules.length;
    if (customRecency) count += 1;
    if (search.trim()) count += 1;
    return count;
  }, [selectedFacets, callRules, customRecency, search]);

  const effectiveCount = Math.min(total, Math.max(1, enrollLimit));

  return (
    <div className="flex flex-col md:flex-row gap-3 items-stretch">
      {/* Left: 290px FilterSidebar (single scroll inside FilterSidebar, no nested double-scrollbars) */}
      <div className="w-full md:w-[290px] shrink-0 rounded-lg border border-border bg-card overflow-hidden h-[430px] flex flex-col">
        <FilterSidebar
          collapsed={false}
          onToggleCollapse={() => {}}
          facets={facets}
          selectedFacets={selectedFacets}
          onFacetToggle={handleFacetToggle}
          onClearAllFilters={handleClearAllFilters}
          schemaMeta={schemaMeta}
          totalFilteredCount={total}
          totalCount={totalCount}
          users={users}
          isMobileDrawer={true}
          callRules={callRules}
          onCallRulesChange={setCallRules}
          customRecency={customRecency}
          onCustomRecencyChange={setCustomRecency}
        />
      </div>

      {/* Right: Audience Summary Pane */}
      <div className="flex-1 min-w-0 rounded-lg border border-border bg-card p-4 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
            <div className="flex items-center gap-1.5">
              <Users className="w-4 h-4 text-muted-foreground" />
              <h4 className="text-xs font-semibold text-foreground">Audience Summary</h4>
            </div>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear all ({activeFilterCount})</span>
              </button>
            )}
          </div>

          {/* Search CRM Leads */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">
              Search CRM Leads
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, phone, email, or ID..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Live Matching-Count Banner */}
          {fetchError ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{fetchError}</span>
            </div>
          ) : total > 0 ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              <div className="flex items-center gap-2 min-w-0">
                {loading ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <span className="font-medium truncate tabular-nums">
                  {total.toLocaleString()} matching CRM {total === 1 ? "lead" : "leads"}
                </span>
              </div>
              {totalCount > 0 && total !== totalCount && (
                <span className="text-[11px] opacity-80 shrink-0 tabular-nums">
                  of {totalCount.toLocaleString()} total
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {loading ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="font-medium">
                {loading ? "Checking matching CRM leads..." : "No CRM leads match these filters"}
              </span>
            </div>
          )}

          {/* Active Filters Summary */}
          <div className="rounded-md border border-border bg-muted/20 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1 font-medium text-foreground">
                <Filter className="w-3 h-3 text-muted-foreground" />
                Active Filters
              </span>
              <span className="tabular-nums">
                {activeFilterCount === 0 ? "All CRM leads" : `${activeFilterCount} applied`}
              </span>
            </div>
            {activeFilterCount > 0 && (
              <div className="flex flex-wrap gap-1">
                {Object.entries(selectedFacets).map(([key, vals]) =>
                  vals.map((v) => (
                    <Badge
                      key={`${key}:${v}`}
                      variant="outline"
                      className="text-[10px] py-0 gap-1 bg-background"
                    >
                      <span className="text-muted-foreground">{key.replace(/_/g, " ")}:</span>
                      <span>{v}</span>
                    </Badge>
                  ))
                )}
                {callRules.length > 0 && (
                  <Badge variant="outline" className="text-[10px] py-0 bg-background">
                    {callRules.length} call rule{callRules.length > 1 ? "s" : ""}
                  </Badge>
                )}
                {customRecency && (
                  <Badge variant="outline" className="text-[10px] py-0 bg-background">
                    Custom recency
                  </Badge>
                )}
              </div>
            )}
          </div>

          {/* Max Enroll Cap */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2">
            <div>
              <label className="text-xs font-medium text-foreground block">
                Max Enroll Cap
              </label>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {total > 0
                  ? `Will enroll ${effectiveCount.toLocaleString()} of ${total.toLocaleString()} matched`
                  : "Maximum leads to queue from this selection"}
              </span>
            </div>
            <Input
              type="number"
              min={1}
              max={50000}
              value={enrollLimit}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setEnrollLimit(Number.isFinite(val) && val > 0 ? val : 10000);
              }}
              className="h-8 w-24 text-xs tabular-nums text-right"
            />
          </div>
        </div>

        {/* Unified Enroll Button */}
        <div className="pt-2 border-t border-border flex items-center justify-end">
          <Button
            type="button"
            size="sm"
            disabled={enrolling || loading || total === 0}
            onClick={() => onEnroll(filterParamsPayload, enrollLimit)}
            className="h-8 px-4 text-xs gap-1.5 cursor-pointer w-full sm:w-auto"
          >
            {enrolling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UserPlus className="w-3.5 h-3.5" />
            )}
            <span>
              Enroll {effectiveCount.toLocaleString()} Matching{" "}
              {effectiveCount === 1 ? "Lead" : "Leads"}
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}
