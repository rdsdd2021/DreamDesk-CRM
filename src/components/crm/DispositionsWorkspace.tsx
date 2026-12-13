"use client";

import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Disposition, Campaign, LeadScoringPolicyConfig } from "@/types/crm";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DispositionsManagerModal } from "@/components/crm/DispositionsManagerModal";
import { ScoringEnginePanel } from "@/components/crm/ScoringEnginePanel";
import {
  Tag,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  RefreshCw,
  Edit2,
  Trash2,
  Layers,
  ArrowRight,
  TrendingUp,
  Sparkles,
  Sliders,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

interface DispositionsWorkspaceProps {
  onFilterByDisposition?: (dispositionName: string) => void;
}

export function DispositionsWorkspace({
  onFilterByDisposition,
}: DispositionsWorkspaceProps) {
  const [dispositions, setDispositions] = useState<Disposition[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Lead Ranking & Scoring Policy Summary + Drawer State
  const [scoringSummary, setScoringSummary] = useState<Pick<
    LeadScoringPolicyConfig,
    "academic_weight" | "disposition_weight" | "high_intent_threshold"
  >>({
    academic_weight: 40,
    disposition_weight: 60,
    high_intent_threshold: 70,
  });
  const [isScoringPanelExpanded, setIsScoringPanelExpanded] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDisposition, setEditingDisposition] = useState<Disposition | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [dispRes, campRes, scoreRes] = await Promise.all([
        fetch("/api/dispositions").then((r) => r.json()),
        fetch("/api/campaigns").then((r) => r.json()),
        fetch("/api/dispositions/scoring-config").then((r) => r.json()).catch(() => null),
      ]);

      if (Array.isArray(dispRes)) setDispositions(dispRes);
      if (Array.isArray(campRes)) setCampaigns(campRes);
      if (scoreRes && scoreRes.config) setScoringSummary(scoreRes.config);
    } catch (err) {
      console.error("Failed to load dispositions data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Derived metrics
  const positiveCount = useMemo(
    () => dispositions.filter((d) => (d.score || 0) > 20).length,
    [dispositions]
  );

  const callbackCount = useMemo(
    () => dispositions.filter((d) => d.requires_callback).length,
    [dispositions]
  );

  const avgScore = useMemo(() => {
    if (dispositions.length === 0) return 0;
    const sum = dispositions.reduce((acc, d) => acc + (d.score || 0), 0);
    return Math.round(sum / dispositions.length);
  }, [dispositions]);

  // Unique categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    dispositions.forEach((d) => {
      if (d.category) set.add(d.category);
    });
    return Array.from(set);
  }, [dispositions]);

  // Filtered dispositions
  const filteredDispositions = useMemo(() => {
    return dispositions.filter((d) => {
      const matchSearch =
        searchQuery.trim() === "" ||
        d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (d.code && d.code.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (d.category && d.category.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchCategory = categoryFilter === "all" || d.category === categoryFilter;

      return matchSearch && matchCategory;
    });
  }, [dispositions, searchQuery, categoryFilter]);

  const handleDeleteDisposition = async (id: string, name: string) => {
    if (!await appConfirm(`Are you sure you want to delete disposition "${name}"?`)) return;
    try {
      const res = await fetch(`/api/dispositions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        loadData();
      } else {
        const err = await res.json();
        appToast.error("Failed to delete disposition: " + (err.error || "Unknown error"));
      }
    } catch (e: any) {
      appToast.error("Error: " + e.message);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
            <Tag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground tracking-tight flex items-center gap-2">
              <span>Call Dispositions &amp; Outcomes</span>
              <Badge variant="outline" className="text-[10px] font-mono border-rose-500/30 text-rose-600 bg-rose-500/5">
                {dispositions.length} Outcomes
              </Badge>
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Telecalling outcome tags, conversion scoring weights, and callback triggers.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={loading}
            className="h-8 text-xs gap-1.5"
            title="Refresh dispositions"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>

          <Button
            size="sm"
            onClick={() => {
              setEditingDisposition(null);
              setIsModalOpen(true);
            }}
            className="h-8 text-xs font-semibold gap-1.5 rounded-md shadow-none bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Manage Dispositions</span>
          </Button>
        </div>
      </div>

      {/* Unified 4-Stat Strip */}
      <div className="bg-card border border-border rounded-lg shadow-none grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border overflow-hidden">
        <div className="py-2 px-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Total Dispositions</div>
            <div className="text-lg font-bold tracking-tight text-foreground tabular-nums">{dispositions.length}</div>
          </div>
          <Tag className="w-4 h-4 text-primary shrink-0" />
        </div>

        <div className="py-2 px-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">High-Intent (&gt;20 pts)</div>
            <div className="text-lg font-bold tracking-tight text-emerald-600 tabular-nums">{positiveCount}</div>
          </div>
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
        </div>

        <div className="py-2 px-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Callback Triggers</div>
            <div className="text-lg font-bold tracking-tight text-amber-600 tabular-nums">{callbackCount}</div>
          </div>
          <Clock className="w-4 h-4 text-amber-500 shrink-0" />
        </div>

        <div className="py-2 px-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Avg Score Impact</div>
            <div className="text-lg font-bold tracking-tight text-foreground tabular-nums">
              {avgScore > 0 ? `+${avgScore}` : avgScore} pts
            </div>
          </div>
          <TrendingUp className="w-4 h-4 text-blue-500 shrink-0" />
        </div>
      </div>

      {/* Collapsible Lead Ranking & Composite Scoring Engine */}
      <div className="bg-card border border-border rounded-lg shadow-none overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsScoringPanelExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setIsScoringPanelExpanded((prev) => !prev);
            }
          }}
          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-muted/20 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            {isScoringPanelExpanded ? (
              <ChevronDown className="w-4 h-4 text-primary shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
            )}
            <Sliders className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="text-xs font-bold text-foreground">
              Lead Ranking &amp; Composite Scoring Algorithm
            </span>
            <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/30 text-emerald-600 bg-emerald-500/5">
              Acad {scoringSummary.academic_weight}% · Disp {scoringSummary.disposition_weight}% · Cutoff &ge;{scoringSummary.high_intent_threshold}
            </Badge>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <span>{isScoringPanelExpanded ? "Hide Engine" : "Configure Engine"}</span>
          </div>
        </div>

        {isScoringPanelExpanded && (
          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-border/60 bg-muted/10">
            <ScoringEnginePanel
              campaigns={campaigns}
              onConfigSaved={(cfg, meta) => {
                if (!meta?.campaignId) {
                  setScoringSummary(cfg);
                }
              }}
            />
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 bg-card p-2.5 rounded-lg border border-border shadow-none">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search disposition name, code, or category..."
            className="h-8 pl-8 text-xs rounded-md border-border bg-muted/30"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase mr-1">Category:</span>
          <button
            onClick={() => setCategoryFilter("all")}
            className={`h-7 px-2.5 text-xs rounded-md font-medium transition-colors border ${
              categoryFilter === "all"
                ? "bg-primary text-primary-foreground border-primary font-semibold shadow-none"
                : "bg-muted/40 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
            }`}
          >
            All ({dispositions.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`h-7 px-2.5 text-xs rounded-md font-medium capitalize transition-colors border ${
                categoryFilter === cat
                  ? "bg-primary text-primary-foreground border-primary font-semibold shadow-none"
                  : "bg-muted/40 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Dispositions Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead className="bg-muted/40 border-b border-border text-xs font-medium text-muted-foreground">
              <tr>
                <th className="py-1.5 px-3 border-r border-border text-left">Outcome Tag</th>
                <th className="py-1.5 px-3 border-r border-border text-left">Category</th>
                <th className="py-1.5 px-3 border-r border-border text-center">Score Weight</th>
                <th className="py-1.5 px-3 border-r border-border text-center">Callback Scheduled</th>
                <th className="py-1.5 px-3 border-r border-border text-left">Associated Campaigns</th>
                <th className="py-1.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredDispositions.map((d) => {
                const linkedCount = (d.linked_campaign_ids || []).length;
                return (
                  <tr key={d.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-1.5 px-3 border-r border-border">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: d.color || "#3b82f6" }}
                        />
                        <div>
                          <div className="font-medium text-foreground flex items-center gap-1.5">
                            <span>{d.name}</span>
                            {d.is_active === 0 && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1 text-muted-foreground">
                                Inactive
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            {d.code}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-1.5 px-3 border-r border-border">
                      <Badge variant="outline" className="text-[11px] capitalize font-medium border-border">
                        {d.category}
                      </Badge>
                    </td>

                    <td className="py-1.5 px-3 border-r border-border text-center font-mono font-medium tabular-nums">
                      <span
                        className={
                          d.score > 30
                            ? "text-emerald-600 font-semibold"
                            : d.score > 0
                            ? "text-blue-600 font-semibold"
                            : d.score < 0
                            ? "text-rose-600 font-semibold"
                            : "text-muted-foreground"
                        }
                      >
                        {d.score > 0 ? `+${d.score}` : d.score} pts
                      </span>
                    </td>

                    <td className="py-1.5 px-3 border-r border-border text-center">
                      {d.requires_callback ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                          <Clock className="w-2.5 h-2.5" />
                          <span>Yes</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/60">No</span>
                      )}
                    </td>

                    <td className="py-1.5 px-3 border-r border-border tabular-nums">
                      <span className="text-[12px] text-muted-foreground font-medium">
                        {linkedCount === 0 || linkedCount >= campaigns.length
                          ? `All ${campaigns.length} Campaigns`
                          : `${linkedCount} of ${campaigns.length} Campaigns`}
                      </span>
                    </td>

                    <td className="py-1.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {onFilterByDisposition && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onFilterByDisposition(d.name)}
                            className="h-7 text-xs text-primary hover:bg-primary/10 gap-1 font-medium"
                            title="Filter leads table with this disposition"
                          >
                            <Filter className="w-3 h-3" />
                            <span className="hidden md:inline">Filter Leads</span>
                          </Button>
                        )}

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingDisposition(d);
                            setIsModalOpen(true);
                          }}
                          className="h-7 text-xs gap-1 text-muted-foreground hover:text-foreground"
                          title="Edit disposition settings"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteDisposition(d.id, d.name)}
                          className="h-7 text-xs text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20"
                          title="Delete disposition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dispositions Manager Modal */}
      <DispositionsManagerModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingDisposition(null);
        }}
        dispositions={editingDisposition ? [editingDisposition] : dispositions}
        campaigns={campaigns}
        onDispositionsChange={() => {
          loadData();
        }}
      />
    </div>
  );
}
