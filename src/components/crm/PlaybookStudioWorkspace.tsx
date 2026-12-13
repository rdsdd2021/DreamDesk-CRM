"use client";

import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Disposition, Campaign, LeadScoringPolicyConfig, DispositionCategory } from "@/types/crm";
import { DispositionSopRulesPanel } from "@/components/crm/DispositionSopRulesPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PlaybookOutcomeModal } from "@/components/crm/PlaybookOutcomeModal";
import { VisualSalesFunnel } from "@/components/crm/VisualSalesFunnel";
import { getFunnelColorClasses, getFunnelIcon } from "@/lib/utils/funnelTheme";
import {
  Sparkles,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  RefreshCw,
  Edit2,
  Trash2,
  PhoneCall,
  Sliders,
  BookOpen,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  Filter,
} from "lucide-react";

interface PlaybookStudioWorkspaceProps {
  onFilterByDisposition?: (dispositionName: string) => void;
}

const STARTER_PLAYBOOKS = [
  {
    id: "general_college",
    title: "🎓 Undergrad & College Admissions",
    description: "Standard admissions cycle: Campus visits, parent consultations, scholarship queries, and document verification.",
    outcomes: [
      { name: "🎓 Admission Form Submitted", category: "positive", score: 100, requires_callback: 0, chips: ["Registration Fee Paid", "Documents Verified", "Provisional Issued"] },
      { name: "🏛️ Campus Visit Scheduled", category: "positive", score: 85, requires_callback: 1, chips: ["Weekend Tour", "Hostel Inspection", "Dean Meeting"] },
      { name: "🔥 Ready to Apply / High Intent", category: "positive", score: 75, requires_callback: 1, chips: ["Prospectus Reviewed", "Online Portal Help", "Scholarship Test"] },
      { name: "👨‍👩‍👧 Discussing with Parents", category: "neutral", score: 35, requires_callback: 1, chips: ["Evening Callback", "Father Reviewing Fees", "Parent Consultation"] },
      { name: "💰 Fee & Installment Inquiry", category: "neutral", score: 30, requires_callback: 1, chips: ["Education Loan", "Installment Plan", "Merit Waiver"] },
      { name: "📝 Awaiting 12th / CUET Results", category: "neutral", score: 25, requires_callback: 1, chips: ["Results Expected Next Week", "Mark Sheet Pending"] },
      { name: "📳 Ringing - No Response", category: "unreachable", score: 5, requires_callback: 1, chips: ["Attempt 1", "Attempt 2", "Evening Retry"] },
      { name: "📵 Switched Off / Busy", category: "unreachable", score: 5, requires_callback: 1, chips: ["Network Issue", "In Coaching Class"] },
      { name: "🏫 Enrolled in Another College", category: "negative", score: -50, requires_callback: 0, chips: ["State University", "Private College", "Govt Seat"] },
      { name: "🚫 Not Interested / Opt-Out", category: "negative", score: -30, requires_callback: 0, chips: ["Location Too Far", "Stream Mismatch", "Wrong Number"] },
    ],
  },
  {
    id: "engineering_stem",
    title: "⚙️ Engineering & B.Tech Admissions",
    description: "Tailored for STEM: JEE Mains / Advanced ranks, branch selection (CSE, AI/ML, ECE), and hostel availability.",
    outcomes: [
      { name: "🎓 Seat Confirmed & Token Paid", category: "positive", score: 100, requires_callback: 0, chips: ["CSE Branch Allocated", "AI/ML Seat Locked", "Fee Receipt Sent"] },
      { name: "🔥 Branch Counseling Requested", category: "positive", score: 80, requires_callback: 1, chips: ["Comparing CSE vs ECE", "Core Branch Inquiry", "Faculty Interaction"] },
      { name: "📝 Awaiting JEE / State Exam Rank", category: "neutral", score: 35, requires_callback: 1, chips: ["Counseling Round 1", "Rank Within Cutoff"] },
      { name: "🏢 Hostel & Lab Facility Inquiry", category: "neutral", score: 30, requires_callback: 1, chips: ["Hostel Accommodation", "Placement Record", "Campus Tour"] },
      { name: "📳 Unreachable (Auto-Retry)", category: "unreachable", score: 5, requires_callback: 1, chips: ["In Coaching", "Call Cut"] },
      { name: "🏫 Opted for IIT / NIT / Govt College", category: "negative", score: -50, requires_callback: 0, chips: ["Got Govt Seat", "Taking Drop Year"] },
    ],
  },
  {
    id: "mba_management",
    title: "💼 MBA & Post-Graduate Admissions",
    description: "Designed for business schools: CAT/MAT/GMAT percentiles, GD/PI rounds, and executive financing.",
    outcomes: [
      { name: "🎓 GD/PI Cleared & Offer Accepted", category: "positive", score: 100, requires_callback: 0, chips: ["Offer Letter Sent", "Deposit Received"] },
      { name: "🔥 Interview / GD Scheduled", category: "positive", score: 85, requires_callback: 1, chips: ["Virtual PI", "Campus GD", "Portfolio Review"] },
      { name: "💼 Work Experience Discussion", category: "neutral", score: 40, requires_callback: 1, chips: ["2+ Years Exp", "Sponsorship Letter", "Evening Batch"] },
      { name: "💰 Corporate Loan & EMI Inquiry", category: "neutral", score: 30, requires_callback: 1, chips: ["Bank Partner Loan", "Tax Benefit Inquirer"] },
      { name: "📳 No Answer / Office Hours", category: "unreachable", score: 5, requires_callback: 1, chips: ["In Meeting", "Weekend Callback"] },
      { name: "❌ Dropped / Ineligible Score", category: "negative", score: -40, requires_callback: 0, chips: ["Below 50% Cutoff", "Job Promotion Instead"] },
    ],
  },
];

