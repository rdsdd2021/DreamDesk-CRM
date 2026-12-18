"use client";

import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Disposition,
  Campaign,
  DispositionCategory,
  DispositionCategoryBehavior,
  DispositionSopRule,
} from "@/types/crm";
import { DispositionSopRulesPanel } from "@/components/crm/DispositionSopRulesPanel";
import { ScoringEnginePanel } from "@/components/crm/ScoringEnginePanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { PlaybookOutcomeModal } from "@/components/crm/PlaybookOutcomeModal";
import {
  FUNNEL_COLOR_OPTIONS,
  FUNNEL_ICON_OPTIONS,
  getFunnelColorClasses,
  getFunnelIcon,
} from "@/lib/utils/funnelTheme";
import { StatusDotBadge, type StatusDotTone } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";
import {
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
  ArrowUp,
  ArrowDown,
  ArrowRight,
  GitBranch,
  Layers,
  Zap,
  XCircle,
  Link2,
  Megaphone,
} from "lucide-react";

interface PlaybookStudioWorkspaceProps {
  onFilterByDisposition?: (dispositionName: string) => void;
}

type StudioTab = "pipeline" | "scoring" | "automations";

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

const BEHAVIOR_LABELS: Record<DispositionCategoryBehavior, string> = {
  positive: "Progressing (Positive)",
  neutral: "Follow-up (Neutral)",
  unreachable: "Unreachable (Auto-Retry)",
  negative: "Exit Bucket (Negative / Lost)",
};

const STARTER_PLAYBOOKS = [
  {
    id: "b2b_sales",
    title: "B2B Sales & SaaS",
    description: "Discovery, Demo Booked, Proposal Sent, Won & Churned.",
    outcomes: [
      { name: "🔥 Discovery Qualified", category: "positive" as const, score: 80, requires_callback: 1, chips: ["Budget Approved", "Decision Maker", "Timeline < 30d"] },
      { name: "📅 Demo Scheduled", category: "positive" as const, score: 90, requires_callback: 1, chips: ["Calendar Invite Sent", "Technical Team Joining"] },
      { name: "📄 Proposal Sent", category: "positive" as const, score: 95, requires_callback: 1, chips: ["Contract Reviewing", "Legal Check"] },
      { name: "⏳ Follow-up Requested", category: "neutral" as const, score: 45, requires_callback: 1, chips: ["Call Next Week", "Send Case Study"] },
      { name: "📵 No Answer / Voicemail", category: "unreachable" as const, score: 5, requires_callback: 1, chips: ["Left Voicemail", "Busy"] },
      { name: "🛑 Closed Lost", category: "negative" as const, score: -30, requires_callback: 0, chips: ["No Budget", "Chose Competitor", "Bad Timing"] },
    ],
  },
  {
    id: "real_estate",
    title: "Real Estate & Brokerage",
    description: "Site Visit Booked, Token Paid, Loan Processing & Not Interested.",
    outcomes: [
      { name: "🏠 Site Visit Booked", category: "positive" as const, score: 85, requires_callback: 1, chips: ["Weekend Visit", "Family Accompanying", "Pick-up Requested"] },
      { name: "💰 Token / Booking Paid", category: "positive" as const, score: 100, requires_callback: 0, chips: ["Unit Locked", "Cheque Collected"] },
      { name: "🏦 Home Loan Check", category: "neutral" as const, score: 55, requires_callback: 1, chips: ["Checking Eligibility", "Sending Floor Plan"] },
      { name: "📵 Ringing - No Answer", category: "unreachable" as const, score: 10, requires_callback: 1, chips: ["Busy on Call", "Evening Callback"] },
      { name: "🚫 Dropped / Budget Mismatch", category: "negative" as const, score: -25, requires_callback: 0, chips: ["Location Issue", "Bought Elsewhere"] },
    ],
  },
  {
    id: "admissions",
    title: "Education & Admissions",
    description: "Campus Visit, Fee Consultation, Enrolled & Parent Discussion.",
    outcomes: [
      { name: "🔥 Interested in Admission", category: "positive" as const, score: 80, requires_callback: 1, chips: ["Campus Visit", "Fee Structure", "Hostel Query"] },
      { name: "🎓 Enrolled / Fee Paid", category: "positive" as const, score: 100, requires_callback: 0, chips: ["Seat Locked", "Docs Verified"] },
      { name: "👨‍👩‍👧 Discussing with Parents", category: "neutral" as const, score: 45, requires_callback: 1, chips: ["Father Reviewing", "Evening Callback"] },
      { name: "📵 No Answer", category: "unreachable" as const, score: 5, requires_callback: 1, chips: ["Switched Off", "Busy"] },
      { name: "🛑 Not Interested", category: "negative" as const, score: -30, requires_callback: 0, chips: ["Joined Other College", "High Fees"] },
    ],
  },
];

