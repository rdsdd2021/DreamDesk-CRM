"use client";

import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Disposition, Campaign, LeadScoringPolicyConfig } from "@/types/crm";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DispositionsManagerModal } from "@/components/crm/DispositionsManagerModal";
import {
  Tag,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Edit2,
  Trash2,
  Layers,
  ArrowRight,
  TrendingUp,
  Sparkles,
  Sliders,
  Save,
  Flame,
  Check,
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

  // Lead Ranking & Scoring Policy State
  const [scoringConfig, setScoringConfig] = useState<LeadScoringPolicyConfig>({
    academic_weight: 40,
    disposition_weight: 60,
    attempt_penalty: 5,
    high_intent_threshold: 70,
    auto_recalculate_on_call: true,
  });
  const [savingScoring, setSavingScoring] = useState(false);
  const [recalculatingBatch, setRecalculatingBatch] = useState(false);
  const [scoringMessage, setScoringMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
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
      if (scoreRes && scoreRes.config) setScoringConfig(scoreRes.config);
    } catch (err) {
      console.error("Failed to load dispositions data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSaveScoringConfig = async (recalculateAll = false) => {
    try {
      if (recalculateAll) setRecalculatingBatch(true);
      else setSavingScoring(true);
      setScoringMessage(null);

      const res = await fetch("/api/dispositions/scoring-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: scoringConfig,
          recalculateAll,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update scoring settings");

      if (data.config) setScoringConfig(data.config);

      if (recalculateAll && data.batchResult) {
        setScoringMessage({
          type: "success",
          text: `Success! Re-ranked ${data.batchResult.affectedCount.toLocaleString()} leads across database (Mean Score: ${data.batchResult.avgScore} pts).`,
        });
      } else {
        setScoringMessage({
          type: "success",
          text: "Scoring algorithm weights saved successfully!",
        });
      }
      setTimeout(() => setScoringMessage(null), 5000);
    } catch (err: any) {
      setScoringMessage({
        type: "error",
        text: err.message || "Failed to save scoring settings.",
      });
    } finally {
      setSavingScoring(false);
      setRecalculatingBatch(false);
    }
  };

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
            className="h-8 text-xs font-semibold gap-1.5 shadow-2xs bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Manage Dispositions</span>
          </Button>
        </div>
      </div>

      {/* Unified 4-Stat Strip */}
      <div className="bg-card border border-border/80 rounded-xl shadow-2xs grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border/70 overflow-hidden">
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
      <div className="bg-card border border-border/80 rounded-xl shadow-2xs overflow-hidden">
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
              Acad {scoringConfig.academic_weight}% · Disp {scoringConfig.disposition_weight}% · Cutoff &ge;{scoringConfig.high_intent_threshold}
            </Badge>
          </div>

          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="outline"
              disabled={recalculatingBatch || savingScoring}
              onClick={() => handleSaveScoringConfig(true)}
              className="h-7 text-[11px] font-semibold gap-1 border-border hover:bg-muted text-foreground cursor-pointer"
              title="Recalculate 0-100 priority score for all database leads"
            >
              <RefreshCw className={`w-3 h-3 ${recalculatingBatch ? "animate-spin text-primary" : "text-muted-foreground"}`} />
              <span>{recalculatingBatch ? "Re-ranking..." : "Recalculate All"}</span>
            </Button>
            {isScoringPanelExpanded && (
              <Button
                size="sm"
                disabled={savingScoring || recalculatingBatch}
                onClick={() => handleSaveScoringConfig(false)}
                className="h-7 text-[11px] font-semibold gap-1 shadow-2xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
              >
                <Save className="w-3 h-3" />
                <span>{savingScoring ? "Saving..." : "Save Weights"}</span>
              </Button>
            )}
          </div>
        </div>

        {isScoringPanelExpanded && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-border/60 space-y-3">
            {scoringMessage && (
              <div
                className={`p-2.5 rounded-lg text-xs flex items-center gap-2 ${
                  scoringMessage.type === "success"
                    ? "bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:text-emerald-300"
                    : "bg-rose-500/10 text-rose-700 border border-rose-500/20 dark:text-rose-300"
                }`}
              >
                {scoringMessage.type === "success" ? (
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{scoringMessage.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Weight 1: Academic Baseline */}
              <div className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Academic Baseline</span>
                  <span className="font-mono text-xs font-bold text-primary">{scoringConfig.academic_weight}%</span>
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight">
                  Weight given to school percentage or exam percentiles (JEE/NEET).
                </p>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={scoringConfig.academic_weight}
                  onChange={(e) => {
                    const acad = Number(e.target.value);
                    setScoringConfig((prev) => ({
                      ...prev,
                      academic_weight: acad,
                      disposition_weight: 100 - acad,
                    }));
                  }}
                  className="w-full accent-primary h-1.5 bg-muted rounded-lg cursor-pointer"
                />
              </div>

              {/* Weight 2: Disposition Engagement */}
              <div className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Disposition Points</span>
                  <span className="font-mono text-xs font-bold text-emerald-600">{scoringConfig.disposition_weight}%</span>
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight">
                  Weight derived from caller disposition point values below.
                </p>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={scoringConfig.disposition_weight}
                  onChange={(e) => {
                    const disp = Number(e.target.value);
                    setScoringConfig((prev) => ({
                      ...prev,
                      disposition_weight: disp,
                      academic_weight: 100 - disp,
                    }));
                  }}
                  className="w-full accent-emerald-500 h-1.5 bg-muted rounded-lg cursor-pointer"
                />
              </div>

              {/* Penalty: Dial Attempt Penalty */}
              <div className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Attempt Penalty</span>
                  <span className="font-mono text-xs font-bold text-rose-600">-{scoringConfig.attempt_penalty} pts</span>
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight">
                  Points subtracted for each failed / unreachable call attempt.
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={25}
                    value={scoringConfig.attempt_penalty}
                    onChange={(e) =>
                      setScoringConfig((prev) => ({ ...prev, attempt_penalty: Number(e.target.value) || 0 }))
                    }
                    className="h-7 text-xs font-mono font-bold bg-background"
                  />
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap">pts / attempt</span>
                </div>
              </div>

              {/* High Intent Threshold */}
              <div className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-500" />
                    <span>High Intent Cutoff</span>
                  </span>
                  <span className="font-mono text-xs font-bold text-amber-600">&ge; {scoringConfig.high_intent_threshold}</span>
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight">
                  Minimum score required to qualify for the High Intent Work Queue.
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={40}
                    max={95}
                    value={scoringConfig.high_intent_threshold}
                    onChange={(e) =>
                      setScoringConfig((prev) => ({ ...prev, high_intent_threshold: Number(e.target.value) || 70 }))
                    }
                    className="h-7 text-xs font-mono font-bold bg-background"
                  />
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap">min score</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 bg-card p-2.5 rounded-xl border border-border/80 shadow-2xs">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search disposition name, code, or category..."
            className="h-8 pl-8 text-xs bg-muted/30"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase mr-1">Category:</span>
          <button
            onClick={() => setCategoryFilter("all")}
            className={`px-2.5 py-1 text-xs rounded-md font-medium transition-all ${
              categoryFilter === "all"
                ? "bg-primary text-primary-foreground font-semibold shadow-2xs"
                : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted"
            }`}
          >
            All ({dispositions.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 text-xs rounded-md font-medium capitalize transition-all ${
                categoryFilter === cat
                  ? "bg-primary text-primary-foreground font-semibold shadow-2xs"
                  : "bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Dispositions Table */}
      <div className="bg-card border border-border/80 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 border-b border-border/80 text-muted-foreground font-semibold">
              <tr>
                <th className="py-2.5 px-4 text-left">Outcome Tag</th>
                <th className="py-2.5 px-3 text-left">Category</th>
                <th className="py-2.5 px-3 text-center">Score Weight</th>
                <th className="py-2.5 px-3 text-center">Callback Scheduled</th>
                <th className="py-2.5 px-3 text-left">Associated Campaigns</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredDispositions.map((d) => {
                const linkedCount = (d.linked_campaign_ids || []).length;
                return (
                  <tr key={d.id} className="hover:bg-muted/30 transition-colors h-12">
                    <td className="py-2 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 shadow-2xs"
                          style={{ backgroundColor: d.color || "#3b82f6" }}
                        />
                        <div>
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <span>{d.name}</span>
                            {d.is_active === 0 && (
                              <Badge variant="outline" className="text-[10px] py-0 px-1 text-muted-foreground">
                                Inactive
                              </Badge>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground">
                            {d.code}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2 px-3">
                      <Badge variant="outline" className="text-[10px] capitalize font-medium">
                        {d.category}
                      </Badge>
                    </td>

                    <td className="py-2 px-3 text-center font-mono font-bold">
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

                    <td className="py-2 px-3 text-center">
                      {d.requires_callback ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                          <Clock className="w-2.5 h-2.5" />
                          <span>Yes</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/60">No</span>
                      )}
                    </td>

                    <td className="py-2 px-3">
                      <span className="text-[11px] text-muted-foreground font-medium">
                        {linkedCount === 0 || linkedCount >= campaigns.length
                          ? `All ${campaigns.length} Campaigns`
                          : `${linkedCount} of ${campaigns.length} Campaigns`}
                      </span>
                    </td>

                    <td className="py-2 px-4 text-right">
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
