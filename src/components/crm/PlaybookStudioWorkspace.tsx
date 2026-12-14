"use client";

import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Disposition, Campaign, DispositionCategory } from "@/types/crm";
import { DispositionSopRulesPanel } from "@/components/crm/DispositionSopRulesPanel";
import { ScoringEnginePanel } from "@/components/crm/ScoringEnginePanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PlaybookOutcomeModal } from "@/components/crm/PlaybookOutcomeModal";
import { VisualSalesFunnel } from "@/components/crm/VisualSalesFunnel";
import { getFunnelIcon } from "@/lib/utils/funnelTheme";
import { StatusDotBadge, type StatusDotTone } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";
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
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  LayoutGrid,
  List,
  Filter,
} from "lucide-react";

interface PlaybookStudioWorkspaceProps {
  onFilterByDisposition?: (dispositionName: string) => void;
}

function getBehaviorTone(behavior?: string): StatusDotTone {
  switch (behavior) {
    case "positive":
      return "positive";
    case "neutral":
      return "warning";
    case "unreachable":
      return "info";
    case "negative":
      return "danger";
    default:
      return "neutral";
  }
}

const STARTER_PLAYBOOKS = [
  {
    id: "b2b_sales",
    title: "B2B Sales",
    description: "End-to-end B2B pipeline: Closed won deals, booked demos, sent proposals, follow-ups, and opt-outs.",
    outcomes: [
      { name: "Closed Won", category: "positive", score: 100, requires_callback: 0, chips: ["Contract Signed", "Invoice Paid", "Onboarding Started"] },
      { name: "Demo Booked", category: "positive", score: 85, requires_callback: 1, chips: ["Discovery Completed", "Technical Demo", "Stakeholder Call"] },
      { name: "Proposal Sent", category: "neutral", score: 65, requires_callback: 1, chips: ["Pricing Review", "Legal / Procurement", "Awaiting Sign-off"] },
      { name: "Follow-up", category: "neutral", score: 35, requires_callback: 1, chips: ["Callback Requested", "Sent Case Study", "Evaluating Vendors"] },
      { name: "Not Interested", category: "negative", score: -30, requires_callback: 0, chips: ["No Budget", "Using Competitor", "Wrong Timing"] },
    ],
  },
  {
    id: "real_estate",
    title: "Real Estate",
    description: "Property sales pipeline: Bookings, site visits, price negotiations, callbacks, and lost leads.",
    outcomes: [
      { name: "Booking Confirmed", category: "positive", score: 100, requires_callback: 0, chips: ["Token Paid", "Unit Allotted", "Agreement Initiated"] },
      { name: "Site Visit Scheduled", category: "positive", score: 85, requires_callback: 1, chips: ["Weekend Visit", "Virtual Tour", "Family Viewing"] },
      { name: "Price Negotiation", category: "neutral", score: 60, requires_callback: 1, chips: ["Payment Plan", "Discount Requested", "Loan Pre-Approval"] },
      { name: "Callback", category: "neutral", score: 30, requires_callback: 1, chips: ["Busy Right Now", "Comparing Locations", "Evening Callback"] },
      { name: "Lost", category: "negative", score: -30, requires_callback: 0, chips: ["Budget Mismatch", "Location Issue", "Bought Elsewhere"] },
    ],
  },
  {
    id: "admissions",
    title: "Admissions",
    description: "Optional education admissions pack: Form submissions, campus visits, parent discussions, and fee inquiries.",
    outcomes: [
      { name: "Admission Form Submitted", category: "positive", score: 100, requires_callback: 0, chips: ["Registration Fee Paid", "Documents Verified", "Provisional Issued"] },
      { name: "Campus Visit Scheduled", category: "positive", score: 85, requires_callback: 1, chips: ["Weekend Tour", "Facility Inspection", "Counselor Meeting"] },
      { name: "Ready to Apply / High Intent", category: "positive", score: 75, requires_callback: 1, chips: ["Brochure Reviewed", "Portal Help", "Scholarship Inquiry"] },
      { name: "Family / Sponsor Consultation", category: "neutral", score: 35, requires_callback: 1, chips: ["Evening Callback", "Fee Review", "Guardian Call"] },
      { name: "Fee & Installment Inquiry", category: "neutral", score: 30, requires_callback: 1, chips: ["Education Loan", "Installment Plan", "Merit Waiver"] },
      { name: "Ringing - No Response", category: "unreachable", score: 5, requires_callback: 1, chips: ["Attempt 1", "Attempt 2", "Evening Retry"] },
      { name: "Not Interested / Opt-Out", category: "negative", score: -30, requires_callback: 0, chips: ["Location Too Far", "Program Mismatch", "Wrong Number"] },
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
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({});
  const [hasUserToggledStages, setHasUserToggledStages] = useState(false);

  const toggleStageExpanded = (catId: string, currentlyOpen: boolean) => {
    setHasUserToggledStages(true);
    setExpandedStages((prev) => ({ ...prev, [catId]: !currentlyOpen }));
  };

  const allStagesExpanded = useMemo(() => {
    const visible = categories.filter((c) => activeTrayFilter === "all" || activeTrayFilter === c.id);
    if (visible.length === 0) return false;
    return visible.every((c, idx) =>
      hasUserToggledStages ? Boolean(expandedStages[c.id]) : activeTrayFilter !== "all" || idx === 0
    );
  }, [categories, activeTrayFilter, expandedStages, hasUserToggledStages]);

  const handleToggleAllStages = () => {
    const nextOpen = !allStagesExpanded;
    const next: Record<string, boolean> = {};
    categories.forEach((c) => {
      next[c.id] = nextOpen;
    });
    setHasUserToggledStages(true);
    setExpandedStages(next);
  };

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDisposition, setSelectedDisposition] = useState<Disposition | null>(null);
  const [defaultModalCategory, setDefaultModalCategory] = useState<string | undefined>(undefined);

  // Template Loader State
  const [applyingTemplate, setApplyingTemplate] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Scoring Drawer State
  const [isScoringExpanded, setIsScoringExpanded] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [dispRes, catRes, campRes] = await Promise.all([
        fetch("/api/dispositions").then((r) => r.json()),
        fetch("/api/dispositions/categories").then((r) => r.json()).catch(() => null),
        fetch("/api/campaigns").then((r) => r.json()),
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
    } catch (err) {
      console.error("Failed to load playbook data:", err);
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
      <div className="bg-card border border-border rounded-lg px-3.5 py-2.5 shadow-none flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
              Call Outcomes &amp; Sales Funnel
            </h1>
            <Badge variant="outline" className="font-mono text-[11px] h-5 px-2 border-primary/30 text-primary bg-primary/5">
              {dispositions.length} Live
            </Badge>
            <span className="text-xs text-muted-foreground hidden xl:inline">
              Configure what contacts said, intent score, and automated next steps for any team or domain.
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
                  {pb.title}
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
              className="h-8 px-3 text-xs font-semibold gap-1.5 rounded-md bg-primary text-primary-foreground shadow-none hover:bg-primary/90 cursor-pointer"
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
              className="h-8 pl-8 text-xs rounded-md bg-muted/30 border-border"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-md bg-muted/50 border border-border">
              <button
                type="button"
                onClick={() => setActiveTrayFilter("all")}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out cursor-pointer inline-flex items-center gap-1.5 border ${
                  activeTrayFilter === "all"
                    ? "bg-background text-foreground shadow-none border-border"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>All</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">{dispositions.length}</span>
              </button>
              {categories.map((cat) => {
                const Icon = getFunnelIcon(cat.icon);
                const count = categoryCountMap[cat.id] || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveTrayFilter(cat.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out cursor-pointer inline-flex items-center gap-1.5 border ${
                      activeTrayFilter === cat.id
                        ? "bg-background text-foreground shadow-none border-border"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="w-3 h-3 text-muted-foreground" />
                    <span>{cat.label}</span>
                    <span className="font-mono text-[10px] opacity-80 tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center p-0.5 rounded-md bg-muted/50 border border-border">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === "grid" ? "bg-background text-foreground shadow-none" : "text-muted-foreground hover:text-foreground"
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
                  viewMode === "table" ? "bg-background text-foreground shadow-none" : "text-muted-foreground hover:text-foreground"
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
                  viewMode === "funnel" ? "bg-background text-foreground shadow-none" : "text-muted-foreground hover:text-foreground"
                }`}
                title="Visual Sales Funnel & Stage Customizer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Funnel</span>
              </button>
            </div>

            {viewMode === "grid" && categories.length > 1 && (
              <button
                type="button"
                onClick={handleToggleAllStages}
                className="h-7 px-2 rounded-md border border-border bg-card text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 inline-flex items-center gap-1 cursor-pointer transition-colors"
                title={allStagesExpanded ? "Collapse all stages" : "Expand all stages"}
              >
                <ChevronsUpDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{allStagesExpanded ? "Collapse" : "Expand all"}</span>
              </button>
            )}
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
        <div className="bg-card border border-border rounded-lg overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                  <th className="py-1.5 px-3 border-r border-border">Outcome Recipe</th>
                  <th className="py-1.5 px-3 border-r border-border">Stage / Tray</th>
                  <th className="py-1.5 px-3 border-r border-border text-right">
                    <span className="inline-flex items-center gap-1 justify-end">
                      <span>Score</span>
                      <InfoTip
                        label="Outcome Recipe Score"
                        formula="Lead Priority = Profile Weight + Outcome Score − Attempt Penalty"
                        description="Points (+pts) contributed by this disposition when a counselor logs a call outcome. Higher values push the lead up the priority queue; 90+ with a positive stage marks Converted."
                      />
                    </span>
                  </th>
                  <th className="py-1.5 px-3 border-r border-border">Automation</th>
                  <th className="py-1.5 px-3 border-r border-border">Sub-Reason Chips</th>
                  <th className="py-1.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {categories
                  .filter((c) => activeTrayFilter === "all" || activeTrayFilter === c.id)
                  .flatMap((cat) => {
                    const items = groupedDispositions[cat.id] || [];
                    return items.map((disp) => {
                      const chips = disp.sub_dispositions || [];
                      const score = disp.score ?? 50;
                      return (
                        <tr key={disp.id} className="hover:bg-muted/30 transition-colors group">
                          <td className="py-1.5 px-3 border-r border-border">
                            <div className="font-medium text-foreground">{disp.name}</div>
                            <div className="text-[11px] font-mono text-muted-foreground">{disp.code}</div>
                          </td>
                          <td className="py-1.5 px-3 border-r border-border">
                            <StatusDotBadge tone={getBehaviorTone(cat.behavior)} className="text-[11px]">
                              {cat.label}
                            </StatusDotBadge>
                          </td>
                          <td className="py-1.5 px-3 border-r border-border text-right font-mono font-medium tabular-nums text-foreground">
                            {score > 0 ? `+${score}` : score}
                          </td>
                          <td className="py-1.5 px-3 border-r border-border">
                            <div className="flex flex-wrap gap-1">
                              {disp.requires_callback === 1 && (
                                <StatusDotBadge tone="warning" className="text-[10px] py-0">
                                  Callback
                                </StatusDotBadge>
                              )}
                              {cat.behavior === "unreachable" && (
                                <StatusDotBadge tone="info" className="text-[10px] py-0">
                                  1-Tap Retry
                                </StatusDotBadge>
                              )}
                              {cat.behavior === "positive" && score >= 90 && (
                                <StatusDotBadge tone="positive" className="text-[10px] py-0">
                                  Converted
                                </StatusDotBadge>
                              )}
                              {disp.requires_callback !== 1 && cat.behavior !== "unreachable" && !(cat.behavior === "positive" && score >= 90) && (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-3 border-r border-border max-w-xs">
                            {chips.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {chips.slice(0, 3).map((c) => (
                                  <span key={c.id} className="text-[11px] px-1.5 py-0.5 rounded-md bg-muted text-foreground border border-border">
                                    {c.name}
                                  </span>
                                ))}
                                {chips.length > 3 && (
                                  <span className="text-[11px] text-muted-foreground self-center tabular-nums">+{chips.length - 3}</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground italic">None</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenEdit(disp)}
                                className="h-7 px-2 text-xs hover:bg-muted cursor-pointer"
                                title="Edit outcome"
                                aria-label="Edit outcome"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDelete(disp.id, disp.name)}
                                className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                                title="Delete outcome"
                                aria-label="Delete outcome"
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
        <div className="space-y-2">
          {categories
            .filter((c) => activeTrayFilter === "all" || activeTrayFilter === c.id)
            .map((cat, idx) => {
              const Icon = getFunnelIcon(cat.icon);
              const items = groupedDispositions[cat.id] || [];
              const isSearching = searchQuery.trim().length > 0;
              const isOpen = isSearching
                ? items.length > 0
                : hasUserToggledStages
                ? Boolean(expandedStages[cat.id])
                : activeTrayFilter !== "all" || idx === 0;
              const scores = items.map((d) => d.score ?? 0);
              const minScore = scores.length > 0 ? Math.min(...scores) : null;
              const maxScore = scores.length > 0 ? Math.max(...scores) : null;
              const scoreRange =
                minScore !== null && maxScore !== null
                  ? minScore === maxScore
                    ? `${maxScore > 0 ? "+" : ""}${maxScore}`
                    : `${minScore > 0 ? "+" : ""}${minScore} to ${maxScore > 0 ? "+" : ""}${maxScore}`
                  : null;

              return (
                <div key={cat.id} className="rounded-lg border border-border bg-card overflow-hidden">
                  {/* Smart Collapsible Stage Header */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleStageExpanded(cat.id, isOpen)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleStageExpanded(cat.id, isOpen);
                      }
                    }}
                    className="w-full h-10 px-3 flex items-center justify-between gap-3 hover:bg-muted/40 transition-colors cursor-pointer select-none"
                    aria-expanded={isOpen}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      )}
                      <span className="w-5 h-5 rounded-md flex items-center justify-center shrink-0 bg-muted text-muted-foreground border border-border">
                        <Icon className="w-3 h-3" />
                      </span>
                      <h3 className="text-[13px] font-semibold text-foreground whitespace-nowrap">
                        Stage {idx + 1} · {cat.label}
                      </h3>
                      {scoreRange && (
                        <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-muted/60 border border-border text-muted-foreground shrink-0">
                          <span>{scoreRange} pts</span>
                          <InfoTip
                            label="Stage Score Range"
                            description="Min-to-max outcome recipe points (+pts) configured across dispositions in this stage."
                          />
                        </span>
                      )}
                      {/* Collapsed Preview Pills OR Expanded Subtitle */}
                      {!isOpen && items.length > 0 ? (
                        <div className="hidden lg:flex items-center gap-1 min-w-0 overflow-hidden ml-1">
                          {items.slice(0, 3).map((d) => (
                            <span
                              key={d.id}
                              className="text-[11px] px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground border border-border/70 truncate max-w-[160px]"
                            >
                              {d.name}
                            </span>
                          ))}
                          {items.length > 3 && (
                            <span className="text-[11px] text-muted-foreground tabular-nums shrink-0 pl-0.5">
                              +{items.length - 3} more
                            </span>
                          )}
                        </div>
                      ) : cat.subtitle ? (
                        <span className="text-[11px] text-muted-foreground hidden sm:inline truncate">
                          {cat.subtitle}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleOpenCreate(cat.id)}
                        className="h-6 text-[11px] font-medium text-muted-foreground hover:text-foreground px-2 rounded-md hover:bg-muted cursor-pointer transition-colors"
                        title={`Add recipe to ${cat.label}`}
                      >
                        + Add
                      </button>
                      <StatusDotBadge tone={getBehaviorTone(cat.behavior)} className="text-[11px] h-5 px-1.5 font-mono tabular-nums">
                        {items.length}
                      </StatusDotBadge>
                    </div>
                  </div>

                  {/* Expanded Stage Body */}
                  {isOpen && (
                    <div className="border-t border-border bg-muted/15 p-2.5">
                      {items.length === 0 ? (
                        <div className="py-3 px-4 rounded-md border border-dashed border-border text-center text-xs text-muted-foreground bg-card">
                          No outcomes in this stage. Click &quot;+ Add&quot; to create one.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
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
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* LEAD SCORING & RANKING ENGINE (POWER-USER DRAWER) */}
      <div className="border border-border rounded-lg bg-card overflow-hidden shadow-none">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsScoringExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setIsScoringExpanded((prev) => !prev);
            }
          }}
          aria-expanded={isScoringExpanded}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-muted/30 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-muted text-muted-foreground border border-border flex items-center justify-center">
              <Sliders className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-xs font-bold text-foreground inline-flex items-center gap-1.5">
                <span>Lead Priority & Scoring Engine (Under the Hood)</span>
                <InfoTip
                  label="Lead Priority Scoring Engine"
                  formula="Score (0–100) = Primary/Academic Weight + Call Outcome Weight − Attempt Penalty"
                  description="Combines profile baseline completeness (Primary/Academic Weight) with disposition outcome points (Call Outcome Weight), minus Attempt Penalty per unanswered dial. Leads at or above the High-Intent Threshold are flagged as high priority."
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                How contact intent temperatures and profile baseline weights automatically rank your leads (0 - 100 points).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span>{isScoringExpanded ? "Hide Engine Settings" : "Configure Engine"}</span>
            {isScoringExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>

        {isScoringExpanded && (
          <div className="p-4 pt-3 border-t border-border/70 bg-muted/10">
            <ScoringEnginePanel
              campaigns={campaigns}
              onToast={(msg, type) => {
                if (type === "error") appToast.error(msg);
                else showToast(msg);
              }}
            />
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

function OutcomeCard({ disposition, behavior, onEdit, onDelete }: OutcomeCardProps) {
  const chips = disposition.sub_dispositions || [];
  const score = disposition.score ?? 50;
  const resolvedBehavior = behavior || disposition.category;
  const tone = getBehaviorTone(resolvedBehavior);

  return (
    <div
      className="rounded-md bg-card border border-border hover:border-foreground/25 transition-colors px-2.5 py-2 flex flex-col justify-between gap-1.5 h-full group"
    >
      {/* Row 1: Dot + 1-line truncated Title + Score + Hover Actions */}
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span
            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
              tone === "positive"
                ? "bg-emerald-500"
                : tone === "warning"
                ? "bg-amber-500"
                : tone === "info"
                ? "bg-blue-500"
                : tone === "danger"
                ? "bg-rose-500"
                : "bg-slate-400 dark:bg-slate-500"
            }`}
          />
          <div className="text-[13px] font-medium text-foreground leading-tight truncate" title={disposition.name}>
            {disposition.name}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <div className="hidden group-hover:flex items-center gap-0.5">
            <button
              type="button"
              onClick={onEdit}
              className="h-5 w-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              title="Edit outcome"
              aria-label="Edit outcome"
            >
              <Edit2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="h-5 w-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
              title="Delete outcome"
              aria-label="Delete outcome"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
          <span className="text-[11px] font-mono font-semibold h-5 px-1.5 rounded border border-border bg-muted/40 text-foreground tabular-nums inline-flex items-center">
            {score > 0 ? `+${score}` : score}
          </span>
        </div>
      </div>

      {/* Row 2: Single-line Code + Compact Automation Hint */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[10px] font-mono text-muted-foreground truncate" title={disposition.code}>
          {disposition.code}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {disposition.requires_callback === 1 && (
            <span className="text-[10px] px-1.5 py-0 rounded border border-border bg-muted/40 text-muted-foreground inline-flex items-center gap-0.5">
              <Clock className="w-2.5 h-2.5" />
              CB
            </span>
          )}
          {resolvedBehavior === "unreachable" && (
            <span className="text-[10px] px-1.5 py-0 rounded border border-border bg-muted/40 text-muted-foreground inline-flex items-center gap-0.5">
              <PhoneCall className="w-2.5 h-2.5" />
              Retry
            </span>
          )}
          {resolvedBehavior === "positive" && score >= 90 && (
            <span className="text-[10px] px-1.5 py-0 rounded border border-border bg-muted/40 text-muted-foreground inline-flex items-center gap-0.5">
              <CheckCircle2 className="w-2.5 h-2.5" />
              Won
            </span>
          )}
        </div>
      </div>

      {/* Row 3: Compact Single-Line Reason Chips */}
      <div className="flex items-center gap-1 pt-1 border-t border-border/60 min-h-[22px] overflow-hidden">
        {chips.length > 0 ? (
          <>
            {chips.slice(0, 2).map((c) => (
              <span
                key={c.id}
                className="text-[10px] px-1.5 py-0 rounded bg-muted/70 text-foreground border border-border/60 truncate max-w-[120px]"
                title={c.name}
              >
                {c.name}
              </span>
            ))}
            {chips.length > 2 && (
              <span
                className="text-[10px] font-medium text-muted-foreground tabular-nums shrink-0 pl-0.5"
                title={chips.slice(2).map((c) => c.name).join(", ")}
              >
                +{chips.length - 2}
              </span>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={onEdit}
            className="text-[10px] text-muted-foreground/70 hover:text-foreground cursor-pointer transition-colors"
          >
            + Add chips
          </button>
        )}
      </div>
    </div>
  );
}