export function PlaybookStudioWorkspace({ onFilterByDisposition: _onFilterByDisposition }: PlaybookStudioWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>("pipeline");
  const [dispositions, setDispositions] = useState<Disposition[]>([]);
  const [categories, setCategories] = useState<DispositionCategory[]>([]);
  const [sopRules, setSopRules] = useState<DispositionSopRule[]>([]);
  const [funnelLeadTotals, setFunnelLeadTotals] = useState<{ totalLeads: number; unloggedLeads: number }>({
    totalLeads: 0,
    unloggedLeads: 0,
  });
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStageId, setSelectedStageId] = useState<string>("all");

  // Outcome Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDisposition, setSelectedDisposition] = useState<Disposition | null>(null);
  const [defaultModalCategory, setDefaultModalCategory] = useState<string | undefined>(undefined);

  // Stage Modal State
  const [isStageModalOpen, setIsStageModalOpen] = useState(false);
  const [editingStage, setEditingStage] = useState<DispositionCategory | null>(null);
  const [stageLabel, setStageLabel] = useState("");
  const [stageSubtitle, setStageSubtitle] = useState("");
  const [stageBehavior, setStageBehavior] = useState<DispositionCategoryBehavior>("positive");
  const [stageColor, setStageColor] = useState("emerald");
  const [stageIcon, setStageIcon] = useState("flame");
  const [stageIsFunnel, setStageIsFunnel] = useState(true);
  const [stageTargetStatus, setStageTargetStatus] = useState("");
  const [savingStage, setSavingStage] = useState(false);

  // Starter Packs Popover State
  const [showPacksMenu, setShowPacksMenu] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const packsMenuRef = useRef<HTMLDivElement>(null);

  // Campaign Funnel Linking Modal State
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkCampaignId, setLinkCampaignId] = useState<string>("");
  const [linkedStageIds, setLinkedStageIds] = useState<string[]>([]);
  const [loadingLinkedStages, setLoadingLinkedStages] = useState(false);
  const [savingLinkedStages, setSavingLinkedStages] = useState(false);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (packsMenuRef.current && !packsMenuRef.current.contains(e.target as Node)) {
        setShowPacksMenu(false);
      }
    }
    if (showPacksMenu) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showPacksMenu]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [dispRes, catRes, campRes, sopRes] = await Promise.all([
        fetch("/api/dispositions").then((r) => r.json()),
        fetch("/api/dispositions/categories").then((r) => r.json()).catch(() => null),
        fetch("/api/campaigns").then((r) => r.json()),
        fetch("/api/dispositions/sop-rules", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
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
      if (sopRes && Array.isArray(sopRes.rules)) setSopRules(sopRes.rules);
    } catch (err) {
      console.error("Failed to load playbook data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fetchCampaignFunnelStages = useCallback(async (campaignId: string) => {
    if (!campaignId) {
      setLinkedStageIds([]);
      return;
    }
    setLoadingLinkedStages(true);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/funnel-stages`);
      if (res.ok) {
        const data = await res.json();
        setLinkedStageIds(Array.isArray(data?.stage_ids) ? data.stage_ids : []);
      } else {
        setLinkedStageIds([]);
      }
    } catch {
      setLinkedStageIds([]);
    } finally {
      setLoadingLinkedStages(false);
    }
  }, []);

  const openCampaignLinkModal = () => {
    const initialId = linkCampaignId || campaigns[0]?.id || "";
    setLinkCampaignId(initialId);
    setIsLinkModalOpen(true);
    if (initialId) {
      fetchCampaignFunnelStages(initialId);
    }
  };

  const handleToggleLinkedStage = (stageId: string) => {
    setLinkedStageIds((prev) =>
      prev.includes(stageId) ? prev.filter((id) => id !== stageId) : [...prev, stageId]
    );
  };

  const handleMoveLinkedStage = (stageId: string, dir: -1 | 1) => {
    setLinkedStageIds((prev) => {
      const idx = prev.indexOf(stageId);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSaveCampaignFunnelStages = async () => {
    if (!linkCampaignId) return;
    setSavingLinkedStages(true);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(linkCampaignId)}/funnel-stages`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage_ids: linkedStageIds }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Failed to save campaign funnel stages");
      }
      appToast.success("Campaign funnel stages updated");
      setIsLinkModalOpen(false);
    } catch (err: any) {
      appToast.error(err?.message || "Failed to save campaign funnel stages");
    } finally {
      setSavingLinkedStages(false);
    }
  };

  // Default to first stage once loaded if "all" wasn't explicitly chosen and stages exist
  const funnelStages = useMemo(
    () => categories.filter((c) => c.is_funnel_stage === 1),
    [categories]
  );
  const exitBuckets = useMemo(
    () => categories.filter((c) => c.is_funnel_stage !== 1),
    [categories]
  );

  const categoryMap = useMemo(() => {
    const map: Record<string, DispositionCategory> = {};
    categories.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [categories]);

  const categoryCountMap = useMemo(() => {
    const counts: Record<string, number> = {};
    dispositions.forEach((d) => {
      counts[d.category] = (counts[d.category] || 0) + 1;
    });
    return counts;
  }, [dispositions]);

  const sopCountByDisposition = useMemo(() => {
    const counts: Record<string, number> = {};
    sopRules.forEach((r) => {
      if (r.is_active !== false && r.disposition_id) {
        counts[r.disposition_id] = (counts[r.disposition_id] || 0) + 1;
      }
    });
    return counts;
  }, [sopRules]);

  const activeStage = selectedStageId === "all" ? null : categoryMap[selectedStageId] || null;

  const visibleDispositions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dispositions.filter((d) => {
      const stageMatch = selectedStageId === "all" || d.category === selectedStageId;
      if (!stageMatch) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.sub_dispositions && d.sub_dispositions.some((s) => s.name.toLowerCase().includes(q)))
      );
    });
  }, [dispositions, selectedStageId, searchQuery]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Outcome CRUD
  const handleOpenCreate = (catId?: string) => {
    setSelectedDisposition(null);
    setDefaultModalCategory(catId || (selectedStageId !== "all" ? selectedStageId : undefined));
    setIsModalOpen(true);
  };

  const handleOpenEdit = (disp: Disposition) => {
    setSelectedDisposition(disp);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string, name: string) => {
    let confirmMsg = `Are you sure you want to delete "${name}"? Callers will no longer see this outcome.`;
    try {
      const usageRes = await fetch(`/api/dispositions?usage_id=${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      if (usageRes.ok) {
        const usage = await usageRes.json();
        const leadCount = Number(usage?.leadCount || 0);
        const linkedRuleNames: string[] = Array.isArray(usage?.linkedRuleNames)
          ? usage.linkedRuleNames
          : [];
        const parts: string[] = [];
        if (leadCount > 0) {
          parts.push(
            `${leadCount} lead${leadCount === 1 ? "" : "s"} currently ${
              leadCount === 1 ? "has" : "have"
            } this disposition and will be cleared to None.`
          );
        }
        if (linkedRuleNames.length > 0) {
          parts.push(
            `Linked CallSync rule${linkedRuleNames.length === 1 ? "" : "s"} (${linkedRuleNames.join(
              ", "
            )}) will be paused.`
          );
        }
        if (parts.length > 0) {
          confirmMsg = `${parts.join(" ")} Delete anyway?`;
        }
      }
    } catch {
      // Fallback to default confirmation message if usage lookup fails
    }

    if (
      !(await appConfirm({
        title: `Delete "${name}"?`,
        description: confirmMsg,
        confirmLabel: "Delete",
        destructive: true,
      }))
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/dispositions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast(`Deleted outcome "${name}".`);
        loadData();
      } else {
        const err = await res.json();
        appToast.error("Failed to delete: " + (err.error || "Unknown error"));
      }
    } catch (e: any) {
      appToast.error("Error: " + e.message);
    }
  };

  // Stage CRUD
  const openAddStageModal = (isFunnel = true) => {
    setEditingStage(null);
    setStageLabel("");
    setStageSubtitle("");
    setStageBehavior(isFunnel ? "positive" : "negative");
    setStageColor(isFunnel ? "purple" : "rose");
    setStageIcon(isFunnel ? "target" : "x-circle");
    setStageIsFunnel(isFunnel);
    setStageTargetStatus("");
    setIsStageModalOpen(true);
  };

  const openEditStageModal = (cat: DispositionCategory) => {
    setEditingStage(cat);
    setStageLabel(cat.label);
    setStageSubtitle(cat.subtitle || "");
    setStageBehavior(cat.behavior || "neutral");
    setStageColor(cat.color || "emerald");
    setStageIcon(cat.icon || "flame");
    setStageIsFunnel(cat.is_funnel_stage === 1);
    setStageTargetStatus(cat.target_status || "");
    setIsStageModalOpen(true);
  };

  const handleSaveStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageLabel.trim()) return;
    setSavingStage(true);
    try {
      const method = editingStage ? "PATCH" : "POST";
      const payload = {
        ...(editingStage ? { id: editingStage.id } : {}),
        label: stageLabel.trim(),
        subtitle: stageSubtitle.trim(),
        behavior: stageBehavior,
        color: stageColor,
        icon: stageIcon,
        is_funnel_stage: stageIsFunnel ? 1 : 0,
        target_status: stageTargetStatus.trim() || null,
      };
      const res = await fetch("/api/dispositions/categories", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save stage");
      showToast(editingStage ? `Updated stage "${stageLabel.trim()}".` : `Added stage "${stageLabel.trim()}".`);
      setIsStageModalOpen(false);
      await loadData();
    } catch (err: any) {
      appToast.error(err.message);
    } finally {
      setSavingStage(false);
    }
  };

  const handleMoveStage = async (catId: string, direction: -1 | 1) => {
    const idx = categories.findIndex((c) => c.id === catId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    try {
      const res = await fetch("/api/dispositions/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: reordered.map((c) => c.id) }),
      });
      if (!res.ok) throw new Error("Failed to reorder stages");
      loadData();
    } catch (err: any) {
      appToast.error(err.message);
    }
  };

  const handleDeleteStage = async (cat: DispositionCategory) => {
    const confirmed = await appConfirm({
      title: `Delete stage "${cat.label}"?`,
      description: "Only empty stages with no outcomes can be deleted.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/dispositions/categories?id=${encodeURIComponent(cat.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete stage");
      if (selectedStageId === cat.id) setSelectedStageId("all");
      showToast(`Deleted stage "${cat.label}".`);
      loadData();
    } catch (err: any) {
      appToast.error(err.message);
    }
  };

  // 1-Click Starter Playbook Loader
  const handleApplyStarterPlaybook = async (templateId: string) => {
    const template = STARTER_PLAYBOOKS.find((t) => t.id === templateId);
    if (!template) return;
    setShowPacksMenu(false);

    if (!(await appConfirm(`Apply the "${template.title}" pack? This adds ${template.outcomes.length} ready-to-use call outcomes.`))) {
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

      showToast(`Applied "${template.title}" pack!`);
      loadData();
    } catch (err: any) {
      appToast.error("Failed to apply pack: " + err.message);
    } finally {
      setApplyingTemplate(null);
    }
  };

  const handleClearAllOutcomes = async () => {
    setShowPacksMenu(false);
    if (dispositions.length === 0) return;
    const confirmed = await appConfirm({
      title: `Delete all ${dispositions.length} call outcomes?`,
      description: "This permanently removes all listed call outcomes. They will not be re-created automatically.",
      confirmLabel: "Delete All",
      destructive: true,
    });
    if (!confirmed) return;

    setApplyingTemplate("clearing");
    try {
      for (const d of dispositions) {
        await fetch(`/api/dispositions?id=${encodeURIComponent(d.id)}`, { method: "DELETE" });
      }
      showToast("Cleared all call outcomes.");
      await loadData();
    } catch (err: any) {
      appToast.error("Failed to clear outcomes: " + err.message);
    } finally {
      setApplyingTemplate(null);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-3.5 py-2.5 rounded-xl bg-foreground text-background shadow-2xl text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* TOP HEADER + UNDERLINE SUB-TABS */}
      <div className="bg-card border border-border rounded-lg px-4 pt-3 pb-0">
        <div className="flex flex-wrap items-start sm:items-center justify-between gap-3 pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                Funnel &amp; Outcomes
              </h1>
              <Badge variant="outline" className="font-mono text-[11px] h-5 px-2 border-primary/30 text-primary bg-primary/5">
                {categories.length} Stages · {dispositions.length} Outcomes
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Configure your pipeline stages, call outcomes, lead scoring, and automated follow-up rules.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Industry Packs Popover */}
            <div className="relative" ref={packsMenuRef}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={Boolean(applyingTemplate)}
                onClick={() => setShowPacksMenu((v) => !v)}
                className="h-8 px-2.5 text-xs gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-primary" />
                <span>{applyingTemplate ? "Applying..." : "Industry Packs"}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </Button>

              {showPacksMenu && (
                <div className="absolute right-0 mt-1.5 w-72 rounded-lg border border-border bg-popover p-1.5 shadow-xl z-40 animate-in fade-in-50 zoom-in-95">
                  <div className="px-2 py-1.5 text-[11px] font-semibold text-muted-foreground border-b border-border/60 mb-1">
                    1-Click Starter Outcome Packs
                  </div>
                  {STARTER_PLAYBOOKS.map((pb) => (
                    <button
                      key={pb.id}
                      type="button"
                      onClick={() => handleApplyStarterPlaybook(pb.id)}
                      className="w-full text-left px-2.5 py-2 rounded-md hover:bg-muted/60 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-foreground">{pb.title}</div>
                      <div className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                        {pb.description}
                      </div>
                    </button>
                  ))}
                  {dispositions.length > 0 && (
                    <div className="mt-1 pt-1 border-t border-border/60">
                      <button
                        type="button"
                        onClick={handleClearAllOutcomes}
                        className="w-full text-left px-2.5 py-2 rounded-md text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear All Outcomes ({dispositions.length})</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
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
              <span>New Outcome</span>
            </Button>
          </div>
        </div>

        {/* 3 FOCUSED SUB-TABS */}
        <div className="flex items-center gap-5 border-t border-border/70 -mx-4 px-4 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("pipeline")}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "pipeline"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Pipeline &amp; Outcomes</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("scoring")}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "scoring"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Lead Scoring</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("automations")}
            className={`py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === "automations"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>SOP Automations</span>
            {sopRules.length > 0 && (
              <span className="text-[10px] font-mono px-1.5 py-0 rounded-full bg-muted text-muted-foreground tabular-nums">
                {sopRules.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: PIPELINE & OUTCOMES (2-PANE MASTER-DETAIL) */}
      {activeTab === "pipeline" && (
        <div className="flex flex-col lg:flex-row gap-3.5 items-start">
          {/* LEFT RAIL: PIPELINE STAGES & EXIT BUCKETS */}
          <aside className="w-full lg:w-80 xl:w-[340px] shrink-0 bg-card border border-border rounded-lg overflow-hidden">
            <div className="px-3 py-2.5 border-b border-border flex items-center justify-between gap-2 bg-muted/30">
              <div className="min-w-0">
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Pipeline Stages
                </h2>
                <p className="text-[11px] text-muted-foreground truncate">
                  Click a stage to view or add outcomes
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={openCampaignLinkModal}
                  disabled={campaigns.length === 0}
                  title="Link & order Funnel Stages per Campaign"
                  className="h-7 px-2 text-[11px] gap-1 cursor-pointer"
                >
                  <Link2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Campaigns</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openAddStageModal(true)}
                  className="h-7 px-2 text-[11px] gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Stage
                </Button>
              </div>
            </div>

            <div className="p-2 space-y-1">
              {/* All Stages Row */}
              <button
                type="button"
                onClick={() => setSelectedStageId("all")}
                className={`w-full px-2.5 py-2 rounded-md text-left transition-colors flex items-center justify-between gap-2 cursor-pointer border ${
                  selectedStageId === "all"
                    ? "bg-primary/10 border-primary/40 text-foreground"
                    : "bg-transparent border-transparent hover:bg-muted/50 text-foreground"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">All Stages</div>
                  <div className="text-[11px] text-muted-foreground">
                    {funnelLeadTotals.totalLeads.toLocaleString()} total leads · {funnelLeadTotals.unloggedLeads.toLocaleString()} unlogged
                  </div>
                </div>
                <Badge variant="outline" className="font-mono text-[11px] h-5 px-1.5 tabular-nums shrink-0">
                  {dispositions.length}
                </Badge>
              </button>

              {/* Active Funnel Stages */}
              <div className="pt-2 pb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Active Funnel ({funnelStages.length})
              </div>
              {funnelStages.map((stage, idx) => {
                const Icon = getFunnelIcon(stage.icon);
                const styles = getFunnelColorClasses(stage.color);
                const isSelected = selectedStageId === stage.id;
                const outcomeCount = categoryCountMap[stage.id] || 0;
                const leadCount = stage.lead_count || 0;

                return (
                  <div
                    key={stage.id}
                    className={`group rounded-md border transition-colors ${
                      isSelected
                        ? "bg-primary/8 border-primary/40"
                        : "bg-transparent border-transparent hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center gap-2 px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => setSelectedStageId(stage.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="text-[11px] font-mono text-muted-foreground w-4 shrink-0 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 border ${styles.badge}`}>
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-foreground truncate">{stage.label}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {leadCount.toLocaleString()} {leadCount === 1 ? "lead" : "leads"}
                            {stage.subtitle ? ` · ${stage.subtitle}` : ""}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <div className="hidden group-hover:flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveStage(stage.id, -1)}
                            disabled={idx === 0}
                            className="h-6 w-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveStage(stage.id, 1)}
                            className="h-6 w-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditStageModal(stage)}
                            className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                            title="Edit stage"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStage(stage)}
                            className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                            title="Delete stage"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px] h-5 px-1.5 tabular-nums"
                          title={`${outcomeCount} outcomes`}
                        >
                          {outcomeCount}
                        </Badge>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Exit Buckets */}
              <div className="pt-2.5 pb-1 px-2 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Exit Buckets ({exitBuckets.length})
                </span>
                <button
                  type="button"
                  onClick={() => openAddStageModal(false)}
                  className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
                >
                  + Add Exit
                </button>
              </div>
              {exitBuckets.map((bucket) => {
                const Icon = getFunnelIcon(bucket.icon);
                const styles = getFunnelColorClasses(bucket.color);
                const isSelected = selectedStageId === bucket.id;
                const outcomeCount = categoryCountMap[bucket.id] || 0;
                const leadCount = bucket.lead_count || 0;

                return (
                  <div
                    key={bucket.id}
                    className={`group rounded-md border transition-colors ${
                      isSelected
                        ? "bg-primary/8 border-primary/40"
                        : "bg-transparent border-transparent hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center gap-2 px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => setSelectedStageId(bucket.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 border ${styles.badge}`}>
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-foreground truncate">{bucket.label}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {leadCount.toLocaleString()} {leadCount === 1 ? "lead" : "leads"}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <div className="hidden group-hover:flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditStageModal(bucket)}
                            className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                            title="Edit exit bucket"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStage(bucket)}
                            className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                            title="Delete exit bucket"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <Badge variant="outline" className="font-mono text-[10px] h-5 px-1.5 tabular-nums">
                          {outcomeCount}
                        </Badge>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* RIGHT PANE: OUTCOME RECIPES (CAUSE -> EFFECT) */}
          <section className="flex-1 min-w-0 w-full bg-card border border-border rounded-lg overflow-hidden">
            {/* Right Pane Header */}
            <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-foreground truncate">
                    {activeStage ? `Outcomes for: ${activeStage.label}` : "All Call Outcomes"}
                  </h2>
                  {activeStage && (
                    <StatusDotBadge tone={getBehaviorTone(activeStage.behavior)} className="text-[11px]">
                      {activeStage.behavior}
                    </StatusDotBadge>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {activeStage?.subtitle
                    ? activeStage.subtitle
                    : "Each outcome defines sub-reasons, score impact, and automatic follow-up tasks."}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="relative w-full sm:w-52">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search outcomes or reasons..."
                    className="h-8 pl-8 text-xs bg-background"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleOpenCreate(activeStage?.id)}
                  className="h-8 px-2.5 text-xs font-semibold gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Outcome</span>
                </Button>
              </div>
            </div>

            {/* Outcomes List */}
            <div className="p-3 space-y-2.5">
              {visibleDispositions.length === 0 ? (
                <div className="py-10 px-4 rounded-lg border border-dashed border-border text-center space-y-2 bg-muted/10">
                  <p className="text-xs font-medium text-muted-foreground">
                    {searchQuery
                      ? `No outcomes matching "${searchQuery}".`
                      : `No outcomes configured for ${activeStage ? `"${activeStage.label}"` : "this pipeline"} yet.`}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenCreate(activeStage?.id)}
                    className="h-8 text-xs gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add First Outcome
                  </Button>
                </div>
              ) : (
                visibleDispositions.map((disp) => {
                  const stage = categoryMap[disp.category];
                  const behavior = stage?.behavior || disp.category;
                  const tone = getBehaviorTone(behavior);
                  const score = disp.score ?? 50;
                  const chips = disp.sub_dispositions || [];
                  const sopCount = sopCountByDisposition[disp.id] || 0;

                  return (
                    <div
                      key={disp.id}
                      className="rounded-lg border border-border bg-card hover:border-foreground/25 transition-colors p-3 space-y-2"
                    >
                      {/* Row 1: Title + Code + Actions */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              tone === "positive"
                                ? "bg-emerald-500"
                                : tone === "warning"
                                ? "bg-amber-500"
                                : tone === "info"
                                ? "bg-blue-500"
                                : tone === "danger"
                                ? "bg-rose-500"
                                : "bg-slate-400"
                            }`}
                          />
                          <h3 className="text-[13px] font-semibold text-foreground truncate">
                            {disp.name}
                          </h3>
                          <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted/60 border border-border/60 hidden sm:inline">
                            {disp.code}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenEdit(disp)}
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 mr-1" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(disp.id, disp.name)}
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                            aria-label={`Delete ${disp.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Row 2: Reasons (Sub-dispositions) */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-[11px] font-medium text-muted-foreground mr-0.5">
                          Reasons:
                        </span>
                        {chips.length > 0 ? (
                          chips.map((chip) => (
                            <span
                              key={chip.id}
                              className="text-[11px] px-2 py-0.5 rounded-md bg-muted/70 text-foreground border border-border/70"
                            >
                              {chip.name}
                            </span>
                          ))
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(disp)}
                            className="text-[11px] text-muted-foreground hover:text-primary underline decoration-dashed cursor-pointer"
                          >
                            + Add sub-reasons
                          </button>
                        )}
                      </div>

                      {/* Row 3: Cause -> Effect Strip */}
                      <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="font-semibold text-foreground inline-flex items-center gap-1">
                          <ArrowRight className="w-3 h-3 text-primary" />
                          Effect:
                        </span>

                        <StatusDotBadge tone={tone} className="text-[11px]">
                          Stage: {stage?.label || disp.category}
                          {stage?.target_status ? ` (${stage.target_status})` : ""}
                        </StatusDotBadge>

                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border bg-muted/40 font-mono font-semibold text-foreground tabular-nums">
                          <span>Score {score > 0 ? `+${score}` : score}</span>
                          <InfoTip
                            label="Outcome Score Impact"
                            formula="Lead Priority = Profile Weight + Outcome Score − Attempt Penalty"
                            description="Points added to or subtracted from the lead's priority score when this outcome is logged."
                          />
                        </span>

                        {disp.requires_callback === 1 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium">
                            <Clock className="w-3 h-3" />
                            Schedules Callback
                          </span>
                        )}

                        {behavior === "unreachable" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 font-medium">
                            <PhoneCall className="w-3 h-3" />
                            1-Tap Retry
                          </span>
                        )}

                        {behavior === "positive" && score >= 90 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
                            <CheckCircle2 className="w-3 h-3" />
                            Marks Converted
                          </span>
                        )}

                        {sopCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab("automations")}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-primary/30 bg-primary/10 text-primary font-medium hover:bg-primary/15 cursor-pointer"
                          >
                            <Zap className="w-3 h-3" />
                            Auto-creates {sopCount} {sopCount === 1 ? "Task" : "Tasks"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveTab("automations")}
                            className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            + Link SOP Task
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: LEAD SCORING */}
      {activeTab === "scoring" && (
        <div className="bg-card border border-border rounded-lg p-4">
          <ScoringEnginePanel
            campaigns={campaigns}
            onToast={(msg, type) => {
              if (type === "error") appToast.error(msg);
              else showToast(msg);
            }}
          />
        </div>
      )}

      {/* TAB 3: SOP AUTOMATIONS */}
      {activeTab === "automations" && (
        <DispositionSopRulesPanel dispositions={dispositions} />
      )}

      {/* OUTCOME RECIPE MODAL */}
      <PlaybookOutcomeModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        disposition={selectedDisposition}
        campaigns={campaigns}
        categories={categories}
        defaultCategory={defaultModalCategory}
        onSaved={() => {
          showToast(selectedDisposition ? "Outcome updated!" : "New outcome created!");
          loadData();
        }}
      />

      {/* STAGE ADD / EDIT MODAL */}
      <Dialog open={isStageModalOpen} onOpenChange={(open) => !open && setIsStageModalOpen(false)}>
        <DialogContent className="max-w-lg p-0 overflow-hidden">
          <DialogHeader className="px-5 py-4">
            <DialogTitle className="text-sm font-semibold text-foreground">
              {editingStage ? `Edit Stage: ${editingStage.label}` : "Add Pipeline Stage"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Stages organize your call outcomes and move leads through your funnel.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveStage} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Stage Name *</label>
              <Input
                value={stageLabel}
                onChange={(e) => setStageLabel(e.target.value)}
                placeholder="e.g., Already Visited, Proposal Sent"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Short Description</label>
              <Input
                value={stageSubtitle}
                onChange={(e) => setStageSubtitle(e.target.value)}
                placeholder="e.g., Contact has completed first demo or visit"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">CRM Behavior</label>
                <select
                  value={stageBehavior}
                  onChange={(e) => setStageBehavior(e.target.value as DispositionCategoryBehavior)}
                  className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  {(Object.keys(BEHAVIOR_LABELS) as DispositionCategoryBehavior[]).map((b) => (
                    <option key={b} value={b}>
                      {BEHAVIOR_LABELS[b]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Target Lead Status</label>
                <Input
                  value={stageTargetStatus}
                  onChange={(e) => setStageTargetStatus(e.target.value)}
                  placeholder="Optional (auto from behavior)"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">Color</label>
                <div className="flex flex-wrap gap-2">
                  {FUNNEL_COLOR_OPTIONS.map((c) => {
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setStageColor(c.id)}
                        style={{ backgroundColor: c.hex }}
                        className={`w-6 h-6 rounded-full border border-white/20 transition-transform cursor-pointer ${
                          stageColor === c.id ? "ring-2 ring-offset-2 ring-foreground scale-110" : "opacity-75 hover:opacity-100"
                        }`}
                        title={c.label}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">Icon</label>
                <div className="flex flex-wrap gap-1.5">
                  {FUNNEL_ICON_OPTIONS.map((opt) => {
                    const IconComp = getFunnelIcon(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStageIcon(opt.id)}
                        className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                          stageIcon === opt.id
                            ? "border-foreground bg-muted text-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        }`}
                        title={opt.label}
                      >
                        <IconComp className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-lg border border-border/70 bg-muted/20 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={stageIsFunnel}
                onChange={(e) => setStageIsFunnel(e.target.checked)}
                className="rounded border-border"
              />
              <span>Show as an active Funnel Stage (uncheck for Exit Bucket like Lost/Junk)</span>
            </label>

            <div className="flex items-center justify-end gap-2 -mx-5 -mb-5 px-5 py-3 border-t border-border/60 bg-muted/20">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsStageModalOpen(false)}
                className="h-8 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingStage || !stageLabel.trim()}
                className="h-8 text-xs font-semibold cursor-pointer"
              >
                {savingStage ? "Saving..." : editingStage ? "Save Changes" : "Add Stage"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* CAMPAIGN FUNNEL LINKING MODAL */}
      <Dialog open={isLinkModalOpen} onOpenChange={setIsLinkModalOpen}>
        <DialogContent className="sm:max-w-lg p-0 overflow-hidden">
          <DialogHeader className="px-5 py-3.5 border-b border-border/70 bg-muted/30">
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Link2 className="w-4 h-4 text-primary" />
              <span>Campaign Funnel Linking</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select a campaign and choose which Funnel Stages appear in its Assignment Reports &amp; order them.
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Megaphone className="w-3.5 h-3.5 text-primary" />
                <span>Campaign</span>
              </label>
              <select
                value={linkCampaignId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setLinkCampaignId(nextId);
                  fetchCampaignFunnelStages(nextId);
                }}
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-xs font-medium cursor-pointer"
              >
                {campaigns.length === 0 && <option value="">No campaigns available</option>}
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.channel})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Funnel Stages ({linkedStageIds.length} selected)
                </span>
                {linkedStageIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLinkedStageIds([])}
                    className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Clear (use default all)
                  </button>
                )}
              </div>

              {loadingLinkedStages ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  Loading campaign funnel stages...
                </div>
              ) : (
                <div className="border border-border rounded-lg divide-y divide-border/60 max-h-64 overflow-y-auto bg-card">
                  {/* Selected stages in custom order */}
                  {linkedStageIds
                    .map((id) => funnelStages.find((s) => s.id === id) || categories.find((s) => s.id === id))
                    .filter((s): s is DispositionCategory => Boolean(s))
                    .map((stage, idx) => {
                      const Icon = getFunnelIcon(stage.icon);
                      const styles = getFunnelColorClasses(stage.color);
                      return (
                        <div
                          key={stage.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 bg-primary/5"
                        >
                          <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={true}
                              onChange={() => handleToggleLinkedStage(stage.id)}
                              className="rounded border-border"
                            />
                            <span className="text-[11px] font-mono text-muted-foreground w-4 tabular-nums">
                              {idx + 1}.
                            </span>
                            <span className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border ${styles.badge}`}>
                              <Icon className="w-3 h-3" />
                            </span>
                            <span className="text-xs font-semibold text-foreground truncate">
                              {stage.label}
                            </span>
                            {stage.is_funnel_stage === 0 && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60 shrink-0">
                                Exit
                              </span>
                            )}
                          </label>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveLinkedStage(stage.id, -1)}
                              disabled={idx === 0}
                              className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                              title="Move up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveLinkedStage(stage.id, 1)}
                              disabled={idx === linkedStageIds.length - 1}
                              className="h-6 w-6 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                              title="Move down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                  {/* Unselected funnel stages & exit buckets */}
                  {categories
                    .filter((s) => !linkedStageIds.includes(s.id))
                    .map((stage) => {
                      const Icon = getFunnelIcon(stage.icon);
                      const styles = getFunnelColorClasses(stage.color);
                      return (
                        <label
                          key={stage.id}
                          className="flex items-center gap-2.5 px-3 py-2 hover:bg-muted/40 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={false}
                            onChange={() => handleToggleLinkedStage(stage.id)}
                            className="rounded border-border"
                          />
                          <span className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border ${styles.badge}`}>
                            <Icon className="w-3 h-3" />
                          </span>
                          <span className="text-xs font-medium text-foreground truncate">
                            {stage.label}
                          </span>
                          {stage.is_funnel_stage === 0 && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60 shrink-0">
                              Exit
                            </span>
                          )}
                        </label>
                      );
                    })}
                </div>
              )}

              <p className="text-[11px] text-muted-foreground">
                When no stages are selected, Assignment Reports for this campaign fall back to all active Funnel Stages.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border/60 bg-muted/20">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsLinkModalOpen(false)}
              className="h-8 text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveCampaignFunnelStages}
              disabled={!linkCampaignId || savingLinkedStages || loadingLinkedStages}
              className="h-8 text-xs font-semibold cursor-pointer"
            >
              {savingLinkedStages ? "Saving..." : "Save Campaign Funnel"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