export function PlaybookStudioWorkspace({ onFilterByDisposition }: PlaybookStudioWorkspaceProps) {
  const [dispositions, setDispositions] = useState<Disposition[]>([]);
  const [categories, setCategories] = useState<DispositionCategory[]>([]);
  const [funnelLeadTotals, setFunnelLeadTotals] = useState<{ totalLeads: number; unloggedLeads: number }>({
    totalLeads: 0,
    unloggedLeads: 0,
  });
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTrayFilter, setActiveTrayFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "table" | "funnel">("grid");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDisposition, setSelectedDisposition] = useState<Disposition | null>(null);
  const [defaultModalCategory, setDefaultModalCategory] = useState<string | undefined>(undefined);

  // Template Loader State
  const [applyingTemplate, setApplyingTemplate] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Scoring Settings State
  const [scoringConfig, setScoringConfig] = useState<LeadScoringPolicyConfig>({
    academic_weight: 40,
    disposition_weight: 60,
    attempt_penalty: 5,
    high_intent_threshold: 70,
    auto_recalculate_on_call: true,
  });
  const [isScoringExpanded, setIsScoringExpanded] = useState(false);
  const [savingScoring, setSavingScoring] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [dispRes, catRes, campRes, scoreRes] = await Promise.all([
        fetch("/api/dispositions").then((r) => r.json()),
        fetch("/api/dispositions/categories").then((r) => r.json()).catch(() => null),
        fetch("/api/campaigns").then((r) => r.json()),
        fetch("/api/dispositions/scoring-config").then((r) => r.json()).catch(() => null),
      ]);

      if (Array.isArray(dispRes)) setDispositions(dispRes);
      if (catRes && Array.isArray(catRes.categories)) {
        setCategories(catRes.categories);
        setFunnelLeadTotals({
          totalLeads: catRes.totalLeads || 0,
          unloggedLeads: catRes.unloggedLeads || 0,
        });
      }
      if (Array.isArray(campRes)) setCampaigns(campRes);
      if (scoreRes && scoreRes.config) setScoringConfig(scoreRes.config);
    } catch (err) {
      console.error("Failed to load admissions playbook data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Group dispositions dynamically by configured categories
  const groupedDispositions = useMemo(() => {
    const groups: Record<string, Disposition[]> = {};
    categories.forEach((c) => {
      groups[c.id] = [];
    });

    dispositions.forEach((d) => {
      const matchSearch =
        searchQuery.trim() === "" ||
        d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (d.sub_dispositions && d.sub_dispositions.some((s) => s.name.toLowerCase().includes(searchQuery.toLowerCase())));

      if (!matchSearch) return;

      if (groups[d.category]) {
        groups[d.category].push(d);
      } else {
        const fallbackId = categories[0]?.id || "neutral";
        if (!groups[fallbackId]) groups[fallbackId] = [];
        groups[fallbackId].push(d);
      }
    });

    return groups;
  }, [dispositions, categories, searchQuery]);

  const categoryCountMap = useMemo(() => {
    const counts: Record<string, number> = {};
    dispositions.forEach((d) => {
      counts[d.category] = (counts[d.category] || 0) + 1;
    });
    return counts;
  }, [dispositions]);

  const handleOpenCreate = (catId?: string) => {
    setSelectedDisposition(null);
    setDefaultModalCategory(catId);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (disp: Disposition) => {
    setSelectedDisposition(disp);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string, name: string) => {
    if (!await appConfirm(`Are you sure you want to delete "${name}"? Callers will no longer see this outcome.`)) return;
    try {
      const res = await fetch(`/api/dispositions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast(`Deleted outcome recipe "${name}".`);
        loadData();
      } else {
        const err = await res.json();
        appToast.error("Failed to delete: " + (err.error || "Unknown error"));
      }
    } catch (e: any) {
      appToast.error("Error: " + e.message);
    }
  };

  // 1-Click Starter Playbook Loader
  const handleApplyStarterPlaybook = async (templateId: string) => {
    const template = STARTER_PLAYBOOKS.find((t) => t.id === templateId);
    if (!template) return;

    if (!await appConfirm(`Apply the "${template.title}" Playbook? This will register ${template.outcomes.length} curated human outcome recipes.`)) {
      return;
    }

    setApplyingTemplate(templateId);
    try {
      for (const outcome of template.outcomes) {
        const autoCode = outcome.name
          .replace(/[^\w\s]/gi, "")
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "_")
          .slice(0, 30);

        const res = await fetch("/api/dispositions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: outcome.name,
            code: autoCode,
            category: outcome.category,
            score: outcome.score,
            requires_callback: outcome.requires_callback,
            is_active: 1,
            linked_campaign_ids: campaigns.map((c) => c.id),
          }),
        });

        if (res.ok) {
          const created = await res.json();
          // Add sub-chips
          for (const chip of outcome.chips) {
            await fetch("/api/dispositions/sub", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                disposition_id: created.id,
                name: chip,
                score: outcome.score,
              }),
            }).catch(() => {});
          }
        }
      }

      showToast(`Successfully applied "${template.title}" Playbook!`);
      loadData();
    } catch (err: any) {
      appToast.error("Failed to apply playbook: " + err.message);
    } finally {
      setApplyingTemplate(null);
    }
  };

  const handleSaveScoringConfig = async (recalculateAll = false) => {
    setSavingScoring(true);
    try {
      const res = await fetch("/api/dispositions/scoring-config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: scoringConfig,
          recalculateAll,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update scoring");
      if (recalculateAll && data.batchResult) {
        showToast(`Re-ranked ${data.batchResult.affectedCount.toLocaleString()} student leads across database!`);
      } else {
        showToast("Scoring policy saved successfully!");
      }
    } catch (e: any) {
      appToast.error("Error: " + e.message);
    } finally {
      setSavingScoring(false);
    }
  };

  return (
    <div className="space-y-3.5 pb-8">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-3.5 py-2.5 rounded-xl bg-foreground text-background shadow-2xl text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* COMPACT STUDIO BAR: Title + Quick Starter Packs + Primary Actions */}
      <div className="bg-card border border-border/80 rounded-xl px-4 py-3 shadow-2xs flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
              Call Outcomes &amp; Action Recipes
            </h1>
            <Badge variant="outline" className="font-mono text-[11px] h-5 px-2 border-primary/30 text-primary bg-primary/5">
              {dispositions.length} Live
            </Badge>
            <span className="text-xs text-muted-foreground hidden xl:inline">
              Configure what the student said, intent score, and automated next steps.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="hidden md:flex items-center gap-1 mr-1 pr-2 border-r border-border/70">
              <span className="text-[11px] text-muted-foreground flex items-center gap-1 mr-0.5">
                <BookOpen className="w-3 h-3 text-primary" />
                Packs:
              </span>
              {STARTER_PLAYBOOKS.map((pb) => (
                <Button
                  key={pb.id}
                  size="sm"
                  variant="ghost"
                  disabled={Boolean(applyingTemplate)}
                  onClick={() => handleApplyStarterPlaybook(pb.id)}
                  className="h-7 px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  title={pb.description}
                >
                  {pb.title.split(" ")[0]} {pb.title.split(" ")[1]}
                </Button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={loadData}
              disabled={loading}
              className="h-8 px-2.5 text-xs gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>

            <Button
              size="sm"
              onClick={() => handleOpenCreate()}
              className="h-8 px-3 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground shadow-2xs hover:bg-primary/90 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Recipe</span>
            </Button>
          </div>
        </div>

        {/* UNIFIED SEARCH + CLICKABLE TRAY SUMMARY PILLS + VIEW TOGGLE */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pt-2 border-t border-border/60">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recipes, codes, or reason chips..."
              className="h-8 pl-8 text-xs bg-muted/30 border-border/70"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-muted/50 border border-border/70">
              <button
                type="button"
                onClick={() => setActiveTrayFilter("all")}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer inline-flex items-center gap-1.5 border ${
                  activeTrayFilter === "all"
                    ? "bg-background text-foreground shadow-2xs border-border/60"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>All</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">{dispositions.length}</span>
              </button>
              {categories.map((cat) => {
                const Icon = getFunnelIcon(cat.icon);
                const styles = getFunnelColorClasses(cat.color);
                const count = categoryCountMap[cat.id] || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveTrayFilter(cat.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer inline-flex items-center gap-1.5 border ${
                      activeTrayFilter === cat.id
                        ? `${styles.activeTab} border-border/60`
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className={`w-3 h-3 ${styles.iconText}`} />
                    <span>{cat.label}</span>
                    <span className="font-mono text-[10px] opacity-80 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-muted/50 border border-border/70">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === "grid" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"
                }`}
                title="Compact grid view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === "table" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"
                }`}
                title="Dense table view"
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("funnel")}
                className={`h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === "funnel" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"
                }`}
                title="Visual Sales Funnel & Stage Customizer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Funnel</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* DYNAMIC REACTION TRAYS (FUNNEL, DENSE TABLE, OR COMPACT GRID) */}
      {viewMode === "funnel" ? (
        <VisualSalesFunnel
          categories={categories}
          dispositions={dispositions}
          totalLeads={funnelLeadTotals.totalLeads}
          unloggedLeads={funnelLeadTotals.unloggedLeads}
          editable
          onCategoriesChanged={loadData}
          onEditRecipe={handleOpenEdit}
          onCreateRecipeForCategory={(catId) => handleOpenCreate(catId)}
        />
      ) : viewMode === "table" ? (
        <div className="bg-card border border-border/80 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                  <th className="py-2 px-3">Outcome Recipe</th>
                  <th className="py-2 px-3">Stage / Tray</th>
                  <th className="py-2 px-3 text-right">Score</th>
                  <th className="py-2 px-3">Automation</th>
                  <th className="py-2 px-3">Sub-Reason Chips</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {categories
                  .filter((c) => activeTrayFilter === "all" || activeTrayFilter === c.id)
                  .flatMap((cat) => {
                    const styles = getFunnelColorClasses(cat.color);
                    const items = groupedDispositions[cat.id] || [];
                    return items.map((disp) => {
                      const chips = disp.sub_dispositions || [];
                      const score = disp.score ?? 50;
                      return (
                        <tr key={disp.id} className="hover:bg-muted/30 transition-colors group">
                          <td className="py-2 px-3">
                            <div className="font-semibold text-foreground">{disp.name}</div>
                            <div className="text-[10px] font-mono text-muted-foreground">{disp.code}</div>
                          </td>
                          <td className="py-2 px-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${styles.badge}`}>
                              {cat.label}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                            <span style={{ color: disp.color || "#3b82f6" }}>
                              {score > 0 ? `+${score}` : score}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex flex-wrap gap-1">
                              {disp.requires_callback === 1 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium">
                                  Callback
                                </span>
                              )}
                              {cat.behavior === "unreachable" && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-400 font-medium">
                                  1-Tap Retry
                                </span>
                              )}
                              {cat.behavior === "positive" && score >= 90 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-medium">
                                  Admitted
                                </span>
                              )}
                              {disp.requires_callback !== 1 && cat.behavior !== "unreachable" && !(cat.behavior === "positive" && score >= 90) && (
                                <span className="text-[10px] text-muted-foreground">—</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 max-w-xs">
                            {chips.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {chips.slice(0, 3).map((c) => (
                                  <span key={c.id} className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-foreground border border-border/60">
                                    {c.name}
                                  </span>
                                ))}
                                {chips.length > 3 && (
                                  <span className="text-[10px] text-muted-foreground self-center">+{chips.length - 3}</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] text-muted-foreground italic">None</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenEdit(disp)}
                                className="h-7 px-2 text-xs hover:bg-muted cursor-pointer"
                                title="Edit outcome"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDelete(disp.id, disp.name)}
                                className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                                title="Delete outcome"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {categories
            .filter((c) => activeTrayFilter === "all" || activeTrayFilter === c.id)
            .map((cat, idx) => {
              const Icon = getFunnelIcon(cat.icon);
              const styles = getFunnelColorClasses(cat.color);
              const items = groupedDispositions[cat.id] || [];
              return (
                <div key={cat.id} className="space-y-2">
                  <div className={`flex items-center justify-between border-b ${styles.borderBottom} pb-1.5`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${styles.iconBg}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <h3 className="text-xs font-bold text-foreground truncate">
                        Stage {idx + 1} · {cat.label}
                      </h3>
                      {cat.subtitle && (
                        <span className="text-[11px] text-muted-foreground hidden sm:inline truncate">
                          — {cat.subtitle}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenCreate(cat.id)}
                        className="text-[10px] font-medium text-muted-foreground hover:text-primary px-1.5 py-0.5 rounded hover:bg-muted cursor-pointer"
                        title={`Add recipe to ${cat.label}`}
                      >
                        + Add
                      </button>
                      <Badge variant="outline" className={`text-[10px] h-5 px-1.5 font-mono ${styles.badge}`}>
                        {items.length}
                      </Badge>
                    </div>
                  </div>

                  {items.length === 0 ? (
                    <div className="py-3 px-4 rounded-lg border border-dashed border-border/80 text-center text-xs text-muted-foreground">
                      No outcomes in this stage. Click &quot;+ Add&quot; to create one.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                      {items.map((disp) => (
                        <OutcomeCard
                          key={disp.id}
                          disposition={disp}
                          behavior={cat.behavior}
                          onEdit={() => handleOpenEdit(disp)}
                          onDelete={() => handleDelete(disp.id, disp.name)}
                          trayColor={cat.color}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* LEAD SCORING & RANKING ENGINE (POWER-USER DRAWER) */}
      <div className="border border-border/80 rounded-2xl bg-card overflow-hidden">
        <button
          type="button"
          onClick={() => setIsScoringExpanded((prev) => !prev)}
          className="w-full p-4 flex items-center justify-between text-left hover:bg-muted/30 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-foreground">
                Lead Priority & Scoring Engine (Under the Hood)
              </div>
              <p className="text-[11px] text-muted-foreground">
                How student intent temperatures and academic weights automatically rank your 112,500+ leads (0 - 100 points).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span>{isScoringExpanded ? "Hide Engine Settings" : "Configure Engine"}</span>
            {isScoringExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {isScoringExpanded && (
          <div className="p-5 pt-2 border-t border-border/70 space-y-4 bg-muted/10">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl border bg-card space-y-1.5">
                <label className="font-semibold text-foreground">Academic Intent Weight</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={scoringConfig.academic_weight}
                    onChange={(e) => setScoringConfig({ ...scoringConfig, academic_weight: Number(e.target.value) })}
                    className="h-8 text-xs font-mono font-bold"
                  />
                  <span className="text-muted-foreground font-mono">%</span>
                </div>
                <p className="text-[10px] text-muted-foreground">Weights 12th/Entrance test marks</p>
              </div>

              <div className="p-3 rounded-xl border bg-card space-y-1.5">
                <label className="font-semibold text-foreground">Call Outcome Weight</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={scoringConfig.disposition_weight}
                    onChange={(e) => setScoringConfig({ ...scoringConfig, disposition_weight: Number(e.target.value) })}
                    className="h-8 text-xs font-mono font-bold"
                  />
                  <span className="text-muted-foreground font-mono">%</span>
                </div>
                <p className="text-[10px] text-muted-foreground">Weights counselor interaction results</p>
              </div>

              <div className="p-3 rounded-xl border bg-card space-y-1.5">
                <label className="font-semibold text-foreground">High-Intent Threshold</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={scoringConfig.high_intent_threshold}
                    onChange={(e) => setScoringConfig({ ...scoringConfig, high_intent_threshold: Number(e.target.value) })}
                    className="h-8 text-xs font-mono font-bold"
                  />
                  <span className="text-muted-foreground font-mono">pts</span>
                </div>
                <p className="text-[10px] text-muted-foreground">Leads above this score get VIP priority</p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-muted-foreground">
                Recalculating triggers a fast batch update on all leads.
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleSaveScoringConfig(false)}
                  disabled={savingScoring}
                  className="h-8 text-xs font-semibold"
                >
                  Save Policy
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleSaveScoringConfig(true)}
                  disabled={savingScoring}
                  className="h-8 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Save & Re-rank All Leads</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* DISPOSITION -> SOP AUTOMATION RULES */}
      <DispositionSopRulesPanel dispositions={dispositions} />

      {/* RECIPE BUILDER MODAL */}
      <PlaybookOutcomeModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        disposition={selectedDisposition}
        campaigns={campaigns}
        categories={categories}
        defaultCategory={defaultModalCategory}
        onSaved={() => {
          showToast(selectedDisposition ? "Outcome recipe updated!" : "New outcome recipe created!");
          loadData();
        }}
      />
    </div>
  );
}

// Visual Outcome Recipe Card Component
interface OutcomeCardProps {
  disposition: Disposition;
  behavior?: string;
  onEdit: () => void;
  onDelete: () => void;
  trayColor: string;
}

function OutcomeCard({ disposition, behavior, onEdit, onDelete, trayColor }: OutcomeCardProps) {
  const chips = disposition.sub_dispositions || [];
  const score = disposition.score ?? 50;
  const styles = getFunnelColorClasses(trayColor);
  const resolvedBehavior = behavior || disposition.category;

  return (
    <div
      className={`rounded-lg bg-card border border-border/80 border-l-2 ${styles.borderLeft} hover:border-primary/40 shadow-2xs transition-colors px-3 py-2 flex flex-col justify-between gap-1.5 group`}
    >
      {/* Top line: Title + Score + Compact Actions */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-foreground leading-tight truncate" title={disposition.name}>
            {disposition.name}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <span className="text-[10px] font-mono text-muted-foreground">
              {disposition.code}
            </span>
            {disposition.requires_callback === 1 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium">
                <Clock className="w-2.5 h-2.5" />
                Callback
              </span>
            )}
            {resolvedBehavior === "unreachable" && (
              <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0 rounded bg-blue-500/10 text-blue-700 dark:text-blue-400 font-medium">
                <PhoneCall className="w-2.5 h-2.5" />
                1-Tap Retry
              </span>
            )}
            {resolvedBehavior === "positive" && score >= 90 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-2.5 h-2.5" />
                Admitted
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Badge
            variant="outline"
            className="text-[10px] font-mono font-bold h-5 px-1.5 tabular-nums"
            style={{ borderColor: disposition.color || "#3b82f6", color: disposition.color || "#3b82f6" }}
          >
            {score > 0 ? `+${score}` : score}
          </Badge>
          <button
            type="button"
            onClick={onEdit}
            className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            title="Edit outcome"
          >
            <Edit2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
            title="Delete outcome"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Bottom line: Reason Chips (1 tight row) */}
      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border/50">
          {chips.slice(0, 2).map((c) => (
            <span
              key={c.id}
              className="text-[10px] px-1.5 py-0.5 rounded bg-muted/80 text-foreground border border-border/60 font-medium truncate max-w-[140px]"
              title={c.name}
            >
              {c.name}
            </span>
          ))}
          {chips.length > 2 && (
            <span
              className="text-[10px] font-medium text-muted-foreground px-1"
              title={chips.slice(2).map((c) => c.name).join(", ")}
            >
              +{chips.length - 2}
            </span>
          )}
        </div>
      ) : (
        <div className="text-[10px] text-muted-foreground/70 italic pt-1 border-t border-border/40">
          No sub-reason chips
        </div>
      )}
    </div>
  );
}
