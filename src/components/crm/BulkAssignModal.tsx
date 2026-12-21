"use client";

import { appConfirm } from "@/components/ui/FeedbackProvider";
import React, { useState, useRef, useEffect } from "react";
import { User, BulkAssignRequest, FilterParams, TaskPriority, Campaign } from "@/types/crm";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  Shuffle,
  Sliders,
  UserCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Pause,
  Play,
  RotateCcw,
  Zap,
  Clock,
  ArrowRight,
  XCircle,
  Megaphone,
} from "lucide-react";
import { BatchController, runBatchOperation, BatchProgress } from "@/lib/utils/batchRunner";
import { ApiClient } from "@/lib/api/apiClient";
import {
  ChangeImpactWarningModal,
  LeadImpactPreview,
} from "@/components/crm/ChangeImpactWarningModal";
import { CampaignDistributionCard } from "@/components/crm/CampaignDistributionCard";

interface BulkAssignModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: User[];
  selectedLeadIds: number[];
  totalFilteredCount: number;
  isAllFilteredSelected: boolean;
  currentFilterParams: FilterParams;
  currentUser?: User | null;
  onAssignComplete: (affected: number, message: string) => void;
}

export function BulkAssignModal({
  isOpen,
  onClose,
  users,
  selectedLeadIds,
  totalFilteredCount,
  isAllFilteredSelected,
  currentFilterParams,
  currentUser,
  onAssignComplete,
}: BulkAssignModalProps) {
  // Modal View Mode: "config" (select options) or "cockpit" (live execution & progress)
  const [viewMode, setViewMode] = useState<"config" | "cockpit">("config");

  const [activeTab, setActiveTab] = useState<"auto" | "quota" | "single">("auto");
  const [loading, setLoading] = useState(false);
  const [loadingStatusText, setLoadingStatusText] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [impactPreview, setImpactPreview] = useState<LeadImpactPreview | null>(null);
  const [showImpactWarning, setShowImpactWarning] = useState(false);

  // Policy Override State (opt-in only to prevent accidental lock overrides)
  const isPrivileged = currentUser?.role === "admin" || currentUser?.role === "team_lead";
  const [overridePolicy, setOverridePolicy] = useState<boolean>(false);

  // Campaign Selection State
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [skipOtherCampaigns, setSkipOtherCampaigns] = useState<boolean>(false);
  const [campaignPreview, setCampaignPreview] = useState<LeadImpactPreview | null>(null);
  const [loadingCampaignPreview, setLoadingCampaignPreview] = useState(false);

  // Named Assignment Batch State
  const [assignmentName, setAssignmentName] = useState<string>("");

  // Task & Notification Engine State
  const [createFollowupTask, setCreateFollowupTask] = useState<boolean>(true);
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("normal");
  const [taskTitle, setTaskTitle] = useState<string>("Follow up with newly assigned student applicant");
  const [taskDueHours, setTaskDueHours] = useState<number>(24);

  // Available leads to assign
  const availableCount = isAllFilteredSelected ? totalFilteredCount : selectedLeadIds.length;

  // Auto-Balance State (exclude admins by default so leads go to calling team)
  const nonAdminCounselorIds = users.filter((u) => u.role !== "admin").map((u) => u.id);
  const [selectedCounselorIds, setSelectedCounselorIds] = useState<string[]>(
    nonAdminCounselorIds.length > 0 ? nonAdminCounselorIds : users.map((u) => u.id)
  );
  const [autoAssignType, setAutoAssignType] = useState<"all" | "custom">("all");
  const [autoCustomCount, setAutoCustomCount] = useState<number>(
    Math.min(5000, availableCount)
  );

  // Quota-Based State
  const [quotas, setQuotas] = useState<Record<string, number>>({});

  // Single Counselor State
  const [singleUserId, setSingleUserId] = useState<string>(users[0]?.id || "");
  const [singleAssignType, setSingleAssignType] = useState<"all" | "custom">("all");
  const [singleCustomCount, setSingleCustomCount] = useState<number>(
    Math.min(1000, availableCount)
  );

  // Synchronize counselor selection & fetch campaigns whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setErrorMessage(null);
      setImpactPreview(null);
      setShowImpactWarning(false);
      setSkipOtherCampaigns(false);
      setSelectedCampaignId(currentFilterParams.campaign_id?.[0] || "");
      setAssignmentName(
        `Batch — ${new Date().toLocaleString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`
      );
      if (users.length > 0) {
        setSingleUserId((prev) => (prev && users.some((u) => u.id === prev) ? prev : users[0].id));
        setSelectedCounselorIds((prev) => {
          if (prev.length === 0) return users.map((u) => u.id);
          const valid = prev.filter((id) => users.some((u) => u.id === id));
          return valid.length > 0 ? valid : users.map((u) => u.id);
        });
      }

      setLoadingCampaigns(true);
      ApiClient.fetchJson<Campaign[]>("/api/campaigns")
        .then((res) => {
          if (Array.isArray(res.data)) {
            setCampaigns(res.data);
            if (res.data.length > 0 && !currentFilterParams.campaign_id?.[0]) {
              const defaultCampaignId =
                res.data.find((c) => c.status === "active")?.id || res.data[0].id;
              setSelectedCampaignId((prev) => prev || defaultCampaignId);
            }
          }
        })
        .catch(() => {})
        .finally(() => setLoadingCampaigns(false));
    }
  }, [isOpen, users, currentFilterParams.campaign_id]);

  // Fetch live campaign distribution preview when modal is open and campaign is selected
  useEffect(() => {
    if (!isOpen || !selectedCampaignId) {
      setCampaignPreview(null);
      setLoadingCampaignPreview(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoadingCampaignPreview(true);

    ApiClient.fetchJson<LeadImpactPreview>(
      "/api/leads/impact-preview",
      {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          action: "assign_change",
          lead_ids: isAllFilteredSelected ? undefined : selectedLeadIds,
          apply_to_all_filtered: isAllFilteredSelected,
          filter_params: currentFilterParams,
          target_campaign_id: selectedCampaignId,
          skip_other_campaigns: false,
        }),
      },
      0
    )
      .then((res) => {
        if (!cancelled && !res.error && res.data) {
          setCampaignPreview(res.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setLoadingCampaignPreview(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isOpen, selectedCampaignId, isAllFilteredSelected, selectedLeadIds, currentFilterParams]);

  // Live Batch Processing State
  const batchControllerRef = useRef<BatchController | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [targetIdsCache, setTargetIdsCache] = useState<number[]>([]);
  const [progress, setProgress] = useState<BatchProgress>({
    processedCount: 0,
    totalCount: 0,
    percent: 0,
    currentBatchIndex: 0,
    totalBatches: 0,
    speedLeadsPerSec: 0,
    estimatedSecondsRemaining: 0,
    elapsedSeconds: 0,
    counselorTally: {},
    skippedLockedCount: 0,
    status: "idle",
  });

  // Calculations
  const effectiveAutoCount =
    autoAssignType === "all" ? availableCount : Math.min(autoCustomCount || 0, availableCount);
  const perCounselorCount =
    selectedCounselorIds.length > 0
      ? Math.floor(effectiveAutoCount / selectedCounselorIds.length)
      : 0;
  const remainderCount =
    selectedCounselorIds.length > 0
      ? effectiveAutoCount % selectedCounselorIds.length
      : 0;

  const totalQuotaAllocated = Object.values(quotas).reduce((a, b) => a + (b || 0), 0);
  const quotaPercent = Math.min(100, Math.round((totalQuotaAllocated / (availableCount || 1)) * 100));

  const toggleCounselorSelection = (userId: string) => {
    setSelectedCounselorIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const selectAllCounselors = () => {
    if (selectedCounselorIds.length === users.length) {
      setSelectedCounselorIds([]);
    } else {
      setSelectedCounselorIds(users.map((u) => u.id));
    }
  };

  const handleQuotaChange = (userId: string, value: string) => {
    const num = parseInt(value, 10);
    setQuotas((prev) => ({
      ...prev,
      [userId]: isNaN(num) ? 0 : Math.max(0, num),
    }));
  };

  // Safe Close Guard
  const handleModalClose = async () => {
    if (progress.status === "running") {
      if (await appConfirm("Allocation is actively processing. Are you sure you want to stop?")) {
        batchControllerRef.current?.cancel();
        onClose();
      }
      return;
    }
    setViewMode("config");
    setErrorMessage(null);
    setImpactPreview(null);
    setShowImpactWarning(false);
    onClose();
  };

  const selectedCampaignName =
    campaigns.find((c) => c.id === selectedCampaignId)?.name ||
    selectedCampaignId ||
    "Selected Campaign";

  const assignTargetLabel =
    activeTab === "single"
      ? `${users.find((u) => u.id === (singleUserId || users[0]?.id))?.name || "Counselor"} (${selectedCampaignName})`
      : activeTab === "auto"
      ? `Auto-Balance (${selectedCounselorIds.length} counselors) • ${selectedCampaignName}`
      : `Quota Allocation (${totalQuotaAllocated.toLocaleString()} leads) • ${selectedCampaignName}`;

  const executeAssignment = async (overrideSingleUserId?: string) => {
    const effectiveSingleUserId = overrideSingleUserId || singleUserId || users[0]?.id || "";
    setLoading(true);
    setLoadingStatusText("Submitting background assignment job...");

    try {
      const requestedLimit =
        activeTab === "auto" && autoAssignType === "custom"
          ? autoCustomCount
          : activeTab === "single" && singleAssignType === "custom"
          ? singleCustomCount
          : activeTab === "quota"
          ? totalQuotaAllocated
          : undefined;

      const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const finalAssignmentName =
        assignmentName.trim() ||
        `Batch — ${new Date().toLocaleString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`;

      const payload: BulkAssignRequest & { async: boolean } = {
        async: true,
        mode: activeTab,
        assignment_batch_id: batchId,
        assignment_name: finalAssignmentName,
        filter_params: currentFilterParams,
        total_to_assign: isAllFilteredSelected ? requestedLimit : undefined,
        selected_user_ids: activeTab === "auto" ? selectedCounselorIds : undefined,
        user_quotas: activeTab === "quota" ? quotas : undefined,
        single_user_id: activeTab === "single" ? (singleUserId || effectiveSingleUserId) : undefined,
        lead_ids: !isAllFilteredSelected ? selectedLeadIds : undefined,
        apply_to_all_filtered: isAllFilteredSelected,
        override_policy: overridePolicy,
        campaign_id: selectedCampaignId,
        skip_other_campaigns: skipOtherCampaigns,
        task_config: createFollowupTask
          ? {
              create_task: true,
              title: taskTitle.trim() || "Follow up with newly assigned student applicant",
              priority: taskPriority,
              due_in_hours: taskDueHours,
            }
          : undefined,
      };

      const res = await ApiClient.fetchJson<any>("/api/leads/bulk-assign", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res.error || !res.data) {
        throw new Error(res.error?.message || "Failed to queue assignment job.");
      }

      window.dispatchEvent(new CustomEvent("background-job-queued"));
      setShowImpactWarning(false);
      setImpactPreview(null);
      setLoading(false);
      onAssignComplete(availableCount, res.data.message || `Queued "${finalAssignmentName}" in background.`);
      onClose();
    } catch (err: any) {
      setShowImpactWarning(false);
      setImpactPreview(null);
      setErrorMessage(err.message || "Failed to start bulk assignment");
      setLoading(false);
    }
  };

  // Launch Chunked Lead Allocation
  const handleStartAllocation = async () => {
    setErrorMessage(null);

    // Validation
    if (!selectedCampaignId) {
      setErrorMessage("Please select a Campaign before starting lead allocation.");
      return;
    }
    if (activeTab === "auto" && selectedCounselorIds.length === 0) {
      if (users.length > 0) {
        setSelectedCounselorIds(users.map((u) => u.id));
      } else {
        setErrorMessage("Please select at least one counselor to distribute leads.");
        return;
      }
    }
    if (activeTab === "quota" && totalQuotaAllocated === 0) {
      setErrorMessage("Please specify a quota greater than 0 for at least one counselor.");
      return;
    }

    let effectiveSingleUserId = singleUserId;
    if (activeTab === "single") {
      if (!effectiveSingleUserId && users.length > 0) {
        effectiveSingleUserId = users[0].id;
        setSingleUserId(users[0].id);
      }
      if (!effectiveSingleUserId) {
        setErrorMessage("Please select a counselor to assign leads to.");
        return;
      }
    }

    setLoading(true);
    setLoadingStatusText("Checking impact...");

    try {
      const previewRes = await ApiClient.fetchJson<LeadImpactPreview>("/api/leads/impact-preview", {
        method: "POST",
        body: JSON.stringify({
          action: "assign_change",
          lead_ids: isAllFilteredSelected ? undefined : selectedLeadIds,
          apply_to_all_filtered: isAllFilteredSelected,
          filter_params: currentFilterParams,
          target_campaign_id: selectedCampaignId || null,
          target_user_id: activeTab === "single" ? (effectiveSingleUserId || null) : null,
          skip_other_campaigns: skipOtherCampaigns,
        }),
      });

      if (previewRes.error || !previewRes.data) {
        throw new Error(previewRes.error?.message || "Failed to preview assignment impact.");
      }

      if (previewRes.data.has_clashes) {
        setImpactPreview(previewRes.data);
        setShowImpactWarning(true);
        setLoading(false);
        setLoadingStatusText("");
        return;
      }

      await executeAssignment(effectiveSingleUserId);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to start bulk assignment");
      setLoading(false);
      setLoadingStatusText("");
    }
  };

  const handlePauseToggle = () => {
    if (!batchControllerRef.current) return;
    if (isPaused) {
      batchControllerRef.current.resume();
      setIsPaused(false);
      setProgress((prev) => ({ ...prev, status: "running" }));
    } else {
      batchControllerRef.current.pause();
      setIsPaused(true);
      setProgress((prev) => ({ ...prev, status: "paused" }));
    }
  };

  const handleStopSafely = async () => {
    if (await appConfirm("Stop assignment? Leads processed so far will remain assigned.")) {
      batchControllerRef.current?.cancel();
    }
  };

  const handleDone = () => {
    const msg = `Successfully allocated ${progress.processedCount.toLocaleString()} student leads.`;
    onAssignComplete(progress.processedCount, msg);
    setViewMode("config");
    onClose();
  };

  return (
    <>
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleModalClose()}>
      <DialogContent className="sm:max-w-2xl p-0 overflow-hidden border border-border/80 shadow-2xl rounded-xl">
        {/* ========================================================================= */}
        {/* VIEW 1: LIVE ALLOCATION COCKPIT (PROGRESS & TELEMETRY)                    */}
        {/* ========================================================================= */}
        {viewMode === "cockpit" ? (
          <div className="flex flex-col">
            {/* Header */}
            <div className="p-3.5 pb-2.5 bg-muted/40 border-b border-border/60">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-primary font-semibold text-xs tracking-wider uppercase">
                  <Zap className="w-4 h-4" />
                  <span>Real-Time Allocation Cockpit</span>
                </div>
                <Badge
                  variant={
                    progress.status === "completed"
                      ? "default"
                      : progress.status === "error"
                      ? "destructive"
                      : "outline"
                  }
                  className="text-[11px] font-mono"
                >
                  {progress.status === "completed"
                    ? "Complete"
                    : progress.status === "error"
                    ? "Attention Needed"
                    : progress.status === "paused"
                    ? "Paused"
                    : `Batch ${progress.currentBatchIndex} of ${progress.totalBatches}`}
                </Badge>
              </div>

              <DialogTitle className="text-lg font-bold text-foreground mt-1">
                {progress.status === "completed"
                  ? "Lead Allocation Complete!"
                  : progress.status === "error"
                  ? "Allocation Paused on Error"
                  : progress.status === "paused"
                  ? "Allocation Paused"
                  : "Allocating Student Leads..."}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Distributing <strong className="text-foreground">{progress.totalCount.toLocaleString()} leads</strong> across {users.length} counselors in real-time.
              </DialogDescription>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
              {/* Progress Bar & Percentage */}
              <div className="p-4 rounded-xl border border-border/80 bg-card shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    {progress.status === "completed" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : progress.status === "error" ? (
                      <XCircle className="w-4 h-4 text-destructive" />
                    ) : (
                      <Loader2 className="w-4 h-4 text-primary animate-spin" />
                    )}
                    <span>
                      {progress.processedCount.toLocaleString()} of {progress.totalCount.toLocaleString()} leads processed
                    </span>
                  </span>
                  <span className="text-sm font-bold font-mono text-primary">{progress.percent}%</span>
                </div>

                <Progress value={progress.percent} className="h-3 rounded-full" />

                {/* Telemetry Stats Strip */}
                <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-muted-foreground">
                  <div className="bg-muted/40 p-2 rounded-lg border border-border/50 text-center">
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Speed</div>
                    <div className="text-xs font-bold font-mono text-foreground mt-0.5">
                      {progress.speedLeadsPerSec} leads/s
                    </div>
                  </div>
                  <div className="bg-muted/40 p-2 rounded-lg border border-border/50 text-center">
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Elapsed</div>
                    <div className="text-xs font-bold font-mono text-foreground mt-0.5">
                      {progress.elapsedSeconds}s
                    </div>
                  </div>
                  <div className="bg-muted/40 p-2 rounded-lg border border-border/50 text-center">
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">ETA</div>
                    <div className="text-xs font-bold font-mono text-foreground mt-0.5">
                      {progress.status === "completed"
                        ? "0s"
                        : progress.estimatedSecondsRemaining > 0
                        ? `~${progress.estimatedSecondsRemaining}s`
                        : "Calculating..."}
                    </div>
                  </div>
                </div>
              </div>

              {/* Error Recovery Card (if error encountered) */}
              {progress.status === "error" && (
                <div className="p-3.5 rounded-xl border border-destructive/30 bg-destructive/10 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-destructive">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Processing Interrupted: {progress.errorMessage}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {progress.processedCount.toLocaleString()} leads have been safely committed. You can retry the failed batch or conclude the operation now.
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() => handleStartAllocation()}
                      className="text-xs font-semibold gap-1.5 h-8 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry Failed Batch</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleDone}
                      className="text-xs font-medium h-8"
                    >
                      Finish with Current Leads ({progress.processedCount})
                    </Button>
                  </div>
                </div>
              )}

              {/* Live Counselor Tally Grid */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    <span>Counselor Allocation Counters</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground">Real-time breakdown</span>
                </div>

                <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                  {users
                    .filter((u) => {
                      if (activeTab === "single") return u.id === singleUserId;
                      if (activeTab === "quota") return (quotas[u.id] || 0) > 0;
                      return selectedCounselorIds.includes(u.id);
                    })
                    .map((counselor) => {
                      const count = progress.counselorTally[counselor.id] || 0;
                      return (
                        <div
                          key={counselor.id}
                          className="p-2.5 rounded-xl border border-border/70 bg-card flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 shadow-2xs"
                              style={{ backgroundColor: counselor.avatar_color || "#3b82f6" }}
                            >
                              {counselor.name.charAt(0)}
                            </div>
                            <span className="font-medium text-foreground truncate">{counselor.name}</span>
                          </div>
                          <Badge variant="secondary" className="font-mono text-xs font-bold text-primary">
                            +{count.toLocaleString()}
                          </Badge>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* 7-Day Policy Lock Protection Tally */}
              <div className="p-3 rounded-xl border border-blue-500/20 bg-blue-500/5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 font-medium">
                  <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0" />
                  <span>7-Day Call Lock Policy Status:</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-foreground font-semibold">
                    {(progress.processedCount - progress.skippedLockedCount).toLocaleString()} Assigned
                  </span>
                  {progress.skippedLockedCount > 0 && (
                    <Badge variant="outline" className="text-[10px] text-amber-700 dark:text-amber-300 border-amber-500/30">
                      {progress.skippedLockedCount} Preserved
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {/* Cockpit Action Footer */}
            <div className="p-4 bg-muted/30 border-t border-border/60 flex items-center justify-between">
              {progress.status === "completed" ? (
                <Button
                  onClick={handleDone}
                  className="w-full text-xs font-semibold h-9 bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Done & Refresh ({progress.processedCount.toLocaleString()} Leads Assigned)</span>
                </Button>
              ) : (
                <>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handlePauseToggle}
                      disabled={progress.status === "error"}
                      className="text-xs h-8 font-medium gap-1.5"
                    >
                      {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      <span>{isPaused ? "Resume" : "Pause"}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleStopSafely}
                      className="text-xs h-8 text-destructive hover:bg-destructive/10"
                    >
                      Stop Safely
                    </Button>
                  </div>

                  <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-medium">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    <span>Processing batch...</span>
                  </span>
                </>
              )}
            </div>
          </div>
        ) : (
          /* ========================================================================= */
          /* VIEW 2: ALLOCATION CONFIGURATION FORM                                     */
          /* ========================================================================= */
          <>
            <DialogHeader className="px-4 py-2.5 bg-muted/40 border-b border-border/60">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 border border-primary/20">
                  <Users className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <DialogTitle className="text-sm font-bold tracking-tight text-foreground">
                    Bulk Lead Allocation
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Targeting <span className="font-semibold text-foreground">{availableCount.toLocaleString()} leads</span>
                    {isAllFilteredSelected ? " (all matching)" : " selected"}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="overflow-y-auto max-h-[75vh] px-4 py-3 space-y-2.5">
              {errorMessage && (
                <div className="p-2 rounded-lg bg-destructive/10 text-destructive border border-destructive/20 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="font-medium">{errorMessage}</span>
                </div>
              )}

              {/* Named Assignment & Target Campaign (2-column compact row) */}
              <div className="p-2.5 rounded-xl border border-border/80 bg-muted/25 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-foreground">
                      Assignment Name
                    </label>
                    <Input
                      value={assignmentName}
                      onChange={(e) => setAssignmentName(e.target.value)}
                      placeholder="e.g. Delhi Morning Batch..."
                      className="h-8 text-xs bg-background border-border/80 font-medium"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                      <Megaphone className="w-3 h-3 text-primary" />
                      <span>Target Campaign <span className="text-destructive">*</span></span>
                    </label>
                    <select
                      value={selectedCampaignId}
                      onChange={(e) => {
                        setSelectedCampaignId(e.target.value);
                        setErrorMessage(null);
                      }}
                      disabled={loadingCampaigns}
                      className="w-full h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium focus:ring-1 focus:ring-primary cursor-pointer"
                    >
                      <option value="">
                        {loadingCampaigns ? "Loading campaigns..." : "Select a Campaign (required)..."}
                      </option>
                      {campaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.channel})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedCampaignId && (
                  <CampaignDistributionCard
                    preview={campaignPreview}
                    targetCampaignName={campaigns.find((c) => c.id === selectedCampaignId)?.name || "Selected Campaign"}
                    loading={loadingCampaignPreview}
                    skipOtherCampaigns={skipOtherCampaigns}
                    onToggleSkipOtherCampaigns={(checked) => setSkipOtherCampaigns(checked)}
                  />
                )}

                {(currentFilterParams.search ||
                  currentFilterParams.status?.length ||
                  currentFilterParams.campaign_id?.length ||
                  currentFilterParams.disposition_id?.length ||
                  Object.values(currentFilterParams.facets || {}).some((v) => v?.length)) && (
                  <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1">
                    <span className="font-semibold text-foreground">Filter:</span>
                    {currentFilterParams.search && (
                      <Badge variant="outline" className="text-[10px] py-0">Search: &ldquo;{currentFilterParams.search}&rdquo;</Badge>
                    )}
                    {currentFilterParams.status?.map((s) => (
                      <Badge key={s} variant="outline" className="text-[10px] py-0">Stage: {s}</Badge>
                    ))}
                    {currentFilterParams.campaign_id?.map((c) => (
                      <Badge key={c} variant="outline" className="text-[10px] py-0">Campaign: {c}</Badge>
                    ))}
                    {currentFilterParams.disposition_id?.map((d) => (
                      <Badge key={d} variant="outline" className="text-[10px] py-0">Disp: {d}</Badge>
                    ))}
                    {Object.entries(currentFilterParams.facets || {}).flatMap(([k, vals]) =>
                      (vals || []).map((v) => (
                        <Badge key={`${k}-${v}`} variant="outline" className="text-[10px] py-0">{k}: {v}</Badge>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Compact 1-row 7-Day Counselor Ownership Protection Banner */}
              <div className="px-2.5 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-300">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    7-day call lock active
                    {!isPrivileged && " (protected leads skipped)"}
                  </span>
                </div>
                {isPrivileged && (
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <Checkbox
                      checked={overridePolicy}
                      onCheckedChange={(c) => setOverridePolicy(Boolean(c))}
                      className="border-blue-400/80 dark:border-blue-500/70 bg-card"
                    />
                    <span className="font-semibold text-foreground">
                      Override lock (audit logged)
                    </span>
                  </label>
                )}
              </div>

              <Tabs
                value={activeTab}
                onValueChange={(v) => {
                  setActiveTab(v as any);
                  setErrorMessage(null);
                }}
              >
                <TabsList className="grid grid-cols-3 mb-2.5 h-9 p-1 bg-muted/60 rounded-xl">
                  <TabsTrigger value="auto" className="text-xs gap-1.5 font-semibold rounded-lg">
                    <Shuffle className="w-3.5 h-3.5 text-primary" />
                    <span>Auto Balance</span>
                  </TabsTrigger>
                  <TabsTrigger value="quota" className="text-xs gap-1.5 font-semibold rounded-lg">
                    <Sliders className="w-3.5 h-3.5 text-amber-500" />
                    <span>Custom Quota</span>
                  </TabsTrigger>
                  <TabsTrigger value="single" className="text-xs gap-1.5 font-semibold rounded-lg">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Single Agent</span>
                  </TabsTrigger>
                </TabsList>

                {/* TAB 1: AUTO BALANCE (ROUND ROBIN) */}
                <TabsContent value="auto" className="space-y-2.5 m-0">
                  {/* Quantity Selection */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAutoAssignType("all")}
                      className={`px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between transition-colors ${
                        autoAssignType === "all"
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "border-border hover:bg-accent text-muted-foreground"
                      }`}
                    >
                      <span>All Matching Leads</span>
                      <span className="text-sm font-bold text-foreground">
                        {availableCount.toLocaleString()}
                      </span>
                    </button>

                    <div
                      onClick={() => setAutoAssignType("custom")}
                      className={`px-3 py-1.5 rounded-lg border text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        autoAssignType === "custom"
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "border-border hover:bg-accent text-muted-foreground"
                      }`}
                    >
                      <span className="shrink-0">Specific Count</span>
                      <Input
                        type="number"
                        value={autoCustomCount}
                        onChange={(e) => {
                          setAutoAssignType("custom");
                          setAutoCustomCount(parseInt(e.target.value, 10) || 0);
                        }}
                        min={1}
                        max={availableCount}
                        className="h-7 w-24 text-xs font-bold text-right"
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                  </div>

                  {/* Counselors Selection */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-foreground">
                        Select Counselors ({selectedCounselorIds.length} of {users.length})
                      </label>
                      <Button
                        variant="link"
                        size="sm"
                        onClick={selectAllCounselors}
                        className="p-0 h-auto text-xs text-primary"
                      >
                        {selectedCounselorIds.length === users.length ? "Deselect All" : "Select All"}
                      </Button>
                    </div>

                    <div className="border border-border/80 rounded-xl divide-y divide-border/60 max-h-36 overflow-y-auto bg-card">
                      {users.map((counselor) => {
                        const isSelected = selectedCounselorIds.includes(counselor.id);
                        return (
                          <div
                            key={counselor.id}
                            onClick={() => toggleCounselorSelection(counselor.id)}
                            className="flex items-center justify-between px-2.5 py-1.5 hover:bg-muted/40 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <Checkbox checked={isSelected} />
                              <div
                                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                                style={{ backgroundColor: counselor.avatar_color || "#3b82f6" }}
                              >
                                {counselor.name.charAt(0)}
                              </div>
                              <span className="text-xs font-medium text-foreground">{counselor.name}</span>
                            </div>
                            {isSelected && (
                              <span className="text-[11px] font-mono text-muted-foreground">
                                ~{perCounselorCount.toLocaleString()} leads
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </TabsContent>

                {/* TAB 2: QUOTA BASED */}
                <TabsContent value="quota" className="space-y-2.5 m-0">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Total Allocated:</span>
                      <span className="font-bold text-foreground">
                        {totalQuotaAllocated.toLocaleString()} / {availableCount.toLocaleString()} leads ({quotaPercent}%)
                      </span>
                    </div>
                    <Progress value={quotaPercent} className="h-1.5 rounded-full" />
                  </div>

                  <div className="border border-border/80 rounded-xl divide-y divide-border/60 max-h-40 overflow-y-auto bg-card">
                    {users.map((counselor) => (
                      <div key={counselor.id} className="flex items-center justify-between px-2.5 py-1.5">
                        <div className="flex items-center gap-2">
                          <div
                            className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                            style={{ backgroundColor: counselor.avatar_color || "#3b82f6" }}
                          >
                            {counselor.name.charAt(0)}
                          </div>
                          <span className="text-xs font-medium text-foreground">{counselor.name}</span>
                        </div>
                        <Input
                          type="number"
                          placeholder="0"
                          value={quotas[counselor.id] || ""}
                          onChange={(e) => handleQuotaChange(counselor.id, e.target.value)}
                          className="w-24 h-7 text-xs font-bold text-right"
                          min={0}
                        />
                      </div>
                    ))}
                  </div>
                </TabsContent>

                {/* TAB 3: SINGLE COUNSELOR */}
                <TabsContent value="single" className="space-y-2.5 m-0">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">Target Counselor</label>
                    <select
                      value={singleUserId || (users[0]?.id ?? "")}
                      onChange={(e) => {
                        setSingleUserId(e.target.value);
                        setErrorMessage(null);
                      }}
                      className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-medium focus:ring-1 focus:ring-primary cursor-pointer"
                    >
                      {users.length === 0 && (
                        <option value="">No counselors found</option>
                      )}
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSingleAssignType("all")}
                      className={`px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between transition-colors ${
                        singleAssignType === "all"
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "border-border hover:bg-accent text-muted-foreground"
                      }`}
                    >
                      <span>All Matching Leads</span>
                      <span className="text-sm font-bold text-foreground">
                        {availableCount.toLocaleString()}
                      </span>
                    </button>

                    <div
                      onClick={() => setSingleAssignType("custom")}
                      className={`px-3 py-1.5 rounded-lg border text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        singleAssignType === "custom"
                          ? "border-primary bg-primary/10 font-semibold text-primary"
                          : "border-border hover:bg-accent text-muted-foreground"
                      }`}
                    >
                      <span className="shrink-0">Specific Count</span>
                      <Input
                        type="number"
                        value={singleCustomCount}
                        onChange={(e) => {
                          setSingleAssignType("custom");
                          setSingleCustomCount(parseInt(e.target.value, 10) || 0);
                        }}
                        min={1}
                        max={availableCount}
                        className="h-7 w-24 text-xs font-bold text-right"
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>

              {/* Task Automation Option */}
              <div className="pt-2 border-t border-border/60">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <Checkbox
                    checked={createFollowupTask}
                    onCheckedChange={(c) => setCreateFollowupTask(Boolean(c))}
                  />
                  <span className="text-xs font-medium text-foreground">
                    Automatically generate prioritized follow-up task for counselors
                  </span>
                </label>
              </div>
            </div>

            <DialogFooter className="px-4 py-2.5 bg-muted/30 border-t border-border/60 flex items-center justify-between sm:justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={loading}
                className="text-xs font-medium h-9 px-4 rounded-lg"
              >
                Cancel
              </Button>

              <Button
                size="sm"
                onClick={handleStartAllocation}
                disabled={loading || !selectedCampaignId}
                className="text-xs gap-2 font-semibold h-9 px-5 rounded-lg shadow-2xs bg-primary text-primary-foreground"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{loadingStatusText || "Preparing..."}</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    <span>Start Lead Allocation ({availableCount.toLocaleString()} Leads)</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>

    <ChangeImpactWarningModal
      isOpen={showImpactWarning}
      onClose={() => {
        if (!loading) {
          setShowImpactWarning(false);
          setImpactPreview(null);
        }
      }}
      onConfirm={() => executeAssignment()}
      loading={loading}
      action="assign_change"
      targetLabel={assignTargetLabel}
      sourceContext="bulk_assign"
      preview={impactPreview}
    />
    </>
  );
}
